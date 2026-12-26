import { generateKeyPairSync, verify } from "node:crypto";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { createFirebasePushCredential } from "../../src/lib/push/firebase-credential";
import { expect, test } from "playwright/test";
import { buildFcmMulticastPayload, compactPushText, notificationPushUrl } from "../../src/lib/push/payload";
import {
  classifyFirebaseFailure,
  isPushDeliveryEnabled,
  pushRetryDelayMs,
} from "../../src/lib/push/retry";
import {
  isAuthorizedPushWorkerRequest,
  timingSafeSecretEqual,
} from "../../src/lib/push/worker-auth";
import {
  isMissingPushRpc,
  isMissingPushTransportColumn,
} from "../../src/lib/push/migration-compat";
import { waitForAccountSignOutWork } from "../../src/lib/auth/sign-out";
import { runScheduledPushDrain } from "../../src/lib/push/scheduled";
import {
  assertPushOutboxFinished,
  chunkPushItems,
  drainPushOutbox,
  processClaimedPushJob,
  type PushMulticastSender,
  type PushOutboxJob,
  type PushOutboxRepository,
} from "../../src/lib/push/worker";

test.describe("@contract push outbox safety contracts", () => {
  test("deployed Worker entry handles a scheduled event in workerd", async () => {
    const { stdout } = await promisify(execFile)(process.execPath, ["scripts/verify-push-schedule-worker.mjs"], { cwd: process.cwd(), timeout: 25_000 });
    expect(stdout).toContain("PASS: actual workerd scheduled event");
  });

  test("Cloudflare schedule drains locally with authentication and reports delivery failures", async () => {
    const env = { NEXT_PUBLIC_APP_URL: "https://contratacr.com/", CRON_SECRET: "schedule-test-secret", PUSH_DELIVERY_ENABLED: "true" };
    const context = {};
    let calls = 0;
    const fetchHandler = async (request: Request, bindings: typeof env, ctx: object) => {
      calls++;
      expect(bindings).toBe(env);
      expect(ctx).toBe(context);
      expect(request.url).toBe("https://contratacr.com/api/internal/push/drain");
      expect(request.method).toBe("POST");
      expect(request.headers.get("authorization")).toBe("Bearer schedule-test-secret");
      expect(await request.json()).toEqual({ limit: 100 });
      return Response.json({ ok: true, disabled: false, claimed: 1, delivered: 1, failed: 0, retried: 0 });
    };
    await runScheduledPushDrain(fetchHandler, env, context);
    expect(calls).toBe(1);
    for (const result of [{ ok: false }, { ok: true, disabled: true }, { ok: true, failed: 1 }, { ok: true, retried: 1 }]) {
      await expect(runScheduledPushDrain(async () => Response.json(result), env, context)).rejects.toThrow("push_schedule_delivery_incomplete");
    }
    await expect(runScheduledPushDrain(async () => new Response("private provider error", { status: 503 }), env, context)).rejects.toThrow("push_schedule_drain_failed");
    await expect(runScheduledPushDrain(fetchHandler, { ...env, CRON_SECRET: "" }, context)).rejects.toThrow("push_schedule_not_configured");
  });

  test("Cloudflare schedule respects environment isolation and delivery disable switch", async () => {
    let calls = 0;
    const handler = async () => { calls++; return Response.json({ ok: true }); };
    for (const NEXT_PUBLIC_APP_URL of [undefined, "https://test.contratacr.com", "https://preview.workers.dev", "https://contratacr.com.evil.invalid", "http://contratacr.com"]) {
      await runScheduledPushDrain(handler, { NEXT_PUBLIC_APP_URL, CRON_SECRET: "test", PUSH_DELIVERY_ENABLED: "true" }, {});
    }
    for (const PUSH_DELIVERY_ENABLED of [undefined, "false", "0", ""]) {
      await runScheduledPushDrain(handler, { NEXT_PUBLIC_APP_URL: "https://contratacr.com", CRON_SECRET: "test", PUSH_DELIVERY_ENABLED }, {});
    }
    expect(calls).toBe(0);
    await runScheduledPushDrain(async request => {
      expect(request.headers.get("authorization")).toBe("Bearer worker-secret");
      calls++;
      return Response.json({ ok: true });
    }, { NEXT_PUBLIC_APP_URL: "https://contratacr.com", CRON_SECRET: "cron-secret", PUSH_WORKER_SECRET: "worker-secret", PUSH_DELIVERY_ENABLED: "true" }, {});
    expect(calls).toBe(1);
  });

  test("Firebase OAuth uses native fetch, a signed messaging-only assertion and cached tokens", async () => {
    const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    let calls = 0;
    const credential = createFirebasePushCredential(
      "push-contract@example.invalid",
      privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      async (input, init) => {
        calls += 1;
        expect(String(input)).toBe("https://oauth2.googleapis.com/token");
        expect(init?.method).toBe("POST");
        const form = new URLSearchParams(String(init?.body));
        expect(form.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
        const assertion = form.get("assertion")!;
        const [header, claims, signature] = assertion.split(".");
        expect(JSON.parse(Buffer.from(header, "base64url").toString()).alg).toBe("RS256");
        const payload = JSON.parse(Buffer.from(claims, "base64url").toString());
        expect(payload.iss).toBe("push-contract@example.invalid");
        expect(payload.scope).toBe("https://www.googleapis.com/auth/firebase.messaging");
        expect(payload.aud).toBe("https://oauth2.googleapis.com/token");
        expect(payload.exp - payload.iat).toBe(3600);
        expect(verify("RSA-SHA256", Buffer.from(`${header}.${claims}`), publicKey,
          Buffer.from(signature, "base64url"))).toBe(true);
        return Response.json({ access_token: "contract-access-token", expires_in: 3600, token_type: "Bearer" });
      },
    );
    expect(await credential.getAccessToken()).toMatchObject({ access_token: "contract-access-token" });
    expect(await credential.getAccessToken()).toMatchObject({ access_token: "contract-access-token" });
    expect(calls).toBe(1);
  });

  test("Firebase OAuth rejects an unusable token response", async () => {
    const { privateKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
    const credential = createFirebasePushCredential(
      "push-contract@example.invalid",
      privateKey.export({ type: "pkcs8", format: "pem" }).toString(),
      async () => Response.json({ expires_in: 0 }),
    );
    await expect(credential.getAccessToken()).rejects.toThrow();
  });

  test("FCM payload keeps private metadata server-side and compacts visible copy", () => {
    const payload = buildFcmMulticastPayload({
      tokens: ["fcm-token-placeholder"],
      title: `  ${"T".repeat(90)}  `,
      body: `Message\n${"body ".repeat(40)}`,
      data: {
        link: "/dashboard/profesional?tab=notifications",
        project_id: "project-contract",
        private_note: "must-not-leave-the-server",
      },
      notificationId: "notification-contract",
    });

    expect(payload.notification?.title).toHaveLength(72);
    expect(payload.notification?.body?.length).toBeLessThanOrEqual(112);
    expect(payload.data).toEqual({
      url: "/notificaciones",
      notificationId: "notification-contract",
    });
    expect(payload.android?.collapseKey).toBe("notification-contract");
    expect(payload.android?.notification?.tag).toBe("notification-contract");
    expect(JSON.stringify(payload)).not.toContain("must-not-leave-the-server");
    expect(compactPushText(" one   two ", 20)).toBe("one two");
  });

  test("push destinations stay app-relative", () => {
    expect(notificationPushUrl({ link: "https://attacker.invalid/path" })).toBe("/notificaciones");
    expect(notificationPushUrl({ link: "//attacker.invalid/path" })).toBe("/notificaciones");
    expect(notificationPushUrl({ link: "/dashboard/profesional?tab=sent_projects", project_id: "project-contract" })).toBe("/dashboard/profesional?tab=sent_projects&project=project-contract");
    expect(notificationPushUrl(null)).toBe("/notificaciones");
  });

  test("provider failures distinguish dead tokens from retryable outages", () => {
    expect(classifyFirebaseFailure("messaging/registration-token-not-registered")).toEqual({
      code: "messaging/registration-token-not-registered",
      invalidToken: true,
      retryable: false,
    });
    expect(classifyFirebaseFailure("messaging/invalid-payload").retryable).toBe(false);
    expect(classifyFirebaseFailure("messaging/mismatched-credential")).toEqual({
      code: "messaging/mismatched-credential",
      invalidToken: false,
      retryable: true,
    });
    expect(classifyFirebaseFailure("messaging/server-unavailable").retryable).toBe(true);
    expect(classifyFirebaseFailure(undefined).retryable).toBe(true);

    expect(pushRetryDelayMs(1, 0)).toBe(22_500);
    expect(pushRetryDelayMs(2, 0.5)).toBe(60_000);
    expect(pushRetryDelayMs(99, 1)).toBeLessThanOrEqual(7.5 * 60 * 60 * 1_000);
  });

  test("worker secret accepts either protected header using constant-size comparison", () => {
    expect(timingSafeSecretEqual("correct horse", "correct horse")).toBe(true);
    expect(timingSafeSecretEqual("wrong", "correct horse")).toBe(false);
    expect(timingSafeSecretEqual(null, "correct horse")).toBe(false);

    const bearer = new Request("https://contratacr.com/api/internal/push/drain", {
      headers: { authorization: "Bearer correct horse" },
    });
    const dedicatedHeader = new Request("https://contratacr.com/api/internal/push/drain", {
      headers: { "x-push-worker-secret": "correct horse" },
    });
    expect(isAuthorizedPushWorkerRequest(bearer, "correct horse")).toBe(true);
    expect(isAuthorizedPushWorkerRequest(dedicatedHeader, "correct horse")).toBe(true);
    expect(isAuthorizedPushWorkerRequest(bearer, ["manual secret", "correct horse"])).toBe(true);
    expect(isAuthorizedPushWorkerRequest(bearer, ["manual secret", undefined])).toBe(false);
  });

  test("delivery kill switch is fail-closed and needs an explicit enable", () => {
    expect(isPushDeliveryEnabled(undefined)).toBe(false);
    expect(isPushDeliveryEnabled("true")).toBe(true);
    expect(isPushDeliveryEnabled("false")).toBe(false);
    expect(isPushDeliveryEnabled("OFF")).toBe(false);
    expect(isPushDeliveryEnabled("0")).toBe(false);
  });

  test("migration compatibility only accepts the exact missing RPC or column", () => {
    expect(isMissingPushRpc({
      code: "PGRST202",
      message: "Could not find the function public.register_user_push_token in the schema cache",
    }, "register_user_push_token")).toBe(true);
    expect(isMissingPushRpc({
      code: "42883",
      message: "function public.internal_helper does not exist",
    }, "register_user_push_token")).toBe(false);
    expect(isMissingPushRpc({
      code: "42501",
      message: "permission denied for register_user_push_token",
    }, "register_user_push_token")).toBe(false);
    expect(isMissingPushTransportColumn({
      code: "PGRST204",
      message: "Could not find the 'transport' column of user_push_tokens in the schema cache",
    })).toBe(true);
    expect(isMissingPushTransportColumn({
      code: "PGRST204",
      message: "Could not find the 'other_column' column",
    })).toBe(false);
    expect(isMissingPushTransportColumn({
      code: "42501",
      message: "permission denied for column transport",
    })).toBe(false);
  });

  test("account sign-out waits for registered cleanup work and has a hard timeout", async () => {
    let releaseCleanup: (() => void) | undefined;
    let completed = false;
    const cleanup = new Promise<void>((resolve) => {
      releaseCleanup = resolve;
    });
    const waiting = waitForAccountSignOutWork((detail) => {
      detail.waitUntil(cleanup.then(() => { completed = true; }));
    }, 100);
    await Promise.resolve();
    expect(completed).toBe(false);
    releaseCleanup?.();
    await waiting;
    expect(completed).toBe(true);

    const startedAt = Date.now();
    await waitForAccountSignOutWork((detail) => {
      detail.waitUntil(new Promise(() => undefined));
    }, 20);
    expect(Date.now() - startedAt).toBeGreaterThanOrEqual(15);
    expect(Date.now() - startedAt).toBeLessThan(250);
  });

  test("multicast chunks never exceed Firebase's 500-token limit", () => {
    const chunks = chunkPushItems(Array.from({ length: 1_201 }, (_, index) => index), 5_000);
    expect(chunks.map((chunk) => chunk.length)).toEqual([500, 500, 201]);
    expect(chunkPushItems([1, 2], 0)).toEqual([[1], [2]]);
  });

  test("a lost outbox lease is never reported as a successful finish", () => {
    expect(() => assertPushOutboxFinished(true)).not.toThrow();
    expect(() => assertPushOutboxFinished(false)).toThrowError("push_outbox_lease_lost");
    expect(() => assertPushOutboxFinished(null)).toThrowError("push_outbox_lease_lost");
  });

  test("drain claims one job immediately before each sequential delivery", async () => {
    const previousEnabled = process.env.PUSH_DELIVERY_ENABLED;
    process.env.PUSH_DELIVERY_ENABLED = "true";
    const queuedJobs: PushOutboxJob[] = ["a", "b"].map((suffix) => ({
      id: `outbox-${suffix}`,
      notification_id: `notification-${suffix}`,
      user_id: `user-${suffix}`,
      title: "Title",
      body: "Body",
      data: {},
      attempts: 1,
      max_attempts: 4,
    }));
    const claimLimits: number[] = [];
    const repository: PushOutboxRepository = {
      claim: async (_workerId, limit) => {
        claimLimits.push(limit);
        const job = queuedJobs.shift();
        return job ? [job] : [];
      },
      activeFcmTokens: async () => [],
      deliveredTokenIds: async () => new Set(),
      deactivateTokens: async () => undefined,
      finish: async () => undefined,
    };

    try {
      const result = await drainPushOutbox({ limit: 2, repository, sender: async () => [] });
      expect(result).toMatchObject({ claimed: 2, suppressed: 2 });
      expect(claimLimits).toEqual([1, 1]);
    } finally {
      if (previousEnabled === undefined) delete process.env.PUSH_DELIVERY_ENABLED;
      else process.env.PUSH_DELIVERY_ENABLED = previousEnabled;
    }
  });

  test("partial retries skip tokens already delivered on the next lease", async () => {
    const job: PushOutboxJob = {
      id: "outbox-contract",
      notification_id: "notification-contract",
      user_id: "user-contract",
      title: "Title",
      body: "Body",
      data: {},
      attempts: 1,
      max_attempts: 4,
    };
    const tokens = [
      { id: "token-a", token: "fcm-token-a-placeholder" },
      { id: "token-b", token: "fcm-token-b-placeholder" },
    ];
    const delivered = new Set<string>();
    const finishes: Parameters<PushOutboxRepository["finish"]>[0][] = [];
    const repository: PushOutboxRepository = {
      claim: async () => [job],
      activeFcmTokens: async () => tokens,
      deliveredTokenIds: async () => new Set(delivered),
      deactivateTokens: async () => undefined,
      finish: async (input) => {
        finishes.push(input);
        for (const row of input.deliveries) {
          if (row.status === "delivered") delivered.add(row.token_id);
        }
      },
    };
    const sentTokenBatches: string[][] = [];
    let invocation = 0;
    const sender: PushMulticastSender = async ({ tokens: sentTokens }) => {
      sentTokenBatches.push(sentTokens);
      invocation += 1;
      return invocation === 1
        ? [
            { success: true, messageId: "provider-message" },
            { success: false, errorCode: "messaging/server-unavailable" },
          ]
        : [{ success: true, messageId: "provider-retry-message" }];
    };

    expect(await processClaimedPushJob(job, "worker-contract", repository, sender)).toBe("retried");
    expect(finishes[0]).toMatchObject({ outcome: "retry", errorCode: "retryable_provider_failure" });
    expect(await processClaimedPushJob({ ...job, attempts: 2 }, "worker-contract", repository, sender)).toBe("delivered");
    expect(sentTokenBatches).toEqual([
      ["fcm-token-a-placeholder", "fcm-token-b-placeholder"],
      ["fcm-token-b-placeholder"],
    ]);
  });

  test("internal drain route never accepts a guest request", async ({ request }) => {
    for (const data of [{ limit: 1 }, { checkOnly: true }]) {
      const response = await request.post("/api/internal/push/drain", { data });
      expect([401, 503]).toContain(response.status());
      expect(await response.json()).toMatchObject({ ok: false });
    }
  });
});
