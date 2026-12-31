// What the tests of the areas that D1 saves first share (docs/infra/escrituras-d1.md); not a test. An in-memory Postgres (PGlite), the real
// D1 tables on SQLite, and the part of supabase-js that the routes use. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { build } from "esbuild";

export const HOST = "demo.supabase.co", uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
export const read = (f) => readFileSync(f, "utf8");
export const part = (sql, pattern) => { const m = pattern.exec(sql); assert.ok(m, String(pattern)); return m[0]; };
/** A migration by its number, applied or waiting. */
export const migration = (n) => read(["supabase/migrations", "docs/infra/por-aplicar"].flatMap((d) => (existsSync(d) ? readdirSync(d).filter((f) => f.startsWith(`${n}_`)).map((f) => `${d}/${f}`) : []))[0]);

const COMMON = {
  "server-only": "", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1},ctx:globalThis.__ctx});",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__session();",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null,enforceRateLimitKey=async()=>null;",
};
export const bundler = (own) => async (contents) => {
  const stubs = { ...COMMON, ...own }, plugin = { name: "stubs", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(stubs, a.path) ? { path: a.path, namespace: "stub" } : undefined));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path] }));
  } };
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next", "next/*", "react"], banner: { js: `import{createRequire as crearRequire}from"node:module";const require=crearRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "d1-primero-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+|react)"/g, (_, m) => `from "${import.meta.resolve(m === "react" ? m : `${m}.js`)}"`));
  return import(file);
};

/** `s`: {pg, asked: [], down, slow: {before, after}}. `down`: the source does not take or give the copies nor the table `source`. */
export function client(s, who, source) {
  const many = async (sql, args) => (await s.pg.query(sql, args)).rows, wrong = (e) => ({ data: null, count: null, error: { message: e.message, code: e.code === "PT409" ? "40001" : e.code, hint: e.hint } }); // as lib/supabase/bounded-fetch.ts reads it
  const from = (table) => {
    const where = [], args = [], order = []; let cols = "*", o = {}, single = false, kind = "select", values = null, max = "";
    const col = (c) => { const [name, ...path] = c.split(/->>?/); return `t.${name}${path.map((p, i) => `${i === path.length - 1 ? "->>" : "->"}'${p}'`).join("")}`; }; // PostgREST: a->b->>c
    const add = (c, op, v) => { args.push(v); where.push(`${col(c)}${op}$${args.length}`); return q; };
    const q = {
      select(c = "*", options = {}) { cols = c; o = options; return q; }, eq: (c, v) => add(c, "=", v), neq: (c, v) => add(c, "<>", v), lte: (c, v) => add(c, "<=", v), gte: (c, v) => add(c, ">=", v), gt: (c, v) => add(c, ">", v), lt: (c, v) => add(c, "<", v), ilike: (c, v) => add(c, " ilike ", v),
      or(text) { where.push(`(${text.split(",").map((x) => { const [c, op, v] = x.split("."); assert.equal(op, "like"); args.push(v); return `t.${c} like $${args.length}`; }).join(" or ")})`); return q; },
      is(c, v) { assert.equal(v, null); where.push(`t.${c} is null`); return q; }, not(c, op, v) { if (op === "like") { args.push(v); where.push(`t.${c} not like $${args.length}`); return q; } assert.ok(op === "is" && v === null); where.push(`t.${c} is not null`); return q; },
      in(c, v) { args.push(v); where.push(`t.${c}::text = any($${args.length}::text[])`); return q; },
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc"}`); return q; }, limit(n) { max = ` limit ${n}`; return q; },
      maybeSingle() { single = true; return q; }, single() { single = true; return q; }, insert(v) { kind = "insert"; values = v; return q; }, update(v) { kind = "update"; values = v; return q; }, delete() { kind = "delete"; return q; },
      upsert(v, o) { assert.deepEqual(o, { onConflict: "id", ignoreDuplicates: true }); kind = "upsert"; values = v; return q; }, contains(c, v) { args.push(JSON.stringify(v)); where.push(`t.${c} @> $${args.length}::jsonb`); return q; },
      async run() {
        s.asked.push(`${who}:${kind === "select" ? "" : `${kind}:`}${table}`);
        if (s.down && table === source) return { data: null, count: null, error: { message: "down" } };
        const w = where.length ? ` where ${where.join(" and ")}` : "", names = Object.keys(values ?? {});
        try {
          if (kind === "insert") return { data: (await many(`insert into public.${table}(${names}) values(${names.map((_, i) => `$${i + 1}`)}) returning id`, Object.values(values)))[0], error: null };
          if (kind === "delete") { await many(`delete from public.${table} t${w}`, args); return { data: null, error: null }; }
          if (kind === "upsert") { const all = [values].flat(), set = [...new Set(all.flatMap((r) => Object.keys(r)))]; return { data: await many(`insert into public.${table}(${set}) select ${set} from jsonb_populate_recordset(null::public.${table},$1) on conflict(id) do nothing returning id`, [JSON.stringify(all)]), error: null }; }
          if (kind === "update") return { data: await many(`update public.${table} t set ${names.map((n, i) => `${n}=$${args.length + i + 1}`)}${w} returning ${cols === "*" ? "id" : cols}`, [...args, ...Object.values(values)]), error: null };
          const count = o.count ? Number((await many(`select count(*) n from public.${table} t${w}`, args))[0].n) : null;
          if (o.head) return { data: null, count, error: null };
          const embed = /profiles(?::(\w+))?\(([^)]*)\)/.exec(cols), object = (list, a) => `jsonb_build_object(${list.split(",").map((c) => c.trim()).filter(Boolean).map((c) => { const [, as, what] = /^(?:(\w+):)?(.+)$/.exec(c); return a === "t" && /->|:/.test(c) ? `'${as ?? what}',${col(what)}` : `'${c}',${a}.${c}`; }).join(",")})`;
          const pick = cols === "*" ? "to_jsonb(t)" : object(cols.replace(/,?\s*profiles(?::\w+)?\([^)]*\)/, ""), "t") + (embed ? `||jsonb_build_object('profiles',(select ${object(embed[2], "p")} from profiles p where p.id=t.${embed[1] ?? "profile_id"}))` : "");
          const rows = (await many(`select ${pick} j from public.${table} t${w}${order.length ? ` order by ${order}` : ""}${max}`, args)).map((r) => r.j);
          return { data: single ? rows[0] ?? null : rows, count, error: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  };
  return { from, rpc: async (name, a = {}) => {
    s.asked.push(name);
    if (s.down) return { data: null, error: { message: "down" } };
    const keys = Object.keys(a), sends = name === "area_apply" && a.p_writes.length, now = sends ? s.slow : null;
    if (now) { s.slow = null; await now.before?.(a); }
    try {
      const data = (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => (k === "p_writes" ? JSON.stringify(a[k]) : a[k]))))[0].j;
      await now?.after?.(a); return { data, error: null };
    } catch (e) { return wrong(e); }
  } };
}
/** The session of the person in `globalThis.__who`: {id, totp?, aal?}. */
export const sessionOf = (db) => () => {
  const who = globalThis.__who, user = who && { id: who.id, factors: who.totp ? [{ factor_type: "totp", status: "verified" }] : [] };
  return { ...db, auth: {
    getSession: async () => ({ data: { session: who ? { access_token: `t-${who.id}-${who.aal}`, expires_at: Date.now() / 1000 + 600 } : null } }),
    getUser: async () => ({ data: { user }, error: null }),
    getClaims: async () => ({ data: { claims: { sub: who?.id, aal: who?.aal ?? "aal1" } }, error: null }),
  } };
};
export const person = (who) => { globalThis.__who = who && (typeof who === "string" ? { id: who } : who); };

export function d1(files, of = "datos") {
  const sql = new DatabaseSync(":memory:");
  // 0012 goes on the table of 0004: whoever asks for that one gets both.
  for (const f of files) for (const g of of === "contacto" && f === "0004_sealed_writes" ? [f, "0012_sealed_turns"] : [f]) sql.exec(read(`cloudflare/d1/${of}/migrations/${g}.sql`));
  const db = { sql, down: false, queries: 0 }, go = () => { db.queries++; if (db.down) throw new Error("D1_ERROR: internal error"); };
  const prepare = (text, values = []) => {
    const now = () => {
      // As D1: as many values as parameters.
      assert.equal(Math.max(0, ...[...text.matchAll(/\?(\d+)/g)].map((m) => +m[1])), values.length, text);
      const s = sql.prepare(text);
      return /^\s*select|\breturning\b/i.test(text) ? { results: s.all(...values), meta: { changes: 0 } } : { results: [], meta: { changes: Number(s.run(...values).changes) } };
    };
    return { bind: (...v) => prepare(text, v), now, all: async () => { go(); return now(); }, run: async () => { go(); return now(); } };
  };
  return Object.assign(db, { prepare: (t) => prepare(t), batch: async (list) => { go(); sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } });
}
export const canonical = (v) => (Array.isArray(v) ? v.map(canonical) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canonical(v[k])])) : v);
export const sorted = (rows) => rows.map((r) => JSON.stringify(canonical(r))).sort();
/** The queue and `copy_state` of one area. */
export const queue = (area) => ({
  state: (k, of = area) => globalThis.__d1.sql.prepare("select v from copy_state where area=? and k=?").get(of, k)?.v,
  set: (k, v, of = area) => globalThis.__d1.sql.prepare("update copy_state set v=? where area=? and k=?").run(String(v), of, k),
  pending: () => globalThis.__d1.sql.prepare("select * from pending_writes where area=? order by k").all(area),
  /** Time passes for what waits. */
  age: (ms = 1e9) => globalThis.__d1.sql.exec(`update pending_writes set lease=max(0,lease-${ms}),next_at=max(0,next_at-${ms})`),
});
