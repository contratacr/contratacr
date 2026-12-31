import { withPromiseTimeout } from "@/lib/promise-timeout";
import { coreAll } from "./switch";
import { datos } from "./where-today";

// Where each business is, with the switch in `1` (docs/infra/negocio-en-objetos.md, section 5; cloudflare/d1/datos/migrations/0075_pro_place.sql). One question to D1 for an
// account and for the businesses of others where it has something, kept a few seconds. When it is not known nobody guesses: `null`, and whoever asked says "try again".

export type Home = "base" | "object" | "to_object" | "to_base";
/** `others`: the businesses of others where the account has, or had, something and that are not in the database, or are on their way. */
export type Account = { home: Home; others: ReadonlyMap<string, Home> };
/** For how long an answer is used. The transfer waits longer than this between saying that a business goes and reading it. */
export const KEPT_MS = 5_000;
/** A trip to the object that did not end: it never arrived, and its business is where it was. The transfer cannot arrive after ARRIVES_MS (place-change.ts). */
export const STALLED_MS = 5 * 60_000;
const WAIT_MS = 2_500, MOST = 2_000;

/** It is read there. */
export const livesThere = (home: Home) => home === "object" || home === "to_base";
/** Nobody writes in it, in either of the two. */
export const onItsWay = (home: Home) => home === "to_object" || home === "to_base";

type Kept = { accounts: Map<string, { at: number; value: Account }>; homes: Map<string, { at: number; value: Home }> };
const KEY = Symbol.for("contratacr.pro.place"), all = globalThis as unknown as Record<symbol, Kept | undefined>;
const kept = (): Kept => (all[KEY] ??= { accounts: new Map(), homes: new Map() });
const fresh = <T>(from: Map<string, { at: number; value: T }>, id: string): T | undefined => { const k = from.get(id), age = k ? Date.now() - k.at : -1; return k && age >= 0 && age < KEPT_MS ? k.value : undefined; };
const keep = <T>(from: Map<string, { at: number; value: T }>, id: string, at: number, value: T) => { if (from.size >= MOST) from.clear(); from.set(id, { at, value }); return value; };
/** What this instance remembers. The others forget by themselves in KEPT_MS. */
export const forgetPlaces = () => { delete all[KEY]; };

type Row = { owner: string; place: Exclude<Home, "base">; since: number };
const homeIn = (r: Row | undefined, now: number): Home => (!r || (r.place === "to_object" && now - r.since > STALLED_MS) ? "base" : r.place);
async function rows(sql: string, id: string): Promise<Row[] | null> {
  const db = datos(); if (!db) return null;
  try { return (await withPromiseTimeout(db.prepare(sql).bind(id).all<Row>(), WAIT_MS)).results; }
  catch (error) { console.error("[negocio] place", error instanceof Error ? error.message.slice(0, 120) : "failed"); return null; }
}

/** Where one business is. */
export async function homeOf(owner: string): Promise<Home | null> {
  if (coreAll()) return "object";
  const id = owner.toLowerCase(), { accounts, homes } = kept(), known = fresh(homes, id) ?? fresh(accounts, id)?.home; if (known) return known;
  const at = Date.now(), found = await rows("select owner, place, since from pro_place where owner = ?1", id);
  return found && keep(homes, id, at, homeIn(found[0], at));
}
/** Where the business of an account is, and those of others where it has something. */
export async function accountAt(person: string): Promise<Account | null> {
  if (coreAll()) return { home: "object", others: new Map() };
  const id = person.toLowerCase(), { accounts } = kept(), known = fresh(accounts, id); if (known) return known;
  const at = Date.now(), found = await rows(`select owner, place, since from pro_place
    where owner in (select ?1 union select owner from pro_place_people where person = ?1 union select owner from pro_index where person = ?1)`, id);
  if (!found) return null;
  const others = new Map<string, Home>(); for (const r of found) { const home = homeIn(r, at); if (r.owner !== id && home !== "base") others.set(r.owner, home); }
  return keep(accounts, id, at, { home: homeIn(found.find((r) => r.owner === id), at), others });
}
/** The businesses that are not simply in the database, for what goes over all of them. */
export async function awayFromBase(): Promise<{ owner: string; home: Home }[] | null> {
  const at = Date.now(), found = await rows("select owner, place, since from pro_place where owner > ?1 order by owner", "");
  return found && found.map((r) => ({ owner: r.owner, home: homeIn(r, at) })).filter((r) => r.home !== "base");
}
