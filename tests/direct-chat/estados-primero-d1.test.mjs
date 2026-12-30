// Run: node --test tests/direct-chat/estados-primero-d1.test.mjs      (MEDIR=1 prints what each action asks of Supabase)
// How a quote or a support case is, saved first in D1, and Supabase after (docs/infra/estados-primero-d1.md): the real routes, 925 over the real SQL of quotes, support and the private copy
// (PGlite), and 0070 over the real tables of D1 (SQLite). Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import { AsyncLocalStorage } from "node:async_hooks";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { HOST, bundler, canonical, d1, migration, part, queue, read, sorted, uid } from "./_d1-primero.mjs";

/** Ana and Luis are clients; the owner made the quotes 1 to 9 and is also who asks support in 32; the other professional made 10 and 11. */
const [ANA, LUIS, OWNER, OTHER, ADMIN] = [1, 2, 3, 4, 5].map(uid), PRO = uid(50), PRO2 = uid(51), JOB = uid(201), Q = (n) => uid(100 + n), C = (n) => uid(300 + n), KEY = (n) => uid(7000 + n);
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, NEXT_PUBLIC_APP_URL: "https://site.test", PRO_ENABLED: "true" });
console.error = console.warn = console.log = () => {};
const VARS = ["STATES_D1_SYNC", "STATES_D1_READ", "STATES_D1_WRITE"], AREA = "estados", { state, set, pending, age } = queue(AREA);
const bundle = bundler({
  "@/lib/support/soporte-primero": "", // only where SUPPORT_D1_WRITE was set
  "@/lib/supabase/get-user": "export const safeGetUser=async(c)=>(await c.auth.getUser()).data.user;export const knownPerson=safeGetUser;", "@/lib/after-response": "export const despuesDeResponder=(w)=>{globalThis.__later.push(w);};",
  "@/lib/support/firmar-adjuntos": "export const firmarAdjuntos=async(_db,m)=>m;", "@/lib/projects/project-access-server": "export const projectForProfessional=async()=>({allowed:true,clientId:globalThis.__client,title:'Pintar'});",
  "@/lib/analytics/growth-server": "export const recordGrowthConversion=async(_r,what,key,who)=>{globalThis.__growth.push([what,key,who]);};", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>{};",
  "@/lib/audit/user-action": "export const auditUserAction=async(_d,_r,a)=>{globalThis.__audit.push([a.action,a.actorRole,a.entityId,a.entityOwnerUserId]);};", "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
  "@/lib/pro/api-access": "export const proApiAccess=async()=>({error:new Response(null,{status:404})});", "@/lib/notifications/avisar": "export const avisar=async(_db,n)=>{if(globalThis.__noNotice)return {error:{message:'down'}};globalThis.__notices.push(n);return {error:null};};export const empujarGuardado=async()=>{};",
  "@/lib/moderation/admin": "export const getSupportAdmin=async()=>({id:globalThis.__admin,fullName:'Equipo'});", "@/lib/support-notify": "export const notifyUserOfReply=async(o)=>{globalThis.__mail.push(o.eventKey);};",
  "next/headers": "export const cookies=async()=>({set(){},has:()=>false,get(){},getAll:()=>[]});", "@/lib/push/notify": "export const sendNotificationPush=async()=>{};",
  "@/lib/notifications/aviso-por-correo": "export const avisarPorCorreoSinApp=async(o)=>{globalThis.__mail.push(o.eventId);};",
});
const app = await bundle(`export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export * as quotes from './src/app/api/quotes/route';export * as support from './src/app/api/support/route';export * as linkAnswer from './src/app/api/quotes/link-answer/route';export * as ownAnswer from './src/app/api/quotes/own-answer/route';
 export {quotesNow,tellRefusedStates} from './src/lib/account/estados-primero';export {olvidarEstados,olvidarNegocios} from './src/lib/account-deletion/olvidar';export {cerrarCasosSinRespuesta} from './src/lib/support/cierre-por-silencio';`);

const base = await (async () => {
  const pg = new PGlite(), kinds = { id: "uuid", text: "text", num: "integer", bool: "boolean", json: "jsonb", date: "date" };
  await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;create table auth.users(id uuid primary key);
   create function auth.uid() returns uuid language sql stable as $$select null::uuid$$;create function gen_random_bytes(int) returns bytea language sql as $$select '\\x00'::bytea$$;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table profiles(id uuid primary key references auth.users(id) on delete cascade,role text default 'client',is_disabled boolean default false,full_name text,email text,avatar_url text);
   create table professionals(id uuid primary key,profile_id uuid references profiles(id) on delete cascade,slug text,business_name text,is_banned boolean default false);create table professional_offers(id uuid primary key,professional_id uuid,title text,created_at timestamptz);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid,type text,title text,message text,data jsonb);create table bookings(id uuid primary key);`);
  for (const a of ["catalogo", "eventos", "correo", "auditoria", "resenas", "envios", "costos", "actividad", "solicitudes", "empleos"]) for (const t of tablasDe(app.AREAS, a)) await pg.exec(`create table ${t}(${Object.entries(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map(([c, k]) => `${c} ${kinds[k]}${c === "id" ? " primary key" : ""}`)})`);
  for (const n of ["191", "192", "193", "194", "195", "197", "039", "040", "041", "078", "227"]) await pg.exec(migration(n));
  // Of Pro (294), only what says that a quote is of there.
  await pg.exec(`create table pro_request_quotes(quote_id uuid primary key references quotes(id) on delete cascade,request_id uuid);create table pro_quote_choices(quote_id uuid primary key references quotes(id) on delete cascade);
   alter table support_tickets add column if not exists created_source_host text,add column if not exists created_app_environment text,add column if not exists created_supabase_project_ref text;
   grant all on all tables in schema public to service_role;grant usage on all sequences in schema public to service_role;alter default privileges in schema public grant all on tables to service_role;`);
  for (const n of ["808", "809"]) await pg.exec(migration(n));
  await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/)); await pg.exec(migration("834")); await pg.exec(migration("844"));
  await pg.exec(migration("837").match(/create function public\.area_apply[\s\S]*?\nend \$\$;/)[0]); await pg.exec(migration("843")); await pg.exec(part(migration("904"), /create or replace function public\.area_apply[\s\S]*?\nend \$\$;/));
  await pg.exec("revoke all on function area_apply(text[],jsonb,timestamptz) from public;grant execute on function area_apply(text[],jsonb,timestamptz),area_sync_lock(text[]) to service_role");
  const without = await pg.dumpDataDir("none"); await pg.exec(migration("925")); const dir = await pg.dumpDataDir("none"); await pg.close(); return { without, dir };
})();

const s = { pg: null, asked: [], down: false, slow: null }, many = async (sql, args) => (await s.pg.query(sql, args)).rows, one = async (...a) => (await many(...a))[0], admin = (sql) => s.pg.exec(`reset role;${sql};set role service_role`);
const wrong = (e) => ({ data: null, error: { message: e.message, code: e.code, hint: e.hint } });
/** The part of supabase-js that these routes use. */
const db = {
  from(table) {
    const where = [], args = [], order = []; let cols = "*", single = false, kind = "select", values = null, max = "";
    const add = (c, op, v) => { args.push(v); where.push(`t.${c}${op}$${args.length}`); return q; }, bind = (v) => { args.push(v !== null && typeof v === "object" ? JSON.stringify(v) : v); return `$${args.length}`; };
    const q = {
      select(c = "*") { cols = c; return q; }, eq: (c, v) => add(c, "=", v), neq: (c, v) => add(c, "<>", v), lt: (c, v) => add(c, "<", v), is(c, v) { assert.equal(v, null); where.push(`t.${c} is null`); return q; }, in(c, v) { args.push(v); where.push(`t.${c}::text=any($${args.length}::text[])`); return q; },
      or(text) { where.push(`(${text.split(",").map((x) => { const [c, op, v] = x.split("."); assert.equal(op, "eq"); args.push(v); return `t.${c}=$${args.length}`; }).join(" or ")})`); return q; }, ilike: (c, v) => add(c, " ilike ", v),
      order(c, { ascending = true } = {}) { order.push(`t.${c} ${ascending ? "asc" : "desc nulls last"}`); return q; }, limit(n) { max = ` limit ${n}`; return q; }, maybeSingle() { single = true; return q; }, single() { single = true; return q; }, insert(v) { kind = "insert"; values = v; return q; }, update(v) { kind = "update"; values = v; return q; },
      async run() {
        s.asked.push(kind === "select" ? table : `${kind}:${table}`); if (s.down) return { data: null, error: { message: "down" } };
        try {
          const embed = /profiles\(([^)]*)\)/.exec(cols), object = (list, a) => `jsonb_build_object(${list.split(",").map((c) => c.trim()).filter(Boolean).map((c) => `'${c}',${a}.${c}`).join(",")})`;
          const pick = cols === "*" ? "to_jsonb(t)" : object(cols.replace(/,?\s*profiles\([^)]*\)/, ""), "t") + (embed ? `||jsonb_build_object('profiles',(select ${object(embed[1], "p")} from profiles p where p.id=t.profile_id))` : "");
          let sql; if (kind === "insert") { const names = Object.keys(values); sql = `insert into public.${table} as t(${names}) values(${names.map((n) => bind(values[n]))}) returning ${pick} j`; }
          else if (kind === "update") { const changes = Object.entries(values).map(([n, v]) => `${n}=${bind(v)}`); sql = `update public.${table} t set ${changes}${where.length ? ` where ${where.join(" and ")}` : ""} returning ${pick} j`; }
          else sql = `select ${pick} j from public.${table} t${where.length ? ` where ${where.join(" and ")}` : ""}${order.length ? ` order by ${order}` : ""}${max}`;
          const rows = (await many(sql, args)).map((r) => r.j); return { data: single ? rows[0] ?? null : rows, error: null };
        } catch (e) { return wrong(e); }
      },
      then: (ok, no) => q.run().then(ok, no),
    };
    return q;
  },
  async rpc(name, a = {}) {
    s.asked.push(name); if (s.down) return { data: null, error: { message: "down" } };
    const keys = Object.keys(a), now = name === "area_apply" && a.p_writes.length ? s.slow : null; if (now) s.slow = null;
    try { await now?.before?.(a); const data = (await many(`select public.${name}(${keys.map((k, i) => `${k}=>$${i + 1}`)}) j`, keys.map((k) => (["p_writes", "p_case", "p_input", "p_notice", "p_attachments"].includes(k) && a[k] ? JSON.stringify(a[k]) : a[k]))))[0].j; await now?.after?.(a); return { data, error: null }; } catch (e) { return wrong(e); }
  },
};
const rpc = async (f, a) => { const r = await db.rpc(f, a); if (r.error) throw new Error(`${f} ${r.error.message}`); return r.data; };

const PHONE = "50688887777", SECRET = "cedula 101110111", MAIL = "cliente@correo.test";
const quote = (n, pro, client, more = {}) => { const v = { id: Q(n), professional_id: pro, client_id: client, client_name: `Cliente ${n}`, client_phone: PHONE, client_email: MAIL, client_cedula: "101110111", public_code: `codigo${n}secreto`, quote_number: n, title: "Pintura", notes: SECRET, items: '[{"description":"Sala","quantity":1,"unit_price":1000}]', total: 1000, valid_until: "2099-01-10", ...more }; return `insert into quotes(${Object.keys(v)}) values(${Object.values(v).map((x) => (x === null ? "null" : `'${x}'`))});`; };
const ticket = (n, who, status = "resolved", topic = "subject0") => `insert into support_tickets(id,user_id,name,email,subject,message,status,topic,last_reply_at,last_reply_role) values('${C(n)}',${who ? `'${who}'` : "null"},'Nombre','${MAIL}','Asunto','${SECRET}','${status}','${topic}',now()-interval '${n} hours','admin');insert into support_ticket_messages(ticket_id,sender_role,body) values('${C(n)}','admin','Listo ${PHONE}');`;
const SEED = `insert into auth.users select ('00000000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid from generate_series(1,5) n;insert into profiles(id,role,full_name,email) select id,'client','Persona '||right(id::text,1),'${MAIL}' from auth.users;update profiles set role='professional' where id in('${OWNER}','${OTHER}');update profiles set role='admin' where id='${ADMIN}';
 insert into professionals(id,profile_id,slug,business_name) values('${PRO}','${OWNER}','uno','Pro Uno'),('${PRO2}','${OTHER}','dos','Pro Dos');insert into projects(id,client_id,title) values('${JOB}','${ANA}','Pintar');
 ${quote(1, PRO, ANA, { project_id: JOB })}${quote(2, PRO, null)}${quote(3, PRO, ANA, { project_id: JOB })}${quote(4, PRO, ANA, { project_id: JOB, valid_until: "2020-01-01" })}${quote(5, PRO, ANA, { project_id: JOB, status: "accepted" })}${quote(6, PRO, null)}${quote(7, PRO, null, { deleted_at: "2026-11-02T00:00:00Z" })}${quote(8, PRO, ANA, { project_id: JOB })}${quote(9, PRO, ANA)}${quote(10, PRO2, LUIS, { project_id: JOB })}${quote(11, PRO2, null)}
 insert into pro_quote_choices values('${Q(8)}');insert into pro_request_quotes values('${Q(9)}','${uid(900)}');
 ${ticket(1, ANA)}${ticket(2, OWNER)}${ticket(3, ANA, "in_progress")}${ticket(4, LUIS)}${ticket(5, ANA, "resolved", "verification_documents")}${ticket(6, null)}${ticket(7, ANA)}`;
const FILES = ["0001_areas", "0002_reviews", "0003_saved", "0004_place", "0005_business", "0006_questions", "0013_activity_sends_costs", "0016_requests", "0017_jobs", "0019_favorites", "0022_account", "0024_favorites_first", "0027_saved_lists_first", "0051_refused_changes"], FILE = "0070_states_first";
const start = async ({ sql = true, d1: withD1 = true } = {}) => {
  for (const k of [...VARS, "QUOTES_D1_SYNC", "QUOTES_D1_READ", "SUPPORT_D1_SYNC", "SUPPORT_D1_READ"]) delete process.env[k]; Object.assign(s, { down: false, slow: null, asked: [] });
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: sql ? base.dir : base.without }); await s.pg.exec("set timezone='UTC'"); await s.pg.exec(SEED); await s.pg.exec("set role service_role");
  Object.assign(globalThis, { __d1: d1([...FILES, ...withD1 ? [FILE] : []]), __db: db, __who: null, __ctx: undefined, __later: [], __growth: [], __audit: [], __notices: [], __noNotice: false, __mail: [], __admin: ADMIN, __client: ANA, __session: () => ({ ...db, auth: { getUser: async () => ({ data: { user: whose.getStore() ?? null }, error: null }) } }) });
};
beforeEach(() => start()); after(() => s.pg?.close());
const drain = () => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env), fresh = () => set("fresh_at", Date.now());
const copyArea = async (area) => { for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, area, HOST, () => t); assert.equal(r.reason, undefined, area); if (r.complete) break; } set("fresh_at", Date.now(), area); };
const minute = async () => { await drain(); await app.syncArea(globalThis.__d1, rpc, AREA, HOST); fresh(); };
/** Copying, with D1 as the one that knows; `mode`: what its two switches say. */
const on = async (mode = "1") => { for (const k of VARS) process.env[k] = "1"; await copyArea(AREA); await drain(); assert.equal(state("leads"), "1"); for (const k of ["quotes", "cases"]) set(k, mode); s.asked.length = 0; };
const sql = (text, ...v) => globalThis.__d1.sql.prepare(text).all(...v), copy = (t) => sorted(sql(`select * from ${t}`).map((r) => app.decodeRow(t, r)));
const same = async (message = "") => { for (const t of ["quote_states", "case_states"]) assert.deepEqual(copy(t), sorted((await many(`select to_jsonb(t) j from ${t} t`)).map((r) => r.j)), `${t} ${message}`); assert.deepEqual(pending(), [], message); };
const settle = async () => { for (let i = 0; i < 6 && pending().length; i++) { age(); await drain(); } };
/** Of each call, for two people at once. */
const whose = new AsyncLocalStorage();
const { NextRequest } = await import("next/server.js").then((m) => m.default ?? m);
const call = async (who, route, method, body, { query = "", headers = {} } = {}) => whose.run(who && { id: who }, async () => {
  const r = await app[route][method](new NextRequest(`https://site.test/api/${route}${query}`, { method, headers: { host: "site.test", origin: "https://site.test", "content-type": "application/json", ...headers }, ...(body && { body: JSON.stringify(body) }) }));
  await Promise.all(globalThis.__later.splice(0)); return { ...(await r.json()), status: r.status };
});
const act = (who, action, n, more, o) => call(who, "quotes", "PATCH", { id: Q(n), action, ...more }, o), list = (who, query) => call(who, "quotes", "GET", null, { query });
const confirm = (who, n) => call(who, "support", "POST", { ticketId: C(n), action: "confirm" }), reopen = (who, n, key = KEY(n), more) => call(who, "support", "POST", { ticketId: C(n), action: "reopen", ...(key && { sendKey: key }), ...more }), say = (who, n, body, key) => call(who, "support", "POST", { ticketId: C(n), body, sendKey: key }), cases = (who, n) => call(who, "support", "GET", null, { query: n ? `?id=${C(n)}` : "" });
const at = (n) => one("select status s,client_id c,project_id p,accepted_at is not null a,declined_at is not null d,deleted_at is not null x from quotes where id=$1", [Q(n)]), kase = (n) => one("select status s,user_confirmed u,last_reply_role r,(select count(*)::int from support_ticket_messages m where m.ticket_id=t.id) m from support_tickets t where id=$1", [C(n)]);
/** Supabase takes the change, and its answer is lost; or it does not even arrive. */
const lost = () => { s.slow = { after: () => { throw new Error("lost"); } }; }, never = () => { s.slow = { before: () => { throw new Error("down"); } }; };
const applied = () => s.asked.filter((x) => x === "area_apply").length;

/** What every way of being on or off must give. */
async function everything() {
  const out = [], run = async (r) => { r = await r; out.push([r.status, r.error ?? null, r.deleted ?? null, r.quote ? [r.quote.id, r.quote.status ?? null] : null]); };
  for (const [who, action, n] of [[null, "withdraw", 1], [LUIS, "accept", 1], [OTHER, "withdraw", 1], [ANA, "withdraw", 1], [OWNER, "accept", 1], [OWNER, "delete", 1], [ANA, "delete", 2], [OTHER, "delete", 2], [ANA, "accept", 4], [ANA, "accept", 5], [OWNER, "withdraw", 5], [ANA, "accept", 8], [ANA, "accept", 77], [OWNER, "delete", 7], [OWNER, "inventada", 1],
    [ANA, "accept", 1], [ANA, "accept", 1], [OWNER, "withdraw", 1], [ANA, "decline", 3], [OWNER, "delete", 2], [OWNER, "delete", 2], [LUIS, "accept", 10]]) await run(act(who, action, n));
  await run(act(OWNER, "withdraw", 6)); await run(act(ANA, "accept", 4, {}, { headers: { origin: "https://otro.test" } })); await run(act(OTHER, "attach", 11, { projectId: JOB })); await run(act(ANA, "accept", 11));
  for (const [who, n] of [[null, 1], [LUIS, 1], [OWNER, 1], [ANA, 6], [ANA, 77]]) { await run(confirm(who, n)); await run(reopen(who, n)); }
  await run(confirm(ANA, 1)); await run(confirm(ANA, 1)); await run(reopen(OWNER, 2)); await run(reopen(OWNER, 2)); await run(confirm(ANA, 5)); await run(reopen(LUIS, 4, KEY(4), { body: "Sigue igual" })); await run(say(ANA, 1, "gracias", KEY(90))); await run(reopen(ANA, 7, null));
  return out;
}
const kept = async () => [await many("select id,status,client_id,project_id,proposal_id,accepted_at is not null a,declined_at is not null d,deleted_at is not null x,client_name,client_phone,client_email,client_cedula,public_code,title,items,notes from quotes order by id"), await many("select id,status,user_confirmed,last_reply_role,email from support_tickets order by id"), await many("select ticket_id,sender_role,sender_id,sender_name,body from support_ticket_messages order by ticket_id,created_at,body")].map(canonical);

test("the same answers and rows off, copying, with the switches of D1 off, comparing, and with D1 first", async () => {
  const all = {};
  for (const mode of ["off", "0", "compare", "1"]) {
    await start(); if (mode !== "off") await on(mode); const out = await everything(); if (mode === "1") { assert.ok(applied() > 5); await settle(); } else assert.equal(applied(), 0);
    if (mode !== "off") { await minute(); await same(mode); } all[mode] = [out, await kept(), [...new Set(sorted(globalThis.__audit))], globalThis.__growth];
    if (mode === "compare") { const n = Object.fromEntries(sql("select k,v from copy_state where area='estados' and (k like 'quotes\\_%' escape '\\' or k like 'cases\\_%' escape '\\')").map((r) => [r.k, +r.v])); assert.ok(n.quotes_same > 8 && n.cases_same > 3, JSON.stringify(n)); assert.equal(n.quotes_db_no ?? 0, 0); assert.equal(n.cases_db_no ?? 0, 0); }
  }
  for (const mode of ["0", "compare", "1"]) assert.deepEqual(all[mode], all.off, mode);
  assert.deepEqual(all.off[0].slice(0, 22).map((r) => r[0]), [401, 403, 403, 403, 403, 409, 403, 403, 409, 409, 409, 409, 404, 404, 400, 200, 409, 409, 200, 200, 404, 200]);
});

test("nothing of a person is in what this adds to D1: names, phones, e-mails, identity numbers, links, texts", async () => {
  await on(); never(); await act(ANA, "accept", 1); never(); await act(OWNER, "delete", 2); never(); await reopen(ANA, 1);
  assert.deepEqual(Object.keys(app.TABLES.quote_states), ["id", "professional_id", "maker_id", "client_id", "project_id", "status", "valid_until", "accepted_at", "declined_at", "updated_at", "pro"]); assert.deepEqual(Object.keys(app.TABLES.case_states), ["id", "user_id", "status", "user_confirmed", "last_reply_at", "last_reply_role"]);
  for (const t of ["quote_states", "case_states"]) assert.deepEqual((await many(`select column_name c from information_schema.columns where table_name='${t}'`)).map((r) => r.c).sort(), Object.keys(app.TABLES[t]).sort());
  assert.equal(pending().length, 3); for (const t of ["quote_states", "case_states", "pending_writes", "first_actions", "refused_changes"]) { const text = JSON.stringify(sql(`select * from ${t}`)); for (const x of [PHONE, MAIL, "101110111", "secreto", "Cliente", "Persona", "Nombre", "Pintura", "Sala", "Asunto", "Listo", "reabrir"]) assert.ok(!text.includes(x), `${t}: ${x}`); }
  // Neither a case without an account nor an identity review.
  assert.deepEqual(sql("select id from case_states order by id").map((r) => r.id), [1, 2, 3, 4, 7].map(C)); await settle(); await minute(); await same();
});

test("another account cannot, in any way, nor learn of it; also if D1 said that it could", async () => {
  await on(); const before = await kept();
  for (const who of [LUIS, OTHER, ADMIN, null]) { for (const a of ["withdraw", "detach", "delete", "accept", "decline"]) for (const n of [1, 2]) assert.ok((await act(who, a, n)).status >= 401); assert.ok((await confirm(who, 1)).status >= 401); assert.ok((await reopen(who, 1)).status >= 401); }
  assert.deepEqual(await kept(), before); assert.equal(applied(), 0); assert.deepEqual(sql("select * from first_actions"), []);
  globalThis.__d1.sql.exec(`update quote_states set client_id='${LUIS}' where id='${Q(3)}'`); assert.equal((await act(LUIS, "accept", 3)).status, 403); assert.deepEqual(await kept(), before); await minute(); globalThis.__d1.sql.exec("delete from first_actions"); s.asked.length = 0;
  // The copy is wrong about whose it is: Supabase asks again, and whoever waited hears the answer of always.
  globalThis.__d1.sql.exec(`update quote_states set maker_id='${OTHER}' where id='${Q(1)}';update case_states set user_id='${LUIS}' where id='${C(1)}'`);
  assert.equal((await act(OTHER, "withdraw", 1)).status, 403); assert.equal((await confirm(LUIS, 1)).status, 404); assert.equal(applied(), 2); assert.deepEqual(await kept(), before); assert.deepEqual(sql("select * from refused_changes"), []); await same();
  // What waits is only seen by whoever had it.
  never(); assert.equal((await act(OWNER, "detach", 1)).status, 200); assert.equal(pending().length, 1); assert.ok(!(await list(ANA)).quotes.some((q) => q.id === Q(1))); assert.ok(!(await list(LUIS)).quotes.some((q) => q.id === Q(1))); assert.equal((await list(OWNER)).quotes.find((q) => q.id === Q(1)).project_id, null); assert.ok(!(await list(OWNER, `?projectId=${JOB}`)).quotes.some((q) => q.id === Q(1)));
  never(); await reopen(ANA, 1); assert.deepEqual((await cases(LUIS)).tickets.map((t) => t.id), [C(4)]); assert.equal((await cases(LUIS, 1)).status, 404);
});

test("a closed account gains nothing: what waited of it is refused when it arrives", async () => {
  await on(); never(); await act(ANA, "accept", 1); never(); await act(OWNER, "delete", 2); await admin(`update profiles set is_disabled=true where id in('${ANA}','${OWNER}')`); await settle();
  assert.deepEqual([(await at(1)).s, (await at(2)).x], ["sent", false]); await minute(); await same(); assert.equal((await act(ANA, "accept", 3)).status, 403); assert.equal((await at(3)).s, "sent");
});

test("two taps in the same millisecond are noted once", async (t) => {
  await on(); const now = Date.now(); t.mock.method(Date, "now", () => now);
  for (const r of [...await Promise.all([reopen(ANA, 1), reopen(ANA, 1)]), await reopen(ANA, 1)]) assert.equal(r.status, 200);
  assert.equal(globalThis.__audit.filter((a) => a[0] === "support.reopen").length, 1);
});

test("a double tap, a retry and a lost answer are one, for the client and the professional", async () => {
  await on(); const twice = await Promise.all([act(ANA, "accept", 1), act(ANA, "accept", 1)]); assert.ok(twice.some((r) => r.status === 200)); assert.deepEqual(await at(1), { s: "accepted", c: ANA, p: JOB, a: true, d: false, x: false });
  for (const cut of [lost, never]) { await start(); await on(); cut(); assert.equal((await reopen(ANA, 1)).status, 200); assert.equal((await reopen(ANA, 1)).status, 200); await settle(); await reopen(ANA, 1); assert.deepEqual(await kase(1), { s: "in_progress", u: false, r: "user", m: 2 }); assert.equal(globalThis.__audit.filter((a) => a[0] === "support.reopen").length, 1); await minute(); await same(); }
  await Promise.all([reopen(OWNER, 2, KEY(20)), reopen(OWNER, 2, KEY(20))]); assert.equal((await kase(2)).m, 2); assert.equal((await one("select sender_name n from support_ticket_messages where ticket_id=$1 and sender_role='user'", [C(2)])).n, "Persona 3");
  // The switch goes back between the first time and the retry: the key is the same in the two.
  await start(); await on(); lost(); await reopen(ANA, 1); set("cases", "0"); age(); assert.equal((await reopen(ANA, 1)).status, 200); assert.equal((await kase(1)).m, 2); await same();
  // A key of another message.
  await start(); await on(); await say(ANA, 3, "hola", KEY(33)); await admin(`update support_tickets set status='resolved' where id='${C(3)}'`); await minute(); assert.equal((await reopen(ANA, 3, KEY(33))).status, 409); assert.equal((await kase(3)).m, 2); await minute(); await same();
});

test("Supabase down: nothing is lost, it is seen as it is now, and it arrives once and in order", async () => {
  await on(); s.down = true; assert.equal((await act(ANA, "accept", 1)).status, 200); assert.equal((await act(OWNER, "detach", 3)).status, 200); assert.equal((await act(OWNER, "delete", 3)).status, 200); assert.equal((await act(OWNER, "delete", 2)).status, 200); assert.equal((await confirm(ANA, 1)).status, 200); assert.equal((await reopen(OWNER, 2)).status, 200);
  assert.ok((await act(ANA, "decline", 1)).status >= 500); assert.equal(pending().length, 5); s.down = false; assert.equal((await at(1)).s, "sent");
  const quotes = (await list(OWNER)).quotes, mine = (n) => quotes.find((q) => q.id === Q(n)); assert.equal(mine(1).status, "accepted"); assert.ok(mine(1).accepted_at); assert.equal(mine(1).client_phone, PHONE); assert.equal(mine(2), undefined); assert.equal(mine(3), undefined);
  assert.equal((await list(ANA, `?projectId=${JOB}`)).quotes.find((q) => q.id === Q(1)).status, "accepted"); assert.ok(!(await list(ANA)).quotes.some((q) => q.id === Q(3)));
  assert.equal((await cases(ANA)).tickets.find((t) => t.id === C(1)).user_confirmed, true); assert.equal((await cases(OWNER, 2)).ticket.status, "in_progress");
  // Whoever has the link.
  assert.deepEqual(await app.quotesNow([{ id: Q(2), status: "sent" }], null), []); assert.equal((await app.quotesNow([{ id: Q(1), status: "sent" }], null))[0].status, "accepted");
  await settle(); assert.deepEqual([(await at(1)).s, (await at(2)).x, (await at(3)).x, (await at(3)).c, (await kase(1)).u, (await kase(2)).s], ["accepted", true, true, null, true, "in_progress"]); await minute(); await same(); assert.deepEqual(sql("select * from refused_changes"), []);
});

test("D1 down: nobody saves over what may wait there, and a written answer to support is saved all the same", async () => {
  await on(); globalThis.__d1.down = true; for (const r of [await act(ANA, "accept", 1), await act(OWNER, "delete", 2), await confirm(ANA, 1), await reopen(ANA, 1)]) assert.equal(r.status, 503);
  assert.equal((await say(ANA, 3, "sigue igual", KEY(1))).status, 200); assert.equal((await list(OWNER)).quotes.length, 8); assert.equal((await cases(ANA)).tickets.length, 4); globalThis.__d1.down = false; assert.equal((await at(1)).s, "sent"); await minute(); await same();
  // Without the variables D1 is not even asked.
  VARS.forEach((k) => delete process.env[k]); const n = globalThis.__d1.queries; assert.equal((await act(ANA, "accept", 1)).status, 200); assert.equal((await confirm(ANA, 1)).status, 200); await list(ANA); await cases(ANA); assert.equal(globalThis.__d1.queries, n);
});

test("two people at once over the same quote: one of the two, and the other hears it", async () => {
  await on(); const r = await Promise.all([act(ANA, "accept", 1), act(OWNER, "withdraw", 1)]); assert.deepEqual(r.map((x) => x.status).sort(), [200, 409]); assert.equal((await at(1)).s, r[0].status === 200 ? "accepted" : "withdrawn"); await minute(); await same();
  // Supabase had another change that the copy does not know, and nobody waits any more: it stays as Supabase has it, and whoever did it hears it once.
  never(); await act(ANA, "accept", 3); await admin(`update quotes set status='withdrawn',updated_at=now() where id='${Q(3)}'`); await settle(); assert.equal((await at(3)).s, "withdrawn"); await minute(); await same();
  // From another site it is not even asked of D1.
  const before = sql("select * from first_actions").length; assert.equal((await act(ANA, "decline", 8, {}, { headers: { origin: "https://otro.test" } })).status, 403); assert.equal((await act(LUIS, "accept", 10, {}, { headers: { origin: "https://otro.test" } })).status, 403); assert.equal(sql("select * from first_actions").length, before); assert.equal((await at(10)).s, "sent");
  // The notice could not be made: it is told in another minute.
  globalThis.__noNotice = true; assert.equal(await app.tellRefusedStates(db), 0); globalThis.__noNotice = false;
  assert.equal(await app.tellRefusedStates(db), 1); assert.equal(await app.tellRefusedStates(db), 0); assert.deepEqual(globalThis.__notices.map((n) => [n.user_id, n.data.link]), [[ANA, `/solicitudes/${JOB}`]]); assert.ok(!JSON.stringify(globalThis.__notices).includes("Pintura"));
});

test("the client accepts what they saw: with another price in Supabase, still waiting for an answer, it is not accepted; and half of what waited is not done again", async () => {
  await on(); never(); await act(ANA, "accept", 1); await admin(`update quotes set total=9000,updated_at=now() where id='${Q(1)}'`); await settle(); assert.equal((await at(1)).s, "sent"); await minute(); await same();
  // Six hours without being able to say it.
  globalThis.__noNotice = true; assert.equal(await app.tellRefusedStates(db, Date.now() + 5 * 3_600_000), 0); assert.equal(sql("select * from refused_changes").length, 1); assert.equal(await app.tellRefusedStates(db, Date.now() + 7 * 3_600_000), 0); assert.deepEqual(sql("select * from refused_changes"), []); globalThis.__noNotice = false;
  // The first of two arrives and its answer is lost: the second goes on from there.
  lost(); await act(OWNER, "detach", 3); await act(OWNER, "delete", 3); await settle(); assert.deepEqual([(await at(3)).p, (await at(3)).x], [null, true]); await minute(); await same(); assert.deepEqual(sql("select * from refused_changes"), []);
});

test("the team answers while the person says that it is solved: the case stays open; and opening it again is never lost", async () => {
  const team = (n) => admin(`update support_tickets set status='in_progress',user_confirmed=false,last_reply_at=now(),last_reply_role='admin' where id='${C(n)}'`);
  await on(); never(); await confirm(ANA, 1); await team(1); await settle(); assert.deepEqual([(await kase(1)).s, (await kase(1)).u], ["in_progress", false]); assert.equal(await app.tellRefusedStates(db), 1); assert.equal(globalThis.__notices[0].data.link, `/dashboard/cliente?tab=soporte&ticket=${C(1)}`);
  // It answered and closed it again: what the person says is about what they had read.
  never(); await confirm(LUIS, 4); await team(4); await admin(`update support_tickets set status='resolved' where id='${C(4)}'`); await settle(); assert.equal((await kase(4)).u, false); await minute(); await same();
  never(); await reopen(OWNER, 2); await team(2); await settle(); assert.deepEqual(await kase(2), { s: "in_progress", u: false, r: "user", m: 2 }); await minute(); await same();
  // Closing by silence never looks at what may wait here: these two start from a case that is already solved.
  never(); await reopen(ANA, 7); await admin("update support_tickets set last_reply_at=now()-interval '9 days' where last_reply_role='admin'"); await app.cerrarCasosSinRespuesta().catch(() => {}); assert.ok(!globalThis.__mail.some((k) => k.includes(C(7)))); await settle(); assert.equal((await kase(7)).s, "in_progress");
  // The case is deleted by the team meanwhile.
  never(); await confirm(LUIS, 4); await admin(`delete from support_tickets where id='${C(4)}'`); await settle(); assert.deepEqual(pending(), []); assert.deepEqual(sql("select id from case_states where id=?", C(4)), []);
});

test("what is written in Supabase waits for what D1 saved of the same quote or case", async () => {
  await on(); never(); await act(OWNER, "delete", 2); age(); assert.equal((await call(OWNER, "quotes", "POST", { documentId: Q(2), clientName: "Otra", items: [{ description: "Techo", quantity: 1, unit_price: 5 }] })).status, 409); assert.equal((await at(2)).x, true); assert.deepEqual(pending(), []);
  s.slow = { before: () => { throw new Error("down"); } }; await act(OWNER, "delete", 6); s.slow = { before: () => { throw new Error("down"); } }; age(); assert.equal((await call(OWNER, "quotes", "POST", { documentId: Q(6), clientName: "Otra", items: [{ description: "Techo", quantity: 1, unit_price: 5 }] })).status, 503); await settle(); assert.equal((await one("select client_name n from quotes where id=$1", [Q(6)])).n, "Cliente 6");
  never(); await confirm(ANA, 1); age(); assert.equal((await say(ANA, 1, "una cosa más", KEY(5))).status, 200); assert.deepEqual([(await kase(1)).s, (await kase(1)).u, (await kase(1)).m], ["in_progress", false, 2]); assert.deepEqual(sql("select * from refused_changes"), []); await minute(); await same();
  // Out of the request and into it again, and out once more: three changes.
  assert.equal((await act(OWNER, "detach", 1)).status, 200); assert.equal((await act(OWNER, "attach", 1, { projectId: JOB })).status, 200); await minute(); assert.equal((await act(OWNER, "detach", 1)).status, 200); assert.equal((await at(1)).p, null); await minute(); await same();
});

test("a quote of Pro, an expired one, an old copy or a sanctioned doubt goes to the route as always", async () => {
  await on(); assert.equal((await act(ANA, "accept", 4)).status, 409); assert.equal((await act(ANA, "accept", 8)).status, 409); assert.equal((await act(OWNER, "withdraw", 8)).status, 200); assert.equal(applied(), 0);
  // It becomes one of Pro while it waits.
  never(); await act(ANA, "accept", 1); await many("insert into pro_quote_choices values($1)", [Q(1)]); await settle(); assert.equal((await at(1)).s, "sent"); await minute(); await same(); assert.equal(sql("select pro from quote_states where id=?", Q(1))[0].pro, 1);
  set("fresh_at", Date.now() - 20 * 60_000); const n = applied(); assert.equal((await act(ANA, "accept", 3)).status, 200); assert.equal(applied(), n); assert.equal((await at(3)).s, "accepted");
  // A profile that passes to another account takes its quotes with it.
  await minute(); await admin(`update professionals set profile_id='${LUIS}' where id='${PRO2}'`); await minute(); await same(); assert.equal(sql("select maker_id m from quote_states where id=?", Q(11))[0].m, LUIS);
});

test("going back is immediate and loses nothing; the variable to 0 sends what is left; the account that is deleted leaves nothing", async () => {
  await on(); never(); await act(ANA, "accept", 1); set("quotes", "0"); assert.equal((await list(ANA)).quotes.find((q) => q.id === Q(1)).status, "accepted"); s.asked.length = 0; assert.equal((await act(OWNER, "delete", 2)).status, 200); assert.equal(applied(), 0); await settle(); assert.equal((await at(1)).s, "accepted"); await minute(); await same();
  set("quotes", "1"); never(); await act(ANA, "decline", 3); process.env.STATES_D1_WRITE = "0"; await settle(); await drain(); assert.equal(state("leads"), "0"); assert.equal((await at(3)).s, "declined");
  process.env.STATES_D1_WRITE = "1"; await minute(); await drain(); assert.equal(state("leads"), "1"); never(); await reopen(ANA, 1); await assert.rejects(app.olvidarNegocios(ANA)); age(); await app.olvidarNegocios(ANA); assert.equal((await kase(1)).s, "in_progress"); await app.olvidarEstados(ANA);
  for (const t of ["quote_states", "case_states", "first_actions", "refused_changes", "pending_writes"]) assert.ok(!JSON.stringify(sql(`select * from ${t}`)).includes(ANA), t);
});

test("before and after each migration, and their undo; the functions are only for the service", async () => {
  await start({ sql: false, d1: false }); for (const k of VARS) process.env[k] = "1"; assert.equal((await act(ANA, "accept", 1)).status, 200); assert.equal((await confirm(ANA, 1)).status, 200); await list(ANA);
  await start({ d1: false }); for (const k of VARS) process.env[k] = "1"; assert.equal((await act(ANA, "accept", 1)).status, 200); assert.equal((await reopen(ANA, 1)).status, 200);
  await on().catch(() => {}); await start(); await on(); await act(ANA, "accept", 1); for (const k of ["quotes", "cases"]) set(k, "0");
  globalThis.__d1.sql.exec(read("docs/infra/rollback/d1_0070_states_first.sql")); await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/925_states_from_d1.sql")); await s.pg.exec("set role service_role"); assert.equal((await act(ANA, "decline", 3)).status, 200); assert.equal((await confirm(ANA, 1)).status, 200); await list(ANA);
  await s.pg.exec("reset role"); await s.pg.exec(migration("925")); globalThis.__d1.sql.exec(read(`cloudflare/d1/datos/migrations/${FILE}.sql`)); await s.pg.exec("set role service_role"); await on(); await act(OWNER, "delete", 2); await same();
  const fns = await many("select p.proname n,p.proconfig c,has_function_privilege('anon',p.oid,'execute') a,has_function_privilege('authenticated',p.oid,'execute') u from pg_proc p where proname in('apply_quote_states','apply_case_states','area_sync_note_maker')"); assert.equal(fns.length, 3); for (const f of fns) assert.deepEqual([f.a, f.u, /search_path/.test(String(f.c))], [false, false, true], f.n);
  for (const t of ["quote_states", "case_states"]) for (const r of ["anon", "authenticated"]) assert.equal((await one(`select has_table_privilege('${r}','${t}','select') x`)).x, false);
});

/** 950 over these tables: of "Mi negocio" (299, 301), only that they exist. Its own part is in cotizacion-por-enlace.test.mjs. */
const with950 = async () => { await s.pg.exec(`reset role;set check_function_bodies=off;create table pro_private_estimate_publications(id uuid primary key);create table pro_work(user_id uuid,"externalQuoteId" text,cancelled boolean);create table pro_invoice_drafts(user_id uuid,quote_origin_key text,source_kind text,source_id text);
  grant all on pro_work,pro_invoice_drafts,pro_private_estimate_publications to service_role;${migration("950")};set role service_role`); };
const post = (who, route, body, headers = {}) => whose.run(who && { id: who }, async () => {
  const r = await app[route].POST(new NextRequest(`https://site.test/api/quotes/${route}`, { method: "POST", headers: { host: "site.test", origin: "https://site.test", "content-type": "application/json", ...headers }, body: JSON.stringify(body) }));
  await Promise.all(globalThis.__later.splice(0)); return { ...(await r.json()), status: r.status };
});
const LINK = (n) => `codigo${n}secreto`, seenOf = async (n) => (await one("select to_json(updated_at)#>>'{}' v from quotes where id=$1", [Q(n)])).v;

test("answered by its link or written down by the business: the same off and with D1 first; neither another account nor somebody without the link", async () => {
  const all = {};
  for (const mode of ["off", "0", "1"]) {
    await start(); await with950(); if (mode !== "off") await on(mode); const out = [], note = (r) => { out.push([r.status, r.reason ?? null, r.answer ?? r.quote?.answer?.answer ?? null]); return r; };
    const say2 = async (body, headers) => note(await post(null, "linkAnswer", { code: LINK(2), action: "accept", seen: await seenOf(2), name: "Ana", ...body }, headers)), own = async (who, n, action = "accept") => note(await post(who, "ownAnswer", { id: Q(n), action, ...(action === "accept" ? { method: "phone" } : {}) }));
    // Without the link: the id, a code that is not, one of an account, a deleted one, another site.
    for (const code of [Q(2), "codigo2", "codigo0secreto", LINK(7)]) assert.equal((await say2({ code })).status, 404, code);
    assert.equal((await say2({ code: LINK(1), seen: await seenOf(1) })).reason, "account"); assert.equal((await say2({}, { origin: "https://otro.test" })).status, 403);
    assert.equal((await say2({ name: " " })).reason, "name"); assert.equal((await say2({ seen: "2020-01-01T00:00:00Z" })).reason, "changed");
    // Another account, a client and nobody cannot write it down.
    for (const [who, status] of [[null, 401], [OTHER, 404], [ANA, 404]]) assert.equal((await own(who, 2)).status, status);
    assert.equal((await at(2)).s, "sent"); assert.deepEqual([globalThis.__notices.length, globalThis.__audit.length], [0, 0]);
    // Accepted: twice is once, and one notice.
    const first = await say2(); assert.deepEqual([first.status, first.answer, Object.keys(first).sort()], [200, "accepted", ["answer", "at", "status"]]); assert.equal((await say2()).at, first.at);
    assert.equal(new Set(globalThis.__notices.map((x) => x.llave)).size, 1); assert.deepEqual([globalThis.__notices[0].user_id, globalThis.__notices[0].type, globalThis.__notices[0].data.link], [OWNER, "quote_accepted", `/dashboard/profesional?tab=quotes&ver=${Q(2)}`]);
    assert.deepEqual([...new Set(globalThis.__mail)], [globalThis.__notices[0].llave]); assert.ok(!JSON.stringify(globalThis.__notices).includes(PHONE) && !JSON.stringify(globalThis.__notices).includes(MAIL));
    const mine = (await list(OWNER)).quotes.find((q) => q.id === Q(2)); assert.deepEqual([mine.status, mine.answer.answer, mine.answer.source, mine.answer.name], ["accepted", "accepted", "link", "Ana"]);
    assert.equal((await say2({ action: "decline" })).reason, "answered"); assert.equal((await own(OWNER, 2, "undo")).status, 409);
    // By the business, and back; then the client says no.
    const wrote = await own(OWNER, 6); assert.deepEqual([wrote.status, wrote.quote.status, wrote.quote.answer.source, wrote.quote.answer.method], [200, "accepted", "business", "phone"]); assert.equal((await own(OTHER, 6, "undo")).status, 404);
    const undone = await own(OWNER, 6, "undo"); assert.deepEqual([undone.status, undone.quote.status, undone.quote.answer], [200, "sent", null]); assert.equal((await own(OWNER, 1)).status, 409);
    assert.equal(note(await post(null, "linkAnswer", { code: LINK(6), action: "decline", seen: await seenOf(6) })).answer, "declined"); assert.equal((await at(6)).s, "declined");
    // Withdrawn a moment ago, and Supabase does not have it yet.
    if (mode === "1") never(); assert.equal((await act(OTHER, "withdraw", 11)).status, 200); const late = async () => post(null, "linkAnswer", { code: LINK(11), action: "accept", seen: await seenOf(11), name: "Ana" });
    // While the withdrawal waits it is not accepted: it is asked to try again.
    if (mode === "1") { assert.equal((await late()).status, 503); assert.equal((await at(11)).s, "sent"); age(); } assert.equal(note(await late()).reason, "withdrawn", mode);
    all[mode] = out; if (mode !== "off") { await settle(); await minute(); await same(mode); }
  }
  for (const mode of ["0", "1"]) assert.deepEqual(all[mode], all.off, mode);
});

test("without 950, nothing of its answers is offered and the rest is the same; and after taking it away", async () => {
  assert.equal((await post(null, "linkAnswer", { code: LINK(2), action: "accept", seen: await seenOf(2), name: "Ana" })).status, 503); assert.equal((await post(OWNER, "ownAnswer", { id: Q(2), action: "accept", method: "phone" })).status, 503);
  assert.ok((await list(OWNER)).quotes.every((q) => !("answer" in q))); assert.equal((await at(2)).s, "sent");
  await with950(); const rows = (await list(OWNER)).quotes; assert.equal(rows.find((q) => q.id === Q(2)).answer, null); assert.ok(!("answer" in rows.find((q) => q.id === Q(1)))); assert.ok((await list(ANA)).quotes.every((q) => !("answer" in q)));
  assert.equal((await post(OWNER, "ownAnswer", { id: Q(2), action: "accept", method: "phone" })).status, 200);
  await admin(read("docs/infra/rollback/950_quote_link_answers.sql")); assert.equal((await at(2)).s, "accepted"); assert.ok((await list(OWNER)).quotes.every((q) => !("answer" in q))); assert.equal((await act(ANA, "accept", 1)).status, 200);
});

test("what each action asks of Supabase", async () => {
  const table = {}, count = async (mode, name, work) => { s.asked.length = 0; const r = await work(); assert.equal(r.status, 200, `${mode} ${name}`); (table[name] ??= {})[mode] = s.asked.filter((x) => x !== "area_changes").length; };
  for (const mode of ["off", "1"]) { await start(); if (mode === "1") await on(); await count(mode, "accept", () => act(ANA, "accept", 1)); await count(mode, "withdraw", () => act(OWNER, "withdraw", 3)); await count(mode, "delete", () => act(OWNER, "delete", 2)); await count(mode, "confirm", () => confirm(ANA, 1)); await count(mode, "reopen", () => reopen(OWNER, 2)); }
  if (process.env.MEDIR) process.stdout.write(`${JSON.stringify(table)}\n`); for (const [name, t] of Object.entries(table)) { assert.equal(t["1"], ["accept", "withdraw", "delete"].includes(name) ? 2 : 1, name); assert.ok(t.off > 2, name); }
});
