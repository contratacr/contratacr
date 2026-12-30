// The push queue in Durable Objects (docs/infra/push-do.md): the real object in the real Workers runtime (workerd, through miniflare), the real
// queue of the database (167, 201, 806, 807) on an in-memory Postgres and the real code of the site. Only the provider is invented: nothing leaves this machine.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";

const ROOT = process.cwd(), SECRETO = "secreto-de-prueba-secreto-de-prueba-1";
Object.assign(process.env, { PUSH_DELIVERY_ENABLED: "true", PUSH_WORKER_SECRET: SECRETO });
const dicho = [], normal = console.error; console.error = (...a) => { dicho.push(a.map(String).join(" ")); };
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const [ANA, PRO, ADMIN, CONV] = [1, 2, 3, 4].map(id), TELEFONO = { ana: "token-secreto-de-ana-1", ana2: "token-secreto-de-ana-2", pro: "token-secreto-de-pro" };
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));
const hasta = async (listo, que, ms = 9000) => { for (const fin = Date.now() + ms; Date.now() < fin; await pausa(25)) if (await listo()) return; assert.fail(`waited too long: ${que}`); };

// ── The database ──
// 1184: the hours travel as text, as the API answers them.
const pg = new PGlite({ parsers: { 1184: (t) => new Date(t).toISOString() } }), q = async (sql, v) => (await pg.query(sql, v)).rows;
await pg.exec(`set timezone='UTC';create role anon;create role authenticated;create role service_role;create schema auth;
  create function auth.uid() returns uuid language sql as $$ select null::uuid $$;create function auth.role() returns text language sql as $$ select 'service_role' $$;
  create table profiles(id uuid primary key,full_name text,avatar_url text,role text default 'client',is_disabled boolean default false);
  create table professionals(id uuid primary key,profile_id uuid,business_name text);
  create table notifications(id uuid primary key default gen_random_uuid(),user_id uuid not null references profiles(id) on delete cascade,type text,title text,message text,data jsonb,read boolean not null default false,created_at timestamptz default clock_timestamp());
  create table direct_conversations(id uuid primary key,client_id uuid,professional_profile_id uuid,client_unread_count int not null default 0,professional_unread_count int not null default 0,client_deleted_at timestamptz,professional_deleted_at timestamptz);
  create table direct_messages(id uuid primary key default gen_random_uuid(),conversation_id uuid,sender_id uuid,body text,attachment_urls jsonb default '[]',card jsonb);
  create table user_push_tokens(id uuid primary key default gen_random_uuid(),user_id uuid references profiles(id) on delete cascade,token text,platform text,device_id text,app_version text,is_active boolean default true,last_seen_at timestamptz,updated_at timestamptz,created_at timestamptz default now(),unique(user_id,platform,token));`);
for (const n of ["167", "201", "806", "807"]) await pg.exec(readFileSync(`supabase/migrations/${readdirSync("supabase/migrations").find((f) => f.startsWith(`${n}_`))}`, "utf8"));
await pg.exec("create trigger t after insert on direct_messages for each row execute function notify_direct_message_recipient()");

/** `fallas`: name of a call -> what happens to it once: "antes" (never arrives) or "despues" (it is done and the answer is lost). */
let fallas = {}; const consultas = [];
const conFalla = async (nombre, hacer) => { const f = fallas[nombre]; delete fallas[nombre]; if (f === "antes") return { data: null, error: { message: "network" } }; const r = await hacer(); return f === "despues" ? { data: null, error: { message: "network" } } : r; };
const db = {
  from(tabla) {
    const donde = [], v = []; let cols = "*", uno = false, max = "", cambio = null, orden = "";
    const val = (x) => { v.push(x !== null && typeof x === "object" && !Array.isArray(x) ? JSON.stringify(x) : x); return `$${v.length}`; };
    const y = (sql) => { donde.push(sql); return c; };
    const c = { select: (s) => { cols = s; return c; }, eq: (k, x) => y(`${k}=${val(x)}`), lt: (k, x) => y(`${k}<${val(x)}`), in: (k, x) => y(`${k}::text=any(${val(x.map(String))}::text[])`), not: (k, op, x) => y(`not (${k} ${op} ${val(x)})`), limit: (n) => { max = ` limit ${n}`; return c; }, order: () => c,
      maybeSingle: () => { uno = true; return c; }, update: (r) => { cambio = r; return c; },
      then: (si, no) => conFalla(`${cambio ? "update " : ""}${tabla}`, async () => {
        consultas.push(tabla);
        try {
          const set = cambio && Object.entries(cambio).map(([k, x]) => `${k}=${val(x)}`), w = donde.length ? ` where ${donde.join(" and ")}` : "";
          const filas = await q(cambio ? `update ${tabla} set ${set}${w} returning *` : `select ${cols} from ${tabla}${w}${orden}${max}`, v);
          return { data: uno ? filas[0] ?? null : filas, error: null };
        } catch (e) { return { data: null, error: { message: e.message, code: e.code } }; }
      }).then(si, no) };
    return c;
  },
  rpc: (nombre, a) => conFalla(nombre, async () => {
    const k = Object.keys(a), filas = await q(`select * from public.${nombre}(${k.map((x, i) => `${x}=>$${i + 1}`)})`, k.map((x) => (Array.isArray(a[x]) ? JSON.stringify(a[x]) : a[x])));
    return { data: nombre.startsWith("finish") ? Object.values(filas[0])[0] : filas, error: null };
  }),
};

// ── The site ──
const file = (p) => [p, `${p}.ts`, `${p}.tsx`, `${p}/index.ts`].find((x) => /\.tsx?$/.test(x) && existsSync(x));
const FALSOS = { "@/lib/direct-chat/buzon": "export const guardarPrimeroEnObjeto=async()=>null,vaciar=async()=>true,atenderBuzones=async()=>({});",
  "@/lib/projects/propuesta-primero": "export const contarPropuestasEnEspera=async()=>0;", "@/lib/jobs/postular-primero": "export const contarPostulacionesEnEspera=async()=>0;", "@/lib/reviews/resena-primero": "export const contarResenasEnEspera=async()=>0;", "@/lib/directory/reply-write": "export const tellRepliesLeft=async()=>0;", "@/lib/reviews/votos-rechazados": "export const contarVotosRechazados=async()=>0;", "@/lib/directory/community-write": "export const tellRefused=async()=>0;", "@/lib/contact/first": "export const drainSealed=async()=>0;",
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:globalThis.__env});", "next/server": "export class NextResponse extends Response{};",
  "@/lib/push/firebase-admin": "export const getFirebaseMessaging=()=>({sendEachForMulticast:(m)=>globalThis.__proveedor(m)});export const verifyFirebasePushCredentials=async()=>{};export class FirebasePushReadinessError extends Error{};",
};
const empaquetar = async (contents, extra = {}) => (await build({ stdin: { contents, resolveDir: ROOT, loader: "ts" }, bundle: true, write: false, format: "esm", target: "es2022", logLevel: "error", ...extra,
  plugins: [{ name: "app", setup(b) { b.onResolve({ filter: /^(@\/|@opennextjs|next\/)/ }, ({ path }) => (Object.hasOwn(FALSOS, path) ? { path, namespace: "falso" } : path.startsWith("@/") ? { path: file(join(ROOT, "src", path.slice(2))) } : undefined)); b.onLoad({ filter: /.*/, namespace: "falso" }, ({ path }) => ({ contents: FALSOS[path] })); } }, ...(extra.plugins ?? [])] })).outputFiles[0].text;
const archivo = join(mkdtempSync(join(tmpdir(), "push-do-")), "sitio.mjs");
writeFileSync(archivo, await empaquetar(`export { drainPushOutbox } from "@/lib/push/worker"; export { atenderObjeto } from "@/lib/push/cola"; export { olvidarPush } from "@/lib/push/cola-enlace"; export { POST } from "@/app/api/internal/push/drain/route";`, { platform: "node" }));
const sitio = await import(archivo);

// ── The object, with short waits and a window onto its storage ──
const objeto = await empaquetar(`import worker, { ColaDePush as Base } from "./cloudflare-worker-push.js";
  export class ColaDePush extends Base {
    espera() { return 150; }
    async ver() { return { filas: this.sql("select * from cola order by nacio, envio").toArray(), alarma: await this.ctx.storage.getAlarm() }; }
    async ya() { await this.ctx.storage.setAlarm(Date.now()); }
    async preguntarYa() { this.sql("update cola set proximo = 0"); await this.ya(); }
    async pasarUnDia() { this.sql("update cola set cambio = 0"); await this.ya(); }
    morir() { this.ctx.abort("test"); }
  }
  export default worker;`, { external: ["cloudflare:workers"], plugins: [{ name: "corto", setup(b) { b.onLoad({ filter: /cloudflare-worker-push\.js$/ }, ({ path }) => { let t = readFileSync(path, "utf8"); for (const [de, a] of [["PREGUNTA_MS = 60_000", "PREGUNTA_MS = 400"], ["SIN_ATENDER_MS = 10 * 60_000", "SIN_ATENDER_MS = 150"]]) { assert.ok(t.includes(de)); t = t.replace(de, a); } return { contents: t, loader: "js", resolveDir: ROOT }; }); } }] });
const pedidos = []; let puertaDelSitio = null;
const mf = new Miniflare(convertV4MiniflareOptions({ workers: [{
  name: "push", modules: true, script: objeto, compatibilityDate: "2026-07-29", bindings: { SITIO_URL: "https://sitio.test", PUSH_WORKER_SECRET: SECRETO }, durableObjects: { PUSH_COLA: { className: "ColaDePush", useSQLite: true } },
  serviceBindings: { SITIO: async (request) => {
    const cuerpo = await request.text(), llegar = () => sitio.POST(new Request(request.url, { method: "POST", headers: Object.fromEntries(request.headers), body: cuerpo }));
    const res = await (puertaDelSitio ? puertaDelSitio(JSON.parse(cuerpo).objeto, llegar) : llegar()), texto = await res.text();
    pedidos.push(cuerpo, texto); return new Response(texto, { status: res.status, headers: res.headers });
  } },
}] }));
after(async () => { console.error = normal; await mf.dispose(); await pg.close(); });
const cola = await mf.getDurableObjectNamespace("PUSH_COLA"), de = (persona) => cola.get(cola.idFromName(persona));
const ver = async (persona) => JSON.parse(JSON.stringify(await de(persona).ver())), estados = async (persona) => (await ver(persona)).filas.map((f) => f.estado);

// ── The provider: what each phone heard, and what it answers ──
let sonaron = [], contesta = async () => ({ success: true, messageId: "m" });
globalThis.__proveedor = async (m) => { const responses = await Promise.all(m.tokens.map(async (token) => { sonaron.push([token, m.notification.title, m.notification.body]); return contesta(token); })); return { responses }; };
const no = (code) => ({ success: false, error: { code: `messaging/${code}`, message: "raw answer with token-secreto" } });
globalThis.__db = db;
const encender = () => { process.env.PUSH_COLA_DO = "1"; globalThis.__env = { PUSH_COLA: cola }; }, apagar = () => { delete process.env.PUSH_COLA_DO; globalThis.__env = {}; };
const vaciar = () => sitio.drainPushOutbox({ limit: 100 });
const escribir = (texto, quien = PRO) => q("insert into direct_messages(conversation_id,sender_id,body) values($1,$2,$3)", [CONV, quien, texto]);
const avisar = async (persona, titulo, type = "prueba", data = {}) => (await q("insert into notifications(user_id,type,title,message,data) values($1,$2,$3,'texto',$4) returning id", [persona, type, titulo, JSON.stringify(data)]))[0].id;
const fila = async (aviso) => (await q("select status,last_error,attempts from notification_push_outbox where notification_id=$1 order by created_at", [aviso]));
const titulos = () => sonaron.map(([, t]) => t);

beforeEach(async () => {
  fallas = {}; puertaDelSitio = null; sonaron = []; contesta = async () => ({ success: true, messageId: "m" }); encender();
  for (const p of [ANA, PRO, ADMIN]) await de(p).borrar();
  await pg.exec(`delete from direct_messages;delete from direct_conversations;delete from profiles;insert into profiles(id,full_name,role) values('${ANA}','Ana Ejemplo','client'),('${PRO}','Pedro Ejemplo','client'),('${ADMIN}','Equipo','admin');
    insert into user_push_tokens(user_id,token,platform) values('${ANA}','${TELEFONO.ana}','android'),('${PRO}','${TELEFONO.pro}','android');
    insert into direct_conversations(id,client_id,professional_profile_id) values('${CONV}','${ANA}','${PRO}')`);
});

test("each notice rings once, whoever wrote it and however many empty the queue at once", async () => {
  await escribir("Hola"); for (const t of ["uno", "dos", "tres"]) await avisar(ANA, t); await avisar(PRO, "cuatro");
  await avisar(ADMIN, "sin telefono"); await avisar(ANA, "callado", "prueba", { push_suppressed: true });
  const rondas = await Promise.all(Array.from({ length: 6 }, vaciar));
  await hasta(() => sonaron.length >= 5, "five pushes").catch(async (e) => { throw new Error(`${e.message} ${JSON.stringify([titulos(), rondas, await q("select status,last_error,attempts from notification_push_outbox")])}`); }); await vaciar(); await pausa(300);
  assert.deepEqual(titulos().sort(), ["Pedro Ejemplo", "cuatro", "dos", "tres", "uno"]);
  assert.deepEqual([rondas.reduce((s, r) => s + r.delivered, 0), rondas.reduce((s, r) => s + r.suppressed, 0)], [5, 1]);
  assert.deepEqual((await estados(ANA)), Array(4).fill("enviado"));
  assert.deepEqual((await ver(ADMIN)).filas, [], "nobody without a phone wakes an object");
  assert.deepEqual(await q("select distinct status from notification_push_outbox where status in ('pending','processing')"), []);
});

test("off, no object is ever called and the queue of the database works as always", async () => {
  apagar(); globalThis.__env = { PUSH_COLA: { idFromName() { throw new Error("called"); } } };
  await escribir("Hola"); assert.equal((await vaciar()).delivered, 1); assert.equal(sonaron.length, 1);
  assert.deepEqual((await q("select status,last_error from notification_push_outbox")), [{ status: "delivered", last_error: null }]);
  // On but without its Worker: the same.
  process.env.PUSH_COLA_DO = "1"; globalThis.__env = {}; await escribir("Otra"); assert.equal((await vaciar()).delivered, 1); assert.equal(sonaron.length, 2);
});

test("turning it on with a push being sent: the one in flight is not repeated", async () => {
  apagar(); let soltar; contesta = () => new Promise((r) => { soltar = () => r({ success: true, messageId: "m" }); });
  const aviso = await avisar(ANA, "en curso"), vieja = vaciar(); await hasta(() => sonaron.length === 1, "the first send");
  encender(); await avisar(ANA, "nuevo"); contesta = async () => ({ success: true }); await vaciar(); await hasta(() => sonaron.length === 2, "the new one");
  soltar(); assert.equal((await vieja).delivered, 1); await vaciar(); await pausa(200);
  assert.deepEqual(titulos(), ["en curso", "nuevo"]); assert.equal((await fila(aviso))[0].status, "delivered");
});

test("turning it on after a sender died half way: in doubt, it is not sent again", async () => {
  const aviso = await avisar(ANA, "a medias"), nuevo = await avisar(ANA, "sin empezar");
  await q("update notification_push_outbox set status='processing',attempts=1,locked_by='push-viejo',locked_at=now()-interval '10 minutes' where notification_id=$1", [aviso]);
  await vaciar(); await hasta(() => sonaron.length === 1, "the other one"); await vaciar(); await pausa(200);
  assert.deepEqual(titulos(), ["sin empezar"]); assert.deepEqual([(await fila(aviso))[0].status, (await fila(aviso))[0].last_error], ["failed", "dudoso"]); assert.equal((await fila(nuevo))[0].last_error, "en_objeto");
});

test("turning it off with a retry waiting: the object finishes what is its own, once", async () => {
  let veces = 0; contesta = async () => (veces++ === 0 ? no("server-unavailable") : { success: true });
  const aviso = await avisar(ANA, "con reintento"); await vaciar(); await hasta(() => sonaron.length === 1, "first attempt");
  apagar(); await avisar(ANA, "ya apagado"); await Promise.all([vaciar(), vaciar(), vaciar()]);
  await hasta(() => sonaron.length === 3, "both"); await vaciar(); await pausa(400);
  assert.deepEqual(titulos().sort(), ["con reintento", "con reintento", "ya apagado"]); assert.deepEqual(await estados(ANA), ["enviado"]); assert.equal((await fila(aviso))[0].status, "delivered");
});

test("turning it off between the offer and the closing: the database sends it, the object forgets it", async () => {
  fallas.finish_notification_push_outbox = "antes"; const aviso = await avisar(ANA, "a medio pasar");
  await assert.rejects(vaciar()); assert.deepEqual(await estados(ANA), ["ofrecido"]); await pausa(600); assert.equal(sonaron.length, 0, "an offer is never sent");
  apagar(); await q("update notification_push_outbox set locked_at=now()-interval '10 minutes'"); assert.equal((await vaciar()).delivered, 1);
  await de(ANA).preguntarYa(); await hasta(async () => (await estados(ANA)).length === 0, "forgotten");
  assert.deepEqual(titulos(), ["a medio pasar"]); assert.equal((await fila(aviso))[0].last_error, null);
});

test("the closing arrived and its answer or the confirmation was lost: the object asks and sends it once", async () => {
  fallas.finish_notification_push_outbox = "despues"; await avisar(ANA, "respuesta perdida"); await assert.rejects(vaciar());
  await hasta(() => sonaron.length === 1, "asked"); await vaciar(); await pausa(200); assert.equal(sonaron.length, 1);
  globalThis.__env = { PUSH_COLA: { idFromName: (n) => cola.idFromName(n), get: (i) => { const o = cola.get(i); return { ofrecer: (p) => o.ofrecer(p), confirmar: async () => { throw new Error("lost"); } }; } } };
  await avisar(ANA, "confirmacion perdida"); await vaciar(); await hasta(() => sonaron.length === 2, "asked again"); apagar(); await vaciar(); await pausa(200);
  assert.deepEqual(titulos(), ["respuesta perdida", "confirmacion perdida"]);
});

test("the object does not answer: the push stays in the database and goes out later, once", async () => {
  globalThis.__env = { PUSH_COLA: { idFromName: (n) => n, get: () => ({ ofrecer: async () => { throw new Error("down"); } }) } };
  const aviso = await avisar(ANA, "luego"); assert.equal((await vaciar()).retried, 1); assert.deepEqual([(await fila(aviso))[0].status, sonaron.length], ["pending", 0]);
  encender(); await q("update notification_push_outbox set available_at=now()"); await vaciar(); await hasta(() => sonaron.length === 1, "sent");
});

test("the object takes too long once: it is offered again right away, and rings once", async () => {
  let lenta = true; globalThis.__env = { PUSH_COLA: { idFromName: (n) => cola.idFromName(n), get: (i) => { const o = cola.get(i); return { ofrecer: async (p) => { if (lenta) { lenta = false; await o.ofrecer(p); await pausa(5_300); } else await o.ofrecer(p); }, confirmar: (e) => o.confirmar(e) }; } } };
  await avisar(ANA, "despacio"); assert.deepEqual([(await vaciar()).delivered, lenta], [1, false]); await hasta(() => sonaron.length === 1, "sent"); await pausa(300); assert.deepEqual(titulos(), ["despacio"]); assert.deepEqual(await estados(ANA), ["enviado"]);
});

test("nobody knows how it went: in doubt and never again, also when the object dies in the middle", async () => {
  puertaDelSitio = async (pedido, llegar) => { const r = await llegar(); if (pedido.accion === "enviar") throw new Error("cut"); return r; };
  const aviso = await avisar(ANA, "cortado"); await vaciar(); await hasta(async () => (await estados(ANA))[0] === "dudoso", "in doubt"); await hasta(async () => (await fila(aviso))[0].last_error === "dudoso", "written down");
  puertaDelSitio = null; const otro = await avisar(PRO, "se apaga"); let soltar; contesta = () => new Promise((r) => { soltar = () => r({ success: true }); });
  await vaciar(); await hasta(() => sonaron.length === 2, "sending"); await de(PRO).morir().catch(() => {}); soltar(); contesta = async () => ({ success: true });
  await hasta(async () => (await estados(PRO))[0] === "dudoso", "the repeated alarm", 15_000); await de(PRO).ya(); await de(ANA).ya(); await vaciar(); await pausa(300);
  assert.deepEqual(titulos(), ["cortado", "se apaga"]); await hasta(async () => (await fila(otro))[0].status === "failed", "written down too");
});

test("two phones: only the one that surely did not get it is tried again; a silence of the provider is not", async () => {
  await q("insert into user_push_tokens(user_id,token,platform) values($1,$2,'ios')", [ANA, TELEFONO.ana2]);
  let veces = 0; contesta = async (t) => (t === TELEFONO.ana2 && veces++ === 0 ? no("server-unavailable") : { success: true });
  await avisar(ANA, "dos"); await vaciar(); await hasta(() => sonaron.length === 3, "one retry"); await pausa(300);
  assert.deepEqual(sonaron.map(([t]) => t).sort(), [TELEFONO.ana, TELEFONO.ana2, TELEFONO.ana2]); assert.deepEqual(await estados(ANA), ["enviado"]);
  sonaron = []; contesta = async (t) => (t === TELEFONO.ana ? { success: false, error: { code: "app/network-timeout" } } : no("registration-token-not-registered"));
  await avisar(ANA, "silencio"); await vaciar(); await hasta(async () => (await estados(ANA))[1] === "dudoso", "in doubt"); await pausa(300);
  assert.equal(sonaron.length, 2); assert.deepEqual((await q("select token from user_push_tokens where user_id=$1 and is_active", [ANA])).map((t) => t.token), [TELEFONO.ana], "the phone that no longer exists is turned off");
  sonaron = []; contesta = async () => no("server-unavailable"); const aviso = await avisar(ANA, "nunca"); await vaciar(); await hasta(async () => (await estados(ANA))[2] === "fallido", "gives up"); assert.equal(sonaron.length, 5);
  await hasta(async () => (await fila(aviso))[0].last_error === "fallido", "written down");
});

test("it looks again right before sending: account, permission, chat read, message deleted, notice gone, too late", async () => {
  const casos = [
    ["cuenta", () => q("update profiles set is_disabled=true where id=$1", [ANA])], ["rol", () => q("update notifications set data='{\"admin_attention\":true}'")], ["borrado", () => q("delete from notifications")],
    ["leido", () => q("update direct_conversations set client_unread_count=1", []).then(() => q("update direct_conversations set client_unread_count=0")), true],
    ["eliminado", () => q("update notifications set message='Se eliminó este mensaje'"), true], ["telefono", () => q("update user_push_tokens set is_active=false where user_id=$1", [ANA])],
  ];
  for (const [nombre, pasa, chat] of casos) {
    await de(ANA).borrar(); await pg.exec("delete from notifications;update profiles set is_disabled=false;update user_push_tokens set is_active=true"); sonaron = [];
    // It changes when the object is already asking for the send.
    puertaDelSitio = async (pedido, llegar) => { if (pedido.accion === "enviar") await pasa(); return llegar(); };
    if (chat) await escribir("Hola"); else await avisar(ANA, nombre);
    await vaciar(); await hasta(async () => (await estados(ANA))[0] === "suprimido", nombre); assert.equal(sonaron.length, 0, nombre);
  }
  await de(ANA).borrar(); puertaDelSitio = null; await pg.exec("delete from notifications;update user_push_tokens set is_active=true"); contesta = async () => no("server-unavailable");
  const viejo = await avisar(ANA, "viejo"); await q("update notification_push_outbox set created_at=now()-interval '6 hours'+interval '1500 milliseconds'"); await vaciar();
  await hasta(async () => (await estados(ANA))[0] === "caducado" || (await estados(ANA))[0] === "fallido", "ends"); const n = sonaron.length; await pausa(300); assert.equal(sonaron.length, n);
  assert.ok(["demasiado_viejo", "caducado", "fallido"].includes((await fila(viejo))[0].last_error));
  // Long waits: the sixth hour passes while it waits.
  await de(ANA).borrar(); sonaron = []; const aviso = id(900), envio = id(901); await de(ANA).ofrecer({ envio, aviso, persona: ANA, nacio: Date.now() - 6 * 3_600_000 }); await de(ANA).confirmar(envio); await hasta(async () => (await estados(ANA))[0] === "caducado", "expired"); assert.equal(sonaron.length, 0);
});

test("a second message while the first waits: one push with the latest text, as today", async () => {
  let veces = 0; contesta = async () => (veces++ === 0 ? no("server-unavailable") : { success: true });
  puertaDelSitio = async (pedido, llegar) => { const r = await llegar(); if (pedido.accion === "enviar" && veces === 1) { puertaDelSitio = null; await escribir("dos"); await vaciar(); } return r; };
  await escribir("uno"); await vaciar(); await hasta(async () => (await estados(ANA)).includes("enviado"), "sent"); await pausa(400);
  assert.deepEqual(sonaron.map(([, , t]) => t), ["uno", "dos"]); assert.deepEqual((await estados(ANA)).sort(), ["enviado", "reemplazado"]);
});

test("an earlier version of the site, or maintenance, does not spend attempts nor lose it", async () => {
  const respuestas = [() => Response.json({ ok: true, claimed: 0 }), () => Response.json({ error: "unauthorized" }, { status: 401 }), () => new Response("<html>", { status: 503, headers: { "x-ccr-mantenimiento": "1" } })];
  puertaDelSitio = async (pedido, llegar) => (pedido.accion === "enviar" && respuestas.length ? respuestas.shift()() : llegar());
  await avisar(ANA, "espera"); await vaciar(); await hasta(() => sonaron.length === 1, "sent in the end"); await hasta(async () => (await estados(ANA))[0] === "enviado", "closed"); assert.equal((await ver(ANA)).filas[0].intento, 1);
});

test("only the server: no secret, no answer; one person's queue does not take another's push; nothing private leaves", async () => {
  const pedir = (secreto, objeto) => sitio.POST(new Request("https://sitio.test/api/internal/push/drain", { method: "POST", headers: secreto ? { authorization: `Bearer ${secreto}` } : {}, body: JSON.stringify({ objeto }) }));
  const aviso = await avisar(ANA, "de Ana"), envio = (await q("select id from notification_push_outbox"))[0].id, robo = { accion: "enviar", envio, aviso, persona: ANA };
  for (const secreto of [null, "otro-secreto"]) assert.equal((await pedir(secreto, robo)).status, 401);
  // Even with the secret: the notice of one person never goes to the phone of another, and what is not understood does nothing.
  assert.deepEqual((await (await pedir(SECRETO, { ...robo, persona: PRO })).json()).objeto, { suprimido: "sin_aviso" });
  for (const malo of [{ accion: "enviar", envio: "x" }, { accion: "otra", envio }, { accion: "enviar", envio, aviso, persona: "x' or 1=1" }]) assert.deepEqual((await (await pedir(SECRETO, malo)).json()).objeto, {});
  await assert.rejects(async () => { await de(PRO).ofrecer({ envio, aviso, persona: ANA, nacio: Date.now() }); }); await assert.rejects(async () => { await de(ANA).ofrecer({ envio: "x", aviso, persona: ANA, nacio: 1 }); });
  assert.deepEqual((await ver(PRO)).filas, []); assert.equal(sonaron.length, 0); assert.equal((await mf.dispatchFetch("http://push/")).status, 404);
  contesta = async () => no("server-unavailable"); await vaciar(); await hasta(async () => (await estados(ANA))[0] === "fallido", "tried");
  assert.doesNotMatch(JSON.stringify([await ver(ANA), pedidos, dicho, await q("select * from notification_push_outbox")]), /token-secreto|de Ana|Hola/);
});

test("closing the account erases its queue and nothing brings it back; an empty object disappears", async () => {
  let soltar; contesta = () => new Promise((r) => { soltar = () => r(no("server-unavailable")); });
  await avisar(ANA, "en curso"); await vaciar(); await hasta(() => sonaron.length === 1, "sending"); const { envio } = (await ver(ANA)).filas[0];
  await q("delete from profiles where id=$1", [ANA]); await sitio.olvidarPush(ANA); assert.deepEqual((await ver(ANA)).filas, []);
  soltar(); await de(ANA).confirmar(envio); await pausa(500); assert.deepEqual(await ver(ANA), { filas: [], alarma: null }); assert.equal(sonaron.length, 1);
  contesta = async () => ({ success: true }); await avisar(PRO, "de paso"); await vaciar(); await hasta(async () => (await estados(PRO))[0] === "enviado", "sent"); assert.ok((await ver(PRO)).alarma > Date.now() + 23 * 3_600_000);
  await de(PRO).pasarUnDia(); await hasta(async () => (await ver(PRO)).filas.length === 0, "emptied"); assert.equal((await ver(PRO)).alarma, null);
});

test("the deploy: without its variable no file changes; with it each Worker gets the binding, and the queue its site", async () => {
  const { execFileSync } = await import("node:child_process"), carpeta = mkdtempSync(join(tmpdir(), "push-enlace-"));
  const correr = (nombre, env = {}) => { const copia = join(carpeta, nombre); if (!existsSync(copia)) writeFileSync(copia, readFileSync(nombre, "utf8")); execFileSync(process.execPath, ["scripts/cloudflare/push-binding.mjs", copia], { env: { PATH: process.env.PATH, ...env }, stdio: "pipe" }); return readFileSync(copia, "utf8"); };
  for (const f of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) {
    assert.equal(correr(f), readFileSync(f, "utf8"));
    const con = correr(f, { PUSH_COLA_WORKER: "contratacr-push-preview" }); assert.match(con, /"PUSH_COLA_DO": "1"/); assert.match(con, /"script_name":"contratacr-push-preview"/);
    assert.throws(() => correr(f, { PUSH_COLA_WORKER: "contratacr-push-preview" }), undefined, "twice"); assert.throws(() => correr(f, { PUSH_COLA_WORKER: "otro" }));
  }
  const suya = correr("wrangler.push.jsonc", { SITIO_WORKER: "contratacr", SITIO_URL: "https://sitio.test/" }); assert.match(suya, /"service": "contratacr" /); assert.match(suya, /"SITIO_URL": "https:\/\/sitio\.test"/);
  assert.throws(() => correr("wrangler.push.jsonc", { SITIO_WORKER: "otro", SITIO_URL: "https://sitio.test" }));
});
