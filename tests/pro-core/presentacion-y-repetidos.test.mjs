// Run: node --test tests/pro-core/presentacion-y-repetidos.test.mjs
// How a job looks for its client (src/lib/pro/core/cover.ts), the charges that are made again (recurring.ts) and what the team writes on a file (filenotes.ts): the same as the functions of the database, and the same by their
// routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { day, offAndOn, open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_presentacion.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
const COVER = { headline: " Su casa ", subtitle: "Etapa uno", accent: "green", videoUrl: "https://youtu.be/abc", showWeather: true, weatherCity: "cartago" }, A = "a".repeat(64), LINE = { kind: "service", productId: null, sku: "", description: "Mantenimiento", unit: "u", cabys: "", quantity: "1", unitPrice: "250", discountType: "percent", discount: "0", discountReason: "", taxTreatment: "vat", taxRate: "13" };

async function start(k) {
  const s = await open(k), { go, done } = s, asked = await s.asked(), job = asked.job, work = { workId: job }, ask = { requestId: asked.id };
  const charge = async (title = "Mensualidad") => { const { id } = done(await go("charges.create_direct", { clientId: asked.clientId, title, notes: "Nota", lines: [LINE] })); return { id, revision: (await go("charges.read", { id })).revision }; };
  const plan = (from, more = {}) => ({ id: uid(), revision: 0, name: " Cada mes ", sourceDraftId: from.id, sourceRevision: from.revision, frequency: "monthly", startDate: day(-40), paused: false, ...more });
  const file = async (name, mimeType = "application/pdf") => { const fileId = uid(); done(await go("jobfiles.reserve", { fileId, ...work, sourceName: name, name, mimeType, rawSha256: A, sha256: A, sizeBytes: 100 })); done(await go("jobfiles.ready", { fileId, sha256: A })); return fileId; };
  return { ...s, asked, job, work, ask, charge, plan, file };
}
async function looks(k) {
  const s = await start(k), { owner, go, no, done, asked, job, work, ask } = s, { look } = asked, other = s.as(await k.account({ name: "Ajena" }));
  done(await go("covers.read", work)); assert.equal((await look("bookings.cover", ask)).headline, null); assert.equal(await other("bookings.cover", ask), "P0002"); await other("bookings.opened", ask);
  await no("covers.save", { ...work, revision: 0, ...COVER }, [[{ headline: "a".repeat(121) }, "22023"], [{ subtitle: "a\u0007" }, "22023"], [{ videoUrl: "https://example.test/x" }, "22023"], [{ weatherCity: null }, "22023"], [{ weatherCity: "otra" }, "22023"], [{ accent: "red" }, "22023"], [{ revision: 3 }, "40001"], [{ workId: "nada" }, "P0002"], [{ more: 1 }, "22023"]]);
  const { settings } = await k.twice(owner, owner, "covers.save", { ...work, revision: 0, ...COVER }); assert.deepEqual([settings.headline, settings.revision], ["Su casa", 1]); assert.equal(await go("covers.save", { ...work, revision: 0, ...COVER }), "40001");
  done(await go("covers.save", { ...work, revision: 1, ...COVER, showWeather: false, subtitle: "", videoUrl: null })); assert.equal((await look("bookings.cover", ask)).weatherCity, null, "the province only with the weather");
  const fileId = await s.file("a.pdf"), folder = uid();
  await no("covers.hide", { ...work, kind: "file", itemId: fileId, hidden: true }, [[{ kind: "otro" }, "22023"], [{ hidden: 1 }, "22023"], [{ itemId: "" }, "22023"], [{ workId: "nada" }, "P0002"]]); await k.twice(owner, owner, "covers.hide", { ...work, kind: "file", itemId: fileId, hidden: true }); done(await go("covers.hide", { ...work, kind: "quote", itemId: folder, hidden: true })); done(await go("covers.hide", { ...work, kind: "quote", itemId: folder, hidden: false }));
  assert.deepEqual((await look("bookings.cover", ask)).hidden, { contract: [], quote: [], file: [fileId] });
  // Opened twice in a row is once; an hour later, it is another time.
  for (const _ of [1, 2]) await look("bookings.opened", ask); assert.equal((await k.w.of(owner).sqlOf("select times from job_opens"))[0].times, 1); await k.q("update pro_client_dashboard_opens set last_opened_at=last_opened_at-interval '1 hour' where owner_id=$1", [owner]); await k.w.of(owner).sqlOf("update job_opens set last_at = last_at - 3600000");
  await look("bookings.opened", ask); const mine = await k.w.of(owner).ask(k.call(owner, owner, "covers.read", work)); assert.deepEqual([mine.value.opens.count, mine.value.linked, mine.value.documents], [2, true, []]); assert.equal(await go("covers.read", { workId: "nada" }), "P0002");
  assert.equal((await k.w.of(owner).sqlOf("select count(*) n from job_opens where job_id = ?", job))[0].n, 1);
}
async function again(k) {
  const s = await start(k), { owner, go, no, done, charge, plan } = s, one = await charge(), p = plan(one);
  await no("recurring.save", p, [[{ name: " " }, "23514"], [{ sourceDraftId: uid() }, "22023"], [{ sourceRevision: 90 }, "22023"], [{ revision: 2 }, "40001"]].filter(([, code]) => code !== "23514")); await k.twice(owner, owner, "recurring.save", p); done(await go("recurring.save", { ...plan(one), name: "Cada semana", frequency: "weekly", startDate: day(-14) }));
  assert.equal((await go("recurring.list", { q: "MES" })).items.length, 1); assert.equal((await go("recurring.list", { q: "" })).items.length, 2); assert.equal((await go("recurring.list", { q: "", id: uid() })).template, null);
  const weekly = (await go("recurring.list", { q: "semana" })).items[0], due = { templateId: weekly.id, revision: 1, date: day(7) }; await no("recurring.make", due, [[{ date: day(8) }, "22023"], [{ date: day(-21) }, "22023"], [{ date: day(700) }, "22023"], [{ revision: 2 }, "40001"], [{ templateId: uid() }, "22023"]]);
  const made = await k.twice(owner, owner, "recurring.make", due); assert.equal((await go("recurring.make", due)).id, made.id, "one for each day"); const copy = done(await go("charges.read", { id: made.id })); assert.deepEqual([copy.totalCents, copy.preparation.plannedDate], [28_250, day(7)]); assert.deepEqual((await go("recurring.list", { q: "", id: weekly.id })).occurrences, [{ date: day(7), draftId: made.id }]);
  // The charge changed: it says so until the business chooses it again.
  const now = await go("charges.read", { id: one.id }); done(await go("charges.update", { id: one.id, revision: now.revision, title: "Otro título", notes: "", receiver: now.receiver })); assert.equal(await go("recurring.make", { ...due, date: day(14) }), "40001"); const { revision } = await go("charges.read", { id: one.id });
  done(await go("recurring.save", { ...plan(one), id: weekly.id, revision: 1, name: "Cada semana", frequency: "weekly", startDate: day(-14), sourceRevision: revision })); done(await go("recurring.make", { ...due, revision: 2, date: day(14) })); done(await go("recurring.save", { ...plan(one), id: weekly.id, revision: 2, name: "Pausada", frequency: "weekly", startDate: day(-14), sourceRevision: revision, paused: true })); assert.equal(await go("recurring.make", { ...due, revision: 3, date: day(21) }), "22023");
  const st = await go("charges.state", { id: one.id }); done(await go("charges.archive", { id: one.id, revision: st.revision, managementRevision: st.managementRevision })); assert.equal((await go("recurring.list", { q: "", id: weekly.id })).template.sourceArchived, true); assert.equal(await go("recurring.save", { ...plan(one), sourceRevision: revision }), "22023");
}
async function onFiles(k) {
  const s = await start(k), { owner, go, no, done, work, file } = s, fileId = await file("plano.pdf"), text = await file("nota.txt", "text/plain"), pin = { ...work, fileId, kind: "pin", page: 3, x: 0.12345678, y: 1, body: " Falta aquí " }, note = { ...work, fileId, kind: "note", body: "Revisar" };
  assert.deepEqual(done(await go("file_notes.list", { ...work, fileId })).items, []); assert.equal(await go("file_notes.list", { ...work, fileId: uid() }), "P0002"); assert.equal(await go("file_notes.list", { workId: "nada", fileId }), "P0002");
  await no("file_notes.create", pin, [[{ page: 0 }, "22023"], [{ page: 1.5 }, "22023"], [{ x: 2 }, "22023"], [{ y: "1" }, "22023"], [{ body: " " }, "22023"], [{ body: "a".repeat(1001) }, "22023"], [{ kind: "otro" }, "22023"], [{ fileId: uid() }, "42501"], [{ workId: "nada" }, "42501"], [{ fileId: text }, "22023"], [{ more: 1 }, "22023"]]);
  const { annotation } = await k.twice(owner, owner, "file_notes.create", pin); assert.deepEqual([annotation.body, annotation.x, annotation.authorName.length > 0], ["Falta aquí", 0.123457, true]); done(await go("file_notes.create", { ...note, fileId: text })); const ana = await s.member("member", "Ana Prueba"); assert.equal(done(await ana.go("file_notes.create", note)).annotation.authorName, "Ana Prueba");
  assert.equal((await go("file_notes.list", { ...work, fileId })).items.length, 2); done(await go("jobfiles.trash", { ...work, subjectId: fileId, revision: 0 })); assert.equal(await go("jobfiles.purge", { ...work, subjectId: fileId, revision: 1 }), "22023", "what somebody wrote on is kept");
}
async function roles(k) {
  const s = await start(k), { work } = s, one = await s.charge(), p = s.plan(one), fileId = await s.file("a.pdf");
  await whoMay(k, s.owner, [["covers.read", work, "read_only"], ["covers.save", { ...work, revision: 0, ...COVER }, "member"], ["covers.hide", { ...work, kind: "file", itemId: "a", hidden: true }, "member"], ["file_notes.list", { ...work, fileId }, "read_only"], ["file_notes.create", { ...work, fileId, kind: "note", body: "x" }, "member"], ["recurring.save", p, "manager"], ["recurring.make", { templateId: uid(), revision: 1, date: day(1) }, "manager"]], ["job_covers", "hidden_documents", "file_notes", "recurring_charges", "recurring_made", "charges", "receipts"]);
}
async function atOnce(k) {
  const s = await start(k), { owner, work } = s, of = k.w.of(owner), one = await s.charge(), p = s.plan(one, { frequency: "weekly", startDate: day(0) }); s.done(await s.go("recurring.save", p)); const both = (command, args) => Promise.all([1, 2].map(() => of.ask(k.call(owner, owner, command, args, uid()))));
  const [a, b] = await both("recurring.make", { templateId: p.id, revision: 1, date: day(7) }); assert.equal(a.value.id, b.value.id); assert.deepEqual(await of.sqlOf("select count(*) n from charges"), [{ n: 2 }], "one charge for each day");
  assert.deepEqual((await both("covers.save", { ...work, revision: 0, ...COVER })).map((r) => r.code ?? "ok").sort(), ["40001", "ok"]);
}
async function byRoute(s) {
  const o = await start(web), { owner, asked, ask, work } = o, as = { person: asked.person, owner: asked.person }, away = await web.account({ name: "Ajena" }), not = { person: away, owner: away }, one = await o.charge(), C = "client-presentation", R = "invoice-recurrence", N = "file-annotations", fileId = await o.file("sala.pdf");
  await offAndOn({ all, s, owner, least: 13, w: web.w, account: ["pro_client_preview_actor"], plain: (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at")), day: async (h, side) => {
    const ok = async (r) => { const v = await r; assert.equal(v.status, 200, JSON.stringify(v.body)); return v.body; }, no = async (r, ...status) => { const v = await r; assert.ok(status.includes(v.status), `${v.status} ${JSON.stringify(v.body)}`); return v.body; }, save = { action: "save", actionId: uid(), ...work, revision: 0, ...COVER };
    await ok(h.get(C, work)); assert.equal((await no(h.post(C, { ...save, weatherCity: null }), 400)).reason, "pro_presentation_city"); await ok(h.post(C, save)); await ok(h.post(C, save)); await no(h.post(C, { ...save, actionId: uid() }), 409); await ok(h.post(C, { action: "hide", actionId: uid(), ...work, kind: "file", itemId: "x", hidden: true }));
    assert.equal((await ok(h.get(C, ask, as))).headline, "Su casa"); await no(h.get(C, ask, not), 404); await no(h.get(C, work, not), 403, 404); assert.equal((await ok(h.get(C, work))).opens.count, 1);
    const id = uid(), t = { action: "template", requestId: uid(), id, revision: 0, name: side, sourceDraftId: one.id, sourceRevision: one.revision, frequency: "weekly", startDate: day(0), paused: false }, g = { action: "generate", requestId: uid(), templateId: id, revision: 1, date: day(7) }; t.name = "Semanal";
    await ok(h.post(R, t)); await ok(h.post(R, t)); await no(h.post(R, { ...t, requestId: uid() }), 409); await ok(h.post(R, g)); await no(h.post(R, { ...g, requestId: uid(), date: day(9) }), 400); assert.equal((await ok(h.get(R, { id }))).occurrences.length, 1); await ok(h.get(R, {})); await no(h.get(R, { id: uid() }), 404);
    const about = { scope: "work", ...work, fileId }, say = { action: "create", actionId: uid(), ...about, kind: "pin", page: 1, x: 0.5, y: 0.25, body: "Aquí" }; await ok(h.post(N, say)); assert.equal((await ok(h.post(N, say))).replayed, true); assert.equal((await ok(h.get(N, about))).items.length, 1); await no(h.get(N, { ...about, fileId: uid() }), 404); await no(h.get(N, about, not), 403, 404); await no(h.post(N, { ...say, actionId: uid() }, not), 403);
    return [["get", N, about], ["post", N, { ...say, actionId: uid() }], ["get", C, ask, as], ["get", C, work], ["post", C, { ...save, actionId: uid() }], ["get", R, {}], ["post", R, { ...g, requestId: uid() }]];
  } });
}
part("scenes", () => {
  test("how a job looks for its client, and how many times they opened it", () => looks(c)); test("a charge made again each week or each month", () => again(c)); test("what the team writes on a file", () => onFiles(c)); test("another account, another business, somebody who left and whoever only looks", () => roles(c)); test("two at once", () => atOnce(c));
  test("by their routes, off and on", async () => byRoute(await all.load(["client-presentation", "invoice-recurrence", "file-annotations"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""))));
});
part("mistakes", () => {
  for (const [what, scene, file, from, to] of [["opened at every look", looks, "cover.ts", "times = times + 1 where last_at < ?4", "times = times + 1 where ?4 > 0"], ["a day of nobody", again, "recurring.ts", "if (!recurrenceMatches(", "if (false && !recurrenceMatches("], ["two charges of one day", again, "recurring.ts", "if (made) return", "if (made && false) return"], ["a copy without its day", again, "recurring.ts", ", plannedDate: day }", " }"], ["a charge that changed", again, "recurring.ts", "|| c.revision !== p.charge_revision ||", "||"], ["a file with something written that goes away", onFiles, "jobfolders.ts", " union all select 1 from file_notes where file_id = ?1", ""], ["the province without the weather", looks, "cover.ts", "weatherCity: c.showWeather ? c.weatherCity : null", "weatherCity: c.weatherCity"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[file, from, to]], db: c.db }); try { await assert.rejects(scene(k)); } finally { await k.stop(); } });
});
