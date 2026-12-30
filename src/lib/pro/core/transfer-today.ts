import type { createAdminClient } from "@/lib/supabase/admin";
import { businesses } from "./client";
import { MIGRATIONS } from "./migrations";
import { canonical } from "./store";
import { coreOn } from "./switch";
import { backSql, compare, counted, ELSEWHERE, linksToSendAgain, TABLES, toObject, type ObjectTables, type Raw, type Tables } from "./transfer";
import type { Received } from "./transfer-store";

// The transfer of one business with the database of today (docs/infra/negocio-en-objetos.md, section 8). It only reads the database: what comes back is a text that somebody
// reads and runs. Nothing calls it but the route of the administration.

type Db = ReturnType<typeof createAdminClient>;
type Stub = { receive(all: { owner: string; tables: ObjectTables; version: number }): Promise<Received>; everything(all: { owner: string }): Promise<{ tables: ObjectTables; used: boolean; receivedAt: number | null } | null>; erase(all: { owner: string }): Promise<void>; retell(all: { owner: string }): Promise<boolean> };
const PAGE = 1000, IDS = 100, AT_ONCE = 6;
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
async function elsewhere(db: Db, owner: string): Promise<string[]> {
  const found = await some(Object.entries(ELSEWHERE), async ([name, what]) => {
    for (const c of ["owner_id", "user_id"]) {
      // The charges of an installment travel with their plan (transfer.ts); the others of this table stay.
      const all = db.from(name).select(c).eq(c, owner), { data, error } = await (name === "pro_invoice_billing_items" ? all.neq("source_type", "installment") : all).limit(1);
      if (!error) return data?.length ? what : null;
      if (error.code !== "42703") throw new Error(`${name}: ${error.code || "unavailable"}`);
    }
    throw new Error(`${name}: whose is it`);
  });
  return found.filter((w): w is string => w !== null);
}

export type TransferAnswer = { status: number; body: Record<string, unknown> };
const no = (status: number, error: string, more: Record<string, unknown> = {}): TransferAnswer => ({ status, body: { error, ...more } });
const total = (tables: ObjectTables) => Object.fromEntries(Object.entries(tables).map(([k, v]) => [k, v.length]));
/** `go`: there. `compare`: how many rows are different, without saying what they say. `back`: the text that puts them in the database. `erase`: what was brought goes. `index`: the
 * index outside is told again all that it has to know of this business (section 9); it touches nothing of it, also with the switch on. */
export async function transferBusiness(db: Db, owner: string, action: "go" | "compare" | "back" | "erase" | "index", anyway = false): Promise<TransferAnswer> {
  const all = businesses(); if (!all) return no(503, "no_objects");
  const there = all.get(all.idFromName(owner)) as unknown as Stub;
  // With the business open in its object, bringing the old rows or erasing the new ones would lose what was done.
  if (coreOn() && (action === "go" || action === "erase")) return no(409, "switch_on");
  if (action === "erase") { await there.erase({ owner }); return { status: 200, body: { ok: true } }; }
  if (action === "index") { const told = await there.retell({ owner }); return told ? { status: 200, body: { ok: true } } : no(409, "not_told"); }
  const rows = await readBusiness(db, owner); if (!rows) return no(409, "changed_meanwhile");
  const now = Date.now();
  if (action === "go") {
    const { tables, left } = toObject(rows, owner, now), missing = await elsewhere(db, owner), waits = { left, missing };
    if ((left.length || missing.length) && !anyway) return no(409, "it_waits", waits);
    const got = await there.receive({ owner, tables, version: MIGRATIONS.length }); if (!got.ok) return no(409, got.why, { message: got.message });
    return { status: 200, body: { ok: true, rows: got.rows, tables: total(tables), ...waits } };
  }
  const here = await there.everything({ owner }); if (!here) return no(404, "not_there");
  const { differences, left } = compare(rows, here.tables, owner, now), said = { used: here.used, receivedAt: here.receivedAt, differences: counted(differences), left, linksToSendAgain: linksToSendAgain(here.tables).length };
  return { status: 200, body: action === "compare" ? { ok: true, same: !differences.length, ...said } : { ok: true, ...said, sql: backSql(differences, here.tables, owner) } };
}
