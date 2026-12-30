import type { createAdminClient } from "@/lib/supabase/admin";
import { businesses } from "./client";
import { MIGRATIONS } from "./migrations";
import { canonical } from "./store";
import { arrive, leave, placeNow, remain, returned, stay, turn } from "./place-change";
import { KEPT_MS } from "./place-today";
import { editionNow } from "./edition-now";
import { folderNames } from "./folders";
import type { EditionNow } from "./core";
import { coreAll, coreOn } from "./switch";
import { backSql, behindIn, compare, counted, ELSEWHERE, linksToSendAgain, OF_A_QUOTE, TABLES, toObject, WRITES_BEHIND, type ObjectTables, type Raw, type Tables } from "./transfer";
import type { Received } from "./transfer-store";

// The transfer of one business with the database of today (docs/infra/negocio-en-objetos.md, section 8). It only reads Supabase: what comes back is a text that somebody
// reads and runs. Where a business is it writes in D1 (place-change.ts). Nothing calls it but the route of the administration.

type Db = ReturnType<typeof createAdminClient>;
type Stub = { receive(all: { owner: string; tables: ObjectTables; version: number }): Promise<Received>; everything(all: { owner: string }): Promise<{ tables: ObjectTables; used: boolean; receivedAt: number | null } | null>; erase(all: { owner: string }): Promise<void>; retell(all: { owner: string }): Promise<boolean>; hold(all: { owner: string; on: boolean }): Promise<boolean>; edition(all: { owner: string; now: EditionNow }): Promise<boolean>; outbox(limit: number): Promise<unknown[]> };
const PAGE = 1000, IDS = 100, AT_ONCE = 6;
/** How long the index is waited for. */
const TELL_MS = 500, TOLD = 20;
/** What puts in order the pages of a table that has no key of its own in the map. */
const BY: Record<string, string> = { pro_work_cost_requests: "request_id", pro_invoice_line_tax: "draft_id", pro_invoice_line_special_tax: "draft_id", pro_invoice_draft_charges: "draft_id" };

async function pages(db: Db, name: string, column: string, value: string | string[], by: string[]): Promise<Raw[]> {
  const all: Raw[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db.from(name).select("*"); q = Array.isArray(value) ? q.in(column, value) : q.eq(column, value);
    for (const c of by) q = q.order(c);
    const { data, error } = await q.range(from, from + PAGE - 1); if (error) throw new Error(`${name}: ${error.code || "unavailable"}`);
    all.push(...((data ?? []) as Raw[])); if ((data ?? []).length < PAGE) return all;
  }
}
async function some<T, R>(list: T[], work: (one: T) => Promise<R>): Promise<R[]> {
  const out: R[] = []; for (let n = 0; n < list.length; n += AT_ONCE) out.push(...(await Promise.all(list.slice(n, n + AT_ONCE).map(work)))); return out;
}
async function once(db: Db, owner: string): Promise<Tables> {
  const rows: Tables = {}, all = [...TABLES.values()], by = (t: (typeof all)[number]) => (BY[t.name] ? [BY[t.name]] : t.nth && t.order ? [t.order] : t.key);
  await some(all.filter((t) => t.owner), async (t) => { rows[t.name] = await pages(db, t.name, t.owner!, owner, by(t)); });
  await some(all.filter((t) => t.through), async (t) => {
    const [column, parent] = t.through!, ids = rows[parent].map((r) => r.id as string); rows[t.name] = [];
    for (let n = 0; n < ids.length; n += IDS) rows[t.name].push(...(await pages(db, t.name, column, ids.slice(n, n + IDS), by(t))));
  });
  return rows;
}
/** The rows of a business, read twice: if somebody changed something meanwhile, it is not taken half way. `null`: it moved. */
export async function readBusiness(db: Db, owner: string): Promise<Tables | null> {
  const first = await once(db, owner), second = await once(db, owner);
  return canonical(first) === canonical(second) ? second : null;
}
/** What it uses that the object does not have. */
async function elsewhere(db: Db, owner: string, quotes: string[]): Promise<string[]> {
  const found = await some(Object.entries(ELSEWHERE), async ([name, what]) => {
    for (const c of ["owner_id", "user_id"]) {
      const { data, error } = await db.from(name).select(c).eq(c, owner).limit(1);
      if (!error) return data?.length ? what : null;
      if (error.code !== "42703") throw new Error(`${name}: ${error.code || "unavailable"}`);
    }
    throw new Error(`${name}: whose is it`);
  });
  const lines = await some(Object.entries(OF_A_QUOTE), async ([name, what]) => {
    for (let n = 0; n < quotes.length; n += IDS) { const { data, error } = await db.from(name).select("publication_id").in("publication_id", quotes.slice(n, n + IDS)).limit(1); if (error) throw new Error(`${name}: ${error.code || "unavailable"}`); if (data?.length) return what; }
    return null;
  });
  return [...new Set([...found, ...lines].filter((w): w is string => w !== null))];
}

export type TransferAnswer = { status: number; body: Record<string, unknown> };
export const ACTIONS = ["go", "compare", "back", "erase", "index", "where", "return", "cancel", "finish"] as const;
export type Action = (typeof ACTIONS)[number];
const no = (status: number, error: string, more: Record<string, unknown> = {}): TransferAnswer => ({ status, body: { error, ...more } }), ok = (more: Record<string, unknown> = {}): TransferAnswer => ({ status: 200, body: { ok: true, ...more } });
const total = (tables: ObjectTables) => Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
const pause = (ms: number) => new Promise((ready) => { setTimeout(ready, ms); });
/** Longer than what anybody remembers of where a business is, and than a request that had already started. */
export const QUIET_MS = KEPT_MS + 10_000;

/**
 * `go`: there. `compare`: how many rows are different, without saying what they say. `back`: the text that puts them in the database. `erase`: what is in the object goes. `index`: the
 * index outside is told again all that it has to know of this business (section 9), and the object what the database says that it is (edition-today.ts); it touches nothing else.
 * `behind`, in the answers: what is decided in the database and the object has not heard. It does not stop the way back, where the database is the one that says it.
 * With each business where its mark says (switch in `1`), `go` also leaves it open there, and coming back is `return` (only to be read), `back`, somebody runs the text, and
 * `finish`; `cancel` leaves it in its object. `where` says where it is.
 * `anyway`: true, it goes knowing what is not there; "everything", also with what can still be written in the database from outside: only for an account of tests.
 */
export async function transferBusiness(db: Db, owner: string, action: Action, anyway: boolean | "everything" = false, { quiet = QUIET_MS }: { quiet?: number } = {}): Promise<TransferAnswer> {
  const all = businesses(); if (!all) return no(503, "no_objects");
  const there = all.get(all.idFromName(owner)) as unknown as Stub, marked = coreOn() && !coreAll(), place = marked ? await placeNow(owner) : null;
  // With the business open in its object, bringing the old rows or erasing the new ones would lose what was done.
  if (coreAll() && (action === "go" || action === "erase")) return no(409, "switch_on");
  if (!place && ["where", "return", "cancel", "finish"].includes(action)) return no(409, "switch_off");
  if (action === "where") return ok({ place: place!.home, since: place!.since });
  if (place && action === "go") return goAndStay(db, owner, there, anyway, quiet);
  if (place && action === "erase" && place.home !== "base") return no(409, "in_use", { place: place.home });
  if (place && action === "back" && place.home !== "to_base") return no(409, "not_returning", { place: place.home });
  if (action === "erase") {
    // Whoever remembers that it was there would open it again, empty, and write in it: until they forget it stays as it is, shut.
    if (marked) { await pause(quiet); const now = await placeNow(owner); if (now.home !== "base") return no(409, "in_use", { place: now.home }); }
    await there.erase({ owner }); return ok();
  }
  if (action === "index") return (await there.edition({ owner, now: await editionNow(db, owner) })) && (await there.retell({ owner })) ? ok() : no(409, "not_told");
  if (action === "return") {
    if (!(await turn(owner, crypto.randomUUID(), Date.now()))) return no(409, "not_there", { place: place!.home });
    // From here on nobody writes in it, whatever they remember of where it is.
    return (await there.hold({ owner, on: true })) ? ok({ place: "to_base" }) : no(503, "not_held", { place: "to_base" });
  }
  if (action === "cancel") {
    if (place!.home !== "to_base") return no(409, "not_returning", { place: place!.home });
    await there.hold({ owner, on: false }); return (await remain(owner, Date.now())) ? ok({ place: "object" }) : no(409, "not_returning");
  }
  if (action === "finish" && place!.home !== "to_base") return no(409, "not_returning", { place: place!.home });
  const rows = await readBusiness(db, owner); if (!rows) return no(409, "changed_meanwhile");
  const now = Date.now();
  if (action === "go") {
    const { tables, waits, stop } = await ready(db, rows, owner, now, anyway); if (stop) return stop;
    const got = await there.receive({ owner, tables, version: MIGRATIONS.length }); if (!got.ok) return no(409, got.why, { message: got.message });
    return ok({ rows: got.rows, tables: total(tables), ...waits });
  }
  const here = await there.everything({ owner }); if (!here) return no(404, "not_there");
  // The library stays in the database, where a folder may be deleted for good: who opened it goes with it.
  const opened = here.tables.folder_access ?? [], folders = opened.length ? await folderNames(db, owner) : null, tables = folders ? { ...here.tables, folder_access: opened.filter((r) => folders.has(String(r.folder_id))) } : here.tables;
  const { differences, left } = compare(rows, tables, owner, now), behind = behindIn(rows, tables), said = { used: here.used, receivedAt: here.receivedAt, differences: counted(differences), behind, left, linksToSendAgain: linksToSendAgain(tables).length };
  if (action === "finish") {
    // Only with the two saying the same: what is only in the object would be lost.
    if (differences.length) return no(409, "different", said);
    return (await returned(owner, place!.token!)) ? ok({ place: "base", ...said }) : no(409, "not_returning");
  }
  return action === "compare" ? ok({ same: !differences.length && !behind.length, ...(place && { place: place.home }), ...said }) : ok({ ...said, sql: backSql(differences, tables, owner) });
}
/** Why it stays in the database, to be read by whoever asked. */
const staying = (uses: string[], rows: boolean) => [uses.length ? `Este negocio se queda en la base porque usa partes que su objeto no tiene: ${uses.join(", ")}.` : "", rows ? `${uses.length ? "Además, tiene" : "Este negocio se queda en la base porque tiene"} filas que su objeto no puede recibir; \"left\" dice cuáles y por qué.` : "", "No se movió nada."].filter(Boolean).join(" ");
async function ready(db: Db, rows: Tables, owner: string, now: number, anyway: boolean | "everything") {
  const { tables, left } = toObject(rows, owner, now), missing = await elsewhere(db, owner, (rows.pro_private_estimate_publications ?? []).map((r) => r.id as string)), behind = missing.filter((m) => WRITES_BEHIND.has(m)), waits = { left, missing }, message = staying(missing, left.length > 0);
  const stop = (left.length || missing.length) && !anyway ? no(409, "it_waits", { ...waits, message }) : coreOn() && behind.length && anyway !== "everything" ? no(409, "still_written_outside", { ...waits, behind, message: staying(behind, false) }) : null;
  return { tables, waits, stop };
}
/**
 * The trip of one business that others go on using. First, whether it may go, without touching anything. Then nobody writes in it: whoever remembered that it was in the
 * database forgets, its rows are read, they arrive, they are read again and are the same, the index knows of them, and only then it is there. If anything of that is not so, the
 * business is where it was, and what had arrived is erased.
 */
async function goAndStay(db: Db, owner: string, there: Stub, anyway: boolean | "everything", quiet: number): Promise<TransferAnswer> {
  // People may be working in it: something saved between one table and the next is not a reason to stay, so what stops it is looked at again.
  for (let n = 1; ; n++) { const { stop } = await ready(db, await once(db, owner), owner, Date.now(), anyway); if (!stop) break; if (n === 3) return stop; }
  const token = crypto.randomUUID(); if (!(await leave(owner, token, Date.now()))) return no(409, "already", { place: (await placeNow(owner)).home });
  let arrived = false;
  const undo = async (answer: TransferAnswer) => {
    // Only when it is sure that this trip is over: what arrived may already be in use.
    if (!(await stay(owner, token).catch(() => false))) return no(503, "not_known", { why: answer.body.error, message: "Ask where it is" });
    if (arrived) await there.erase({ owner }); return answer;
  };
  try {
    await pause(quiet);
    const rows = await readBusiness(db, owner); if (!rows) return await undo(no(409, "changed_meanwhile"));
    const now = Date.now(), { tables, waits, stop } = await ready(db, rows, owner, now, anyway); if (stop) return await undo(stop);
    const got = await there.receive({ owner, tables, version: MIGRATIONS.length }); if (!got.ok) return await undo(no(409, got.why, { message: got.message }));
    arrived = true;
    for (let n = 0; (await there.outbox(1)).length; n++) { if (n === TOLD) return await undo(no(503, "not_told")); await pause(TELL_MS); }
    if (canonical(await once(db, owner)) !== canonical(rows)) return await undo(no(409, "changed_meanwhile"));
    // The answer of this one may be lost with the business already there: it is asked.
    const done = await arrive(owner, token, Date.now()).catch(async () => { const at = await placeNow(owner); return at.home === "object" && at.token === token; });
    return done ? ok({ place: "object", rows: got.rows, tables: total(tables), ...waits }) : await undo(no(409, "too_late"));
  } catch (error) { return undo(no(503, "unavailable", { message: error instanceof Error ? error.message.slice(0, 200) : "" })); }
}
