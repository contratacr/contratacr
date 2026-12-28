// Run: node --test tests/direct-chat/sin-respuesta.test.mjs
// Clients that say a professional did not reply (src/lib/contact/no-response.ts): who counts, for how long, what cancels it, «Sigo activo»
// and who may use it. The real rules, routes and e-mail step over tables in memory, and the SQL of 825 on PGlite. Never a hosted database.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

console.warn = console.error = () => {};
const DAY = 86_400_000, NOW = Date.now(), ago = (days) => new Date(NOW - days * DAY).toISOString();
const g = globalThis;

// ── Tables in memory, with the part of the query builder these files use ──
function table(name) {
  const filters = []; let added = null, change = null, one = false, max = Infinity, upsert = null, order = null;
  const run = () => {
    g.__reads.push(name);
    if (g.__missing.has(name)) return { data: null, error: { code: "PGRST205", message: "missing" } };
    if (g.__fail) return { data: null, error: { code: "57014", message: "timeout" } };
    const rows = (g.__tables[name] ??= []);
    if (upsert) {
      const [row, options] = upsert, found = rows.find((r) => r[options.onConflict] === row[options.onConflict]);
      if (!found) rows.push({ active_at: null, notified_at: null, ...row }); else if (!options.ignoreDuplicates) Object.assign(found, row);
      return { data: null, error: null };
    }
    if (added) { rows.push({ id: `n${rows.length + 1}`, status: "open", ...added }); return { data: { ...rows.at(-1) }, error: null }; }
    let hit = rows.filter((r) => filters.every((f) => f(r)));
    if (order) hit = [...hit].sort((a, b) => (a[order] < b[order] ? -1 : 1));
    if (change) hit.forEach((r) => Object.assign(r, change));
    hit = hit.slice(0, max).map((r) => ({ ...r }));
    return { data: one ? hit[0] ?? null : hit, error: null };
  };
  const q = {
    select: () => q, order: (c) => ((order = c), q), limit: (n) => ((max = n), q),
    eq: (c, v) => (filters.push((r) => r[c] === v), q), in: (c, v) => (filters.push((r) => v.includes(r[c])), q),
    gte: (c, v) => (filters.push((r) => r[c] >= v), q), gt: (c, v) => (filters.push((r) => r[c] > v), q),
    or: (text) => { const limit = text.split("notified_at.lt.")[1]; filters.push((r) => r.notified_at == null || r.notified_at < limit); return q; },
    insert: (v) => ((added = v), q), single: () => q,
    update: (v) => ((change = v), q), upsert: (v, o) => ((upsert = [v, o]), q), maybeSingle: () => ((one = true), q),
    then: (ok, bad) => Promise.resolve().then(run).then(ok, bad),
  };
  return q;
}
g.__db = { from: table };

const STUBS = {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;",
  "@/lib/supabase/server": "export const createClient=async()=>({});",
  "@/lib/supabase/get-user": "export const safeGetUser=async()=>globalThis.__user;export const knownPerson=safeGetUser;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null;",
  "server-only": "",
  "@/lib/direct-chat/cuenta-cerrada": "export const cuentaCerrada=async()=>false;",
  "@/lib/direct-chat/copia": "export const COLUMNS=[];export const bandejaDeLaCopia=async()=>null,copiaPedida=()=>false,cuentaQueNoLee=async()=>null,hiloDeLaCopia=async()=>null;",
  "@/lib/direct-chat/voz-r2": "export const bucketDeVoz=async()=>null,borrarNotasDeVoz=async()=>{},hostDelProyecto=()=>'x';",
  "@/lib/direct-chat/availability": "export const contactAvailability=async()=>({}),copiedAvailability=async()=>null,requestArrivesInMessages=async()=>false,onlyBlocked=async()=>({}),writesFromTheWeb=async()=>false,FRESH_PUSH_DAYS=30;",
  "@/lib/direct-chat/outside-app-notify": "export const usersWithFreshPush=async()=>new Set(),notifyRecipientOutsideApp=async()=>{};",
  "@/lib/files": "export const fileBucket=()=>({});", "@/lib/files/access": "export const CHAT_BUCKET='x',attachmentUrl=()=>'';",
  "@/lib/moderation/files": "export const quarantinedPaths=async()=>new Set();",
  "@/lib/reviews/fotos-servidor": "export const fotosDeResenas=async()=>null;",
  "@/lib/data-d1": "export const refreshAreas=async()=>{},writeArea=async(_a,w)=>w(),areaRead=()=>false,queryArea=async()=>null,readArea=(_a,db)=>db,areaWrite=()=>false,settleArea=async()=>true,writeLed=async(_a,_o,_c,w)=>w();",
  "@/lib/projects/project-access-server": "export const projectForProfessional=async()=>({allowed:true});",
  "@/lib/push/notify": "export const sendNotificationPush=async()=>{};", "@/lib/push/worker": "export const drainPushOutbox=async()=>{};",
  "@/lib/realtime/areas-server": "export const areaEncendida=()=>false;",
  "@/lib/realtime/emitir": "export const avisar=()=>{},avisarHilo=()=>{},avisarBandeja=()=>{},avisarMensaje=()=>{};",
  "@/lib/notifications/invitar-ahora": "export const invitarAResenaAhora=async()=>{};",
  "@/lib/analytics/server-interactions": "export const recordServerInteraction=async()=>{};",
  "@/lib/after-response": "export const despuesDeResponder=(p)=>{globalThis.__after=p;};",
  "@/lib/growth-conversions": "export const recordGrowthConversion=async()=>null;",
  "@/lib/cache/professional-revision": "export const professionalRevision=async()=>String(globalThis.__revision);export const invalidateProfessionalCache=async()=>{globalThis.__revision++;};",
  "@/lib/edge-cache/clean-cache": "export const cleanCache=(f)=>{const kept=new Map();globalThis.__forget=()=>kept.clear();return async(k)=>{if(!kept.has(k))kept.set(k,await f(k));return kept.get(k);};};",
  "@/lib/notifications/aviso-por-correo": "export const avisarPorCorreo=async(m)=>{globalThis.__mails.push(m);};",
};
const plugin = { name: "stubs", setup(b) {
  b.onResolve({ filter: /^(@\/|server-only)/ }, (a) => {
    if (Object.hasOwn(STUBS, a.path)) return { path: a.path, namespace: "stub" };
    if (/growth|analytics/.test(a.path)) return { path: "@/lib/growth-conversions", namespace: "stub" };
  });
  b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: STUBS[a.path] }));
} };
const out = await build({
  stdin: { contents: `export * from './src/lib/contact/no-response';export * from './src/lib/contact/no-response-server';export {sectionList} from './src/lib/directory/section-list';
   export {redactContactEnListado} from './src/lib/contact/redact';export * as chat from './src/app/api/direct-chat/route';export * as active from './src/app/api/contact/active/route';export * as followup from './src/app/api/contact/follow-up/route';`, resolveDir: process.cwd(), loader: "ts" },
  bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [plugin], external: ["next/*"],
});
const file = join(mkdtempSync(join(tmpdir(), "sin-respuesta-")), "app.mjs");
writeFileSync(file, out.outputFiles[0].text.replace(/from "(next\/[\w/-]+)"/g, (_, m) => `from "${import.meta.resolve(`${m}.js`)}"`));
const app = await import(file);

const PRO = "pro-1", OTHER = "pro-2", OWNER = "owner-1", OWNER2 = "owner-2";
let n = 0;
const contact = (person, status = "no_response", days = 5, more = {}) => ({
  id: `f${String(++n).padStart(4, "0")}`, professional_id: PRO, client_id: person.startsWith("d:") ? null : person, anonymous_token_hash: person.startsWith("d:") ? person.slice(2) : null,
  status, follow_up_at: ago(days + 1), responded_at: ["contacted"].includes(status) ? null : ago(days), contacted_at: ago(days + 4), ...more,
});
const reporters = (followups, more = {}) => app.countReporters({ followups, reviews: [], ownerId: OWNER, ...more }, NOW), count = (...args) => reporters(...args).people;
const put = (...rows) => g.__tables.whatsapp_contact_followups.push(...rows);

beforeEach(() => {
  process.env.NO_RESPONSE_RULES = "1";
  Object.assign(g, { __reads: [], __missing: new Set(), __fail: false, __user: null, __mails: [], __after: null, __revision: (g.__revision ?? 0) + 1 });
  g.__tables = {
    whatsapp_contact_followups: [], reviews: [], professional_response_state: [],
    profiles: ["ana", "luis", "eva", "rosa", "julia", OWNER, OWNER2].map((id) => ({ id, is_disabled: false })),
    professionals: [
      { id: PRO, profile_id: OWNER, is_banned: false, category_id: "electricidad", professions: ["electricidad"], services: [{ category: "electricidad" }], profiles: { email: "pro@correo.cr", role: "client", is_disabled: false } },
      { id: OTHER, profile_id: OWNER2, is_banned: false, profiles: { email: "otra@correo.cr", role: "client", is_disabled: false } },
    ],
  };
});

test("counts different people: accounts, and devices without one", () => {
  assert.equal(count([contact("ana"), contact("ana"), contact("d:x"), contact("d:x")]), 2);
  assert.equal(count([contact("ana"), contact("luis"), contact("d:x")]), 3);
});
test("the device that later signed in is the same person", () => {
  const linked = contact("ana", "contacted", 5, { anonymous_token_hash: "x" });
  assert.equal(count([contact("d:x"), linked, contact("ana")]), 1);
});
test("not answering, saying they did not hire and self reports never count", () => {
  assert.equal(count([contact("ana", "contacted"), contact("luis", "dismissed"), contact("eva", "hire_intent", 5, { responded_at: null }), contact(OWNER)]), 0);
  assert.equal(count([contact("d:x"), contact(OWNER, "contacted", 5, { anonymous_token_hash: "x" })]), 0, "nor from the device of the professional");
  assert.equal(count([{ ...contact("ana"), client_id: null }]), 0, "nobody behind the row");
});
test("only the last 60 days, and only once the question was due", () => {
  assert.equal(count([contact("ana", "no_response", 59), contact("luis", "no_response", 61)]), 1);
  assert.equal(count([contact("ana", "no_response", 5, { follow_up_at: ago(4) })]), 0);
});
test("a confirmed hire or a review of the same client cancels their report, and only theirs", () => {
  const luis = contact("luis");
  assert.equal(count([contact("ana"), contact("ana", "hired", 40), luis]), 1);
  assert.equal(count([contact("ana"), luis], { reviews: [{ client_id: "ana", whatsapp_contact_id: null }] }), 1);
  const device = contact("d:x");
  assert.equal(count([device, luis], { reviews: [{ client_id: null, whatsapp_contact_id: device.id }] }), 1);
  assert.equal(count([contact("ana"), contact("ana", "hire_intent", 9), luis]), 1);
});
test("«Sigo activo» clears what came before it, not what comes after", () => {
  assert.equal(count([contact("ana", "no_response", 5), contact("luis", "no_response", 3), contact("eva", "no_response", 1)], { activeAt: ago(2) }), 1);
});
test("one is nothing in public; two go last if one has an account; only three accounts rest", () => {
  const level = (...people) => app.responseLevel(reporters(people.map((p) => contact(p))));
  assert.deepEqual([level(), level("ana"), level("d:x")], ["none", "reported", "reported"]);
  assert.deepEqual([level("ana", "luis"), level("ana", "d:x"), level("d:x", "d:y")], ["lowered", "lowered", "reported"]);
  assert.equal(level("ana", "luis", "eva"), "paused");
  assert.equal(level("d:x", "d:y", "d:z"), "reported", "three devices without an account neither pause nor lower");
  assert.equal(level("ana", "luis", "d:x", "d:y", "d:z"), "lowered", "two accounts and any number of devices do not pause");
});
test("a device that signed in counts as an account, and still once", () => {
  assert.deepEqual(reporters([contact("d:x"), contact("ana", "contacted", 5, { anonymous_token_hash: "x" })]), { people: 1, accounts: 1 });
});

const pro = (id, more = {}) => ({ id, reviewCount: 9, ratingAvg: 5, whatsapp: "88887777", callPhone: "88887777", allowPhoneCall: true, ...more });
test("lists: last but present, contact removed only in the pause, and nothing that says why", () => {
  const list = [pro("a"), pro("b"), pro("c")], shown = app.applyStanding(list, new Map([["a", "lowered"], ["b", "paused"]]));
  assert.deepEqual(shown.map((p) => p.id), ["c", "a", "b"]);
  assert.deepEqual(shown[1], list[0], "a lowered one is the same data");
  const sent = app.redactContactEnListado(shown[2]);
  assert.deepEqual([sent.hasWhatsapp, sent.hasCallPhone, sent.hasContactEmail, sent.contactPaused], [false, false, false, true]);
  assert.doesNotMatch(JSON.stringify(shown), /lowered|report|standing/);
  assert.equal(list[1].whatsapp, "88887777", "the cached object is not touched");
  assert.equal(app.applyStanding(list, new Map([["z", "paused"]])), list);
  const section = app.sectionList([{ id: "place", rating: { count: 0, average: null }, verificationLevel: "none" }], shown);
  assert.deepEqual(section.map((e) => (e.place ?? e.account).id), ["c", "place", "a", "b"]);
});

test("off: nothing is read, nobody is lowered or paused, no e-mail", async () => {
  process.env.NO_RESPONSE_RULES = "";
  put(contact("ana"), contact("luis"), contact("eva"));
  g.__user = { id: OWNER };
  assert.equal((await app.responseStanding()).size, 0);
  assert.equal(await app.contactPaused(PRO), false);
  await app.afterFollowupAnswer(PRO, "no_response");
  assert.deepEqual(await (await app.active.GET(new Request("https://site.test/api/contact/active"))).json(), { paused: false });
  assert.deepEqual(await (await app.active.POST(new Request("https://site.test/api/contact/active", { method: "POST" }))).json(), { paused: false });
  assert.deepEqual([g.__reads, g.__mails], [[], []]);
});
test("on: two lower, three pause; without 825 or with the database down, as always", async () => {
  put(contact("ana"), contact("luis"));
  assert.deepEqual([...await app.responseStanding()], [[PRO, "lowered"]]);
  assert.equal(await app.contactPaused(PRO), false);
  put(contact("d:x"), contact("d:y")); g.__revision++;
  assert.deepEqual([...await app.responseStanding()], [[PRO, "lowered"]]);
  assert.equal(await app.contactPaused(PRO), false);
  put(contact("eva")); g.__revision++;
  assert.deepEqual([...await app.responseStanding()], [[PRO, "paused"]]);
  assert.equal(await app.contactPaused(PRO), true);
  assert.equal(await app.contactPaused(OTHER), false);
  g.__missing.add("professional_response_state"); g.__revision++;
  assert.deepEqual([(await app.responseStanding()).size, await app.contactPaused(PRO)], [0, false]);
  g.__missing.clear(); g.__fail = true; g.__revision++;
  assert.deepEqual([(await app.responseStanding()).size, await app.contactPaused(PRO)], [0, false]);
});

test("three devices without an account do not pause, lower nor list anybody, but the e-mail goes out", async () => {
  put(contact("d:x"), contact("d:y"), contact("d:z"));
  await app.afterFollowupAnswer(PRO, "no_response");
  assert.deepEqual([await app.contactPaused(PRO), (await app.responseStanding()).size, (await app.affectedNow(g.__db)).size, g.__mails.length], [false, 0, 0, 1]);
});
test("a closed, deleted or suspended account does not count", async () => {
  put(contact("ana"), contact("luis"), contact("eva"));
  const eva = g.__tables.profiles.find((p) => p.id === "eva");
  assert.equal(await app.contactPaused(PRO), true);
  assert.deepEqual([...await app.affectedNow(g.__db)], [[PRO, { level: "paused", clients: 3 }]]);
  eva.is_disabled = true;
  assert.equal(await app.contactPaused(PRO), false);
  assert.deepEqual([...await app.affectedNow(g.__db)], [[PRO, { level: "lowered", clients: 2 }]]);
  eva.is_disabled = false;
  g.__tables.professionals.push({ id: "pro-eva", profile_id: "eva", is_banned: true, category_id: "danza", professions: [], services: [] });
  assert.equal(await app.contactPaused(PRO), false);
  g.__tables.professionals.pop();
  g.__tables.profiles = g.__tables.profiles.filter((p) => p.id !== "eva");
  assert.equal(await app.contactPaused(PRO), false);
});
test("nor does another professional who offers the same service; one with another service does", async () => {
  put(contact("ana"), contact("luis"), contact("eva"));
  const rival = { id: "pro-eva", profile_id: "eva", is_banned: false, category_id: null, professions: null, services: [{ category: "velas" }] };
  g.__tables.professionals.push(rival);
  assert.equal(await app.contactPaused(PRO), true);
  rival.services = [{ category: "velas" }, { category: "electricidad" }];
  assert.equal(await app.contactPaused(PRO), false);
  rival.services = [{ category: "velas" }, { category: "electricidad", active: false }];
  assert.equal(await app.contactPaused(PRO), true, "a service that is off is not offered");
  Object.assign(rival, { services: [], professions: ["electricidad"] });
  assert.equal(await app.contactPaused(PRO), false, "an old profile, by its professions");
  Object.assign(rival, { professions: ["velas_artesanales"] });
  g.__tables.professionals[0].services = [{ category: "velas" }];
  assert.equal(await app.contactPaused(PRO), false, "the same service under its old id");
});

const chat = (who, body) => { g.__user = { id: who }; return app.chat.POST(new Request("https://site.test/api/direct-chat", { method: "POST", body: JSON.stringify({ professionalId: PRO, openConversation: true, ...body }) })); };
test("paused: no new chat, also with a request; open chats and the professional go on", async () => {
  put(contact("ana"), contact("luis"), contact("eva"));
  g.__tables.projects = [{ id: "proj", client_id: "rosa", title: "Pintura" }];
  for (const body of [{}, { projectId: "proj" }, { openConversation: false, message: "Hola, buenas" }]) {
    const answer = await chat("rosa", body);
    assert.equal(answer.status, 409);
    const said = await answer.json();
    assert.deepEqual([said.error, said.paused], ["No disponible por ahora", true]);
  }
  assert.deepEqual(g.__tables.direct_conversations ?? [], []);
  const fromThePro = await chat(OWNER, { projectId: "proj" });
  assert.deepEqual([fromThePro.status, (await fromThePro.json()).created], [200, true]);
  const open = await chat("rosa");
  assert.deepEqual([open.status, (await open.json()).created], [200, false]);
  assert.equal(g.__tables.direct_conversations.length, 1);
});
test("not paused, or off: a new chat opens as always", async () => {
  put(contact("ana"), contact("luis"), contact("d:x"));
  assert.equal((await chat("rosa")).status, 200);
  put(contact("eva"));
  assert.equal((await chat("julia")).status, 409);
  process.env.NO_RESPONSE_RULES = "";
  g.__reads.length = 0;
  assert.equal((await chat("julia")).status, 200);
  assert.ok(!g.__reads.includes("whatsapp_contact_followups"));
});

const ask = (method, body) => app.active[method](new Request("https://site.test/api/contact/active", { method, ...(body ? { body: JSON.stringify(body) } : {}) }));
test("another account cannot see or bring back somebody else's contact", async () => {
  put(contact("ana"), contact("luis"), contact("eva"));
  assert.equal((await ask("GET")).status, 401);
  assert.equal((await ask("POST", { professionalId: PRO })).status, 401);
  g.__user = { id: "client-9" };
  assert.deepEqual(await (await ask("GET")).json(), { paused: false });
  assert.equal((await ask("POST", { professionalId: PRO })).status, 403);
  g.__user = { id: OWNER2 };
  assert.deepEqual(await (await ask("GET")).json(), { paused: false });
  assert.equal((await ask("POST", { professionalId: PRO, id: PRO })).status, 200);
  assert.deepEqual(g.__tables.professional_response_state, [], "nothing is written for anybody");
  assert.equal(await app.contactPaused(PRO), true);
});
test("«Sigo activo» brings the contact back at once and only the reports after it count", async () => {
  put(contact("ana"), contact("luis"), contact("eva"));
  g.__user = { id: OWNER };
  assert.deepEqual(await (await ask("GET")).json(), { paused: true });
  assert.equal((await app.responseStanding()).get(PRO), "paused");
  assert.equal((await ask("POST")).status, 200);
  assert.deepEqual(await (await ask("GET")).json(), { paused: false });
  assert.equal((await app.responseStanding()).size, 0, "the kept list is renewed");
  assert.deepEqual(Object.keys(await (await ask("GET")).json()), ["paused"], "never who or how many");
});
test("it cannot be used beforehand to clear one or two reports", async () => {
  put(contact("ana"), contact("luis"));
  g.__user = { id: OWNER };
  await ask("POST");
  assert.deepEqual(g.__tables.professional_response_state, []);
});

test("the first report sends one e-mail per period, without saying who or that anybody complained", async () => {
  put(contact("ana"));
  await app.afterFollowupAnswer(PRO, "no_response");
  put(contact("luis"));
  await Promise.all([app.afterFollowupAnswer(PRO, "no_response"), app.afterFollowupAnswer(PRO, "no_response")]);
  assert.equal(g.__mails.length, 1);
  const mail = g.__mails[0], text = [mail.asunto, mail.titular, ...mail.parrafos, mail.boton.texto, mail.porQue].join(" ");
  assert.deepEqual([mail.destinatarios, mail.campana, mail.boton.ruta], [[OWNER], "aviso-contacto", "/dashboard/profesional?tab=profile&mode=offer"]);
  assert.doesNotMatch(text, /ana|luis|report|queja|no respond|\d+ (clientes|personas)/i);
  g.__tables.professional_response_state[0].notified_at = ago(61);
  await app.afterFollowupAnswer(PRO, "no_response");
  assert.equal(g.__mails.length, 2);
});
test("no e-mail for a report that does not count, a suspended or an internal account, or without 825", async () => {
  put(contact(OWNER));
  await app.afterFollowupAnswer(PRO, "no_response");
  put(contact("ana"));
  g.__tables.professionals[0].is_banned = true;
  await app.afterFollowupAnswer(PRO, "no_response");
  Object.assign(g.__tables.professionals[0], { is_banned: false, profiles: { email: "pro@correo.cr", role: "admin" } });
  await app.afterFollowupAnswer(PRO, "no_response");
  g.__tables.professionals[0].profiles.role = "client";
  g.__missing.add("professional_response_state");
  await app.afterFollowupAnswer(PRO, "no_response");
  assert.deepEqual(g.__mails, []);
});
test("the lists are renewed only when the answer moves somebody", async () => {
  put(contact("ana"));
  const start = g.__revision;
  await app.afterFollowupAnswer(PRO, "no_response");
  assert.equal(g.__revision, start);
  put(contact("luis"));
  await app.afterFollowupAnswer(PRO, "no_response");
  assert.equal(g.__revision, start + 1);
  assert.equal((await app.responseStanding()).get(PRO), "lowered");
  put(contact("luis", "hired", 0));
  await app.afterFollowupAnswer(PRO, "other");
  assert.equal(g.__revision, start + 2);
});

const { NextRequest } = await import("next/server.js");
const answer = async (id, action) => { const r = await app.followup.PATCH(new NextRequest("https://site.test/api/contact/follow-up", { method: "PATCH", headers: { origin: "https://site.test", host: "site.test", "content-type": "application/json" }, body: JSON.stringify({ id, action }) })); await g.__after; return r; };
test("answering again does not renew the date of a report, and nobody answers for another client", async () => {
  const id = "00000000-0000-4000-8000-000000000001";
  put({ ...contact("ana", "no_response", 30), id });
  const before = g.__tables.whatsapp_contact_followups[0].responded_at;
  g.__user = { id: "luis" };
  assert.equal((await answer(id, "no_response")).status, 404);
  g.__user = { id: "ana" };
  assert.equal((await answer(id, "no_response")).status, 200);
  assert.equal(g.__tables.whatsapp_contact_followups[0].responded_at, before);
});

test("825: only the service role, ends with the professional, applies twice and its rollback leaves nothing", async () => {
  const pg = new PGlite(), sql = (dir) => readFileSync(`${dir}/825_professional_response_state.sql`, "utf8");
  await pg.exec("create role anon;create role authenticated;create role service_role;create table professionals(id uuid primary key);create table whatsapp_contact_followups(id uuid,status text,responded_at timestamptz);");
  await pg.exec(sql("supabase/migrations")); await pg.exec(sql("supabase/migrations"));
  const can = async (role, what) => (await pg.query(`select has_table_privilege('${role}','public.professional_response_state','${what}') as ok`)).rows[0].ok;
  for (const role of ["anon", "authenticated"]) for (const what of ["select", "insert", "update", "delete"]) assert.equal(await can(role, what), false, `${role} ${what}`);
  assert.equal(await can("service_role", "update"), true);
  assert.equal((await pg.query("select relrowsecurity as on from pg_class where relname='professional_response_state'")).rows[0].on, true);
  await pg.exec("insert into professionals values('00000000-0000-4000-8000-000000000001');insert into professional_response_state(professional_id) values('00000000-0000-4000-8000-000000000001');delete from professionals;");
  assert.equal((await pg.query("select 1 from professional_response_state")).rows.length, 0);
  await pg.exec(sql("docs/infra/rollback")); await pg.exec(sql("docs/infra/rollback"));
  assert.equal((await pg.query("select to_regclass('public.professional_response_state') as t,to_regclass('public.whatsapp_contact_followups_no_response_idx') as i")).rows[0].t, null);
  await pg.close();
});
