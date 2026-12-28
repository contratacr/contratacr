import { withPromiseTimeout } from "@/lib/promise-timeout";

// Of which business is what a person has in several of them, from the index in D1 (cloudflare/d1/datos/migrations/0074_pro_index.sql, written by deliver.ts). It only says
// where to ask: a business that is named here still decides whether that person may, and what it says is what counts.

type Statement = { bind(...values: unknown[]): Statement; all<T>(): Promise<{ results: T[] }> };
export type Tables = { prepare(sql: string): Statement };
/** `none`: there is no index here (nobody made its tables yet), and the site works without it. `lost`: there is one, and it did not answer: it is not known. */
export type Known<T> = { rows: T[] } | "none" | "lost";
const WAIT_MS = 2_500;
export const datos = () => ((globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] as { env?: { DATOS_D1?: Tables } } | undefined)?.env?.DATOS_D1;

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
export const businessesOf = (person: string) => known<{ owner: string }>("select owner from pro_index where person = ?1 and kind = 'member' and live = 1 order by place limit ?2", person, MOST_BUSINESSES);
/** Also of a code that was used or taken back: the business says what happened to it, and the same change twice gives the same answer. */
export const businessOfCode = (hash: string) => known<{ owner: string }>("select owner from pro_index where kind = 'invite' and key = ?1 order by live desc, life desc limit 1", hash);
