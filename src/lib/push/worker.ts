import { olvidarTelefonosDe } from "@/lib/push/telefono-visto";
import { randomUUID } from "node:crypto";
import { getFirebaseMessaging } from "@/lib/push/firebase-admin";
import { localizedNotificationCopy } from "@/lib/localized-notification";
import { buildFcmMulticastPayload } from "@/lib/push/payload";
import { classifyFirebaseFailure, isPushDeliveryEnabled, pushRetryAt } from "@/lib/push/retry";
import { createAdminClient } from "@/lib/supabase/admin";

const MAX_FCM_MULTICAST_TOKENS = 500;
const MAX_PUSH_JOBS_PER_DRAIN = 100;
const DEFAULT_PUSH_JOBS_PER_DRAIN = 25;
// The route has a 60-second execution ceiling. Keep a generous lease around a
// single just-in-time claim so a replacement worker cannot overlap a request
// that is still being terminated by the platform.
const PUSH_LEASE_SECONDS = 300;
const PUSH_DRAIN_BUDGET_MS = 45_000;

export type PushOutboxJob = {
  id: string;
  notification_id: string | null;
  user_id: string;
  title: string;
  body: string;
  data: unknown;
  attempts: number;
  max_attempts: number;
};

type PushToken = {
  id: string;
  token: string;
  /** Language of the app on that phone (migration 807); null = not known, Spanish. */
  locale?: string | null;
};

/** What the queue does not carry: the kind of notice, whether it was already read and who it came from. */
export type PushNotice = { type: string; read: boolean; photo: string | null };

/** Read in the chat before the queue sent it: the phone no longer has to ring. */
export const CHAT_TYPES = new Set(["direct_message", "dir_message_received", "dir_quote_received"]);

type PushDelivery = {
  token_id: string;
  status: "delivered" | "failed" | "invalid";
  provider_message_id: string | null;
  error_code: string | null;
  error_detail: string | null;
};

type FinishPushJobInput = {
  outboxId: string;
  workerId: string;
  outcome: "delivered" | "retry" | "failed" | "suppressed";
  deliveries: PushDelivery[];
  errorCode?: string;
  availableAt?: string;
};

export type PushOutboxRepository = {
  claim(workerId: string, limit: number, leaseSeconds: number): Promise<PushOutboxJob[]>;
  activeFcmTokens(userId: string, adminOnly?: boolean): Promise<PushToken[]>;
  deliveredTokenIds(outboxId: string): Promise<Set<string>>;
  deactivateTokens(tokenIds: string[]): Promise<void>;
  finish(input: FinishPushJobInput): Promise<void>;
  /** Null when it could not be read: the notice goes out with the stored text. */
  notice?(job: PushOutboxJob): Promise<PushNotice | null>;
};

export type PushMulticastSender = (input: {
  tokens: string[];
  title: string;
  body: string;
  data: unknown;
  notificationId: string | null;
  type?: string | null;
  locale?: string;
  imageUrl?: string | null;
}) => Promise<Array<{ success: boolean; messageId?: string; errorCode?: string }>>;

export class PushWorkerError extends Error {
  constructor(public readonly code: string) {
    super(code);
    this.name = "PushWorkerError";
  }
}

export function chunkPushItems<T>(items: T[], size = MAX_FCM_MULTICAST_TOKENS) {
  const safeSize = Math.min(MAX_FCM_MULTICAST_TOKENS, Math.max(1, Math.floor(size)));
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += safeSize) {
    chunks.push(items.slice(index, index + safeSize));
  }
  return chunks;
}

export function normalizePushDrainLimit(value: unknown) {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_PUSH_JOBS_PER_DRAIN;
  return Math.min(MAX_PUSH_JOBS_PER_DRAIN, Math.max(1, Math.floor(value)));
}

export function assertPushOutboxFinished(value: unknown): asserts value is true {
  if (value !== true) throw new PushWorkerError("push_outbox_lease_lost");
}

export function defaultRepository(): PushOutboxRepository {
  const db = createAdminClient();

  return {
    async claim(workerId, limit, leaseSeconds) {
      const { data, error } = await db.rpc("claim_notification_push_outbox", {
        p_worker_id: workerId,
        p_limit: limit,
        p_lease_seconds: leaseSeconds,
      });
      if (error) throw new PushWorkerError("push_outbox_claim_failed");
      return (data ?? []) as PushOutboxJob[];
    },

    async activeFcmTokens(userId, adminOnly = false) {
      if (adminOnly) {
        const { data: profile, error: roleError } = await db.from("profiles")
          .select("role,is_disabled").eq("id", userId).maybeSingle();
        if (roleError) throw new PushWorkerError("push_admin_role_read_failed");
        if (profile?.role !== "admin" || profile.is_disabled) return [];
      }
      const leer = (columnas: string) => db
        .from("user_push_tokens")
        .select(columnas)
        .eq("user_id", userId)
        .eq("transport", "fcm")
        .eq("is_active", true);
      let { data, error } = await leer("id,token,locale");
      // Before migration 807 there is no language per phone.
      if (error?.code === "42703") ({ data, error } = await leer("id,token"));
      if (error) throw new PushWorkerError("push_tokens_read_failed");
      return ((data ?? []) as unknown as PushToken[]).filter((row) => (
        typeof row.id === "string" && typeof row.token === "string" && row.token.length > 10
      ));
    },

    async deliveredTokenIds(outboxId) {
      const { data, error } = await db
        .from("notification_push_deliveries")
        .select("token_id")
        .eq("outbox_id", outboxId)
        .eq("status", "delivered");
      if (error) throw new PushWorkerError("push_deliveries_read_failed");
      return new Set((data ?? []).map((row) => String(row.token_id)));
    },

    async deactivateTokens(tokenIds) {
      if (tokenIds.length === 0) return;
      for (const ids of chunkPushItems([...new Set(tokenIds)])) {
        const { data, error } = await db
          .from("user_push_tokens")
          .update({ is_active: false })
          .eq("transport", "fcm")
          .in("id", ids)
          .select("user_id");
        if (error) throw new PushWorkerError("push_tokens_deactivate_failed");
        await olvidarTelefonosDe((data ?? []).map((row) => String(row.user_id)));
      }
    },

    async finish(input) {
      const { data, error } = await db.rpc("finish_notification_push_outbox", {
        p_outbox_id: input.outboxId,
        p_worker_id: input.workerId,
        p_outcome: input.outcome,
        p_deliveries: input.deliveries,
        p_error: input.errorCode ?? null,
        p_available_at: input.availableAt ?? null,
      });
      if (error) throw new PushWorkerError("push_outbox_finish_failed");
      assertPushOutboxFinished(data);
    },

    async notice(job) {
      if (!job.notification_id) return null;
      const { data } = await db.from("notifications").select("type,read").eq("id", job.notification_id).maybeSingle();
      if (!data) return null;
      const actor = (job.data as Record<string, unknown> | null)?.actor_profile_id;
      const { data: person } = typeof actor === "string"
        ? await db.from("profiles").select("avatar_url").eq("id", actor).maybeSingle()
        : { data: null };
      return { type: String(data.type), read: data.read === true, photo: (person?.avatar_url as string | null | undefined) ?? null };
    },
  };
}

export const defaultSender: PushMulticastSender = async ({
  tokens,
  title,
  body,
  data,
  notificationId,
  type,
  locale,
  imageUrl,
}) => {
  const result = await getFirebaseMessaging().sendEachForMulticast(buildFcmMulticastPayload({
    tokens,
    title,
    body,
    data,
    notificationId,
    type,
    locale,
    imageUrl,
  }));
  return result.responses.map((response) => ({
    success: response.success,
    messageId: response.messageId,
    errorCode: response.error?.code,
  }));
};

export async function processClaimedPushJob(
  job: PushOutboxJob,
  workerId: string,
  repository: PushOutboxRepository,
  sender: PushMulticastSender,
) {
  try {
    const [tokens, alreadyDelivered] = await Promise.all([
      repository.activeFcmTokens(job.user_id, !!job.data && typeof job.data === "object" && (job.data as Record<string, unknown>).admin_attention === true),
      repository.deliveredTokenIds(job.id),
    ]);
    const remainingTokens = tokens.filter((row) => !alreadyDelivered.has(row.id));

    if (remainingTokens.length === 0) {
      const outcome = alreadyDelivered.size > 0 ? "delivered" : "suppressed";
      await repository.finish({ outboxId: job.id, workerId, outcome, deliveries: [] });
      return outcome;
    }

    const notice = await repository.notice?.(job).catch(() => null) ?? null;
    if (notice?.read && CHAT_TYPES.has(notice.type)) {
      await repository.finish({ outboxId: job.id, workerId, outcome: "suppressed", deliveries: [] });
      return "suppressed" as const;
    }
    // The same title and text its entry shows in Notificaciones, in the language of each phone.
    const copyIn = (locale: "es" | "en") => {
      if (!notice) return { title: job.title, message: job.body };
      return localizedNotificationCopy({ type: notice.type, title: job.title, message: job.body, data: job.data as Record<string, unknown> | null }, locale);
    };
    const byLanguage = (["es", "en"] as const).flatMap((locale) => (
      chunkPushItems(remainingTokens.filter((row) => (row.locale === "en") === (locale === "en"))).map((tokenChunk) => ({ locale, tokenChunk }))
    ));

    const deliveries: PushDelivery[] = [];
    const invalidTokenIds: string[] = [];
    let successful = alreadyDelivered.size;
    let retryable = 0;

    for (const { locale, tokenChunk } of byLanguage) {
      const copy = copyIn(locale);
      let responses: Awaited<ReturnType<PushMulticastSender>>;
      try {
        responses = await sender({
          tokens: tokenChunk.map((row) => row.token),
          title: copy.title,
          body: copy.message,
          data: job.data,
          notificationId: job.notification_id,
          type: notice?.type ?? null,
          locale,
          imageUrl: notice?.photo ?? null,
        });
      } catch {
        responses = tokenChunk.map(() => ({
          success: false,
          errorCode: "messaging/unknown-error",
        }));
      }

      for (let index = 0; index < tokenChunk.length; index += 1) {
        const token = tokenChunk[index];
        const response = responses[index] ?? { success: false, errorCode: "messaging/unknown-error" };
        if (response.success) {
          successful += 1;
          deliveries.push({
            token_id: token.id,
            status: "delivered",
            provider_message_id: response.messageId ?? null,
            error_code: null,
            error_detail: null,
          });
          continue;
        }

        const failure = classifyFirebaseFailure(response.errorCode);
        if (failure.invalidToken) invalidTokenIds.push(token.id);
        if (failure.retryable) retryable += 1;
        deliveries.push({
          token_id: token.id,
          status: failure.invalidToken ? "invalid" : "failed",
          provider_message_id: null,
          error_code: failure.code,
          // Never persist provider messages: they can echo registration tokens.
          error_detail: null,
        });
      }
    }

    await repository.deactivateTokens(invalidTokenIds);

    if (retryable > 0 && job.attempts < job.max_attempts) {
      await repository.finish({
        outboxId: job.id,
        workerId,
        outcome: "retry",
        deliveries,
        errorCode: "retryable_provider_failure",
        availableAt: pushRetryAt(job.attempts),
      });
      return "retried" as const;
    }

    const outcome = successful > 0 ? "delivered" : "failed";
    await repository.finish({
      outboxId: job.id,
      workerId,
      outcome,
      deliveries,
      errorCode: outcome === "failed"
        ? (retryable > 0 ? "retry_attempts_exhausted" : "permanent_provider_failure")
        : undefined,
    });
    return outcome;
  } catch (error) {
    if (error instanceof PushWorkerError && error.code === "push_outbox_lease_lost") {
      throw error;
    }
    const exhausted = job.attempts >= job.max_attempts;
    await repository.finish({
      outboxId: job.id,
      workerId,
      outcome: exhausted ? "failed" : "retry",
      deliveries: [],
      errorCode: error instanceof PushWorkerError ? error.code : "push_delivery_internal_error",
      availableAt: exhausted ? undefined : pushRetryAt(job.attempts),
    });
    return exhausted ? "failed" as const : "retried" as const;
  }
}

export async function drainPushOutbox(options: {
  limit?: unknown;
  repository?: PushOutboxRepository;
  sender?: PushMulticastSender;
} = {}) {
  const summary = {
    disabled: false,
    claimed: 0,
    delivered: 0,
    suppressed: 0,
    retried: 0,
    failed: 0,
  };
  if (!isPushDeliveryEnabled()) return { ...summary, disabled: true };
  // The queue in Durable Objects (docs/infra/push-do.md), off unless 1. Without its binding this Worker goes on as always.
  if (process.env.PUSH_COLA_DO === "1" && !options.repository) {
    const entregado = await (await import("./cola")).entregarALosObjetos(normalizePushDrainLimit(options.limit));
    if (entregado) return { ...summary, ...entregado };
  }

  const workerId = `push-${randomUUID()}`;
  const repository = options.repository ?? defaultRepository();
  const sender = options.sender ?? defaultSender;
  const requestedJobs = normalizePushDrainLimit(options.limit);
  const drainStartedAt = Date.now();

  // Claim immediately before processing. Pre-claiming the whole drain batch
  // lets later jobs lose their lease while earlier Firebase calls are still
  // running, which can produce duplicate sends from a second worker.
  while (
    summary.claimed < requestedJobs
    && Date.now() - drainStartedAt < PUSH_DRAIN_BUDGET_MS
  ) {
    const [job] = await repository.claim(workerId, 1, PUSH_LEASE_SECONDS);
    if (!job) break;
    summary.claimed += 1;
    const outcome = await processClaimedPushJob(job, workerId, repository, sender);
    summary[outcome] += 1;
  }

  return summary;
}
