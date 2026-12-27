// Run: node --test tests/direct-chat/push-directo.test.mjs      (COUNT=1 prints what each push asks of Supabase)
// The push of a notice that D1 saved first, straight to the object of its person (docs/infra/push-directo.md): the one door, the route of the queue and the real object in workerd, over 167, 201,
// 806, 807, 808, 823, 837, 843, 845 and 923 on an in-memory Postgres and the real D1 tables on SQLite. Only the provider is invented. Never a hosted database.
import assert from "node:assert/strict";
import { enLaFuente, tablasDe } from "./_fuente.mjs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { HOST, bundler, client, d1, migration, part, queue, read, uid } from "./_d1-primero.mjs";

const [ANA, LUIS, CERO] = [1, 2, 4].map(uid), SECRETO = "secreto-de-prueba-secreto-de-prueba-1", TOKEN = { ana: "token-secreto-de-ana", luis: "token-secreto-de-luis" };
const V = ["NOTICES_D1_SYNC", "NOTICES_D1_READ", "NOTICES_D1_WRITE", "TIEMPO_REAL_AVISOS", "APP_PHONES_D1_SYNC", "APP_PHONES_D1_READ", "PUSH_COLA_DO"];
Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL: `https://${HOST}`, PUSH_DELIVERY_ENABLED: "true", PUSH_WORKER_SECRET: SECRETO });
const say = console.log; let logged = []; console.error = console.warn = (...a) => { logged.push(a.map(String).join(" ")); if (process.env.VER) process.stderr.write(`${a.join(" ")}\n`); }; console.log = () => {};
const pausa = (ms) => new Promise((r) => setTimeout(r, ms)), hasta = async (listo, que, ms = 9000) => { for (const fin = Date.now() + ms; Date.now() < fin; await pausa(20)) if (await listo()) return; assert.fail(`waited too long: ${que}`); };
const HOUR = 3_600_000;

const bundle = bundler({
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{DATOS_D1:globalThis.__d1,...globalThis.__env},ctx:{waitUntil:(p)=>{globalThis.__later.push(p)}}});",
  "@/lib/realtime/emitir": "export const avisar=()=>{},avisarCopiado=()=>{};", "next/server": "export class NextResponse extends Response{};",
  // The other things that the route does.
  ...Object.fromEntries([["direct-chat/buzon", "atenderBuzones"], ["projects/propuesta-primero", "contarPropuestasEnEspera"], ["jobs/postular-primero", "contarPostulacionesEnEspera"], ["reviews/resena-primero", "contarResenasEnEspera"], ["directory/reply-write", "tellRepliesLeft"], ["reviews/votos-rechazados", "contarVotosRechazados"], ["directory/community-write", "tellRefused"], ["notifications/del-sitio", "contarNotas"]].map(([f, n]) => [`@/lib/${f}`, `export const ${n}=async()=>0;`])),
  "@/lib/push/firebase-admin": "export const getFirebaseMessaging=()=>({sendEachForMulticast:(m)=>globalThis.__proveedor(m)});export const verifyFirebasePushCredentials=async()=>{};export class FirebasePushReadinessError extends Error{};",
});
const app = await bundle(`export * from './src/lib/data-d1/sync';export * from './src/lib/data-d1/tables';export * as first from './src/lib/data-d1/first';export {avisar as dar} from './src/lib/notifications/avisar';
 export {drainPushOutbox} from './src/lib/push/worker';export * as directo from './src/lib/push/directo';export {POST} from './src/app/api/internal/push/drain/route';export {runPushDues} from './src/lib/projects/propuestas-minuto';export {esDirecto,envioDirecto} from './src/lib/push/cola-reglas';`);

const base = await (async () => {
  const pg = new PGlite();
  await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create schema auth;grant usage on schema auth to service_role;
   create function auth.uid() returns uuid language sql as $$ select null::uuid $$;create function auth.role() returns text language sql as $$ select 'service_role' $$;
   create table profiles(id uuid primary key,full_name text,avatar_url text,role text default 'client',is_disabled boolean default false);create table professionals(id uuid primary key,profile_id uuid,business_name text);
   create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(id) on delete cascade,type text not null,title text not null,message text not null,data jsonb,read boolean not null default false,created_at timestamptz not null default now());
   create table direct_conversations(id uuid primary key,client_id uuid,professional_profile_id uuid,client_unread_count int not null default 0,professional_unread_count int not null default 0,client_deleted_at timestamptz,professional_deleted_at timestamptz);
   create table direct_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid,sender_id uuid,body text,attachment_urls jsonb default '[]',card jsonb);
   create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid references profiles(id) on delete cascade,token text,platform text,device_id text,app_version text,is_active boolean default true,last_seen_at timestamptz,updated_at timestamptz,created_at timestamptz default now(),unique(user_id,platform,token));`);
  for (const n of ["167", "201", "806", "807"]) await pg.exec(migration(n));
  await pg.exec("grant all on all tables in schema public to service_role;");
  for (const area of ["catalogo", "eventos", "correo", "auditoria"]) for (const t of tablasDe(app.AREAS, area)) await pg.exec(`create table ${t}(${Object.keys(enLaFuente(app.TABLES, app.WITHDRAWN_COLUMNS, t)).map((c) => `${c} text`)})`);
  await pg.exec(migration("808")); const m809 = migration("809");
  for (const x of [/alter table public\.area_sync_tables add column cols text\[\];/, /drop function public\.area_sync_sql\(text\);/, /create function public\.area_sync_sql[\s\S]*?\nend \$\$;/]) await pg.exec(part(m809, x));
  await pg.exec(part(migration("813"), /create function public\.area_sync_pending[\s\S]*?\$\$;/)); await pg.exec(part(migration("814"), /create function public\.area_sync_note_view\(\)[\s\S]*?\nend \$\$;/));
  await pg.exec(migration("823")); await pg.exec(part(migration("837"), /create function public\.area_apply[\s\S]*?\nend \$\$;/).concat("grant execute on function public.area_apply(text[],jsonb,timestamptz) to service_role;")); await pg.exec(migration("843")); await pg.exec(migration("845"));
  await pg.exec(part(migration("848"), /create or replace function public\.area_sync_pending[\s\S]*?\nend \$\$;/));
  const without = await pg.dumpDataDir("none"); await pg.exec(migration("923")); const full = await pg.dumpDataDir("none"); await pg.close(); return { without, full };
})();

// ── The object, with short waits ──
const objeto = (await build({ stdin: { contents: `import worker, { ColaDePush as Base } from "./cloudflare-worker-push.js";
  export class ColaDePush extends Base { espera() { return 100; } async ver() { return this.sql("select * from cola order by nacio, envio").toArray(); } }
  export default worker;`, resolveDir: process.cwd() }, bundle: true, write: false, format: "esm", target: "es2022", external: ["cloudflare:workers"] })).outputFiles[0].text
  .replace(/PREGUNTA_MS = [^;]+;/, "PREGUNTA_MS = 300;").replace(/SIN_ATENDER_MS = [^;]+;/, "SIN_ATENDER_MS = 150;");
const pedidos = [], pedir = (cuerpo, secreto = SECRETO) => app.POST(new Request("https://sitio.test/api/internal/push/drain", { method: "POST", headers: secreto ? { authorization: `Bearer ${secreto}` } : {}, body: JSON.stringify(cuerpo) }));
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{ name: "push", modules: true, script: objeto, compatibilityDate: "2026-07-29", bindings: { SITIO_URL: "https://sitio.test", PUSH_WORKER_SECRET: SECRETO }, durableObjects: { PUSH_COLA: { className: "ColaDePush", useSQLite: true } },
  serviceBindings: { SITIO: async (request) => { const cuerpo = await request.json(), res = await pedir(cuerpo), texto = await res.text(); pedidos.push(JSON.stringify(cuerpo), texto); return new Response(texto, { status: res.status }); } } }] }));
const cola = await mf.getDurableObjectNamespace("PUSH_COLA"), de = (quien) => cola.get(cola.idFromName(quien)), enObjeto = async (quien) => JSON.parse(JSON.stringify(await de(quien).ver()));

const s = { pg: null, asked: [], down: false, slow: null }, { state, set, pending, age } = queue("avisos");
let sonaron, contesta;
globalThis.__proveedor = async (m) => ({ responses: await Promise.all(m.tokens.map(async (token) => { sonaron.push([token, m.notification.title]); return contesta(token); })) });
const many = async (sql, args) => (await s.pg.query(sql, args)).rows, sql = (text, ...args) => globalThis.__d1.sql.prepare(text).all(...args);
const rpc = async (name, a) => { const r = await globalThis.__db.rpc(name, a); if (r.error) throw new Error(`${name} ${r.error.message}`); return r.data; };
const start = async (dir = base.full) => {
  V.forEach((k) => delete process.env[k]); Object.assign(s, { down: false, slow: null, asked: [] }); logged = []; sonaron = []; pedidos.length = 0; contesta = async () => ({ success: true, messageId: "m" });
  await s.pg?.close(); s.pg = new PGlite({ loadDataDir: dir });
  await s.pg.exec(`set timezone='UTC';insert into profiles(id,full_name,avatar_url) values('${ANA}','Ana Ejemplo','https://fotos.test/ana.jpg'),('${LUIS}','Luis Ejemplo','https://fotos.test/luis.jpg'),('${CERO}','Sin aplicación',null);
   insert into user_push_tokens(user_id,token,platform) values('${ANA}','${TOKEN.ana}','android'),('${LUIS}','${TOKEN.luis}','ios');set role service_role`);
  const usual = client(s, "admin", "notifications");
  // The two functions of the queue answer rows, or take a list as JSON.
  globalThis.__db = { ...usual, rpc: async (name, a) => {
    if (!/notification_push_outbox$/.test(name)) return usual.rpc(name, a);
    s.asked.push(name); if (s.down) return { data: null, error: { message: "down" } };
    const k = Object.keys(a), rows = await many(`select * from public.${name}(${k.map((x, i) => `${x}=>$${i + 1}`)})`, k.map((x) => (Array.isArray(a[x]) ? JSON.stringify(a[x]) : a[x]))); return { data: name.startsWith("finish") ? Object.values(rows[0])[0] : rows, error: null };
  } };
  Object.assign(globalThis, { __d1: d1(["0001_areas", "0014_notices", "0019_favorites", "0024_favorites_first", "0030_notices_first", "0066_push_from_d1"]), __env: {}, __later: [] });
  for (const p of [ANA, LUIS, CERO]) await de(p).borrar();
};
beforeEach(() => start());
after(async () => { await mf.dispose(); await s.pg?.close(); });
const drain = () => app.first.drainFirst(globalThis.__d1, rpc, HOST, process.env), copyPhones = async () => { for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "aparatos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; } set("fresh_at", Date.now(), "aparatos"); };
/** Everything on. `push`: the switch in D1. */
async function on(push = "1", { phones = true } = {}) {
  V.forEach((k) => { if (phones || !k.startsWith("APP_PHONES")) process.env[k] = "1"; }); globalThis.__env = { PUSH_COLA: cola };
  for (let i = 0; i < 5; i++) { const t = Date.now() + i * 60_000, r = await app.syncArea(globalThis.__d1, rpc, "avisos", HOST, () => t); assert.equal(r.reason, undefined); if (r.complete) break; }
  set("fresh_at", Date.now()); if (phones) await copyPhones(); await drain(); assert.equal(state("leads"), "1"); set("scope", "all"); set("push", push); s.asked.length = 0;
}
const later = async () => { while (globalThis.__later.length) await Promise.all(globalThis.__later.splice(0)); };
const dar = (user_id, title, extra = {}) => app.dar(globalThis.__db, { user_id, llave: title, type: "prueba", title, message: "M", data: { link: "/x" }, ...extra });
const dues = () => sql("select * from push_dues order by nacio,envio"), titulos = () => sonaron.map(([, t]) => t).sort();
const fila = () => many("select id,status,last_error,attempts from notification_push_outbox order by created_at");
const vaciar = () => app.drainPushOutbox({ limit: 100 });
/** What the minute does: sends what waits, gives the pushes, and empties the queue. */
const minuto = async (at = Date.now()) => { await drain(); const r = await app.runPushDues(async (request) => pedir(await request.json(), request.headers.get("authorization")?.slice(7)), { DATOS_D1: globalThis.__d1, PUSH_WORKER_SECRET: SECRETO }, {}, at); await vaciar().catch((e) => { if (!s.down) throw e; }); return r; };
const quieto = async (n) => { await hasta(() => sonaron.length >= n, `${n} pushes: ${JSON.stringify(titulos())} ${logged.join("|").slice(0, 300)}`); await minuto(); await pausa(250); assert.equal(sonaron.length, n, JSON.stringify(titulos())); };

test("each notice rings once, right away and without the queue; who has no phone wakes no object", async () => {
  await on(); await dar(ANA, "uno"); await dar(LUIS, "dos", { data: { actor_profile_id: ANA } }); await dar(CERO, "tres"); await dar(ANA, "callado", { data: { push_suppressed: true } }); await later();
  assert.deepEqual([dues(), pending()], [[], []]); await quieto(2); assert.deepEqual(sonaron.sort(), [[TOKEN.ana, "uno"], [TOKEN.luis, "dos"]]);
  const filas = await fila(); assert.deepEqual(filas.map((f) => [f.status, f.last_error, f.attempts]).sort(), [["delivered", "en_objeto", 0], ["delivered", "en_objeto", 0], ["suppressed", null, 0], ["suppressed", null, 0]]);
  assert.ok(filas.filter((f) => f.last_error).every((f) => app.esDirecto(f.id))); assert.deepEqual(await enObjeto(CERO), []); assert.deepEqual((await enObjeto(ANA)).map((x) => x.estado), ["enviado"]);
  // The same fact told again, by several at once: still one.
  await Promise.all([1, 2, 3].map(() => dar(ANA, "uno"))); await Promise.all([1, 2, 3].map(() => dar(ANA, "a la vez"))); await later(); await quieto(3);
});

test("off in any of its switches, and without the binding, the queue sends it as always and D1 notes nothing", async () => {
  for (const caso of ["push 0", "no copy of the phones", "no objects", "no binding", "old copy"]) {
    await start(); await on(caso === "push 0" ? "0" : "1", { phones: caso !== "no copy of the phones" });
    if (caso === "no objects") delete process.env.PUSH_COLA_DO; if (caso === "no binding") globalThis.__env = {}; if (caso === "old copy") set("fresh_at", Date.now() - 11 * 60_000, "aparatos");
    await dar(ANA, caso); await dar(CERO, `${caso} 2`); await later(); assert.deepEqual(dues(), [], caso); assert.deepEqual((await fila()).map((f) => f.status), ["pending", "pending"], caso);
    await vaciar(); await quieto(1); assert.ok((await fila()).every((f) => !app.esDirecto(f.id)), caso);
  }
});

test("a phone of a moment ago, that the copy does not know, rings by the queue; one that was just removed does not ring", async () => {
  await on(); await many("insert into user_push_tokens(user_id,token,platform) values($1,'token-secreto-nuevo','ios')", [CERO]); await many("update user_push_tokens set is_active=false where user_id=$1", [ANA]);
  await dar(CERO, "nuevo"); await dar(ANA, "quitado"); await later(); await vaciar(); await quieto(1); assert.deepEqual(sonaron, [["token-secreto-nuevo", "nuevo"]]);
  await copyPhones(); assert.deepEqual(sql("select id from app_phone_accounts order by id").map((r) => r.id), [LUIS, CERO]); await dar(CERO, "ya conocido"); await later(); await quieto(2); assert.equal((await enObjeto(CERO)).length, 2);
});

test("D1 saved it and did not answer: the notice went also to Supabase, and it rings once, whoever arrives first", async () => {
  for (const orden of ["queue first", "object first"]) {
    await start(); await on(); const real = globalThis.__d1.batch; let una = true;
    globalThis.__d1.batch = async (l) => { const r = await real(l); if (una) { una = false; throw new Error("D1_ERROR: lost"); } return r; };
    await dar(ANA, orden); await later(); assert.equal(pending().length, 1); assert.equal(dues().length, 1);
    if (orden === "queue first") { await vaciar(); await hasta(() => sonaron.length === 1, orden); }
    await minuto(); assert.deepEqual([dues(), pending()], [[], []]); await quieto(1); assert.equal((await many("select count(*)::int n from notifications"))[0].n, 1);
    await hasta(async () => (await enObjeto(ANA)).some((x) => app.esDirecto(x.envio) && x.estado === "suprimido"), "the object let it go");
  }
});

test("Supabase down, its answer lost, or the object unreachable: it waits in D1 and rings once", async () => {
  await on(); s.down = true; await dar(ANA, "caida"); await later(); assert.deepEqual([dues().length, pending().length, sonaron.length], [1, 1, 0]); assert.equal(await minuto(), "empty", "nothing is given before Supabase has the notice");
  s.down = false; age(); assert.equal(await minuto(), "done"); await quieto(1);
  s.slow = { after: () => { throw new Error("lost answer"); } }; await dar(ANA, "respuesta perdida"); await later(); assert.equal(dues().length, 1); age(); await minuto(); await quieto(2);
  globalThis.__env = { PUSH_COLA: { idFromName: (n) => n, get: () => ({ ofrecer: async () => { throw new Error("down"); } }) } }; await dar(ANA, "objeto caido"); await later(); assert.equal(dues()[0].offered, 1); await vaciar(); assert.equal(sonaron.length, 2, "nobody else sends it");
  globalThis.__env = { PUSH_COLA: { idFromName: (n) => cola.idFromName(n), get: (i) => { const o = cola.get(i); return { ofrecer: (p) => o.ofrecer(p), confirmar: async () => { throw new Error("lost"); } }; } } };
  sql("update push_dues set next_at=0 returning 1"); await minuto(); await hasta(() => sonaron.length === 3, "the object asks whose it is"); globalThis.__env = { PUSH_COLA: cola }; sql("update push_dues set next_at=0 returning 1"); await minuto(); assert.deepEqual(dues(), []); await quieto(3);
});

test("going back: with the switch in 0 what was noted is finished; without the objects, only what none ever saw returns to the queue", async () => {
  await on(); s.down = true; await dar(ANA, "en curso"); await later(); set("push", "0"); s.down = false; age(); await dar(ANA, "ya apagado"); await later(); await minuto(); await quieto(2);
  set("push", "1"); s.down = true; await dar(ANA, "sin objetos"); await dar(LUIS, "quiza"); await later(); sql("update push_dues set offered=1 where persona=? returning 1", LUIS); s.down = false; age();
  delete process.env.PUSH_COLA_DO; globalThis.__env = {}; await minuto(); await minuto(); await quieto(3); assert.deepEqual(titulos(), ["en curso", "sin objetos", "ya apagado"]); assert.deepEqual(dues().map((x) => x.persona), [LUIS], "nobody knows whether an object has it: the queue does not repeat it");
  // The queue already took it: returned twice, it is not sent twice.
  const { id } = (await many("select id from notification_push_outbox where user_id=$1 and attempts=1 and id::text like '%-8%'", [ANA]))[0]; await many("update notification_push_outbox set last_error='en_objeto' where id=$1", [id]);
  globalThis.__d1.sql.prepare("insert into push_dues(envio,aviso,persona,nacio,k,mode,phone,next_at) values(?,?,?,?,'x','go',1,0)").run(id, uid(900), ANA, Date.now()); await minuto(); await quieto(3);
  assert.deepEqual(await many("select status,attempts from notification_push_outbox where id=$1", [id]), [{ status: "delivered", attempts: 1 }], "not taken again");
});

test("without 923 in Supabase the queue sends it, once, and the object only waits", async () => {
  await start(base.without); V.forEach((k) => { if (!k.startsWith("APP_PHONES")) process.env[k] = "1"; }); await on("1", { phones: false });
  Object.assign(process.env, { APP_PHONES_D1_SYNC: "1", APP_PHONES_D1_READ: "1" }); for (const [k, v] of [["complete", "1"], ["source", HOST], ["fresh_at", Date.now()]]) globalThis.__d1.sql.prepare("insert into copy_state(area,k,v) values('aparatos',?,?) on conflict(area,k) do update set v=excluded.v").run(k, String(v));
  globalThis.__d1.sql.exec(`insert into app_phone_accounts values('["${ANA}"]','',1,1,'${ANA}')`); await dar(ANA, "sin la funcion"); await later(); assert.equal((await fila())[0].status, "pending"); await vaciar(); await quieto(1);
});

test("deleted before it leaves, by the person or with the account, closed or too old: it does not ring", async () => {
  await on(); s.down = true; for (const t of ["borrado", "cerrada", "viejo"]) { await dar(t === "cerrada" ? LUIS : ANA, t); } await later(); const [b] = sql("select id from notifications where title='borrado'"), [v] = sql("select id from notifications where title='viejo'");
  globalThis.__d1.sql.prepare("delete from notifications where id=?").run(b.id); assert.equal(dues().length, 2, "its push leaves with it"); s.down = false;
  await many("update profiles set is_disabled=true where id=$1", [LUIS]); globalThis.__d1.sql.prepare("update push_dues set nacio=? where aviso=?").run(Date.now() - 6 * HOUR, v.id); age(); await minuto(); await pausa(300);
  assert.deepEqual([sonaron, dues()], [[], []]); assert.deepEqual((await enObjeto(LUIS)).map((x) => x.estado), ["suprimido"]); assert.equal((await many("select last_error from notification_push_outbox where user_id=$1", [LUIS]))[0].last_error, "cuenta_cerrada");
});

test("only the server, only the object of that person, and nothing private outside: neither texts nor tokens", async () => {
  await on(); contesta = async () => ({ success: false, error: { code: "messaging/server-unavailable", message: TOKEN.ana } }); await dar(ANA, "texto privado"); await later(); await hasta(async () => (await enObjeto(ANA))[0]?.estado === "fallido", "tried five times");
  const { id: envio, notification_id: aviso } = (await many("select id,notification_id from notification_push_outbox"))[0]; await many("update notification_push_outbox set status='delivered',last_error='en_objeto'"); sonaron = []; contesta = async () => ({ success: true });
  const ask = (x) => rpc("push_ask", { p_push: envio, p_notice: aviso, p_person: ANA, ...x });
  for (const x of [{ p_person: LUIS }, { p_notice: uid(800) }, { p_push: uid(801) }]) assert.deepEqual(await ask(x), { own: false }); assert.equal((await ask({})).phones.length, 1);
  assert.deepEqual((await (await pedir({ objeto: { accion: "enviar", envio, aviso, persona: LUIS } })).json()).objeto, { suprimido: "de_la_cola" }); assert.deepEqual(sonaron, []);
  await many("update profiles set is_disabled=true where id=$1", [ANA]); assert.deepEqual((await ask({})).phones, []);
  for (const secreto of [null, "otro"]) for (const cuerpo of [{ pushes: true }, { objeto: { accion: "enviar", envio, aviso, persona: ANA } }]) assert.equal((await pedir(cuerpo, secreto)).status, 401);
  assert.doesNotMatch(JSON.stringify([await enObjeto(ANA), pedidos, logged, dues(), sql("select * from app_phone_accounts")]), /token-secreto|texto privado/);
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); for (const q of ["select push_ask(null,null,null)", "select push_compare('{}')", "select * from app_phone_accounts", "select apply_notifications('[]',null)"]) await assert.rejects(s.pg.query(q), /permission denied/, `${role} ${q}`); }
  await s.pg.exec("reset role"); const cfg = await many("select proname,proconfig::text c from pg_proc where proname in('push_ask','push_compare','apply_notifications','area_sync_note_app_phone')"); assert.equal(cfg.length, 4); assert.ok(cfg.every((f) => /search_path=public, pg_temp/.test(f.c)));
});

test("comparing: the queue sends, no object is given anything by D1, and what D1 would have done is counted", async () => {
  await on("compare"); await many("insert into user_push_tokens(user_id,token,platform) values($1,'token-secreto-nuevo','ios')", [CERO]);
  for (const [who, t] of [[ANA, "igual"], [CERO, "solo alla"], [LUIS, "solo aqui"], [ANA, "borrado"]]) await dar(who, t); await dar(ANA, "callado", { data: { push_suppressed: true } }); await later(); assert.equal(dues().length, 4); assert.ok((await fila()).every((f) => !app.esDirecto(f.id)));
  assert.equal(await minuto(), "empty", "it waits for the queue"); await quieto(4); await many("update user_push_tokens set is_active=false where user_id=$1", [LUIS]); await many("delete from notifications where title='borrado'");
  assert.equal(await minuto(Date.now()), "empty"); sql("update push_dues set next_at=0 returning 1"); assert.equal(await minuto(), "done"); assert.deepEqual(dues(), []);
  assert.deepEqual(Object.fromEntries(sql("select k,v from copy_state where k like 'push\\_%' escape '\\'").map((r) => [r.k, r.v])), { push_same: "1", push_only_db: "1", push_only_d1: "1", push_gone: "1" }); assert.equal(sonaron.length, 4);
});

test("what each push asks of Supabase, by the queue in objects and from D1", async () => {
  const medir = async (push, quien, n) => { await start(); await on(push); for (let i = 0; i < n; i++) await dar(quien, `${push}${i}`); await later(); if (push === "0") await vaciar(); if (quien !== CERO) await hasta(() => sonaron.length === n, "all"); await pausa(150); return s.asked.length; };
  const tabla = {}; for (const push of ["0", "1"]) for (const [que, quien] of [["with a phone", ANA], ["without", CERO]]) tabla[`${push} ${que}`] = await medir(push, quien, 1);
  if (process.env.COUNT) say(tabla, s.asked); assert.deepEqual(tabla, { "0 with a phone": 10, "0 without": 7, "1 with a phone": 2, "1 without": 1 });
});

test("many at once: in groups, each one once", async () => {
  await on(); await app.dar(globalThis.__db, Array.from({ length: 60 }, (_, i) => ({ user_id: i % 2 ? ANA : LUIS, llave: `n${i}`, type: "prueba", title: `n${i}`, message: "M" }))); await later(); await hasta(() => sonaron.length === 60, "sixty", 20_000); await quieto(60); assert.equal(new Set(titulos()).size, 60); assert.deepEqual(dues(), []);
});

test("the copy has only the account; the way back leaves everything as before, and can be repeated", async () => {
  await on(); assert.deepEqual(sql("select * from app_phone_accounts").map((r) => Object.keys(r).filter((k) => !k.startsWith("_"))), [["id"], ["id"]]); await dar(ANA, "antes"); await later(); await quieto(1);
  await s.pg.exec("reset role"); const def = async () => (await many("select pg_get_functiondef(oid) d from pg_proc where proname='apply_notifications'"))[0].d, now = await def(), undo = read("docs/infra/rollback/923_push_from_d1.sql");
  await s.pg.exec(undo); await s.pg.exec(undo); const back = await def(); assert.notEqual(back, now);
  assert.equal((await many("select count(*)::int n from pg_trigger where tgname like 'area_sync_app_phone%'"))[0].n + (await many("select count(*)::int n from area_sync_tables where area='aparatos'"))[0].n, 0);
  await s.pg.close(); s.pg = new PGlite({ loadDataDir: base.without }); assert.equal(await def(), back, "as in 845");
  globalThis.__d1.sql.exec(read("docs/infra/rollback/d1_0066_push_from_d1.sql")); assert.equal(sql("select count(*) n from copy_state where area='aparatos' or k like 'push%'")[0].n, 0); assert.equal(sql("select count(*) n from sqlite_master where name like 'push_dues%' or name like 'app_phone%'")[0].n, 0);
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /"APP_PHONES"/); const w = read("cloudflare-worker.js"); assert.ok(w.indexOf("runPushDues(handler") > w.indexOf("runAreaCopySync(env"), "after the notices were sent");
});
