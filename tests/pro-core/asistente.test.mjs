// Run: node --test tests/pro-core/asistente.test.mjs
// The assistant of a business and /api/pro/work-tracking, whole: the same day of work with the switch off, in the real functions of the database, and with it on, in the real
// object. They have to say the same, and each one touches only its own (docs/infra/negocio-en-objetos.md, section 5). No network, no accounts.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import test, { after } from "node:test";
import { build } from "esbuild";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_trabajos.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); delete process.env.PRO_NEGOCIO_DO; });

/** The client of the database that the site uses, over this one: only what this code asks of it. */
const touched = [], down = { object: false }, calls = { object: 0 };
const run = async (text, values, one) => { try { const rows = (await c.q(text, values)).map((r) => r.v); return { data: one ? (rows[0] ?? null) : rows, error: null }; } catch (e) { return { data: null, error: { code: e.code, message: e.message } }; } };
const name = (k) => `"${k.trim()}"`;
function from(table) {
  touched.push(table);
  const where = [], values = [], put = (v) => `$${values.push(v)}`; let made = null, columns = "*", order = "", limit = "", count = false, one = false;
  const go = async () => {
    const only = where.length ? ` where ${where.join(" and ")}` : "";
    // The clock of this Postgres counts whole milliseconds, and the lists go by it: two writes are never in the same one.
    if (made) { await new Promise((ready) => setTimeout(ready, 2)); return run(made(only), values); }
    if (count) { const r = await run(`select count(*)::int v from ${table}${only}`, values, true); return { data: null, count: r.data, error: r.error }; }
    return run(`select to_jsonb(x) v from (select ${columns} from ${table}${only}${order}${limit}) x`, values, one);
  };
  const b = {
    select(list, options) { columns = list === "*" ? "*" : list.split(",").map(name).join(","); count = !!options?.head; return b; },
    eq(k, v) { where.push(`${name(k)}=${put(v)}`); return b; }, is(k) { where.push(`${name(k)} is null`); return b; }, in(k, all) { where.push(`${name(k)}=any(${put(all)})`); return b; },
    order(k, o) { order = ` order by ${name(k)} ${o?.ascending === false ? "desc" : "asc"}`; return b; }, limit(n) { limit = ` limit ${n}`; return b; }, maybeSingle() { one = true; return go(); },
    insert(row, more = "") { const keys = Object.keys(row), at = keys.map((k) => put(row[k])); made = () => `insert into ${table}(${keys.map(name)}) values(${at})${more}`; return b; }, upsert: (row) => b.insert(row, " on conflict do nothing"),
    update(row) { const set = Object.keys(row).map((k) => `${name(k)}=${put(row[k])}`); made = (only) => `update ${table} set ${set}${only}`; return b; },
    then: (yes, no) => go().then(yes, no),
  };
  return b;
}
const who = { person: null, owner: null };
globalThis.__asiste = {
  db: { from, rpc(fn, args) { touched.push(fn); return run(`select ${fn}(${Object.keys(args).map((k, n) => `${k}=>$${n + 1}`)}) v`, Object.values(args), true); } },
  access: () => (who.owner ? { user: { id: who.owner, email: "prueba@example.test" }, db: globalThis.__asiste.db, isAdmin: true } : { error: Response.json({ error: "Inicie sesión" }, { status: 401 }) }),
  objects: { idFromName: (n) => n, get: (n) => ({ ask: async (call) => { calls.object++; if (down.object) throw new Error("cut"); return c.w.of(n).ask(call); } }) },
  source: async (owner) => c.session(who.person, owner),
};
const FAKE = {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__asiste.db;", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{NEGOCIO:globalThis.__asiste.objects}});", "./session-today": "export const sessionToday=(...a)=>globalThis.__asiste.source(...a);",
  "@/lib/pro/api-access": "export const proApiAccess=async()=>globalThis.__asiste.access();", "@/lib/pro/coming-soon-server": "export const proComingSoon=async()=>null;", "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;export const enforceRateLimitKey=async()=>null;",
  "@/lib/pro/route-common": `export const proRouteHeaders={};export const proFail=(status,error)=>Response.json({error},{status});export const proBoundedJson=(req)=>req.json();export const proAccountRateLimit=async()=>null;`,
  "@/lib/pro/ai/service": "export class AiError extends Error{}export const readSettings=async()=>({consent:true,consentVersion:'1'});", "@/lib/pro/integrations/server": "export const logOutbound=async()=>{},productionAllowed=()=>false,providerSecrets=()=>null,resolveMode=()=>({status:'ready',mode:'mock'});",
};
const TOOLS = ["crear_cliente", "crear_proyecto", "crear_cita", "crear_tarea", "anotar_en_proyecto", "actualizar_trabajo", "crear_cotizacion", "crear_factura"];
/** The routes and the tools as the site has them. `changes` as in the comparator. */
async function site(changes = []) {
  const used = new Set(), T = "./src/lib/asistente/tools/negocio";
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `${TOOLS.map((t) => `import ${t} from "${T}/${t}";`).join("")}export const tools={${TOOLS}};export * as tracking from "./src/app/api/pro/work-tracking/route";export * as pro from "./src/app/api/pro/assistant/route";` }, bundle: true, write: false, format: "esm", platform: "node", plugins: [{ name: "fakes", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in FAKE ? { path: a.path, namespace: "fake" } : undefined)); b.onLoad({ filter: /.*/, namespace: "fake" }, (a) => ({ contents: FAKE[a.path] }));
    b.onResolve({ filter: /^@\// }, (a) => { const base = resolve("src", a.path.slice(2)); return { path: ["", ".ts", ".tsx", "/index.ts"].map((e) => base + e).find((p) => /\.[a-z]+$/.test(p) && existsSync(p)) }; });
    b.onLoad({ filter: /src\/.*\.ts$/ }, async ({ path }) => { let contents = await readFile(path, "utf8"); for (const [file, a, z] of changes) if (path.endsWith(file)) { assert.ok(contents.includes(a), `${file}: "${a}" is not there`); contents = contents.replace(a, z); used.add(a); } return { contents, loader: "ts" }; });
  } }] });
  assert.equal(used.size, changes.length);
  return import(`data:text/javascript;base64,${Buffer.from(`${out.outputFiles[0].text}\n//${Math.random()}`).toString("base64")}`);
}
const on = (yes) => { if (yes) process.env.PRO_NEGOCIO_DO = "1"; else delete process.env.PRO_NEGOCIO_DO; };
const BASE = "https://prueba.example.test", HOUR = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)/g;
const local = new Date(Date.now() - 6 * 3_600_000), date = (n) => new Date(local.getTime() + n * 86_400_000).toISOString().slice(0, 10);
function hands(s, owner) {
  const ctx = { locale: "es", user: { id: owner, isProfessional: true, isAdminPro: true }, today: { date: date(0), weekday: "lunes" }, req: new Request(`${BASE}/api/asistente`, { method: "POST" }) };
  const answer = async (r) => ({ status: r.status, body: await r.json() }), send = (body) => new Request(`${BASE}/api/pro/x`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
  return {
    ctx, propose: (tool, input) => s.tools[tool].propose(input, ctx), apply: (tool, input) => s.tools[tool].apply(input, ctx),
    look: async (query) => answer(await s.tracking.GET(new Request(`${BASE}/api/pro/work-tracking?${query}`))), write: async (body) => answer(await s.tracking.POST(send(body))), pro: async (body) => answer(await s.pro.POST(send(body))),
  };
}
/** Everything that is said in a day of work. What each side invents (ids, links, hours) gets a name by the order in which it appears. */
async function day(s, owner) {
  who.person = who.owner = owner; const h = hands(s, owner), said = [], say = (what, v) => { said.push([what, v]); return v; };
  /** What the card says, and what comes of saying yes, twice. */
  const yes = async (tool, input, times = 2) => { const p = say(`${tool}: card`, await h.propose(tool, input)); if (p.kind !== "confirm") return p; for (let n = 0; n < times; n++) say(`${tool}: yes`, await h.apply(tool, p.input ?? p.card.input)); return p.input ?? p.card.input; };
  const ana = await yes("crear_cliente", { nombre: "Ana Prueba", telefono: "8888-1234", correo: "" }, 1); await yes("crear_cliente", { nombre: "Ana Prueba", telefono: "", correo: "ana@example.test" }, 0); await yes("crear_cliente", { nombre: "Luis Ejemplo", telefono: "", correo: "" }, 1);
  await yes("crear_proyecto", { cliente: "Nadie", servicio: "Pintar", direccion: "" }); const job = await yes("crear_proyecto", { cliente: "Ana Prueba", servicio: "pintar la sala", direccion: "Frente al parque" }); await yes("crear_proyecto", { cliente: "Luis", servicio: "Cambiar el techo", direccion: "" });
  const visit = { cliente: "Luis", fecha: date(3), hora: "15:00", motivo: "Medir" }; const seen = await yes("crear_cita", visit); await yes("crear_cita", visit, 1);
  say("another client with the same id", await h.apply("crear_cita", { ...seen, clienteId: ana.id })); say("a client that is not there", await h.apply("crear_proyecto", { ...job, id: uid(), clienteId: uid() }));
  await yes("crear_tarea", { referencia: "pintar la sala", titulo: "Comprar brochas", fecha: date(1), hora: "08:00" }); await yes("anotar_en_proyecto", { referencia: "pintar la sala", texto: "Terminamos la primera mano." }); await yes("anotar_en_proyecto", { referencia: "Luis", texto: "x" });
  say("a job that is not there", await h.apply("crear_tarea", { referencia: "x", titulo: "x", fecha: "", hora: "", workId: uid(), id: uid(), actionId: uid() }));
  const move = (estado, nota = "", times = 2) => yes("actualizar_trabajo", { referencia: "pintar la sala", estado, nota }, times), of = (id = job.id) => h.look(`work=${id}`).then((v) => say("the job", v));
  await of(); await move("en proceso", "Ya empezamos"); await of(); await move("volando"); await move("listo"); await of(); say("a job that is not there", await h.apply("actualizar_trabajo", { referencia: "x", estado: "Recibido", nota: "", workId: uid() })); say("a word that is not there", await h.apply("actualizar_trabajo", { referencia: "x", estado: "Otro", nota: "", workId: job.id }));
  const w = { workId: job.id }; for (const body of [{ action: "settings", ...w, description: "Sala y comedor", promisedOn: date(5), showBalance: true }, { action: "enable", ...w }, { action: "status", ...w, status: "Otro" }, { action: "status", ...w, status: "Entregado", note: " Quedó listo " }, { action: "revoke", ...w }, { action: "revoke", ...w }, { action: "status", ...w, status: "Recibido" }, { action: "enable", workId: uid() }, { action: "otra", ...w }, { action: "settings", ...w }, { action: "enable", ...w, description: "Otra vez", showBalance: false }]) { say(`route: ${body.action}`, await h.write(body)); await of(); }
  await move("recibido", "De nuevo"); await of(); await of(uid()); say("nothing asked", await h.look("work=")); say("what is still to deliver", await h.look("open=1"));
  const p = say("Pro: what it understood", await h.pro({ action: "propose", text: "Terminé la primera mano de pintura donde Ana Prueba" })); if (p.body.actions?.length) for (let n = 0; n < 2; n++) say("Pro: yes", await h.pro({ action: "apply", actions: p.body.actions }));
  const action = (workId) => ({ kind: "add_note", actionId: uid(), id: uid(), workId, workLabel: "", reference: "", candidates: [], body: "Nota de Pro" }); say("Pro: a note", await h.pro({ action: "apply", actions: [action(job.id)] })); say("Pro: of another", await h.pro({ action: "apply", actions: [action(job.id), action(uid())] }));
  const names = new Map(), clean = (v) => JSON.parse(JSON.stringify(v).replaceAll(owner, "owner").replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, (u) => names.get(u) ?? names.set(u, `#${names.size}`).get(u)).replace(/seguimiento(\/|%2F)[A-Za-z0-9_-]{43}/g, "seguimiento/link").replace(HOUR, "hour"));
  // An event is called by its number in one, and by an id in the other; nobody asks for it.
  return { job: job.id, said: said.map(([what, v]) => [what, clean(what === "the job" ? { ...v, body: { ...v.body, events: v.body.events?.map(({ id: _, ...e }) => e) } } : v)]) };
}
const ACCOUNT = new Set(["professionals", "profiles", "pro_integration_read"]), business = () => c.business();

async function same(s) {
  touched.length = calls.object = 0; on(false); const today = await day(s, await business()); assert.equal(calls.object, 0, "off, the object is not asked"); assert.ok(touched.includes("pro_patch_core"));
  touched.length = 0; on(true); const owner = await business(), then = await day(s, owner);
  assert.equal(then.said.length, today.said.length); for (const [n, [what, v]] of today.said.entries()) assert.deepEqual(then.said[n], [what, v]);
  assert.ok(calls.object > 0); assert.deepEqual([...new Set(touched)].filter((t) => !ACCOUNT.has(t)), [], "on, nothing of the business is asked of the database");
  for (const t of ["pro_clients", "pro_work", "pro_work_tracking", "pro_project_notes", "pro_work_tasks", "pro_business_prefs"]) { const key = /^pro_(project_notes|work_tasks)$/.test(t) ? "owner_id" : "user_id"; assert.equal((await c.q(`select count(*)::int n from ${t} where ${key}=$1`, [owner]))[0].n, 0, t); }
}
/** Quotes and charges by the assistant are not there yet: they say so, and nothing is written in the database that nobody reads any more. */
async function notYet(s) {
  on(true); const owner = await business(); who.person = who.owner = owner; const h = hands(s, owner); touched.length = 0;
  for (const [tool, input] of [["crear_cotizacion", { cliente: "Ana", descripcion: "Pintar", monto: "45 mil", iva: "", clienteId: "x", actionId: uid() }], ["crear_factura", { cliente: "Ana", concepto: "", monto: "", kind: "work", sourceId: "x", fingerprint: "0".repeat(32) }]]) { assert.equal((await h.propose(tool, input)).kind, "answer"); const r = await h.apply(tool, input); assert.equal(r.ok, false); assert.match(r.error, /Administrar mi negocio/); }
  assert.deepEqual(touched, []);
}
async function unknown(s) {
  on(true); const owner = await business(), { job } = await day(s, owner), h = hands(s, owner), w = { workId: job, action: "status", status: "Entregado" }, before = JSON.stringify((await h.look(`work=${job}`)).body), id = uid(); touched.length = 0; down.object = true;
  assert.equal((await h.look(`work=${job}`)).status, 503); assert.equal((await h.look("open=1")).status, 503); assert.equal((await h.write(w)).status, 503); assert.equal((await h.propose("crear_tarea", { referencia: "pintar", titulo: "x", fecha: "", hora: "" })).kind, "answer"); assert.equal((await h.pro({ action: "propose", text: "Terminé la pintura donde Ana Prueba" })).status, 503);
  for (const [tool, input] of [["actualizar_trabajo", { referencia: "x", estado: "Entregado", nota: "", workId: job }], ["crear_proyecto", { cliente: "Ana", servicio: "Otro", direccion: "", clienteId: uid(), id }], ["crear_cliente", { nombre: "Otra", telefono: "", correo: "", id, actionId: uid() }]]) { const r = await h.apply(tool, input); assert.equal(r.ok, false, tool); assert.doesNotMatch(r.error, /disponible/, "it is not said that it is not there"); }
  down.object = false; assert.deepEqual(touched.filter((t) => !ACCOUNT.has(t)), [], "nor is it looked for in the database"); assert.equal(JSON.stringify((await h.look(`work=${job}`)).body), before);
}
async function strangers(s) {
  on(true); const owner = await business(), { job } = await day(s, owner), h = hands(s, owner), other = await business(), before = JSON.stringify((await h.look(`work=${job}`)).body);
  // Whoever is signed in is somebody else: the object says no, also when the route let it in.
  who.person = other; assert.equal((await h.look(`work=${job}`)).status, 403); assert.equal((await h.write({ action: "revoke", workId: job })).status, 403); assert.equal((await h.apply("anotar_en_proyecto", { referencia: "x", texto: "x", workId: job, id: uid(), actionId: uid() })).ok, false); assert.equal((await h.apply("actualizar_trabajo", { referencia: "x", estado: "Entregado", nota: "", workId: job })).ok, false);
  // And another business, in its own, does not find this job.
  who.owner = other; const o = hands(s, other); assert.equal((await o.look(`work=${job}`)).status, 404); assert.equal((await o.write({ action: "enable", workId: job })).status, 404); assert.equal((await o.apply("crear_tarea", { referencia: "x", titulo: "x", fecha: "", hora: "", workId: job, id: uid(), actionId: uid() })).ok, false); who.person = who.owner = owner; assert.equal(JSON.stringify((await h.look(`work=${job}`)).body), before);
}

const real = await site();
part("scenes", () => {
  test("a day of work: the same words off and on, and each one only in its own place", () => same(real));
  test("a quote or a charge by the assistant, with the switch on: it is said, and nothing is written", () => notYet(real));
  test("without an answer it is said, and nothing goes to the database", () => unknown(real));
  test("somebody else, and another business", () => strangers(real));
});
part("mistakes", () => {
  const route = "work-tracking/route.ts", server = "negocio/_servidor.ts", core = "core/assistant-today.ts", tracking = "core/work-tracking-today.ts";
  for (const [what, scene, ...change] of [
    ["the route reads the database", same, route, "if(coreOn()){", "if(false){"], ["the route writes the database", same, route, "if(coreOn())return", "if(false)return"], ["the route always asks the object", same, route, "if(coreOn()){", "if(true){"], ["the assistant always asks the object", same, server, "coreOn()?await import", "true?await import"],
    ["the clients are looked for in the database", same, server, "if(objeto)return objeto.clientsOf(owner);", ""], ["a job is saved in the database", same, server, "objeto?await objeto.saveJob(owner,saved,await objeto.revisionOf(owner)):", ""], ["Pro writes the database", same, "pro/assistant/route.ts", "coreOn()?(await", "false?(await"],
    ["the revision is not the one of now", same, core, "return done(await ask(owner, \"clients.save\", { mode: clientWriteMode, revision,", "return done(await ask(owner, \"clients.save\", { mode: clientWriteMode, revision: 0,"], ["a note is a task", same, core, `? "jobnotes" : "jobtasks"`, `? "jobtasks" : "jobnotes"`], ["the key of the link is shown as it is", same, tracking, "{ ...shown, url:", "{ ...tracking, url:"],
    ["off and missing are said the same", same, tracking, `r.message === "Tracking is off"`, "false"], ["a quote goes to the database", notYet, "crear_cotizacion.ts", "if(await s.enObjeto())return {ok:false", "if(false)return {ok:false"], ["without an answer, it is as if there were none", unknown, core, `if (r.code === "P0002") return null;`, "return null;"], ["without an answer, it is not there", unknown, tracking, `r.code === "unavailable" ||`, "false ||"],
  ]) test(`noticed: ${what}`, async () => { try { await assert.rejects(scene(await site([change])), { code: "ERR_ASSERTION" }); } finally { down.object = false; } });
});
