import type { CoreResult } from "./client";
import { given, no, orNull, told, yes, type Json, type Result, type Work } from "./database-tools";
import { dayInCostaRica } from "./store";
import { askedSince, businessesWith, businessOf, businessOfQuote, listOf, placeOf, type Kind } from "./where-today";

// What a person asked of other businesses or was given by them (docs/infra/negocio-en-objetos.md, section 9): the index says which business has each thing, and that business
// answers, about whoever is signed in and nobody else. `work.owner` is the account of the request; whoever works in the business of another is not that account, and gets nothing of it.

const PAGE = 20, NOT_KNOWN = "It is not known of which business it is";
const notTheirs = (r: CoreResult): boolean => !r.ok && (r.code === "P0002" || r.code === "42501");
/** `none`: how the function of the database says that it is not of whoever asks, or that it is not there; which of the two is never said. */
export const HIDDEN = "P0002", CLOSED = "42501";
/** The business of the request is asked first, if it may be the one (`ours`); when it is not, the one that the index says. That nobody has it is only said when the index answered. */
export async function reach(work: Work, kind: Kind, key: string, none: string, ours: CoreResult | null, theirs: (owner: string) => Promise<CoreResult>, tell: (r: CoreResult) => Result = (r) => told(r)): Promise<Result> {
  const nobody = { ok: false, code: none, message: "Unavailable" } as CoreResult;
  if (ours && !notTheirs(ours)) return tell(ours);
  const found = await businessOf(kind, key, work.owner); if (typeof found === "string") return no(NOT_KNOWN);
  if (!found.rows.length) return tell(nobody);
  const r = await theirs(found.rows[0].owner); return tell(notTheirs(r) ? nobody : r);
}
/** One page of what a person has in several businesses. With one of them without an answer there is no page: a list that is missing something does not say so. */
async function page(work: Work, kind: Kind, command: string, name: (item: Json) => string, asked: { before: number | null; status: string | null }): Promise<{ items: Json[]; last: { key: string; place: number } | null } | null> {
  const found = await listOf(kind, work.owner, { ...asked, limit: PAGE + 1 }); if (typeof found === "string") return null;
  const rows = found.rows.slice(0, PAGE), by = new Map<string, string[]>(); for (const { key, owner } of rows) by.set(owner, [...(by.get(owner) ?? []), key]);
  const answers = await Promise.all([...by].map(([owner, ids]) => work.ask(command, { ids }, { owner }))), all = new Map<string, Json>();
  // One that was closed after the index was read has nothing more to say; one that did not answer is another thing.
  for (const r of answers) { if (r.ok) for (const item of (r.value as { items: Json[] }).items) all.set(name(item), item); else if (!notTheirs(r)) return null; }
  return { items: rows.flatMap(({ key }) => { const item = all.get(key); return item ? [item] : []; }), last: found.rows.length > PAGE ? rows[PAGE - 1] : null };
}

export async function requestsOf(work: Work, after: number | null, status: string | null): Promise<Result> {
  const all = await page(work, "request", "bookings.some", (r) => r.id as string, { before: after, status }); if (!all) return no("One of the businesses did not answer");
  return yes({ items: all.items.filter((r) => status === null || r.status === status), nextCursor: all.last?.place ?? null });
}
export async function quotesOf(work: Work, after: string | null): Promise<Result> {
  let before: number | null = null;
  if (after !== null) { const at = await placeOf("quote", after, work.owner); if (typeof at === "string") return no(NOT_KNOWN); if (!at.rows.length) return { data: null, error: { code: "40001", message: "Cursor changed" } }; before = at.rows[0].place; }
  const all = await page(work, "quote", "received.some", (v) => v.publicationId as string, { before, status: null }); if (!all) return no("One of the businesses did not answer");
  return yes({ items: all.items, nextCursor: all.last?.key ?? null });
}
/** A hundred a day in all the businesses together. Each one counts its own by itself: without the index, that is what is left. */
export async function mayAsk(work: Work, id: string): Promise<Result | null> {
  const asked = await askedSince(work.owner, Date.parse(`${dayInCostaRica(Date.now())}T00:00:00-06:00`), id); if (typeof asked === "string") return null;
  const { n, same } = asked.rows[0]; return n >= 100 && !same ? { data: null, error: { code: "54000", message: "Request limit reached" } } : null;
}

const RECEIVED: Record<string, string> = { accept: "received.accept", decline: "received.decline", request_changes: "received.request_changes" };
/** What a person answers to a quote from their account; null for what is of the business. */
export function answerQuote(work: Work, input: Json): Promise<Result> | null {
  const { action, actionId, ...args } = input as Json & { action: string }; if (!Object.hasOwn(RECEIVED, action)) return null;
  return reach(work, "quote", args.publicationId as string, CLOSED, null, (owner) => work.ask(RECEIVED[action], args, { id: actionId as string, owner }));
}
/** What an answer said, by its key, for a screen that lost it: it is in the business of the quote, and the key does not say which. */
export async function answeredQuote({ ask, owner: person }: Work, key: string): Promise<{ input: Json; result: Json } | "lost" | null> {
  const found = await businessesWith("quote", person, 10); if (typeof found === "string") return found === "lost" ? "lost" : null;
  const all = await Promise.all(found.rows.map(({ owner }) => ask("receipts.read", { id: key }, { owner }))), r = all.find((x) => x.ok);
  if (!r?.ok) return all.some((x) => !notTheirs(x)) ? "lost" : null;
  const { command, args, result } = r.value as { command: string; args: Json; result: Json }, action = Object.keys(RECEIVED).find((a) => RECEIVED[a] === command);
  return action ? { input: { action, actionId: key, ...args }, result } : null;
}
export const quoteOwner = async (id: string): Promise<Result> => { const found = await businessOfQuote(id); return typeof found === "string" ? no(NOT_KNOWN) : yes(found.rows[0] ? { owner_id: found.rows[0].owner } : null); };
export const filesOf = (work: Work, request: string, after: unknown) => reach(work, "request", request, HIDDEN, null, (owner) => work.ask("bookings.files", given({ id: request, after }), { owner }), (r) => orNull(r));
