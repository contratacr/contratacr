/**
 * What happens when clients say a professional did not reply («No me respondió», contact/follow-up). Pure rules, no I/O;
 * reading and writing live in no-response-server.ts.
 *
 * Counted: DIFFERENT people (an account, or the device when there is none) in the last 60 days. Not answering our question
 * never counts. One person counts once, their own hire or review cancels it, and nobody reports themselves. Nor do closed or
 * suspended accounts count, nor somebody who offers the same service. A device is easy to repeat (clearing cookies), so
 * devices alone never lower nor pause anybody.
 * Off unless NO_RESPONSE_RULES=1.
 */
export const noResponseRulesOn = () => process.env.NO_RESPONSE_RULES === "1";

export const NO_RESPONSE_WINDOW_MS = 60 * 86_400_000;
/** Two different clients, one of them with an account: lower in the results. Three with an account: the contact button rests. */
export const LOWERED_AT = 2;
export const PAUSED_AT = 3;

export type ResponseLevel = "none" | "reported" | "lowered" | "paused";
/** Different people, and how many of them have an account. */
export type Reporters = { people: number; accounts: number };
export const responseLevel = ({ people, accounts }: Reporters): ResponseLevel =>
  accounts >= PAUSED_AT ? "paused" : people >= LOWERED_AT && accounts > 0 ? "lowered" : people > 0 ? "reported" : "none";

export type FollowupFact = {
  id: string; client_id: string | null; anonymous_token_hash: string | null;
  status: string; follow_up_at: string | null; responded_at: string | null;
};
export type ReviewFact = { client_id: string | null; whatsapp_contact_id: string | null };

const time = (value: string | null | undefined) => (value ? Date.parse(value) : Number.NaN);

/** How many different people said this professional did not reply, after everything that cancels a report. */
export function countReporters(
  facts: {
    followups: readonly FollowupFact[]; reviews: readonly ReviewFact[]; ownerId: string | null; activeAt?: string | null;
    /** Accounts whose word does not count: closed, suspended, or offering the same service. */
    excluded?: ReadonlySet<string>;
  },
  now = Date.now(),
): Reporters {
  // The same person can appear as a device and, once signed in, as an account: a row with both joins them.
  const parent = new Map<string, string>();
  const root = (key: string): string => {
    let at = key;
    while (parent.has(at) && parent.get(at) !== at) at = parent.get(at)!;
    return at;
  };
  const keysOf = (row: FollowupFact) => [row.client_id && `c:${row.client_id}`, row.anonymous_token_hash && `d:${row.anonymous_token_hash}`].filter((k): k is string => !!k);
  for (const row of facts.followups) {
    const [first, second] = keysOf(row);
    if (first && second) parent.set(root(second), root(first));
  }

  const cancelled = new Set<string>();
  if (facts.ownerId) cancelled.add(root(`c:${facts.ownerId}`));
  for (const id of facts.excluded ?? []) cancelled.add(root(`c:${id}`));
  const personOf = new Map<string, string>(), withAccount = new Set<string>();
  for (const row of facts.followups) {
    const key = keysOf(row)[0];
    if (!key) continue;
    personOf.set(row.id, root(key));
    if (row.client_id) withAccount.add(root(key));
    // «hire_intent» with an answer: they said yes and left the review for later.
    if (row.status === "hired" || row.status === "reviewed" || (row.status === "hire_intent" && row.responded_at)) cancelled.add(root(key));
  }
  for (const review of facts.reviews) {
    if (review.client_id) cancelled.add(root(`c:${review.client_id}`));
    const person = review.whatsapp_contact_id ? personOf.get(review.whatsapp_contact_id) : undefined;
    if (person) cancelled.add(person);
  }

  const activeAt = time(facts.activeAt);
  const reporters = new Set<string>();
  for (const row of facts.followups) {
    const person = personOf.get(row.id), at = time(row.responded_at);
    if (row.status !== "no_response" || !person || cancelled.has(person) || !Number.isFinite(at)) continue;
    if (at < now - NO_RESPONSE_WINDOW_MS) continue;
    // The question is only shown days after the contact: an answer before that did not come from the screen.
    if (at < time(row.follow_up_at)) continue;
    // «Sigo activo» clears what was said before it.
    if (Number.isFinite(activeAt) && at <= activeAt) continue;
    reporters.add(person);
  }
  return { people: reporters.size, accounts: [...reporters].filter((person) => withAccount.has(person)).length };
}

// ── Order of the lists ──
// A mark next to the object, never a field of it: what goes to the browser must not say who was lowered.
const lowered = new WeakSet<object>();
export function markLowered<T extends object>(item: T): T { lowered.add(item); return item; }
export const isLowered = (item: object) => lowered.has(item);
/** The same order, with the lowered ones at the end. Nobody leaves the list. */
export function loweredLast<T extends object>(list: T[]): T[] {
  return list.some(isLowered) ? [...list.filter((x) => !isLowered(x)), ...list.filter(isLowered)] : list;
}

type Contactable = {
  whatsapp?: string | null; callPhone?: string | null; contactEmail?: string | null; allowPhoneCall?: boolean | null;
  hasWhatsapp?: boolean; hasCallPhone?: boolean; contactPaused?: boolean;
};
/** A profile whose contact rests: no number, no flag; only that it is not available for now. */
export function withoutContact<T extends Contactable>(profile: T): T {
  return { ...profile, whatsapp: "", callPhone: undefined, contactEmail: undefined, allowPhoneCall: false, hasWhatsapp: false, hasCallPhone: false, contactPaused: true };
}
/** A search result list with the rule applied; the same array when nobody in it is affected. */
export function applyStanding<T extends Contactable & { id: string }>(list: T[], standing: ReadonlyMap<string, ResponseLevel>): T[] {
  if (!standing.size || !list.some((p) => standing.has(p.id))) return list;
  return loweredLast(list.map((p) => {
    const level = standing.get(p.id);
    return level === "paused" ? markLowered(withoutContact(p)) : level === "lowered" ? markLowered({ ...p }) : p;
  }));
}

/** What a client reads when a stale page or an old link still asks for the contact. */
export const CONTACT_PAUSED_TEXT = { es: "No disponible por ahora", en: "Not available for now" } as const;
