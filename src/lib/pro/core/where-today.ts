import { withPromiseTimeout } from "@/lib/promise-timeout";
import { coreAll } from "./switch";

// Of which business is what a person has in several of them, from the index in D1 (cloudflare/d1/datos/migrations/0074_pro_index.sql, written by deliver.ts). It only says
// where to ask: a business that is named here still decides whether that person may, and what it says is what counts.

type Statement = { bind(...values: unknown[]): Statement; all<T>(): Promise<{ results: T[] }> };
export type Tables = { prepare(sql: string): Statement };
/** `none`: there is no index here (nobody made its tables yet), and the site works without it. `lost`: there is one, and it did not answer: it is not known. */
export type Known<T> = { rows: T[] } | "none" | "lost";
const WAIT_MS = 2_500;
export const datos = () => ((globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] as { env?: { DATOS_D1?: Tables } } | undefined)?.env?.DATOS_D1;

/** A business that was only copied to its object, to be tried, or that came back, is asked in the database: what the index says of it is not looked at (place-today.ts). */
const there = () => (coreAll() ? "" : " and owner in (select owner from pro_place where place in ('object', 'to_base'))");

async function known<T>(sql: string, ...values: unknown[]): Promise<Known<T>> {
  const db = datos(); if (!db) return "none";
  try {
    return { rows: (await withPromiseTimeout(db.prepare(sql).bind(...values).all<T>(), WAIT_MS)).results };
  } catch (error) {
    return /no such table/i.test(String(error)) ? "none" : "lost";
  }
}
/** Nobody works in more than these. */
const MOST_BUSINESSES = 30;
export const businessesOf = (person: string) => known<{ owner: string }>(`select owner from pro_index where person = ?1 and kind = 'member' and live = 1${there()} order by place limit ?2`, person, MOST_BUSINESSES);
/** What somebody asked for or was given. */
export type Kind = "request" | "quote" | "given" | "crew";
export const businessOf = (kind: Kind, key: string, person: string) => known<{ owner: string }>(`select owner from pro_index where kind = ?1 and key = ?2 and person = ?3 and live = 1${there()} limit 1`, kind, key, person);
/** Whose a quote is, for the server itself: whoever asks this has already been answered by that business. */
export const businessOfQuote = (key: string) => known<{ owner: string }>(`select owner from pro_index where kind = 'quote' and key = ?1 and live = 1${there()} limit 1`, key);
/** The last ones first. `before`: the place of the last one of the page before. */
export const listOf = (kind: Kind, person: string, { before = null, status = null, limit }: { before?: number | null; status?: string | null; limit: number }) =>
  known<{ key: string; owner: string; place: number }>(`select key, owner, place from pro_index where person = ?1 and kind = ?2 and live = 1 and place < ?3 and (?4 is null or status = ?4)${there()} order by place desc limit ?5`, person, kind, before ?? Number.MAX_SAFE_INTEGER, status, limit);
export const placeOf = (kind: Kind, key: string, person: string) => known<{ place: number }>(`select place from pro_index where kind = ?1 and key = ?2 and person = ?3 and live = 1${there()} limit 1`, kind, key, person);
export const businessesWith = (kind: Kind, person: string, limit: number) => known<{ owner: string }>(`select owner, max(place) place from pro_index where person = ?1 and kind = ?2 and live = 1${there()} group by owner order by 2 desc limit ?3`, person, kind, limit);
/** How many a person asked for since an hour, in all the businesses together; `same`: whether this one is among them. */
export const askedSince = (person: string, since: number, key: string) => known<{ n: number; same: number }>(`select count(*) n, coalesce(sum(key = ?3), 0) same from pro_index where person = ?1 and kind = 'request' and live = 1 and place >= ?2${there()}`, person, since * 1000, key);
/** Also of a code that was used or taken back: the business says what happened to it, and the same change twice gives the same answer. */
export const businessOfCode = (hash: string) => known<{ owner: string }>(`select owner from pro_index where kind = 'invite' and key = ?1${there()} order by live desc, life desc limit 1`, hash);
/** All where a person has, or had, something: also the teams they left. For when their account is deleted. */
export const businessesThatKnow = (person: string) => known<{ owner: string }>("select distinct owner from pro_index where person = ?1", person);
export const forgetInIndex = async (person: string) => { const db = datos(); if (db) for (const sql of ["delete from pro_index where person = ?1", "delete from pro_tasks where key = ?1"]) await db.prepare(sql).bind(person).all().catch((error) => { if (!/no such table/i.test(String(error))) throw error; }); };
