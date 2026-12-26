/**
 * ONE LIST PER CATEGORY (owner 2026-12-22): the places of a section and the businesses that have their profile in ContrataCR
 * (section-accounts.ts) together, with one numbering and no titled blocks. Order of «Mejor calificados»:
 *   1. the ones with reviews, best first;
 *   2. the ones whose owner is in ContrataCR (accounts and claimed places);
 *   3. the rest.
 * The places keep the order the database gave them; the accounts are only slotted in between. With any other order
 * (distance, price) the database already answered exactly what was asked, so the accounts close the first page. Pure, no I/O.
 */
import { isLowered } from "@/lib/contact/no-response";

type PlaceLike = { rating: { average: number | null; count: number }; verificationLevel: string };
type AccountLike = { ratingAvg?: number | null; reviewCount?: number | null };
export type ListEntry<P, A> = { kind: "place"; place: P } | { kind: "account"; account: A };

const OWNED = new Set(["claimed", "verified", "license_verified"]);
/** Average pulled toward 4 while there are few reviews: one 5.0 does not beat twenty 4.8. */
const score = (average: number, count: number) => (average * count + 4 * 5) / (count + 5);

export function sectionList<P extends PlaceLike, A extends AccountLike>(places: readonly P[], allAccounts: readonly A[], byRating = true): ListEntry<P, A>[] {
  // Several clients said they did not reply: at the end of the list, whatever the rating (lib/contact/no-response.ts).
  const last = allAccounts.filter(isLowered);
  if (last.length) return [...sectionList(places, allAccounts.filter((a) => !isLowered(a)), byRating), ...last.map((account): ListEntry<P, A> => ({ kind: "account", account }))];
  const accounts = allAccounts;
  const list: ListEntry<P, A>[] = places.map((place) => ({ kind: "place", place }));
  const close = (rows: readonly A[]) => rows.map((account): ListEntry<P, A> => ({ kind: "account", account }));
  if (!byRating) return [...list, ...close(accounts)];
  const reviews = (a: A) => a.reviewCount ?? 0;
  const scoreOf = (e: ListEntry<P, A>) => (e.kind === "place" ? (e.place.rating.count > 0 ? score(e.place.rating.average ?? 0, e.place.rating.count) : 0) : score(e.account.ratingAvg ?? 0, reviews(e.account)));
  for (const account of accounts.filter((a) => reviews(a) > 0)) {
    const mine = score(account.ratingAvg ?? 0, reviews(account)), at = list.findIndex((e) => scoreOf(e) < mine);
    list.splice(at < 0 ? list.length : at, 0, { kind: "account", account });
  }
  const at = list.findIndex((e) => e.kind === "place" && !e.place.rating.count && !OWNED.has(e.place.verificationLevel));
  list.splice(at < 0 ? list.length : at, 0, ...close(accounts.filter((a) => !reviews(a))));
  return list;
}

/** The accounts whose MAIN trade is this category before the ones that only add it to another one (a gardener who also washes
 * cars, in Lavacar; owner 2026-12-22). The order inside each half does not change. */
export function mainTradeFirst<A>(accounts: readonly A[], isMain: (a: A) => boolean): A[] {
  return [...accounts.filter(isMain), ...accounts.filter((a) => !isMain(a))];
}
