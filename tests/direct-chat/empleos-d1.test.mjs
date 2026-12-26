// Run: node --test tests/direct-chat/empleos-d1.test.mjs
// The jobs that a person published and the applications to them, from their copy (docs/infra/empleos-d1.md): the tables and permissions of 150, 660 and
// 775, 808, 809 and 828 as shipped, on an in-memory Postgres (PGlite), the real D1 tables on SQLite, and the application's own page and routes with the
// switches off and on. A session asks as `authenticated`, with the row security of the migrations. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, CLARA, CLOSED, EVA, EVERYONE, FILES, LUIS, NADIE, OTTO, PRIVATE, P_EVA, P_OTTO, SQL828, SUSP, TABLES, UNDO828, admin, app, asked, base, call, copy, d1, fromDatabase, jar, many, on, pg, run, same, send, setState, start, state, uid, who } from "./_empleos.mjs";

beforeEach(() => start(base.after));
after(() => pg?.close());
const byId = (rows) => [...rows].sort((a, b) => a.id.localeCompare(b.id));
/** The jobs of a professional, with who applied (the screen orders the applicants). */
const mine = async (p) => { const r = await call(p, "posts", "GET", { query: "?mine=1" }); return r.jobs ? { ...r, jobs: r.jobs.map((j) => ({ ...j, job_applications: byId(j.job_applications) })) } : r; };
const sent = (p) => call(p, "applications", "GET");
/** What the page "Mis empleos" gives to its screen, or why it does not. */
const page = async (p) => {
  who(p); let tree; try { tree = await app.page.default({ searchParams: Promise.resolve({}) }); } catch (e) { return e.message; }
  if (tree.type.key === "LoadFailedScreen") return "nothing";
  const { initialJobs, clientEmployer } = tree.props.children.find((c) => c.props?.initialJobs).props;
  return JSON.parse(JSON.stringify({ clientEmployer, jobs: initialJobs.map(({ job_applications: _raw, ...j }) => ({ ...j, applications: byId(j.applications) })) }));
};
const file = async (p, n) => (await send(p, "file", "GET", { params: { id: uid(n) } })).status;
const everything = async (p) => ({ mine: await mine(p), sent: await sent(p), page: await page(p) });
const n = (id) => Number(id.slice(0, 8)), ids = (rows) => rows?.map((x) => n(x.id)).sort();
const askedJobs = () => asked.filter((t) => /(job_posts|job_applications)$/.test(t));

test("the columns are the same in the application, D1 and the migration, and what is private never leaves the database", async () => {
  for (const { tbl, cols } of await many("select tbl,cols from area_sync_tables where area='empleos'")) {
    assert.deepEqual(cols, Object.keys(app.TABLES[tbl])); assert.deepEqual(d1().sql.prepare(`select name from pragma_table_info('${tbl}')`).all().map((r) => r.name).filter((c) => !c.startsWith("_")), cols);
    for (const { c, d } of await many(`select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name='${tbl}'`)) if (cols.includes(c)) assert.equal(app.TABLES[tbl][c], d === "boolean" ? "bool" : d === "integer" || d === "smallint" ? "num" : d === "date" ? "date" : d === "jsonb" || d === "ARRAY" ? "json" : d === "text" ? "text" : "id", `${tbl}.${c}`);
  }
  await on(); await same(); const all = JSON.stringify(TABLES.map((t) => globalThis.__d1.sql.prepare(`select * from ${t}`).all())); assert.ok(all.includes("Nota 201")); for (const x of PRIVATE) assert.ok(!all.includes(x), x);
});

test("off: the same questions as before, and the copy untouched", async () => {
  process.env.JOBS_D1_READ = "1";
  const jobs = (await mine(EVA)).jobs; assert.equal(jobs.length, 3); assert.deepEqual(asked, ["session professionals", "job_posts", "session job_posts", "job_posts"]); asked.length = 0;
  await sent(ANA); assert.deepEqual(asked, ["job_applications"]); assert.equal(globalThis.__d1.uses, 0);
});

test("on: every person sees the same as before in every list, and only the number, the names and an old letter are asked", async () => {
  await admin(`insert into user_blocks values('${EVA}','${ANA}'),('${LUIS}','${P_OTTO}')`);
  await on(); for (const person of EVERYONE) { const [now, today] = [await everything(person), await fromDatabase(() => everything(person))]; for (const k of Object.keys(today)) assert.deepEqual(now[k], today[k], `${person} ${k}`); }
  asked.length = 0; const jobs = (await mine(EVA)).jobs;
  // The live check of the account, the names, the letter of the only application without a résumé, and the numbers of the jobs.
  assert.deepEqual([...asked].sort(), ["job_posts", "profiles", "session job_applications", "session professionals", "session profiles"]);
  assert.equal(jobs.find((j) => n(j.id) === 102).job_applications[0].cover_letter, "Carta Vieja de antes"); assert.equal(jobs[0].contact_whatsapp, "8444-0009"); assert.ok(!JSON.stringify(jobs).includes(ANA));
  asked.length = 0; const mySent = (await sent(ANA)).applications; assert.deepEqual(askedJobs(), []); assert.deepEqual(mySent.map((a) => a.employer).filter(Boolean).length, 4); assert.equal((await sent(LUIS)).applications.find((a) => n(a.id) === 208).closed, true);
});

test("another account sees nothing that is not theirs, off and on", async () => {
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const jobs = async (p) => ids((await mine(p)).jobs), seen = async (p) => { const r = await page(p); return typeof r === "string" ? r : ids(r.jobs); }, applied = async (p) => ids((await sent(p)).applications);
    // The jobs, in any state: only whoever published them. The page of a professional shows the same as their panel.
    assert.deepEqual([await jobs(EVA), await jobs(OTTO), await jobs(CLARA), await jobs(ANA), await jobs(NADIE)], [[101, 102, 103], [104], [], [], []], mode);
    assert.deepEqual([await seen(EVA), await seen(OTTO), await seen(CLARA), await seen(ANA), await seen(NADIE)], [[101, 102, 103], [104], [105, 106], [], []], mode);
    // Who applied: only to the owner of that job, never to another employer nor to another applicant.
    const received = (r) => ids(r.jobs.flatMap((j) => j.job_applications ?? j.applications));
    assert.deepEqual([received(await mine(EVA)), received(await mine(OTTO)), received(await page(CLARA))], [[201, 202, 203], [204, 209], [205, 206]], mode);
    // What each one sent: their own, without what they withdrew.
    assert.deepEqual([await applied(ANA), await applied(LUIS), await applied(EVA), await applied(CLARA), await applied(NADIE)], [[201, 203, 205, 207], [202, 204, 208], [], [], []], mode);
    assert.ok(!/Nota|Empleo 104/.test(JSON.stringify(await sent(ANA))));
    // The contact of an applicant: only to a client who hires, of their own job and while it was not withdrawn; never to a professional.
    assert.deepEqual((await page(CLARA)).jobs.flatMap((j) => j.applications).map((a) => [n(a.id), a.contacto?.correo ?? null]), [[205, `${ANA}@privado.test`], [206, null]], mode); assert.ok(!JSON.stringify([await mine(EVA), await page(EVA)]).includes("privado.test"));
    // The documents: the applicant and the owner of the job.
    assert.deepEqual([await file(LUIS, 202), await file(EVA, 202)], [200, 200]); for (const p of [ANA, OTTO, CLARA, SUSP, NADIE, ADMIN]) assert.equal(await file(p, 202), 404, `${mode} ${p}`); assert.equal(await file(null, 202), 401);
    // Suspended: only their own, and they cannot publish.
    assert.deepEqual([await jobs(SUSP), await seen(SUSP), received(await mine(SUSP)), await applied(SUSP)], [[107], [107], [207], []], mode); assert.equal((await call(SUSP, "posts", "PATCH", { body: { id: uid(107), status: "paused" } })).status, 500);
    // Without a session.
    assert.deepEqual([(await mine(null)).status, (await sent(null)).status], [401, 401]); assert.match(await page(null), /^redirect .*login/);
    // Nobody changes what is not theirs.
    const before = JSON.stringify([await many("select * from job_posts order by id"), await many("select * from job_applications order by id")]);
    for (const p of [OTTO, CLARA, ANA, NADIE, null]) { assert.ok([401, 403].includes((await call(p, "posts", "PATCH", { body: { id: uid(101), status: "closed" } })).status)); assert.ok([401, 403].includes((await call(p, "posts", "DELETE", { query: `?id=${uid(102)}` })).status)); }
    for (const p of [OTTO, CLARA, NADIE, null]) for (const status of ["hired", "withdrawn"]) assert.ok([401, 404].includes((await call(p, "applications", "PATCH", { body: { id: uid(201), status } })).status)); assert.equal((await call(ANA, "applications", "PATCH", { body: { id: uid(201), status: "hired" } })).status, 400);
    assert.equal(JSON.stringify([await many("select * from job_posts order by id"), await many("select * from job_applications order by id")]), before, mode);
  }
});

test("a block gives nobody a list that is not theirs, and hides nothing that was seen before", async () => {
  await on(); await admin(`insert into user_blocks values('${ANA}','${OTTO}'),('${OTTO}','${ANA}'),('${EVA}','${LUIS}')`);
  assert.deepEqual([ids((await mine(OTTO)).jobs), ids((await sent(ANA)).applications), ids((await sent(LUIS)).applications)], [[104], [201, 203, 205, 207], [202, 204, 208]]); assert.ok(!JSON.stringify(await mine(OTTO)).includes("Ana Mora"));
  assert.deepEqual(await mine(EVA), await fromDatabase(() => mine(EVA)));
});

test("on: a closed account and a missing second factor read nothing, and a check that fails is not an answer", async () => {
  await on(); const all = async (p) => [(await mine(p)).status, (await sent(p)).status, await page(p)];
  assert.deepEqual(await all(CLOSED), [401, 401, "nothing"]);
  for (const p of [{ id: EVA, totp: true }, { id: ANA, totp: true }, ADMIN]) assert.deepEqual(await all(p), [403, 403, "nothing"]);
  const second = { id: EVA, totp: true, aal: "aal2" }; assert.equal((await mine(second)).jobs.length, 3); assert.equal((await sent(second)).status, 200); assert.equal((await page(second)).jobs.length, 3);
  const db = globalThis.__db; globalThis.__db = { ...db, from: (t) => (t === "profiles" ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: "down" } }) }) }) } : db.from(t)) };
  assert.deepEqual(await all(EVA), [503, 503, "nothing"]);
});

const POST = (r = {}) => ({ title: "Empleo nuevo", description: "Una descripción que pasa de treinta letras.", responsibilities: [], requirements: ["uno"], benefits: [], salary_min: 1, salary_max: null, openings: 1, application_deadline: null, employment_type: "full_time", experience_level: "any", workplace_type: "remote", salary_period: "monthly", currency: "CRC", show_salary: false, status: "published", contact_whatsapp: "88887777", screening_questions: [], ...r });
const applyTo = (id) => { const f = new FormData(); for (const [k, v] of Object.entries({ jobId: id, cvSource: "upload", letterSource: "none", note: "Quiero el puesto", answers: "[]" })) f.set(k, v); f.set("cvFile", new File(["%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"], "cv.pdf", { type: "application/pdf" })); return f; };
test("what each person writes is in the copy when the answer leaves", async () => {
  await on(); const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, JSON.stringify(r)); assert.equal(state("hold"), "0"); await same(JSON.stringify(a)); return r; };
  const posted = await ok(EVA, "posts", "POST", { body: POST({ employer_id: P_EVA }) }); assert.ok((await mine(EVA)).jobs.some((j) => j.id === posted.id));
  await ok(EVA, "posts", "POST", { body: POST({ employer_id: P_EVA, id: posted.id, title: "Empleo cambiado" }) }); assert.equal(copy("job_posts").find((j) => j.id === posted.id).title, "Empleo cambiado");
  const client = await ok(CLARA, "posts", "POST", { body: POST({ employer_name: "Clara Contrata" }) }); assert.equal(copy("job_posts").find((j) => j.id === client.id).status, "pending_review");
  // Applying: both see it at once.
  const one = await ok(NADIE, "applications", "POST", { body: applyTo(posted.id) }); assert.ok(one.conversationId); assert.equal(copy("job_applications").find((a) => a.id === one.applicationId).conversation_id, one.conversationId);
  assert.deepEqual((await sent(NADIE)).applications.map((a) => a.title), ["Empleo cambiado"]); assert.equal((await mine(EVA)).jobs.find((j) => j.id === posted.id).job_applications[0].profiles.full_name, "Nadie");
  await ok(EVA, "applications", "PATCH", { body: { id: one.applicationId, status: "shortlisted" } }); assert.equal((await sent(NADIE)).applications[0].status, "shortlisted");
  await ok(NADIE, "applications", "PATCH", { body: { id: one.applicationId, status: "withdrawn" } }); assert.deepEqual((await sent(NADIE)).applications, []); assert.equal(copy("job_applications").find((a) => a.id === one.applicationId).cv_source, null);
  await ok(EVA, "posts", "PATCH", { body: { id: posted.id, status: "closed" } }); await ok(EVA, "posts", "DELETE", { query: `?id=${posted.id}` }); assert.ok(!copy("job_applications").some((a) => a.id === one.applicationId));
  globalThis.__admin = { id: ADMIN }; await ok(ADMIN, "moderation", "POST", { body: { kind: "job", id: uid(101), action: "hide", reason: "Motivo de prueba" } }); assert.equal(copy("job_posts").find((j) => j.id === uid(101)).status, "paused");
  await ok(ADMIN, "edit", "PATCH", { body: { kind: "job", id: uid(102), title: "Título corregido", description: "Descripción corregida por el equipo de ContrataCR" } });
  await ok(ADMIN, "panel", "PATCH", { body: { kind: "jobs", id: client.id, status: "closed", reason: "Falta el horario" } }); assert.equal(copy("job_posts").find((j) => j.id === client.id).status, "closed");
});

test("what only SQL writes arrives with the next minute, only when a copied column changed", async () => {
  await on(); const notes = async () => (await many("select distinct k from area_sync_log where area='empleos'")).map((r) => n(JSON.parse(r.k)[0])).sort();
  for (const [sql, touched] of [[`update job_applications set status='reviewing' where id='${uid(201)}'`, [201]], [`update job_applications set phone='1',applicant_email='x',cv_snapshot='{"cv":{}}',letter_snapshot='{}',cover_letter='otra' where id='${uid(201)}'`, []], [`delete from direct_conversations where id='${uid(900)}'`, [201]], [`delete from job_applications where id='${uid(204)}'`, [204]], [`update job_posts set status='paused' where id='${uid(104)}'`, [104]]]) { await admin(sql); assert.deepEqual(await notes(), touched, sql); await run(); await same(sql); }
});

test("what decides a write comes from the database, never from a copy that is behind", async () => {
  await on(); await admin(`update job_posts set status='closed' where id='${uid(104)}'`);
  assert.equal((await call(NADIE, "applications", "POST", { body: applyTo(uid(104)) })).status, 409);
  // Withdrawn a moment ago, not copied yet: the contact is no longer given.
  await admin(`update job_applications set status='withdrawn' where id='${uid(205)}'`); assert.equal((await page(CLARA)).jobs.flatMap((j) => j.applications).find((a) => n(a.id) === 205).contacto, null);
});

test("an account that is deleted leaves the copy, with its jobs, the applications to them and those it sent", async () => {
  await on(); await admin(`delete from auth.users where id='${ANA}'`); assert.equal(await app.refreshAreas(), true); await same(); assert.ok(!JSON.stringify(TABLES.map(copy)).includes(ANA)); assert.deepEqual(ids(copy("job_applications")), [202, 204, 206, 208, 209]);
  await admin(`delete from auth.users where id in('${EVA}','${CLARA}')`); await app.refreshAreas(); await same(); assert.deepEqual([ids(copy("job_posts")), ids(copy("job_applications"))], [[104, 107, 108], [204, 208, 209]]);
});

test("an incomplete, old, foreign, held or broken copy is not used, and READ off goes back at once", async () => {
  await on(); const used = async () => { asked.length = 0; assert.equal((await sent(ANA)).applications.length, 4); const one = !askedJobs().length; asked.length = 0; assert.equal((await mine(EVA)).jobs.length, 3); assert.equal(!asked.includes("session job_posts"), one); return one; }; assert.equal(await used(), true);
  for (const [k, bad] of [["complete", "0"], ["source", "otra.supabase.co"], ["hold", "5"], ["schema", "apagada"], ["fresh_at", Date.now() - 601_000]]) { const good = state(k); setState(k, bad); assert.equal(await used(), false, k); setState(k, good); assert.equal(await used(), true); }
  globalThis.__jar.set("ccr_escritura", "1"); assert.equal(await used(), false, "whoever wrote something that could not be copied"); globalThis.__jar = jar();
  assert.equal(await fromDatabase(used), false); globalThis.__d1 = { prepare: globalThis.__d1.prepare, batch: async () => { throw new Error("down"); } }; assert.equal(await used(), false); globalThis.__d1 = undefined; assert.equal(await used(), false);
});

test("without 828 or its tables of D1 nothing changes; it can be undone and applied again", async () => {
  const objects = async () => (await many("select (select count(*) from pg_trigger t join pg_class c on c.oid=t.tgrelid where t.tgname like 'area_sync_note%' and c.relname in('job_posts','job_applications'))::int t,(select count(*) from area_sync_tables where area='empleos')::int a"))[0], undo = readFileSync(UNDO828, "utf8");
  assert.deepEqual(await objects(), { t: 6, a: 2 }); for (let i = 0; i < 2; i++) { await admin(undo); assert.deepEqual(await objects(), { t: 0, a: 0 }); } await admin(`update job_posts set title='Sin copia' where id='${uid(101)}'`); await admin(readFileSync(SQL828, "utf8")); assert.deepEqual(await objects(), { t: 6, a: 2 });
  process.env.JOBS_D1_SYNC = process.env.JOBS_D1_READ = "1"; await start(base.before); await run().catch(() => {}); assert.equal((await mine(EVA)).jobs.length, 3);
  await start(base.after); globalThis.__d1 = d1(FILES.filter((f) => !f.startsWith("0017"))); await run().catch(() => {}); assert.equal((await sent(ANA)).applications.length, 4); assert.equal((await call(EVA, "posts", "PATCH", { body: { id: uid(101), status: "paused" } })).status, 200);
});

test("only these files read the copy, every write of the site passes through it, and the deploy carries its switches", () => {
  const files = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f)).map((f) => [f, readFileSync(`src/${f}`, "utf8")]);
  assert.deepEqual(files.filter(([f, t]) => /(readArea|queryArea|areaRead)\(\s*["']empleos["']/.test(t) && !f.startsWith("lib/data-d1/")).map(([f]) => f), ["lib/jobs/copia.ts"]);
  assert.deepEqual(files.filter(([f, t]) => /\b(empleosDeLaCopia|postulacionesDeLaCopia)\(/.test(t) && f !== "lib/jobs/copia.ts").map(([f]) => f).sort(), ["app/api/jobs/applications/route.ts", "lib/marketplace/own-publications-server.ts"]);
  // The name of the table in publication-edit is a variable (tested above); the panel's change of a number touches no copied column but `updated_at`.
  const loose = [], inside = (t, i) => { const from = t.lastIndexOf("writeArea(", i); if (from < 0 || !t.slice(from, from + 60).includes('"empleos"')) return false; let depth = 0; for (const c of t.slice(from + 9, i)) { depth += c === "(" ? 1 : c === ")" ? -1 : 0; if (!depth) return false; } return true; };
  for (const [f, t] of files) for (const m of t.matchAll(/\.from\("(?:job_posts|job_applications)"\)\s*\.(?:insert|update|delete|upsert)\(.{0,40}/gs)) if (!inside(t, m.index) && !/(?:insert|update)\(fila\)/.test(m[0])) loose.push(`${f}: ${m[0]}`);
  assert.deepEqual(loose, []); assert.equal((readFileSync("src/app/api/jobs/posts/route.ts", "utf8").match(/writeArea\(\["tableros", "empleos"\], \(\) => guardar\(/g) ?? []).length, 2); assert.equal((readFileSync("src/app/api/admin/projects/convert-to-job/route.ts", "utf8").match(/writeArea\(\["tableros", "empleos"\], \(\) => insertar\(/g) ?? []).length, 2);
  for (const k of ["JOBS_D1_SYNC", "JOBS_D1_READ"]) assert.ok(readFileSync(".github/workflows/cloudflare-compatibility.yml", "utf8").includes(`${k}: \${{ vars.${k} }}`)); assert.match(readFileSync("scripts/cloudflare/data-d1-binding.mjs", "utf8"), /"JOBS"/);
});
