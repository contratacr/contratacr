// Run: node --test tests/direct-chat/empleos-de-dos-duenos.test.mjs
// The jobs that an account published as a client and those of its professional profile, together; deleting one, with what happens to whoever applied; and
// telling the team about one of a client, or blocking them. The site's own pages and routes over _empleos.mjs, with the copy off and on. Never a hosted database.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ANA, CLARA, EVA, LUIS, NADIE, NOTHING, OTTO, UPLOAD, admin, app, application, base, call, insert, job, many, mine, more, on, page, pg, rebuild, start, uid, who } from "./_empleos.mjs";

/** A module that answers nothing, except for this. */
const only = (code) => `${NOTHING};${code}`;
Object.assign(more.stubs, {
  "@/lib/files": "export const fileBucket=(_,b)=>({upload:async()=>({error:null}),remove:async(x)=>{globalThis.__removed.push([b,...x]);return{error:null}},download:async()=>({data:null,error:null})});",
  "@/lib/notifications/avisar": only("module.exports.avisar=async(_,a)=>{globalThis.__told.push(...[a].flat());return{nuevos:[],error:null}};"),
  "@/lib/direct-chat/bloqueo": only("module.exports.yaBloqueaba=async()=>({si:false,error:null});module.exports.anotarBloqueo=async(_,a,b)=>{globalThis.__blocked.push([a,b]);return null};"),
  "@/lib/direct-chat/hilo-objeto": only("module.exports.cambiandoHilosDe=(_a,_b,w)=>w();"), "@/lib/direct-chat/objeto": NOTHING, "@/lib/realtime/emitir": NOTHING,
});
more.source += "export * as editar from './src/app/[locale]/empleos/[id]/editar/page';export * as block from './src/app/api/block/route';export {resolveReportTarget} from './src/lib/moderation/report-target';export {duenoDelFormulario,rutaAdministrarEmpleo} from './src/lib/jobs/empleador';";
await rebuild();

const P_CLARA = uid(13), n = (id) => Number(id.slice(0, 8)), ids = (rows) => rows.map((x) => n(x.id)).sort();
beforeEach(async () => { await start(base.after); Object.assign(globalThis, { __told: [], __removed: [], __blocked: [] }); });
after(() => pg?.close());
/** Clara, who hired as a client, creates a professional profile and publishes with it. */
const becomesProfessional = () => admin(`set session_replication_role=replica;${insert("professionals", { id: P_CLARA, profile_id: CLARA, slug: "clara", business_name: "Clara Diseños", is_banned: false, verification_status: "verified" })};${job(109, { employer_id: P_CLARA })};${application(210, 109, LUIS)};set session_replication_role=origin`);
const edit = async (p, id, query = {}) => { who(p); try { const t = await app.editar.default({ params: Promise.resolve({ id }), searchParams: Promise.resolve(query) }); return t.type.key === "LoadFailedScreen" ? "failed" : t.props; } catch (e) { return e.message; } };
const POST = (r = {}) => ({ title: "Empleo cambiado", description: "Una descripción que pasa de treinta letras.", responsibilities: [], requirements: [], benefits: [], salary_min: null, salary_max: null, openings: 1, application_deadline: null, employment_type: "full_time", experience_level: "any", workplace_type: "remote", salary_period: "monthly", currency: "CRC", status: "published", show_salary: true, screening_questions: [], contact_whatsapp: "8444-0004", ...r });

test("who hired as a client and then offers services keeps every job, its applicants and the way to edit it", async () => {
  await becomesProfessional();
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const panel = await mine(CLARA), own = await page(CLARA);
    assert.deepEqual([ids(panel.jobs), ids(own.jobs)], [[105, 106, 109], [105, 106, 109]], mode);
    const created = panel.jobs.map((j) => j.created_at); assert.deepEqual(created, [...created].sort().reverse(), "newest first");
    // The contact of an applicant is only for the jobs of a client: with a professional they have Mensajes.
    const contact = (jobs, key) => Object.fromEntries(jobs.flatMap((j) => j[key]).map((a) => [n(a.id), !!a.contacto?.correo]));
    assert.deepEqual([contact(panel.jobs, "job_applications"), contact(own.jobs, "applications")], [{ 205: true, 206: false, 210: false }, { 205: true, 206: false, 210: false }], mode);
    // Each one opens with the owner that published it.
    const [client, pro] = [await edit(CLARA, uid(105), { from: "panel" }), await edit(CLARA, uid(109))];
    assert.deepEqual([client.professionalId, client.clientEmployer.displayName, client.backHref], [null, "Clara Contrata", "/dashboard/profesional?mode=offer&tab=jobs"]); assert.deepEqual([pro.professionalId, pro.clientEmployer, pro.backHref], [P_CLARA, null, `/empleos/${uid(109)}`]);
    for (const p of [EVA, OTTO, ANA]) assert.match(await edit(p, uid(105)), /not found|redirect/); assert.match(await edit(OTTO, uid(109)), /not found/);
  }
  // Saving the correction works; something new still goes with the professional profile.
  assert.equal((await call(CLARA, "posts", "POST", { body: POST({ id: uid(105), employer_name: "Clara Contrata" }) })).status, 200); assert.equal((await many(`select title from job_posts where id='${uid(105)}'`))[0].title, "Empleo cambiado");
  assert.equal((await call(CLARA, "posts", "POST", { body: POST({ employer_name: "Clara Contrata" }) })).status, 403);
  // Not a way into the job of another, and it leaves no employer profile behind.
  assert.equal((await call(OTTO, "posts", "POST", { body: POST({ id: uid(105), employer_name: "Otto" }) })).status, 403); assert.equal((await many("select id from employer_profiles")).length, 1);
});

test("a list that could not be read is told, never shown empty", async () => {
  const db = globalThis.__session; globalThis.__session = () => { const s = db(); return { ...s, rpc: () => ({ maybeSingle: async () => ({ data: null, error: { code: "57014", message: "timeout" } }) }) }; };
  assert.equal(await page(CLARA), "nothing"); assert.equal((await mine(CLARA)).status, 503); assert.equal(await edit(CLARA, uid(105)), "failed");
});

test("deleting a job tells whoever was waiting, once, and takes the files they sent; nobody else hears", async () => {
  for (const mode of ["off", "on"]) {
    await start(base.after); Object.assign(globalThis, { __told: [], __removed: [] });
    await admin(`set session_replication_role=replica;${job(110, { status: "closed", title: "Asistente" })};${application(211, 110, LUIS, { ...UPLOAD, cv_file_path: "l/cv.pdf", letter_file_path: "l/carta.pdf" })};${application(212, 110, ANA)};${application(213, 110, NADIE, { ...UPLOAD, status: "rejected", cv_file_path: "n/cv.pdf" })};${application(214, 110, CLARA, { status: "withdrawn", cv_source: null, cv_snapshot: null })};set session_replication_role=origin`);
    if (mode === "on") await on();
    assert.equal((await call(OTTO, "posts", "DELETE", { query: `?id=${uid(110)}` })).status, 403); assert.deepEqual([globalThis.__told, globalThis.__removed], [[], []]);
    assert.equal((await call(EVA, "posts", "DELETE", { query: `?id=${uid(110)}` })).status, 200);
    assert.deepEqual(globalThis.__told.map((a) => [a.user_id, a.llave]).sort(), [[ANA, `empleo-eliminado:${uid(110)}`], [LUIS, `empleo-eliminado:${uid(110)}`]].sort(), mode); assert.match(globalThis.__told[0].message, /^"Asistente" ya no está disponible\./);
    assert.deepEqual(globalThis.__removed.map(([b, ...f]) => [b, f.sort()]), [["professional-cvs", ["l/carta.pdf", "l/cv.pdf", "n/cv.pdf"]]], mode); assert.equal((await many(`select id from job_applications where job_id='${uid(110)}'`)).length, 0);
    // Again, or one that is published: nothing more happens.
    assert.equal((await call(EVA, "posts", "DELETE", { query: `?id=${uid(110)}` })).status, 200); assert.equal((await call(EVA, "posts", "DELETE", { query: `?id=${uid(101)}` })).status, 409); assert.equal(globalThis.__told.length, 2);
  }
});

test("the job of a client can be told to the team and its owner blocked", async () => {
  const target = await app.resolveReportTarget(globalThis.__db, "job", uid(105)); assert.deepEqual([target.subject_user_id, target.professional_id, target.target_type], [CLARA, null, "job"]);
  assert.equal((await app.resolveReportTarget(globalThis.__db, "job", uid(101))).subject_user_id, EVA);
  await admin("create table reports(kind text,reporter_id uuid,subject_user_id uuid,target_type text,target_id uuid,blocked_profile_id uuid,professional_id uuid,professional_slug text,professional_name text,reason text,reporter_email text);grant all on reports to service_role");
  // The conversations between the two are of bloqueo.test.mjs: here none.
  const db = globalThis.__db, none = { update: () => none, or: () => none, neq: async () => ({ error: null }) }; globalThis.__db = { ...db, from: (t) => (t === "direct_conversations" ? none : db.from(t)) };
  const r = await call(ANA, "block", "POST", { body: { jobId: uid(105) } }); assert.deepEqual([r.status, r.blockedId, globalThis.__blocked], [200, CLARA, [[ANA, CLARA]]]);
  assert.equal((await call(CLARA, "block", "POST", { body: { jobId: uid(105) } })).status, 400); assert.equal((await call(ANA, "block", "POST", { body: { jobId: uid(999) } })).status, 404);
});

test("each job is edited and administered with the owner that published it", () => {
  const client = { id: "e", displayName: "Clara", whatsapp: "" };
  assert.deepEqual(app.duenoDelFormulario({ employer_profile_id: "e" }, "p", client), { professionalId: null, clientEmployer: client }); assert.deepEqual(app.duenoDelFormulario({ employer_profile_id: null }, "p", client), { professionalId: "p", clientEmployer: null });
  assert.equal(app.rutaAdministrarEmpleo("x", null), "/empleos/mis-empleos?job=x"); assert.equal(app.rutaAdministrarEmpleo("x", "p"), "/dashboard/profesional?mode=offer&tab=jobs&job=x");
});
