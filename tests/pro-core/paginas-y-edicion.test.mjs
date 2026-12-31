// Run: node --test tests/pro-core/paginas-y-edicion.test.mjs
// A business that is in its object, and what goes on being decided or shown from the database (docs/infra/negocio-en-objetos.md, sections 7 and 8): the pages where somebody without an account writes to it, its edition
// and its modules, the folders of its library and the parts that are closed. And while it comes back, looking writes nothing. By the real gate, session and routes. No network, no accounts.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { at, HOURS } from "./_abrir.mjs";
import { comparator, uid, worker } from "./_comparador.mjs";
import { breakable, make } from "./_indice.mjs";
import { folder, functions, pages, ROUTES, states } from "./_llegadas.mjs";
import { part } from "./_partes.mjs";
import { gateway } from "./_puerta.mjs";
import { handsOf } from "./_rutas.mjs";
import { site } from "./_sitio.mjs";

const c = await comparator({ functions, states, index: true }); await make(c.w.datos); await c.db.exec(ROUTES); await c.db.exec(readFileSync("supabase/migrations/970_pro_reminders_except.sql", "utf8"));
await c.db.exec("create table if not exists interaction_events(id int, professional_id uuid, event_type text, type text, visitor_hash text, created_at timestamptz)");
const all = site(c), { db } = all, g = await gateway(c, ["catalog", "site-public", "contact-form-public", "editions", "company-folder-access", "company-files", "connectors", "ads-tracking", "company-portfolio", "company-ad-builder", "client-project-overview", "client-finances", "work-billing"]), d1 = breakable(c.w.datos); g.site.env.DATOS_D1 = d1.db;
const mode = (v) => { if (v) process.env.PRO_NEGOCIO_DO = v; else delete process.env.PRO_NEGOCIO_DO; }; after(async () => { mode(null); await c.stop(); await c.db.close(); });
const FAKES = { "next/server": "export const NextResponse=Response;" }, NAMES = ["appointment-preferences", "appointment-requests", "client-presentation"];
const load = async (...changes) => { const s = await all.load(`${NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join("")} export { transferBusiness } from "./src/lib/pro/core/transfer-today"; export * as today from "./src/lib/pro/core/place-today";`, { fakes: FAKES, changes }); return { ...s, trip: (owner, action, anyway = false) => s.transferBusiness(db, owner, action, anyway, { quiet: 60 }).then((r) => ({ status: r.status, ...r.body })) }; };
let made = 0;
const goes = async (s, owner) => { mode("1"); const r = await s.trip(owner, "go"); assert.equal(r.status, 200, JSON.stringify(r)); s.today.forgetPlaces(); }, everything = async (owner) => JSON.stringify((await c.w.of(owner).everything({ owner })).tables);
const comes = async (s, owner) => { assert.equal((await s.trip(owner, "return")).status, 200); const { sql } = await s.trip(owner, "back"); await c.db.exec(sql); const done = await s.trip(owner, "finish"); assert.equal(done.status, 200, JSON.stringify(done)); s.today.forgetPlaces(); };
const post = (app, person, route, body, ws) => g.ask(app, person, route, { method: "POST", body, ws });
const inBase = async (owner) => (await c.q("select (select count(*)::int from pro_clients where user_id=$1) clients,(select count(*)::int from pro_lead_center_records where owner_id=$1) leads", [owner]))[0], inObject = async (owner) => (await c.w.of(owner).sqlOf("select (select count(*) from clients) clients, (select count(*) from leads) leads"))[0];
/** Somebody who works there, only in the object: they came in after it went. */
const hired = async (owner, role) => { const person = await c.account({ name: "Integrante", email: `i${uid()}@example.test` }); await c.w.of(owner).sqlOf("insert into members(id, person, name, email, account_email, role, active, created_at, updated_at) values(?, ?, 'Integrante', 'i@example.test', 'i@example.test', ?, 1, 1, 1)", uid(), person, role); return person; };

async function visits(s, app) {
  mode(null); const a = await c.business(), { slug, form } = await pages(c, a, `sitio-prueba-${++made}`), send = (more = {}) => ({ action: "submit", slug, submissionId: uid(), name: "Visitante", email: "visita@example.test", phone: "", message: "Quiero una cotización", service: "", area: "", marketingConsent: true, language: "es", code: null, utm: {}, website: "", ...more });
  const reply = () => ({ id: form, submissionId: uid(), consent: true, website: "", answers: { name: "Persona Interesada", email: "interesada@example.test", phone: "8888-2222", message: "Hola" } });
  await goes(s, a); const before = await inBase(a), first = send(); for (const _ of [1, 2]) { const r = await post(app, null, "site-public", first); assert.equal(r.status, 200, JSON.stringify(r.body)); } assert.equal((await post(app, null, "contact-form-public", reply())).status, 200);
  assert.deepEqual(await inBase(a), before, "nothing in the rows that stayed behind"); assert.deepEqual(await inObject(a), { clients: 2, leads: 2 }); assert.equal((await c.q("select count(*)::int n from pro_mkt_contacts where owner_id=$1", [a]))[0].n, 0, "without lists, no consent is written down");
  // Somebody with a business of their own in another place writes to this one like anybody.
  const other = await c.business(); assert.equal((await post(app, other, "site-public", send({ email: "otra@example.test" }))).status, 200);
  // Where it is cannot be known: it is not written in either.
  s.today.forgetPlaces(); d1.state.down = true; try { const r = await post(app, null, "site-public", send()); assert.equal(r.status, 503); } finally { d1.state.down = false; } assert.deepEqual(await inBase(a), before);
  // On its way back it is said, and nothing is lost: it is there when it is back.
  assert.equal((await s.trip(a, "return")).status, 200); s.today.forgetPlaces(); for (const [route, body] of [["site-public", send()], ["contact-form-public", reply()]]) { const r = await post(app, null, route, body); assert.deepEqual([r.status, r.body.code], [503, "business_moving"], route); }
  const { sql } = await s.trip(a, "back"); await c.db.exec(sql); assert.equal((await s.trip(a, "finish")).status, 200); assert.deepEqual(await inBase(a), { clients: 3, leads: 3 }); s.today.forgetPlaces(); assert.equal((await post(app, null, "site-public", send({ email: "tercera@example.test" }))).status, 200); assert.deepEqual(await inBase(a), { clients: 4, leads: 4 });
}
async function edition(s, app) {
  mode(null); const a = await c.business(), of = c.w.of(a), meta = async () => Object.fromEntries((await of.sqlOf("select key, value from meta where key in ('edition', 'tier', 'edition_active')")).map((m) => [m.key, m.value])); await goes(s, a);
  const boss = await hired(a, "admin"), read = async (who = a) => (await g.ask(app, who, "editions", { ws: a })).body, choose = async (who, edition, more = {}) => post(app, who, "editions", { actionId: uid(), edition, revision: (await read()).revision, ...more }, a);
  assert.equal((await read(boss)).canChange ?? true, true); const r = await choose(boss, "restaurantes"); assert.equal(r.status, 200, JSON.stringify([r, g.asked])); assert.equal((await c.q("select edition from pro_workspace_editions where owner_id=$1", [a]))[0].edition, "restaurantes"); assert.equal((await meta()).edition, "restaurantes", "the object heard it"); assert.deepEqual((await s.trip(a, "compare")).behind, []);
  const may = async (path) => (await of.ask(c.call(boss, a, "team.authorize", { method: "GET", path }))).value.allowed; assert.equal(await may("/api/pro/menu"), true);
  // Whoever may no longer, by what they are there, even if the old rows say something else.
  await of.sqlOf("update members set role = 'member' where person = ?", boss); assert.equal((await choose(boss, "servicios")).status, 403); await choose(await c.business(), "servicios"); assert.equal((await meta()).edition, "restaurantes", "somebody else chooses only for their own");
  // The object did not hear it: it is said that it was not saved, `compare` tells, and the same request again, or the administration, puts it right.
  const lost = { actionId: uid(), edition: "servicios", revision: (await read()).revision }; g.down.object = "edition"; try { assert.equal((await post(app, a, "editions", lost, a)).status, 503); } finally { g.down.object = false; } const told = await s.trip(a, "compare"); assert.deepEqual([told.same, told.behind], [false, ["pro_workspace_editions"]]);
  assert.equal((await post(app, a, "editions", lost, a)).status, 200); assert.equal((await meta()).edition, "servicios"); assert.equal(await may("/api/pro/menu"), false); await c.q("insert into pro_workspace_modules(owner_id,module,enabled,source) values($1,'menu',true,'admin')", [a]); assert.deepEqual((await s.trip(a, "compare")).behind, ["pro_workspace_modules"]); assert.equal((await s.trip(a, "index")).status, 200); assert.deepEqual((await s.trip(a, "compare")).behind, []); assert.equal(await may("/api/pro/menu"), true);
  // With nothing else different, that alone is said too.
  const b = await c.business(); await goes(s, b); assert.equal((await s.trip(b, "compare")).same, true); await c.q("insert into pro_workspace_editions(owner_id,edition,revision) values($1,'autos',1) on conflict(owner_id) do update set edition=excluded.edition,revision=pro_workspace_editions.revision+1", [b]); const only = await s.trip(b, "compare"); assert.deepEqual([only.same, only.behind, only.differences], [false, ["pro_workspace_editions"], {}]);
  // One that arrives late does not take the place of a newer one.
  assert.equal(await of.edition({ owner: a, now: { edition: "autos", tier: "plus", active: true, seen: 1, modules: [] } }), true); assert.equal((await meta()).edition, "servicios"); assert.equal(await of.edition({ owner: uid(), now: { edition: "autos", tier: "plus", active: true, seen: 99, modules: [] } }), false);
  await s.trip(a, "return"); s.today.forgetPlaces(); assert.equal((await choose(a, "autos")).body.code, "business_moving"); await c.q("update pro_workspace_editions set tier='pro',revision=revision+1 where owner_id=$1", [a]); const { sql } = await s.trip(a, "back"); await c.db.exec(sql); assert.equal((await s.trip(a, "finish")).status, 200, "what is decided in the database does not stop it"); assert.equal((await c.q("select tier from pro_workspace_editions where owner_id=$1", [a]))[0].tier, "pro"); s.today.forgetPlaces(); assert.equal((await choose(a, "autos")).status, 200);
}
async function library(s, app) {
  mode(null); const a = await c.business(), of = c.w.of(a), dir = await folder(c, a, "Planos"), inside = await folder(c, a, "Adentro", dir), gone = await folder(c, a, "De antes"), L = "company-folder-access"; await goes(s, a);
  const ana = await hired(a, "manager"), give = (folderId, level = "view") => post(app, a, L, { action: "grant", actionId: uid(), folderId, memberUserId: ana, level }); const list = async () => (await g.ask(app, a, L, { query: `?folderId=${inside}` })).body.members;
  assert.deepEqual((await list()).map((m) => [m.userId, m.level, m.effective]), [[ana, null, null]], "the team is the one of the object"); assert.equal((await give(dir)).status, 200); assert.equal((await give(gone)).status, 200); assert.deepEqual((await list()).map((m) => [m.level, m.effective]), [[null, "view"]]); assert.equal((await c.q("select count(*)::int n from pro_company_folder_access where owner_id=$1", [a]))[0].n, 0);
  const see = (id, who = ana) => g.ask(app, who, "company-files", { ws: a, query: `?view=list&folderId=${id}` }).then((r) => r.status), save = (id) => post(app, ana, "company-files", { action: "folder_save", actionId: uid(), folderId: uid(), revision: 0, parentId: id, name: `Nueva ${uid()}`, favorite: false }, a).then((r) => r.status);
  assert.equal(await see(inside), 200, "one inside another that they were given"); assert.equal(await see(await folder(c, a, "Otra")), 403); assert.equal(await save(dir), 403, "only to look"); await give(dir, "edit"); assert.equal(await save(dir), 200);
  await of.sqlOf("update members set active = 0 where person = ?", ana); assert.ok([401, 403].includes(await see(inside)), "whoever left"); await of.sqlOf("update members set active = 1 where person = ?", ana);
  // One that was deleted for good in the database, with somebody who opened it, does not stop the way back.
  await c.q("delete from pro_company_folders where owner_id=$1 and id=$2", [a, gone]); await comes(s, a); assert.deepEqual(await c.q("select folder_id::text f,member_user_id::text m,level from pro_company_folder_access where owner_id=$1", [a]), [{ f: dir, m: ana, level: "edit" }]);
  // The object keeps what it had when it left, also who opened the folder that no longer exists: with PASE=1 the whole of it is taken to the database again as it is (_pase.mjs), without the filter of the trip.
  await of.sqlOf("delete from folder_access where folder_id = ?", gone);
}
async function closed(s, app) {
  const { a, job } = await wanted(s), asks = [["connectors", ""], ["ads-tracking", "?from=2026-01-01&to=2026-12-31"], ["company-portfolio", "?view=metrics&from=2026-01-01&to=2026-12-31"]], state = async () => { const out = []; for (const [route, query] of asks) out.push((await g.ask(app, a, route, { query })).status); return out; };
  await c.q("update pro_work set stage='completed' where user_id=$1 and id=$2", [a, job]); assert.deepEqual((await g.ask(app, a, "company-portfolio", {})).body.works.map((w) => w.id), [job]); await goes(s, a); for (const [route, query] of asks) { const r = await g.ask(app, a, route, { query }); assert.equal(r.status, 503, `${route}: ${JSON.stringify(r.body)}`); } const p = await g.ask(app, a, "company-portfolio", {}); assert.equal(p.status, 200, JSON.stringify(p.body)); assert.deepEqual(p.body.works, []);
  const publish = { action: "publish", id: uid(), workId: job, profession: "pintor", title: "Una casa", description: "", recipient: "", photos: ["https://example.test/a.jpg"], consentKind: "client_written", consentNote: "Por escrito", consentOn: "2026-01-01" }; const p2 = await post(app, a, "company-portfolio", publish); assert.equal(p2.status, 503, JSON.stringify(p2.body));
  await comes(s, a); assert.ok((await state()).every((x) => x !== 503), JSON.stringify(await state()));
}
/** Somebody asked for a job from the site and has it. */
async function wanted(s) {
  mode(null); const a = await c.business({ hours: HOURS }), person = await c.account({ name: "Quien Pide", email: `q${uid()}@example.test` }), h = handsOf(all, s, a), own = { person: a, owner: a }, them = { person, owner: person }, id = uid(); await c.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true) on conflict do nothing", [a]);
  assert.equal((await h.post("appointment-preferences", { actionId: uid(), enabled: true, revision: 0 }, own)).status, 200); const r = await h.post("appointment-requests", { action: "create", actionId: uid(), id, professionalId: a, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start: at(5, "09:00"), preferredDay: null, preference: "" }, them); assert.equal(r.status, 200, JSON.stringify(r.body));
  return { a, person, h, them, id, job: (await c.q("select work_id from pro_appointment_requests where id=$1", [id]))[0].work_id };
}
async function looking(s, app) {
  const { a, person, h, them, id, job } = await wanted(s), of = c.w.of(a), ask = { requestId: id }; await goes(s, a); assert.equal((await h.get("client-presentation", ask, them)).status, 200); assert.equal((await of.sqlOf("select times from job_opens"))[0].times, 1, "in its place it is written down");
  assert.equal((await s.trip(a, "return")).status, 200); const { sql } = await s.trip(a, "back"); await c.db.exec(sql); s.today.forgetPlaces(); const before = await everything(a); await of.sqlOf("update job_opens set last_at = last_at - 3600000"); const old = await everything(a);
  for (const r of [await h.get("client-presentation", ask, them), await g.ask(app, person, "client-project-overview", { query: `?requestId=${id}` }), await g.ask(app, person, "client-finances", { query: `?requestId=${id}` }), await g.ask(app, a, "work-billing", { query: `?workId=${job}` })]) assert.equal(r.status, 200, JSON.stringify(r.body));
  // Every command that only looks, by the business and by whoever asked it for the job.
  const { COMMANDS } = await commands(); for (const [name, k] of Object.entries(COMMANDS)) if (!k.write) for (const who of [a, person]) for (const args of [{}, ask, { workId: job }]) await of.ask(c.call(who, a, name, args));
  assert.equal(await everything(a), old, "looking changes nothing"); await of.sqlOf("update job_opens set last_at = last_at + 3600000"); assert.equal(await everything(a), before); const done = await s.trip(a, "finish"); assert.equal(done.status, 200, JSON.stringify(done));
}
const commands = async () => { const { build } = await import("esbuild"), out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export { COMMANDS } from "./src/lib/pro/core/commands";` }, bundle: true, write: false, format: "esm" }); return import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`); };
/** The owner whose account was suspended: what each side answers by the real routes. */
async function suspended(s, app) {
  const { a, person, id, job } = await wanted(s), query = `?requestId=${id}`; await c.q("insert into pro_client_dashboards(owner_id,work_id,revision,show_updates,show_daily_logs,show_files,show_finances,show_schedule,show_payment_plan) values($1,$2,1,true,true,true,true,true,true)", [a, job]);
  const say = async () => { const out = []; for (const [who, route, q] of [[person, "client-project-overview", query], [person, "client-finances", query], [a, "work-billing", `?workId=${job}`]]) { const r = await g.ask(app, who, route, { query: q }); out.push([route, r.status, who === a ? null : r.body]); } return out; };
  const open = await say(); assert.deepEqual(open.map((r) => r[1]), [200, 200, 200]); assert.ok(open[0][2].finances && open[1][2].visible, "there is something to see"); await c.account({ id: a, disabled: true }); const base = await say(); assert.deepEqual(base.map((r) => r[1]), [200, 200, 403]); await c.account({ id: a, disabled: false });
  await goes(s, a); assert.deepEqual(await say(), open); await c.account({ id: a, disabled: true }); try { assert.deepEqual(await say(), base); } finally { await c.account({ id: a, disabled: false }); }
}
const ready = async (scene) => { const s = await load(), app = await g.load(); try { await scene(s, app); } finally { mode(null); d1.state.down = false; } };
part("scenes", () => {
  test("what somebody without an account sends goes where the business is", () => ready(visits)); test("its edition and its modules", () => ready(edition)); test("who opens the folders of its library", () => ready(library)); test("the parts that are closed", () => ready(closed)); test("while it comes back, looking writes nothing", () => ready(looking)); test("the account of the owner is suspended", () => ready(suspended));
});
/** With one change in what the site serves (`app`), in the trip or a page (`s`), or in the object. */
part("mistakes", () => {
  const outside = "core/outside-today.ts", told = "core/edition-today.ts", trip = "core/transfer-today.ts";
  for (const [what, scene, side, ...change] of [
    ["what somebody sends is written in the database", visits, "app", outside, 'if (home === "base") return null;', 'if (home) return null;'], ["not known is the database", visits, "app", outside, "if (!home) return refused(req, AGAIN);", "if (!home) return null;"], ["on its way it is written", visits, "app", outside, "if (onItsWay(home)) return refused(", "if (onItsWay(home)) return null as never; if (false) return refused("],
    ["the object does not hear its edition", edition, "app", "api/pro/editions/route.ts", "where==='object'&&!await tellEdition(c.owner)", "false"], ["it is said that it was saved and it was not heard", edition, "app", told, "return true; } catch { return false; }", "return true; } catch { return true; }"], ["whoever may no longer chooses", edition, "app", told, 'may === "no" ? "role"', 'may === "no" ? "object"'], ["on its way it is chosen", edition, "app", told, 'if (onItsWay(home)) return "moving";', ""],
    ["`compare` does not tell", edition, "s", trip, "same: !differences.length && !behind.length", "same: !differences.length"], ["the administration does not put it right", edition, "s", trip, "(await there.edition({ owner, now: await editionNow(db, owner) })) && ", ""],
    ["the team of the old rows", library, "app", "core/library-today.ts", "if (!there) return null;", "if (there || !there) return null;"], ["only to look, and it is changed", library, "app", "core/library-today.ts", '(mine === "view" && level === "view")', 'mine === "view"'], ["a folder that is not there comes back", library, "s", trip, "opened.filter((r) => folders.has(String(r.folder_id)))", "opened"],
    ["the measures of the old rows", closed, "app", "company-portfolio/route.ts", "const there=await inItsObject(a.user.id);if(there!==false)return waiting(req);", ""], ["a job is shown to the public by its old row", closed, "app", "company-portfolio/route.ts", "if(input.action==='publish'&&await inItsObject(a.user.id)!==false)return waiting(req);", ""], ["the finished jobs of before", closed, "app", "company-portfolio/route.ts", "there?{...r.data as object,works:[]}:r.data", "r.data"],
  ]) test(`noticed: ${what}`, async () => {
    const s = await load(...(side === "s" ? [change] : [])), app = await g.load(side === "app" ? change : undefined); s.today.forgetPlaces();
    try { await assert.rejects(async () => scene(s, app), (e) => e.code === "ERR_ASSERTION" || e.code === "P0001"); } finally { await c.db.exec("rollback").catch(() => {}); mode(null); s.today.forgetPlaces(); d1.state.down = false; g.down.object = false; }
  });
  test("noticed: what looks writes in one that is held", async () => {
    const s = await load(), app = await g.load(), mine = c.w; c.w = await worker([["core.ts", "if (!command.write && store.written", "if (false && store.written"]], { index: true });
    try { await make(c.w.datos); g.site.env.DATOS_D1 = c.w.datos; await assert.rejects(async () => looking(s, app), { code: "ERR_ASSERTION" }); } finally { const other = c.w; c.w = mine; g.site.env.DATOS_D1 = d1.db; await other.stop(); mode(null); s.today.forgetPlaces(); }
  });
});
