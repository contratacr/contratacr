import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { reachFromCopy } from "@/lib/direct-chat/reach-copy";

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

/** No session means no private query and an immediately usable anonymous CTA. */
export async function initialContactAvailability(viewerId: string | undefined, recipients: Recipient[]) {
  const values = viewerId ? await contactAvailability(viewerId, recipients).catch(() => ({})) : {};
  return { viewerId: viewerId ?? "", values, resolvedAt: Date.now() };
}
