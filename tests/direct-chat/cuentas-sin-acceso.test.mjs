// Run: node --test tests/direct-chat/cuentas-sin-acceso.test.mjs
// Accounts without access (docs/infra/salida-de-supabase.md, section 8). A closed account can still hold an open session, and a professional can be suspended: neither writes in its
// name, nor is given the phone or the file of somebody else. The real routes, with a database that answers what the account is and writes down what it is asked. Never a hosted one.
import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";
import { bundler, uid } from "./_d1-primero.mjs";

Object.assign(process.env, { DIR_ENABLED: "true", DIRECTORY_LISTINGS_ENABLED: "true", DIR_CLAIM_SMS_ENABLED: "true", NEXT_PUBLIC_APP_URL: "https://site.test", NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co", DIR_VISITOR_PEPPER: "p".repeat(40), DIR_CLAIM_OTP_PEPPER: "p".repeat(40) });
/** Each handler with an account that writes, or gives something of somebody else, and is asked here one by one: [route, handler, address, body]. */
const J = uid(70), HANDLERS = [
  ["add-cedula", "POST"], ["anuncios/[code]/guardar", "POST"], ["anuncios/[code]/solicitud", "POST"], ["categories/requests", "PATCH"], ["contact/project-lead", "POST", "", { projectId: J }],
  ["cv/documento", "PUT"], ["cv/documento", "PATCH"], ["cv/documento", "DELETE"],
  ["integrations/instagram/connect", "GET"], ["integrations/instagram/import", "POST"], ["integrations/instagram/media", "GET"], ["integrations/instagram/media/[id]", "GET"],
  ["jobs/applications", "POST"], ["jobs/applications", "PATCH"], ["jobs/applications", "PUT"], ["jobs/applications/[id]/documento", "GET"],
  ["jobs/posts", "POST"], ["jobs/posts", "PATCH", "", { id: J, status: "published" }], ["jobs/posts", "DELETE", `?id=${J}`], ["listas", "POST", "", { actionId: J, action: "create", listId: J, name: "Una" }],
  ["lugar/[slug]/atributos", "POST"], ["lugar/[slug]/fotos", "POST"], ["lugar/[slug]/precios/reporte", "POST"], ["lugar/[slug]/reclamo", "POST"], ["lugar/[slug]/reclamo/documentos", "POST"],
  ["lugar/[slug]/resenas/votos", "POST", "", { reviewId: J, helpful: true }], ["marca/[slug]/reclamo", "POST"], ["marca/[slug]/reclamo/documentos", "POST"], ["me/professional", "PATCH"], ["me/profile", "PATCH"],
  ["negocio/crear/codigo", "POST"], ["negocio/crear/verificar", "POST"], ["negocio/solicitud", "POST"], ["offers", "POST"], ["offers", "PATCH", "", { id: J, status: "published" }], ["offers", "DELETE", `?id=${J}`],
  ["projects", "PATCH", "", { id: J, status: "cancelled" }], ["projects", "DELETE", `?id=${J}`], ["projects/proposals", "POST", "", { projectId: J }], ["projects/proposals", "PATCH", "", { action: "choose", proposalId: J }],
  ["push/register", "POST", "", { token: "token-de-un-telefono" }], ["quotes", "GET"], ["quotes", "POST"], ["quotes", "PATCH", "", { id: J, action: "accept" }], ["quotes/own-answer", "POST", "", { id: J, action: "accept", method: "phone" }],
  ["reclamos/[id]/codigo", "POST"], ["reclamos/[id]/verificar", "POST"], ["review-reactions", "POST", "", { kind: "place", reviewId: J, reaction: "gracias", on: true }],
  ["reviews/fotos", "POST"], ["reviews/fotos/[id]", "DELETE"], ["saved", "POST"], ["saved", "DELETE"], ["upload", "POST"], ["upload/media", "DELETE"], ["upload/photo", "POST"], ["verify-identity", "POST"],
];
/** Whoever has no access may still do these: come back, leave, ask for help, appeal, choose what is done with their data, or what anybody does without an account. */
const FREE = {
  "account/delete": "leaves", "account/disable": "comes back", appeals: "appeals", "moderation/decisions": "appeals", support: "asks for help", "support/adjuntos": "asks for help", contact: "asks for help",
  "privacy/choices": "its data", "privacy/advertising": "its data", "integrations/instagram/connection": "takes its Instagram away", "attribution/claim": "how it arrived", "client-error": "an error of the page",
  "register/client": "makes the account", "register/professional": "makes the account", "auth/session-recheck": "the session itself", "me/actor-photos": "only reads", notifications: "its own notices, only reading them or not",
  "ai-assistant": "answers anybody", "contact/reveal": "anybody, without an account", "categories/suggest": "anybody, without an account", report: "anybody, without an account", "fotos-lugar/[id]": "a report, without an account",
  "lugar/[slug]/reporte": "a report, without an account", "lugar/[slug]/resenas/reporte": "a report, without an account", "lugar/[slug]/actividad": "a visit", "anuncios/[code]/vista": "a visit",
  "analytics/interaction": "a visit", "analytics/usage": "a visit", "analytics/professional-ready": "a visit", "marketplace/results": "a search", "buscar/results": "a search", "contact/follow-up/record": "written down as a visitor",
  "lugar/[slug]/checkin": "the database refuses it (921)",
};
const GATE = /refuseClosed\(|openAccount[<(]|closedAccount\(|cuentaCerrada\(|cuentaNoPuedeEscribir\(|businessContext\(|noPuedeVotar\(|noPuedeCambiarListas\(|is_disabled|ownWriter\((?![^)]*closedToo)/;

test("every route with an account that writes looks at the account, or says here why not", () => {
  const files = globSync("src/app/api/**/route.ts").filter((f) => !/\/api\/(admin|pro)\//.test(f)); assert.ok(files.length > 100);
  for (const file of files) {
    const code = readFileSync(file, "utf8"), name = file.replace(/^src\/app\/api\/|\/route\.ts$/g, "");
    if (!/(knownPerson|safeGetUser|personAtDoor|ownWriter)\(/.test(code) || !/export async function (POST|PATCH|PUT|DELETE)/.test(code)) continue;
    assert.ok(GATE.test(code) || Object.hasOwn(FREE, name), `${name}: a closed account can still hold an open session`);
  }
  for (const [name] of HANDLERS) assert.ok(!Object.hasOwn(FREE, name), name);
});

/** What a suspended professional would publish or send as the business they manage; and what they may still do there: stop it. */
const P = uid(60), A = { actionId: J, placeId: P }, EVENT = { title: "Feria de prueba", startsAt: "2027-01-10T18:00:00Z" };
const AS_BUSINESS = [
  ["negocio/ofertas", "POST", "", { op: "create", offerId: J, placeId: P, title: "Dos por uno", terms: "Solo hoy", startsOn: "2027-01-01", endsOn: "2027-01-02", onCheckin: false }],
  ["negocio/perfil", "POST", "", { ...A, revision: 1, action: "about", about: "Somos una soda." }], ["negocio/perfil", "POST", "", { ...A, revision: 1, action: "hours", hours: [] }],
  ["negocio/perfil", "POST", "", { ...A, revision: 1, action: "contact", place: { phone: "22223333" } }], ["negocio/perfil", "POST", "", { ...A, revision: 1, action: "attributes", attributes: { parking: true } }],
  ["negocio/lugar", "POST", "", { op: "event", input: { action: "create", actionId: J, eventId: J, placeId: P, event: EVENT } }], ["negocio/lugar", "POST", "", { op: "order", input: { ...A, revision: 0, channel: "phone", value: "22223333" } }],
  ["negocio/menu", "POST", "", { ...A, action: "settings", revision: 0, pricesIncludeIva: true, pricesIncludeService: false, serviceCharge: false }],
  ["negocio/reservas", "POST", "", { op: "settings", input: { ...A, revision: 0, enabled: true, waitlistEnabled: false, partyMax: 4, horizonDays: 10, minNoticeMinutes: 0, slots: [] } }],
  ["negocio/respuestas", "POST", "", { actionId: J, reviewId: J, replyRevision: 0, reply: "Gracias por venir." }], ["negocio/mensajes", "POST", "", { actionId: J, reviewId: J, body: "Gracias por su reseña." }],
  ["lugar/[slug]/preguntas", "POST", "", { type: "answer", actionId: J, answerId: J, questionId: J, body: "Sí, abrimos los domingos." }], ["lugar/[slug]/fotos", "POST", "", { action: "cover", mediaId: J }], ["integrations/instagram/import", "POST"],
  ["mis-mensajes", "POST", "", { actionId: J, threadId: J, body: "Con gusto le atendemos." }], ["negocio/crear", "POST"], ["negocio/solicitud", "POST"], ["negocio/crear/codigo", "POST"], ["negocio/crear/verificar", "POST"],
  ["lugar/[slug]/reclamo/documentos", "POST", "", {}], ["marca/[slug]/reclamo/documentos", "POST", "", {}],
];
const STOPS = [
  ["negocio/ofertas", "POST", "", { op: "end", offerId: J, placeId: P }], ["negocio/lugar", "POST", "", { op: "event", input: { action: "cancel", actionId: J, eventId: J, revision: 1 } }],
  ["negocio/lugar", "POST", "", { op: "order", input: { ...A, revision: 1, channel: null, value: null } }], ["lugar/[slug]/fotos", "POST", "", { action: "remove", actionId: J, mediaId: J }],
  ["negocio/reservas", "POST", "", { op: "settings", input: { ...A, revision: 1, enabled: false, waitlistEnabled: false, partyMax: 4, horizonDays: 10, minNoticeMinutes: 0, slots: [] } }],
];

const names = [...new Set([...HANDLERS, ...AS_BUSINESS].map(([name]) => name))];
const PEOPLE = "const p=async()=>globalThis.__person;export const knownPerson=p,livePerson=p,readingPerson=p,safeGetUser=p,personAtDoor=async()=>({person:await p(),error:null}),knownSession=async()=>null,liveSession=async()=>null,liveSessionOf=async()=>null;";
let app; const load = async () => (app ??= await bundler({
  "@/lib/supabase/get-user": PEOPLE, "@/lib/session/gateway": PEOPLE, "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__base('admin');", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__base('session');",
  "next/headers": "export const cookies=async()=>({getAll:()=>[],get:()=>undefined,set(){}});export const headers=async()=>new Headers();", "next/cache": "export const revalidatePath=()=>{},revalidateTag=()=>{},unstable_cache=(f)=>f;",
  "@/lib/cv/jspdf-node": "export const jsPdfDelServidor=async()=>null;", "next-intl/server": "export const getTranslations=async()=>(k)=>k,getLocale=async()=>'es';",
  "@/lib/integrations/instagram/server": "const a={provider:'sandbox',listMedia:async()=>[],authorizeUrl:()=>'https://demo.test/'};export const instagramAdapterOrNull=()=>a,getConnection=async()=>null,igHeaders={},igFail=(s,r)=>Response.json({reason:r},{status:s}),resolveImportTarget=async()=>({error:404,reason:'x'}),liveImportedMediaIds=async()=>new Set(),deleteConnection=async()=>{},IG_STATE_COOKIE='ig',recordImport=async()=>{};",
})(names.map((name, i) => `export * as r${i} from './src/app/api/${name}/route';`).join("\n")));

/** What was asked besides who the account is. */
let touched = []; const state = { closed: false, banned: false, down: false };
const LOOKS = new Set(["profiles:is_disabled", "professionals:is_banned", "moderation_restrictions:expires_at"]);
globalThis.__base = () => {
  const from = (table) => {
    let cols = "*", kind = "select";
    const chain = new Proxy({}, { get: (_, op) => {
      if (op === "then") return (ok, no) => {
        if (!LOOKS.has(`${table}:${cols.replace(/^(is_disabled), .*/, "$1")}`) && !(table === "professionals" && kind === "select")) touched.push(`${kind}:${table}`);
        if (state.down) return Promise.resolve({ data: null, error: { message: "down" } }).then(ok, no);
        const profile = { is_disabled: state.closed, full_name: "Persona Prueba" };
        if (state.thread && table === "dir_place_threads") return Promise.resolve({ data: { customer_id: globalThis.__person.id }, error: null }).then(ok, no);
        if (state.manager && table === "dir_places") return Promise.resolve({ data: { id: uid(60), slug: "soda-uno", name: "Soda", claim_status: "claimed" }, error: null }).then(ok, no);
        if (state.manager && table === "dir_place_managers") return Promise.resolve({ data: { id: uid(61), place_id: uid(60) }, error: null }).then(ok, no);
        return Promise.resolve({ data: table === "profiles" ? profile : table === "professionals" && state.pro ? { id: uid(50), profile_id: globalThis.__person.id, is_banned: state.banned, business_name: "Taller", profiles: profile } : null, error: null }).then(ok, no);
      };
      return (...args) => { if (op === "select" && kind === "select") cols = args[0] ?? "*"; else if (["insert", "update", "delete", "upsert"].includes(op)) kind = op; return chain; };
    } });
    return chain;
  };
  return { from, rpc: (name) => { touched.push(name); const q = Promise.resolve({ data: null, error: { message: "x", code: "P0001" } }); return Object.assign(q, { maybeSingle: () => q, single: () => q }); }, auth: { getSession: async () => ({ data: { session: null } }), getClaims: async () => ({ data: null, error: null }) }, storage: { from: () => ({}) } };
};
const params = { params: Promise.resolve({ slug: "soda-uno", id: J, code: "aaaaa2" }) };
const ask = async ([name, method, query = "", body = {}]) => {
  touched = []; const url = `https://site.test/api/${name}${query}`, { NextRequest } = await import("next/server.js");
  const req = new NextRequest(url, { method, headers: { origin: "https://site.test", host: "site.test", "sec-fetch-site": "same-origin", "content-type": "application/json", cookie: "x=1" }, ...(method === "GET" ? {} : { body: JSON.stringify(body) }) });
  return (await load())[`r${names.indexOf(name)}`][method](req, params);
};
const quiet = async (work) => { const { error, warn } = console; console.error = console.warn = () => {}; try { return await work(); } finally { Object.assign(console, { error, warn }); } };
const as = (pro, more = {}) => { Object.assign(state, { closed: false, banned: false, down: false, manager: false, thread: false, pro }, more); globalThis.__person = { id: uid(pro ? 2 : 1), email: "persona@correo.test" }; };

test("a closed account, of a client or of a professional, is refused before anything of anybody is read or written", async () => {
  const wrong = [];
  for (const pro of [false, true]) for (const h of HANDLERS) { as(pro, { closed: true }); const r = await quiet(() => ask(h)); if (r.status !== (h[0] === "saved" ? 401 : 403) || touched.length) wrong.push([h[0], h[1], pro, r.status, ...touched]); }
  assert.deepEqual(wrong, []);
});

test("an open account goes on, and is not asked about again when D1 has just said that it is open", async () => {
  await load();
  for (const h of HANDLERS.filter(([name]) => !["contact/project-lead", "projects/proposals"].includes(name))) {
    as(true); const r = await quiet(() => ask(h).catch(() => null)); assert.notEqual((await r?.clone().json().catch(() => null))?.error, "Su cuenta no tiene acceso.", h.join(" "));
  }
  const { refuseClosed } = await bundler({ "@/lib/supabase/admin": "export const createAdminClient=()=>{throw new Error('asked')};" })("export {refuseClosed} from './src/lib/session/closed';");
  assert.equal(await refuseClosed({ id: uid(1), open: true }, new Request("https://site.test/")), null); await assert.rejects(refuseClosed({ id: uid(1) }, new Request("https://site.test/")), /asked/);
});

test("when the account cannot be asked nothing is written", async () => {
  const wrong = [];
  for (const h of HANDLERS.filter(([name]) => name.startsWith("lugar/") || name.startsWith("upload") || name === "listas")) { as(false, { down: true }); const r = await quiet(() => ask(h)); if (r.status !== 503 || touched.length) wrong.push([h[0], r.status, ...touched]); }
  assert.deepEqual(wrong, []);
});

test("a suspended professional is not given a phone, does not publish, nor changes an application", async () => {
  for (const h of [["contact/project-lead", "POST", "", { projectId: J }], ["projects/proposals", "POST", "", { projectId: J }], ["offers", "POST", "", { professional_id: uid(50) }], ["jobs/posts", "POST", "", { employer_id: uid(50) }]]) {
    as(true, { banned: true }); const r = await quiet(() => ask(h)); assert.equal(r.status, 403, h[0]); assert.ok(!touched.some((t) => /^(insert|update|upsert|delete):(?!analytics)/.test(t)), `${h[0]} ${touched}`);
  }
});

test("a suspended professional does not publish nor write as the business they manage, and may still stop what is published", async () => {
  const wrong = [], writes = () => touched.filter((t) => !/^select:/.test(t));
  for (const h of AS_BUSINESS) { as(true, { banned: true, manager: true }); const r = await quiet(() => ask(h)); const got = await r.json().catch(() => null); if (r.status !== 403 || got?.reason !== "forbidden" || writes().length) wrong.push([h[0], h[3].action ?? h[3].op ?? h[3].type, r.status, got?.reason, ...writes()]); }
  assert.deepEqual(wrong, []);
  for (const h of STOPS) { as(true, { banned: true, manager: true }); const r = await quiet(() => ask(h)); assert.notEqual((await r.json().catch(() => null))?.error, "Su cuenta no tiene acceso.", h[0]); assert.ok(writes().length, `${h[0]} did not reach the database`); }
  // Writing as a customer is not writing as a business.
  as(true, { banned: true, thread: true }); await quiet(() => ask(AS_BUSINESS.find(([name]) => name === "mis-mensajes"))); assert.ok(writes().includes("dir_place_message_reply"));
});

test("a suspended professional neither opens a claim nor verifies one", async () => {
  const wrong = [];
  for (const name of ["lugar/[slug]/reclamo", "marca/[slug]/reclamo", "reclamos/[id]/codigo", "reclamos/[id]/verificar"]) {
    as(true, { banned: true }); const r = await quiet(() => ask([name, "POST"])), got = await r.json().catch(() => null), writes = touched.filter((t) => !/^select:/.test(t));
    if (r.status !== 403 || got?.reason !== "forbidden" || writes.length) wrong.push([name, r.status, got?.reason, ...writes]);
  }
  assert.deepEqual(wrong, []);
});
