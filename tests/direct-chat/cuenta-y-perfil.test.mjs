// Run: node --test tests/direct-chat/cuenta-y-perfil.test.mjs
// Whether the account is open and what the route needs of that same row come in one question (docs/infra/salida-de-supabase.md, section 8). The real routes, over a made-up database
// that counts what it is asked. Never a hosted one. With COUNT=1 it only says the figures.
import assert from "node:assert/strict";
import test from "node:test";
import { bundler, uid } from "./_d1-primero.mjs";

Object.assign(process.env, { DIR_ENABLED: "true", DIRECTORY_LISTINGS_ENABLED: "true", NEXT_PUBLIC_APP_URL: "https://site.test", NEXT_PUBLIC_SUPABASE_URL: "https://demo.supabase.co", DIR_VISITOR_PEPPER: "p".repeat(40) });
const ME = uid(1), PRO = uid(50), OTHER = uid(9), J = uid(70), ROUTES = ["add-cedula", "projects", "quotes", "lugar/[slug]/resenas", "jobs/applications"];
const PEOPLE = "const p=async()=>globalThis.__me;export const knownPerson=p,livePerson=p,readingPerson=p,safeGetUser=p,personAtDoor=async()=>({person:await p(),error:null}),knownSession=async()=>null,liveSession=async()=>null,liveSessionOf=async()=>null;";
let app; const load = async () => (app ??= await bundler({
  "@/lib/supabase/get-user": PEOPLE, "@/lib/session/gateway": PEOPLE, "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db();", "@/lib/supabase/server": "export const createClient=async()=>globalThis.__db();",
  "next/headers": "export const cookies=async()=>({getAll:()=>[],get:()=>undefined,set(){}});export const headers=async()=>new Headers();", "next/cache": "export const revalidatePath=()=>{},revalidateTag=()=>{},unstable_cache=(f)=>f;",
  "@/lib/cv/jspdf-node": "export const jsPdfDelServidor=async()=>null;", "next-intl/server": "export const getTranslations=async()=>(k)=>k,getLocale=async()=>'es';",
})(ROUTES.map((name, i) => `export * as r${i} from './src/app/api/${name}/route';`).join("\n") + "export {guidedSetFor} from './src/lib/projects/guided-questions';"));

let asked = []; const state = {};
globalThis.__db = () => ({
  from: (table) => {
    let cols = "*", kind = "select"; const by = {};
    const chain = new Proxy({}, { get: (_, op) => {
      if (op === "then") return (ok, no) => {
        const mine = table === "profiles" ? by.id === ME : table === "professionals" && (by.profile_id === ME || by.id === PRO); asked.push({ table, kind, cols, mine });
        const profile = { id: ME, is_disabled: !!state.closed, full_name: "Persona Prueba", email: "a@correo.test", phone: "88887777", cedula: "101110111", role: "client", client_identity_status: "verified" }, job = { id: J, title: "Uno", professionals: { profile_id: ME, is_banned: !!state.banned } };
        const data = kind !== "select" ? null : table === "profiles" ? (by.id === ME ? profile : null) : table === "professionals" ? (by.id === OTHER ? { id: OTHER, profile_id: OTHER, is_banned: false, profiles: { full_name: "Otra" } } : state.pro ? { id: PRO, slug: "taller", profile_id: ME, business_name: "Taller", is_banned: !!state.banned, verification_status: "verified", profiles: profile } : null)
          : table === "dir_places" ? { id: J, name: "Soda", vertical_id: "restaurant", attributes: {} } : table === "job_applications" ? { id: J, status: "submitted", applicant_id: OTHER, job_posts: job } : table === "quotes" && by.id ? { id: J, status: "sent", client_id: ME, professional_id: OTHER, items: [] } : null;
        return Promise.resolve(state.down?.(table, kind) ? { data: null, error: { message: "down", code: "" } } : { data, error: null }).then(ok, no);
      };
      return (...args) => { if (op === "select" && kind === "select") cols = args[0] ?? "*"; else if (["insert", "update", "delete", "upsert"].includes(op)) kind = op; else if (op === "eq") by[args[0]] = args[1]; return chain; };
    } });
    return chain;
  },
  rpc: (name) => { asked.push({ table: name, kind: "rpc" }); const q = Promise.resolve({ data: null, error: { message: "x", code: "P0001" } }); return Object.assign(q, { maybeSingle: () => q, single: () => q }); },
  auth: { getSession: async () => ({ data: { session: null } }), getUser: async () => ({ data: { user: null } }) }, storage: { from: () => ({}) },
});
const quiet = async (work) => { const { error, warn } = console; console.error = console.warn = () => {}; try { return await work(); } finally { Object.assign(console, { error, warn }); } };
const send = async ([name, method, body], more = {}) => {
  for (const k of Object.keys(state)) delete state[k]; Object.assign(state, more); asked = []; globalThis.__me = { id: ME, email: "a@correo.test", user_metadata: {}, ...(more.open ? { open: true } : {}) };
  const { NextRequest } = await import("next/server.js"), req = new NextRequest(`https://site.test/api/${name}`, { method, headers: { origin: "https://site.test", host: "site.test", "sec-fetch-site": "same-origin", "content-type": "application/json", cookie: "x=1" }, ...(body ? { body: JSON.stringify(body) } : {}) });
  const r = await quiet(async () => (await load())[`r${ROUTES.indexOf(name)}`][method](req, { params: Promise.resolve({ slug: "soda-uno" }) }));
  return { status: r.status, body: await r.clone().json().catch(() => null), reads: asked.filter((x) => x.kind === "select" && (x.table === "profiles" || x.table === "professionals") && x.mine).length, all: asked.length };
};
/** What is sent, with which account, and how many times its own row of `profiles` or of `professionals` is read. */
const ANSWERS = Object.fromEntries((await load()).guidedSetFor("plomeria").questions.map((q) => [q.id, q.options[0].id]));
const CASES = {
  "agregar la identificación": [["add-cedula", "POST", { cedula: "101110111" }], { pro: true }, 2],
  "publicar una solicitud, sin teléfono válido": [["projects", "POST", { categoryId: "plomeria", description: "Se rompió un tubo de la cocina y hay que cambiarlo pronto.", provinciaId: "1", phone: "22223333" }], {}, 1],
  // Two more of the professional: before looking the document up, and fresh before writing the result.
  "publicar una solicitud": [["projects", "POST", { categoryId: "plomeria", description: "Se rompió un tubo de la cocina y hay que cambiarlo pronto." }], {}, 3],
  "pedir una cotización a un profesional": [["projects", "POST", { categoryId: "plomeria", guidedAnswers: ANSWERS, guided: true, description: "Se rompió un tubo de la cocina y hay que cambiarlo pronto.", targetProfessionalId: OTHER }], {}, 1],
  "ver sus cotizaciones, un profesional": [["quotes", "GET"], { pro: true }, 1],
  "enviar una cotización": [["quotes", "POST", { items: [{ description: "Tubo", qty: 1, unitPrice: 1000 }], clientName: "Ana" }], { pro: true }, 1],
  "contestar una cotización, un cliente": [["quotes", "PATCH", { id: J, action: "decline" }], {}, 2],
  "reseñar un lugar": [["lugar/[slug]/resenas", "POST", { actionId: J, rating: 5, comment: "Muy buena la comida y la atención." }], {}, 1],
  "cambiar el estado de una postulación": [["jobs/applications", "PATCH", { id: J, status: "submitted" }], { pro: true }, 1],
};

if (process.env.COUNT) for (const [what, [h, more]] of Object.entries(CASES)) { const r = await send(h, more); console.log(`${what} | ${r.status} | ${r.reads} | ${r.all} | ${JSON.stringify(r.body).slice(0, 90)}`); }
else {
  test("the account and what is needed of the same row come in one question", async () => { const bad = []; for (const [what, [h, more, reads]] of Object.entries(CASES)) { const r = await send(h, more); if (r.reads !== reads) bad.push(`${what}: ${r.reads}`); } assert.deepEqual(bad, []); });
  test("a closed account is refused in all of them, and an unknown one is not taken as open", async () => {
    for (const [what, [h, more]] of Object.entries(CASES)) { assert.equal((await send(h, { ...more, closed: true })).status, 403, what); assert.equal((await send(h, { ...more, down: (t) => t === "profiles" || t === "professionals" })).status, 503, what); }
  });
  test("a suspended professional does not change an application, whoever says it", async () => { const [h] = CASES["cambiar el estado de una postulación"]; assert.equal((await send(h, { pro: true, banned: true })).status, 403); assert.equal((await send(h, { pro: true })).status, 200); });
}
