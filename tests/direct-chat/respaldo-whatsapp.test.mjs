// Run: node --test tests/direct-chat/respaldo-whatsapp.test.mjs
// Who may write by WhatsApp to a client who has not chosen (docs/infra/reglas-de-publicaciones.md): the real rule and the real route that gives the number,
// over tables in memory, and 938 as shipped on an in-memory Postgres. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { load, memory } from "./_tablas.mjs";

console.error = console.warn = () => {};
const app = await load(`export * from './src/lib/projects/respaldo-whatsapp';export {POST} from './src/app/api/contact/project-lead/route';export {mayRead} from './src/lib/contact/door';export {whatsappAbiertos} from './src/lib/publications/asuntos';`, {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/supabase/get-user": "export const knownPerson=async()=>globalThis.__who?{id:globalThis.__who}:null;",
  "@/lib/rate-limit": "export const enforceRateLimit=async()=>null,enforceRateLimitKey=async()=>null;", "@/lib/analytics/server-interactions": "export const recordServerInteraction=async(_a,_b,x)=>{globalThis.__counted.push(x.type);};", "@/lib/analytics/growth-server": "export const recordGrowthConversion=async()=>null;",
  "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{}});",
});
const DIA = 86_400_000, hace = (d) => new Date(Date.now() - d * DIA).toISOString(), uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`, SOL = uid(20), CLI = uid(1), PABLO = uid(2), PAULA = uid(3), PRO = uid(12), PRO2 = uid(13);
let t;
beforeEach(() => {
  globalThis.__counted = []; globalThis.__who = PABLO;
  const cuenta = (full_name) => ({ full_name, is_disabled: false });
  t = {
    publication_rules: [{ rule: "whatsapp_backup", state: "on", since: hace(40) }], request_whatsapp_backup: [{ project_id: SOL, accepted_at: hace(5) }], publication_round_log: [], moderation_restrictions: [], user_blocks: [], direct_conversations: [], direct_messages: [],
    projects: [{ id: SOL, client_id: CLI, title: "Pintar", status: "open", contact_mode: "proposals", accepted_professional_id: null, target_professional_id: null, allow_direct_contact: true, allow_phone_contact: true, client_phone_snapshot: "87770000", created_at: hace(5), profiles: cuenta("Carla") }],
    professionals: [{ id: PRO, profile_id: PABLO, is_banned: false, business_name: "", profiles: cuenta("Pablo") }, { id: PRO2, profile_id: PAULA, is_banned: false, business_name: "", profiles: cuenta("Paula") }],
    profiles: [{ id: CLI, phone: "87770000", full_name: "Carla" }],
  };
  t.proposals = [{ id: uid(50), project_id: SOL, professional_id: PRO, status: "pending", withdrawn_at: null, created_at: hace(3.1), projects: t.projects[0] }];
  globalThis.__db = memory(t, { keys: { request_whatsapp_backup: ["project_id"], publication_round_log: ["rule", "action", "ref_id", "episode", "person_id"], moderation_restrictions: ["user_id"] } });
});
const estado = (proId = PRO, profileId = PABLO) => app.respaldoDeWhatsapp(globalThis.__db, { projectId: SOL, proId, profileId });
const pedir = async (cuerpo = {}) => { const r = await app.POST(new Request("https://site.test/api/contact/project-lead", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ projectId: SOL, ...cuerpo }) })); return { status: r.status, ...await r.json() }; };

test("three days without an answer, in a request born with that condition: the number is given, without a call", async () => {
  assert.equal(await estado(), "puede"); const r = await pedir(); assert.equal(r.status, 200); assert.match(decodeURIComponent(r.href), /wa\.me\/50687770000\?text=Hola Carla, soy Pablo\. Le envié una propuesta para "Pintar"/); assert.equal(r.tel, undefined); assert.deepEqual(globalThis.__counted, ["project_lead_whatsapp"]);
  assert.equal((await pedir({ channel: "llamada" })).status, 403);
  t.proposals[0].created_at = hace(2.9); assert.equal(await estado(), "espera"); assert.equal((await pedir()).code, "privado_hasta_elegir");
});

test("in every other case the phone is private, as always", async () => {
  const casos = {
    "an earlier request": () => { t.request_whatsapp_backup.length = 0; }, "the rule is off": () => { t.publication_rules[0].state = "off"; }, "without 938": () => { globalThis.__db = memory(t, { fails: { request_whatsapp_backup: { code: "PGRST205", message: "missing" } } }); },
    "without a proposal": () => { t.proposals.length = 0; }, withdrawn: () => { t.proposals[0].withdrawn_at = hace(0); }, declined: () => { t.proposals[0].status = "declined"; }, "another one was chosen": () => { t.projects[0].accepted_professional_id = PRO2; t.projects[0].status = "in_progress"; }, closed: () => { t.projects[0].status = "cancelled"; },
    "the client answered": () => { t.direct_conversations.push({ id: "h", client_id: CLI, professional_id: PRO, status: "open" }); t.direct_messages.push({ id: "m", conversation_id: "h", sender_id: CLI, created_at: hace(1) }); }, "a blocked chat": () => { t.direct_conversations.push({ id: "h", client_id: CLI, professional_id: PRO, status: "blocked" }); },
    "the client blocked them": () => { t.user_blocks.push({ id: 1, blocker_id: CLI, blocked_id: PABLO }); }, "they blocked the client": () => { t.user_blocks.push({ id: 1, blocker_id: PABLO, blocked_id: CLI }); }, suspended: () => { t.professionals[0].is_banned = true; }, "their account is closed": () => { t.professionals[0].profiles.is_disabled = true; },
    restricted: () => { t.moderation_restrictions.push({ user_id: PABLO, expires_at: hace(-1) }); }, "the client closed their account": () => { t.projects[0].profiles.is_disabled = true; }, "the blocks cannot be read": () => { globalThis.__db = memory(t, { fails: { user_blocks: true } }); }, "it cannot be known whether they are restricted": () => { globalThis.__db = memory(t, { fails: { moderation_restrictions: true } }); },
  };
  const inicial = structuredClone(t), db = globalThis.__db;
  for (const [nombre, hacer] of Object.entries(casos)) {
    globalThis.__db = db; for (const k of Object.keys(t)) delete t[k]; Object.assign(t, structuredClone(inicial)); hacer(); assert.equal(await estado(), null, nombre); const r = await pedir(); assert.ok(r.status >= 400, nombre); assert.ok(!JSON.stringify(r).includes("8777"), nombre);
  }
});

test("another professional, or somebody without an account, gets nothing", async () => {
  assert.equal(await estado(PRO2, PAULA), null); assert.equal(await estado(PRO, PAULA), null); globalThis.__who = PAULA; assert.equal((await pedir()).status, 403); globalThis.__who = null; assert.equal((await pedir()).status, 401); assert.deepEqual(globalThis.__counted, []);
  // A message of the professional is not an answer of the client.
  t.direct_conversations.push({ id: "h", client_id: CLI, professional_id: PRO, status: "open" }); t.direct_messages.push({ id: "m", conversation_id: "h", sender_id: PABLO, created_at: hace(1) }); assert.equal(await estado(), "puede");
});

test("the encrypted base decides the same: only with the permission that was just checked, and only while it is open", () => {
  const r = { client_id: CLI, status: "open", contact_mode: "proposals", allow_direct_contact: true, allow_phone_contact: null, accepted_professional_id: null }, pro = { id: PRO, is_banned: false };
  assert.equal(app.mayRead(PABLO, pro, r), "not_chosen"); assert.equal(app.mayRead(PABLO, pro, r, true), null); assert.equal(app.mayRead(PABLO, pro, { ...r, status: "cancelled" }, true), "not_chosen"); assert.equal(app.mayRead(PABLO, pro, { ...r, status: "in_progress", accepted_professional_id: PRO2 }, true), "not_chosen"); assert.equal(app.mayRead(PABLO, { ...pro, is_banned: true }, r, true), "not_professional");
});

test("the condition is saved only with the rule on, and the round tells once when it opens", async () => {
  t.request_whatsapp_backup.length = 0; t.publication_rules[0].state = "off"; await app.guardarRespaldo(globalThis.__db, SOL); assert.equal(t.request_whatsapp_backup.length, 0); t.publication_rules[0].state = "on"; await app.guardarRespaldo(globalThis.__db, SOL); assert.deepEqual(t.request_whatsapp_backup.map((x) => x.project_id), [SOL]);
  const [a, ...mas] = await app.whatsappAbiertos(globalThis.__db, Date.now() - 40 * DIA, Date.now()); assert.deepEqual(mas, []); assert.deepEqual([a.persona, a.ruta, a.aviso.data.regla], [PABLO, `/solicitudes/${SOL}`, "whatsapp_abierto"]); assert.ok(!JSON.stringify(a).includes("8777"));
  assert.deepEqual(await app.whatsappAbiertos(globalThis.__db, Date.now() - DIA, Date.now()), [], "a proposal from before the rule");
});

test("the form says it before publishing, and only then is it sent", () => {
  const form = readFileSync("src/components/projects/publish-project-modal.tsx", "utf8"); assert.match(form, /respaldo && <span data-respaldo-whatsapp> \{t\("guiadoRespaldo"\)\}/); assert.match(form, /respaldo \? \{ whatsappBackup: true \} : \{\}/);
  for (const l of ["es", "en"]) assert.match(readFileSync(`messages/${l}.json`, "utf8"), /"guiadoRespaldo": ".*3 d.*WhatsApp\."/);
});

test("938: one row for each request, only the server writes it, nobody changes it, and it goes with the request", async () => {
  const pg = new PGlite(); await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;create table projects(id uuid primary key);insert into projects values('${SOL}');`); await pg.exec(readFileSync("supabase/migrations/938_request_whatsapp_backup.sql", "utf8"));
  await pg.exec(`set role service_role;insert into request_whatsapp_backup(project_id) values('${SOL}')`); await assert.rejects(pg.exec(`insert into request_whatsapp_backup(project_id) values('${uid(99)}')`), /foreign key/); await assert.rejects(pg.exec("update request_whatsapp_backup set accepted_at=now()"), /permission denied/);
  for (const r of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${r}`); await assert.rejects(pg.query("select * from request_whatsapp_backup"), /permission denied/); await assert.rejects(pg.exec(`insert into request_whatsapp_backup(project_id) values('${SOL}')`), /permission denied/); }
  await pg.exec("reset role;delete from projects"); assert.equal((await pg.query("select count(*)::int n from request_whatsapp_backup")).rows[0].n, 0); await pg.exec(readFileSync("docs/infra/rollback/938_request_whatsapp_backup.sql", "utf8")); assert.equal((await pg.query("select to_regclass('request_whatsapp_backup') t")).rows[0].t, null); await pg.close();
});
