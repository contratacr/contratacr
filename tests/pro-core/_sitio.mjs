// The routes of the site as they are, over the in-memory Postgres (switch off) or over the real object (switch on), without a network and without accounts: the tests make
// the same requests to both. Not a test.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { build } from "esbuild";

/** `c`: a comparator. `who`: the person who is signed in, and the business in which they work. */
export function site(c) {
  const touched = [], mails = [], audits = [], down = { object: false, command: null }, calls = { object: 0 }, who = { person: null, owner: null, role: null }, files = new Map();
  // The conflict arrives with the name that the routes know, as the client of the site gives it (src/lib/supabase/conflict-code.ts).
  const run = async (text, values, one) => { try { const rows = (await c.q(text, values)).map((r) => r.v); return { data: one ? (rows[0] ?? null) : rows, error: null }; } catch (e) { return { data: null, error: { code: e.code === "PT409" ? "40001" : e.code, message: e.message, hint: e.hint, details: e.detail } }; } };
  const name = (k) => k.trim().split(".").map((n) => `"${n}"`).join(".");
  /** The rows of another table that come with one of these, as `other!inner(columns)`: by what they are joined. */
  const JOINED = { pro_private_estimate_publication_states: "j.publication_id=t.id", pro_invoice_preparation: "j.user_id=t.user_id and j.draft_id=t.id", pro_invoice_draft_management: "j.user_id=t.user_id and j.draft_id=t.id" };
  const SIGN = { eq: "=", neq: "<>", gte: ">=", lt: "<", lte: "<=" };
  /** The client of the database that the site uses, over this one: only what this code asks of it. */
  function from(table) {
    touched.push(table);
    const where = [], values = [], joined = [], put = (v) => `$${values.push(v)}`;
    /** One condition of an `or`, as `column.eq.value`; with `and(...)`, several. */
    const either = (text) => text.split(/,(?![^(]*\))/).map((c) => (c.startsWith("and(") ? `(${c.slice(4, -1).split(",").map(either).join(" and ")})` : ((k, op, ...v) => (op === "is" ? `${name(k)} is null` : `${name(k)}${SIGN[op]}${put(v.join("."))}`))(...c.split(".")))).join(" or ");
    const source = () => (joined.length ? `(select t.*${joined.map((j) => `,(select to_jsonb(j) from ${j} j where ${JOINED[j]}) "${j}"`).join("")} from ${table} t) t` : table), column = (k) => { const [a, b] = k.split("."); return b ? `("${a}"->>'${b}')` : name(k); }; let made = null, columns = "*", order = [], limit = "", count = false, one = false;
    const go = async () => {
      const only = where.length ? ` where ${where.join(" and ")}` : "";
      // The clock of this Postgres counts whole milliseconds, and the lists go by it: two writes are never in the same one.
      if (made) { await new Promise((ready) => setTimeout(ready, 2)); const r = await run(`${made(only)} returning to_jsonb(${table}) v`, values, one); return r; }
      if (count) { const r = await run(`select count(*)::int v from ${table}${only}`, values, true); return { data: null, count: r.data, error: r.error }; }
      return run(`select to_jsonb(x) v from (select ${columns} from ${source()}${only}${order.length ? ` order by ${order}` : ""}${limit}) x`, values, one);
    };
    const b = {
      select(list = "*", options) { columns = list === "*" ? "*" : list.replace(/(\w+)(!inner)?\([^)]*\)/g, (_, j, inner) => { joined.push(j); if (inner) where.push(`"${j}" is not null`); return j; }).split(",").map(name).join(","); count = !!options?.head; return b; },
      ...Object.fromEntries(Object.entries(SIGN).map(([op, sign]) => [op, (k, v) => { where.push(`${column(k)}${sign}${put(v)}`); return b; }])), or(text) { where.push(`(${either(text)})`); return b; }, not(k, _, v) { where.push(`${name(k)} is ${v === null ? "not null" : `distinct from ${put(v)}`}`); return b; },
      is(k) { where.push(`${name(k)} is null`); return b; }, in(k, all) { where.push(`${column(k)}::text=any(array(select jsonb_array_elements_text(${put(JSON.stringify(all))}::jsonb)))`); return b; },
      order(k, o) { order.push(`${name(k)} ${o?.ascending === false ? "desc" : "asc"}`); return b; }, limit(n) { limit = ` limit ${n}`; return b; }, range(from, to) { limit = ` limit ${to - from + 1} offset ${from}`; return b; }, maybeSingle() { one = true; return go(); }, single() { one = true; return go(); },
      insert(row, more = "") { const keys = Object.keys(row), at = keys.map((k) => put(row[k])); made = () => `insert into ${table}(${keys.map(name)}) values(${at})${more}`; return b; },
      upsert: (row, o) => b.insert(row, o?.onConflict && !o.ignoreDuplicates ? ` on conflict(${o.onConflict}) do update set ${Object.keys(row).map((k) => `${name(k)}=excluded.${name(k)}`)}` : " on conflict do nothing"),
      update(row) { const set = Object.keys(row).map((k) => `${name(k)}=${put(row[k])}`); made = (only) => `update ${table} set ${set}${only}`; return b; }, delete() { made = (only) => `delete from ${table}${only}`; return b; },
      then: (yes, no) => go().then(yes, no),
    };
    return b;
  }
  const db = { from, async rpc(fn, args = {}) { touched.push(fn); await new Promise((ready) => setTimeout(ready, 2)); return run(`select ${fn}(${Object.keys(args).map((k, n) => `${k}=>$${n + 1}`)}) v`, Object.values(args), true); } };
  const bucket = {
    upload: async (path, bytes, { upsert } = {}) => (files.has(path) && !upsert ? { data: null, error: { statusCode: "409" } } : (files.set(path, new Uint8Array(bytes)), { data: {}, error: null })),
    download: async (path) => (files.has(path) ? { data: new Blob([files.get(path)]), error: null } : { data: null, error: { statusCode: "404" } }), remove: async (paths) => { for (const p of paths) files.delete(p); return { data: [], error: null }; },
  };
  const asked = {
    db, bucket, who, mails, audits,
    access: () => (who.owner ? { user: { id: who.owner, email: who.email ?? "prueba@example.test" }, db, isAdmin: true } : { error: Response.json({ error: "Inicie sesión" }, { status: 401 }) }),
    user: () => (who.person === null ? null : who.person === who.owner ? { id: who.person, email: who.email ?? "prueba@example.test", ...(who.email && { email_confirmed_at: "2026-01-01T00:00:00Z" }) } : { id: who.owner }), member: () => (who.role ? { memberId: who.person, ownerId: who.owner, role: who.role } : null),
    objects: { idFromName: (n) => n, get: (n) => ({ ask: async (call) => { calls.object++; if (down.object || (down.command && down.command === call.command)) throw new Error("cut"); return c.w.of(n).ask(call); }, ...Object.fromEntries(["dueReminders", "reminderGiven", "reminderStale", "edition"].map((m) => [m, async (all) => { if (down.object) throw new Error("cut"); return c.w.of(n)[m](all); }])) }) },
    // As session-today.ts: the hours only when they are asked, and nobody only where nobody has to be signed in.
    source: async (owner, needs = {}) => { if (!who.person && !((needs.anybody || needs.unsigned) && owner)) return null; const { hours, ...session } = c.session(needs.unsigned ? null : who.person, owner ?? who.person); return needs.hours ? { ...session, hours } : session; },
  };
  const key = `sitio${Math.random()}`; globalThis[key] = asked; globalThis[Symbol.for("__cloudflare-context__")] = { env: { NEGOCIO: asked.objects } };
  const at = `globalThis[${JSON.stringify(key)}]`;
  const FAKE = {
    "@/lib/supabase/admin": `export const createAdminClient=()=>${at}.db;`, "@/lib/supabase/server": "export const createClient=async()=>({});", "./session-today": `export const sessionToday=(...a)=>${at}.source(...a);`,
    "@/lib/pro/workspace-user": `export const safeGetUser=async()=>${at}.user();export const proWorkspaceMember=async()=>${at}.member();`, "@/lib/auth/admin-known": "export const getApiAdminKnown=async()=>true;", "./request-known": "export const permissionOfThisRequest=async()=>null;",
    "@/lib/pro/enabled": "export const PRO_ENABLED=true,PRO_ADMINS_ONLY=false,PRO_PUBLIC_ENABLED=true;", "@/lib/files": `export const fileBucket=()=>${at}.bucket;`,
    "server-only": "", "@/lib/audit/user-action": `export const auditUserAction=async(db,_,e)=>{${at}.audits.push([db===${at}.db,e.action]);};`,
    "@/lib/pro/transactional-email": `export const sendTransactionalEmail=async(m)=>{${at}.mails.push(m);return{mode:"mock",status:m.to?"sent":"no_recipient",to:null};};export const settleTransactionalEmail=async(f)=>f(),transactionalEmailLocaleOf=()=>"es",transactionalAccount=async()=>({email:"persona@example.test",name:"Persona"}),transactionalPublicationOwner=async()=>null,transactionalBusinessName=async()=>"Negocio de Prueba",transactionalWorkClient=async(db,owner,workId)=>{const w=await db.from("pro_work").select("clientId,service").eq("user_id",owner).eq("id",workId).maybeSingle(),c=w.data&&await db.from("pro_clients").select("email,name").eq("user_id",owner).eq("id",w.data.clientId).maybeSingle();return c?.data?{email:c.data.email||null,name:c.data.name,service:w.data.service}:null;};`,
    "@/lib/pro/coming-soon-server": "export const proComingSoon=async()=>null;", "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  };
  /** The modules of `contents`, as they are, except the ones of outside. `changes` as in the comparator; `fakes`, more of them. */
  async function load(contents, { changes = [], fakes = {} } = {}) {
    const used = new Set(), all = { ...FAKE, ...fakes };
    const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents }, bundle: true, write: false, format: "esm", platform: "node", jsx: "automatic", banner: { js: 'import{createRequire as __r}from"node:module";const require=__r("/");' }, plugins: [{ name: "fakes", setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (a.path in all ? { path: a.path, namespace: "fake" } : undefined)); b.onLoad({ filter: /.*/, namespace: "fake" }, (a) => ({ contents: all[a.path] }));
      b.onResolve({ filter: /^@\// }, (a) => { const base = resolve("src", a.path.slice(2)); return { path: ["", ".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => /\.[a-z]+$/.test(p) && existsSync(p)) }; });
      b.onLoad({ filter: /src\/.*\.ts$/ }, async ({ path }) => { let text = await readFile(path, "utf8"); for (const [file, a, z] of changes) if (path.endsWith(file)) { assert.ok(text.includes(a), `${file}: "${a}" is not there`); text = text.replace(a, z); used.add(a); } return { contents: text, loader: "ts" }; });
    } }] });
    assert.equal(used.size, changes.length);
    return import(`data:text/javascript;base64,${Buffer.from(`${out.outputFiles[0].text}\n//${Math.random()}`).toString("base64")}`);
  }
  return { ...asked, touched, down, calls, files, load, at };
}
export const on = (yes) => { if (yes) process.env.PRO_NEGOCIO_DO = "todos"; else delete process.env.PRO_NEGOCIO_DO; };
