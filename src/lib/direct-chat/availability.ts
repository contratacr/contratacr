import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { reachFromCopy } from "@/lib/direct-chat/reach-copy";
import { reglaEncendida } from "@/lib/publications/reglas-server";

export const FRESH_PUSH_DAYS = 30;
type Recipient = { id: string; profileId?: string | null };

/** The same answer from the copy in D1, by the number of the professional alone. Null: ask with `contactAvailability`. */
export const copiedAvailability = (viewerId: string, professionalIds: string[]) => reachFromCopy(viewerId, professionalIds, FRESH_PUSH_DAYS);

/** Private, viewer-scoped channel decision. A blocked chat must never expose WhatsApp. `live`: it decides where something is sent, never from the copy. */
export async function contactAvailability(viewerId: string, recipients: Recipient[], live = false): Promise<Record<string, boolean>> {
  if (!recipients.length) return {};
  const copied = live ? null : await copiedAvailability(viewerId, recipients.map(row => row.id));
  if (copied) return copied;
  const db = createAdminClient();
  const ids = recipients.map(row => row.id);
  const profiles = [...new Set(recipients.flatMap(row => row.profileId ? [row.profileId] : []))];
  const signal = AbortSignal.timeout(1500);
  const [push, blocked] = await Promise.all([
    profiles.length ? db.from("user_push_tokens").select("user_id").in("user_id", profiles)
      .eq("is_active", true).gte("last_seen_at", new Date(Date.now() - FRESH_PUSH_DAYS * 86_400_000).toISOString()).abortSignal(signal)
      : Promise.resolve({ data: [], error: null }),
    db.from("direct_conversations").select("professional_id").eq("client_id", viewerId)
      .eq("status", "blocked").in("professional_id", ids).abortSignal(signal),
  ]);
  if (push.error || blocked.error) throw new Error("contact-availability-unavailable");
  const reachable = new Set((push.data ?? []).map(row => row.user_id));
  const blockedIds = new Set((blocked.data ?? []).map(row => row.professional_id));
  return Object.fromEntries(recipients.map(row => [row.id, blockedIds.has(row.id) || !!row.profileId && reachable.has(row.profileId)]));
}

/**
 * Where a "Solicitar cotización" goes (owner 2026-12-24): Mensajes when the professional really uses the app —opened in the
 * last 30 days, with a push token that has not been reported as unregistered (the sender turns `is_active` off)— or when
 * they have no WhatsApp to write to; WhatsApp otherwise. Only this yes or no leaves the server, never a date.
 */
export async function requestArrivesInMessages(viewerId: string, professionalId: string): Promise<boolean> {
  const { data, error } = await createAdminClient().from("professionals").select("id, profile_id, whatsapp").eq("id", professionalId).maybeSingle();
  if (error || !data) return true;
  if (String(data.whatsapp ?? "").replace(/\D/g, "").length < 8) return true;
  return (await contactAvailability(viewerId, [{ id: data.id, profileId: data.profile_id }], true))[data.id] === true;
}

/**
 * Whether this person, looking at a request, a job or a promotion, only uses the web. Then the first button is WhatsApp whatever
 * the other person has: the answer would reach them where they do not look (rule `channel`, docs/infra/reglas-de-publicaciones.md).
 * With the rule off, false: the channel depends on whoever receives, as everywhere else.
 */
export async function writesFromTheWeb(viewerId: string): Promise<boolean> {
  if (!(await reglaEncendida("channel"))) return false;
  const { data, error } = await createAdminClient().from("user_push_tokens").select("user_id").eq("user_id", viewerId).eq("is_active", true)
    .gte("last_seen_at", new Date(Date.now() - FRESH_PUSH_DAYS * 86_400_000).toISOString()).limit(1).abortSignal(AbortSignal.timeout(1500));
  if (error) throw new Error("contact-availability-unavailable");
  return !data?.length;
}

/** For whoever only uses the web: Mensajes only where the chat is blocked, which is where it is explained and undone. */
export async function onlyBlocked(viewerId: string, professionalIds: string[]): Promise<Record<string, boolean>> {
  if (!professionalIds.length) return {};
  const { data, error } = await createAdminClient().from("direct_conversations").select("professional_id").eq("client_id", viewerId)
    .eq("status", "blocked").in("professional_id", professionalIds).abortSignal(AbortSignal.timeout(1500));
  if (error) throw new Error("contact-availability-unavailable");
  const blocked = new Set((data ?? []).map(row => row.professional_id));
  return Object.fromEntries(professionalIds.map(id => [id, blocked.has(id)]));
}

/** `contactAvailability` for a request, a job or a promotion: Mensajes only when the two of them use the app. */
export const publicationAvailability = async (viewerId: string, recipients: Recipient[]): Promise<Record<string, boolean>> =>
  recipients.length && await writesFromTheWeb(viewerId) ? onlyBlocked(viewerId, recipients.map(row => row.id)) : contactAvailability(viewerId, recipients);

/** No session means no private query and an immediately usable anonymous CTA. */
export async function initialContactAvailability(viewerId: string | undefined, recipients: Recipient[], publication = false) {
  const values = viewerId ? await (publication ? publicationAvailability : contactAvailability)(viewerId, recipients).catch(() => ({})) : {};
  return { viewerId: viewerId ?? "", values, resolvedAt: Date.now() };
}
