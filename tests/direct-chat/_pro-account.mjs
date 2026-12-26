// The tables of migration 892, and one row in each of them for an account (docs/infra/cuenta-eliminada.md, section 5).
import { readFileSync, readdirSync } from "node:fs";

export const M892 = readFileSync("supabase/migrations/892_pro_ends_with_the_account.sql", "utf8"), UNDO892 = readFileSync("docs/infra/rollback/892_pro_ends_with_the_account.sql", "utf8");
/** column -> tables, read from the migration itself. */
export const KEYS = (() => {
  const out = Object.fromEntries(["owner_id", "user_id", "actor_id", "person_id"].map((c) => [c, []]));
  for (const m of M892.matchAll(/select t,'(\w+)','profiles' from unnest\(array\[([^\]]*)\]/g)) out[m[1]].push(...[...m[2].matchAll(/'(\w+)'/g)].map((x) => x[1]));
  for (const m of M892.matchAll(/\('(\w+)','(\w+)','profiles'\)/g)) out[m[2]].push(m[1]);
  return out;
})();
export const TABLES = [...new Set(Object.values(KEYS).flat())].sort();

/** The real `create table` of each one, by its parentheses. */
export function createTable(name) {
  const dir = "supabase/migrations/";
  for (const f of readdirSync(dir).sort()) {
    const text = readFileSync(dir + f, "utf8"), at = text.search(new RegExp(`create table if not exists public\\.${name}\\s*\\(`));
    if (at < 0) continue;
    let depth = 0, i = text.indexOf("(", at);
    for (; i < text.length; i++) { if (text[i] === "(") depth++; if (text[i] === ")" && !--depth) break; }
    return `${text.slice(at, i + 1)};`;
  }
  throw new Error(name);
}

/** One row in each table for the business `owner`, about `person`. The values come from the columns and their own checks. */
export async function seed(query, owner, person = owner, only = TABLES) {
  for (const t of only) {
    const cols = (await query(`select a.attname c,format_type(a.atttypid,null) t from pg_attribute a where attrelid=$1::regclass and attnum>0 and not attisdropped and (attnotnull and not atthasdef or attname in('owner_id','user_id','actor_id','person_id'))`, [`public.${t}`])).rows;
    const checks = (await query(`select pg_get_constraintdef(oid) d from pg_constraint where contype='c' and conrelid=$1::regclass`, [`public.${t}`])).rows.map((r) => r.d);
    const word = (c) => checks.filter((d) => new RegExp(`\\b${c}\\b`).test(d)).map((d) => /'([a-z_]+)'::text/.exec(d)?.[1]).find((w) => w && !["object", "array"].includes(w));
    const value = ({ c, t: type }) => c === "person_id" || c === "actor_id" ? person : ["owner_id", "user_id"].includes(c) ? owner : type === "uuid" ? crypto.randomUUID() : /json/.test(type) ? (/tags/.test(c) ? "[]" : "{}") : /int/.test(type) ? 1 : type === "boolean" ? true : /timestamp/.test(type) ? "2026-01-01" : c === "input_hash" ? "0".repeat(32) : word(c) ?? "x";
    await query(`insert into public.${t}(${cols.map((x) => `"${x.c}"`)}) values(${cols.map((x, i) => `$${i + 1}::${x.t}`)}) on conflict do nothing`, cols.map(value));
  }
}
/** Rows left that name an account, by table and column. */
export async function left(query, id) {
  const out = {};
  for (const [col, tables] of Object.entries(KEYS)) for (const t of tables) { const n = (await query(`select count(*)::int n from public.${t} where ${col}=$1`, [id])).rows[0].n; if (n) out[`${t}.${col}`] = n; }
  return out;
}
