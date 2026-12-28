// Run: node --test tests/pro-core/mensajes.test.mjs
// What a business and whoever asked for a job write to each other (src/lib/pro/core/messages.ts), with their files and the notice of each message: the same as the functions of
// the database, and the same by their routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make, rows } from "./_indice.mjs";
import { functions, ROUTES, states } from "./_mensajes.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
/** With the index, for the routes: what was already told to it is no longer waiting in the object. */
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
const load = (changes = []) => all.load(["work-messages", "work-message-files", "notifications"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes });
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"), FILE = { body: "", name: "plano.pdf", mimeType: "application/pdf", sizeBytes: 120, sha256: "a".repeat(64) };
const said = (v) => v.items.map((m) => m.body);

async function talk(k) {
  const s = await open(k), { owner, go, no } = s, { id, job, look } = await s.asked(" Quien Pide "), other = await s.asked("Otra Persona"), ask = { requestId: id };
  assert.deepEqual((await go("messages.threads", { workId: job })).threads.map((t) => [t.clientName, t.unread, t.lastAt]), [["Quien Pide", 0, null]]); assert.deepEqual((await go("messages.threads", { workId: "nada" })).threads, []); assert.deepEqual(said(await go("messages.page", ask)), []);
  await k.twice(owner, owner, "messages.post", { ...ask, body: "  Buenos días  " }); assert.equal((await look("bookings.messages", ask)).unread, 1); await look("bookings.post_message", { ...ask, body: "Hola\n¿A qué hora?" });
  // Whoever writes has read what was there; the other side has not.
  assert.equal((await look("bookings.messages", ask)).unread, 0); const v = await go("messages.page", ask); assert.deepEqual([v.unread, said(v), v.items.map((m) => m.side), v.items[0].authorName, v.counterpart], [1, ["Buenos días", "Hola\n¿A qué hora?"], ["pro", "client"], "Negocio de Prueba", "Quien Pide"]); assert.equal((await go("messages.threads", { workId: job })).threads[0].unread, 1);
  assert.deepEqual(await go("messages.seen", ask), { ...ask, unread: 0 }); assert.equal((await go("messages.page", ask)).unread, 0); await look("bookings.seen_messages", ask);
  await no("messages.post", { ...ask, body: "x" }, [[{ body: " " }, "22023"], [{ body: "x".repeat(2001) }, "22023"], [{ body: 3 }, "22023"], [{ requestId: "x" }, "22023"], [{ requestId: uid() }, "42501"], [{ otra: 1 }, "22023"]]); await no("messages.page", ask, [[{ before: uid() }, "40001"], [{ requestId: uid() }, "42501"]]);
  const key = uid(); await go("messages.post", { ...ask, body: "uno" }, key); assert.equal(await go("messages.post", { ...ask, body: "dos" }, key), "22023");
  // The conversation of somebody else, also asked as the business that they are not.
  for (const who of [other.look, s.as(await k.account())]) for (const [command, more] of [["bookings.messages", {}], ["bookings.post_message", { body: "x" }], ["bookings.seen_messages", {}], ["bookings.message_files", {}]]) assert.equal(await who(command, { ...ask, ...more }), "42501", command);
  // One that was cancelled has no conversation any more; the messages stay written.
  await go("messages.post", { requestId: other.id, body: "Hola" }); s.done(await go("appointments.cancel", { id: other.id, revision: 0, note: "" })); assert.equal(await go("messages.page", { requestId: other.id }), "42501"); assert.equal(await other.look("bookings.messages", { requestId: other.id }), "42501");
}
async function pages(k) {
  const s = await open(k), { id } = await s.asked(), ask = { requestId: id }, boss = await s.member("member"); for (let n = 1; n <= 20; n++) await s.go("messages.post", { ...ask, body: `Mensaje ${n}` });
  assert.equal(await s.go("messages.post", { ...ask, body: "Uno más" }), "54000"); assert.equal(await boss.go("messages.post", { ...ask, body: "Uno más" }), "54000", "all the team is one side");
}
async function long(k) {
  const s = await open(k), { id, look } = await s.asked(), ask = { requestId: id }; for (let n = 1; n <= 16; n++) { await s.go("messages.post", { ...ask, body: `Del negocio ${n}` }); await look("bookings.post_message", { ...ask, body: `De quien pide ${n}` }); }
  const v = await s.go("messages.page", ask); assert.equal(v.items.length, 30); assert.equal(v.hasMore, true); assert.equal(v.items.at(-1).body, "De quien pide 16"); const rest = await s.go("messages.page", { ...ask, before: v.items[0].id }); assert.deepEqual(said(rest), ["Del negocio 1", "De quien pide 1"]); assert.equal(rest.hasMore, false);
}
async function files(k) {
  const s = await open(k), { owner, go, no } = s, { id, look } = await s.asked(), other = await s.asked("Otra"), ask = { requestId: id }, one = uid(), two = uid(), at = { ...ask, fileId: one, mimeType: "application/pdf" };
  assert.equal((await go("messages.place", at)).path, `${owner}/${id}/${one}.pdf`); assert.equal((await look("bookings.message_place", { ...at, mimeType: "image/jpeg" })).path, `${owner}/${id}/${one}.jpg`); await no("messages.place", at, [[{ mimeType: "image/png" }, "22023"], [{ requestId: uid() }, "42501"]]); assert.equal(await other.look("bookings.message_place", at), "42501");
  const v = await k.twice(owner, owner, "messages.attach", { ...ask, ...FILE }, one); assert.equal(v.message.body, "plano.pdf"); assert.equal(v.file.messageId, one); await look("bookings.attach_message", { ...ask, ...FILE, body: " La sala ", name: "sala.jpg", mimeType: "image/jpeg", sha256: "b".repeat(64) }, two);
  assert.deepEqual((await go("messages.files", ask)).files.map((f) => f.name), ["plano.pdf", "sala.jpg"]); assert.equal((await look("bookings.message_files", ask)).files.length, 2); assert.equal((await look("bookings.message_file", { fileId: one })).sha256, "a".repeat(64)); assert.equal((await go("messages.file", { fileId: two })).name, "sala.jpg");
  for (const [who, command, fileId] of [[other.look, "bookings.message_file", one], [go, "messages.file", uid()], [s.as(await k.account()), "bookings.message_file", two]]) assert.equal(await who(command, { fileId }), "P0002");
  await no("messages.attach", { ...ask, ...FILE }, [[{ sizeBytes: 0 }, "22023"], [{ sizeBytes: 20_971_521 }, "22023"], [{ sizeBytes: "120" }, "22023"], [{ sha256: "x" }, "22023"], [{ mimeType: "image/png" }, "22023"], [{ body: null }, "22023"], [{ requestId: uid() }, "42501"], [{ body: "x".repeat(2001) }, "22023"]]); assert.equal(await other.look("bookings.attach_message", { ...ask, ...FILE }), "42501");
  // They do not count in what the files of the jobs may take.
  assert.equal((await go("messages.page", ask)).items.length, 2);
}
async function told(k) {
  const s = await open(k), { id, job, look } = await s.asked(""), page = (of) => of("notices.page", { view: "all", after: null }), ana = await s.member("member", "Ana Ruiz"); await s.go("messages.post", { requestId: id, body: "Del negocio" }); await look("bookings.post_message", { requestId: id, body: "x".repeat(500) });
  for (const of of [s.go, ana.go]) { const v = (await page(of)).items.filter((i) => i.event === "client_message"); assert.deepEqual(v.map((i) => [i.title, i.body.length, i.link]), [["Cliente", 400, { tab: "pro_agenda", cita: job, vistaTrabajo: "messages" }]]); }
}
async function roles(k) {
  const s = await open(k), { id, job } = await s.asked(), ask = { requestId: id }; await s.go("messages.attach", { ...ask, ...FILE }); const [{ id: fileId }] = (await s.go("messages.files", ask)).files;
  await whoMay(k, s.owner, [["messages.threads", { workId: job }, "read_only"], ["messages.page", ask, "read_only"], ["messages.files", ask, "read_only"], ["messages.file", { fileId }, "read_only"], ["messages.post", { ...ask, body: "x" }, "member"], ["messages.seen", ask, "member"], ["messages.place", { ...ask, fileId, mimeType: "image/jpeg" }, "member"], ["messages.attach", { ...ask, ...FILE }, "member"]], ["messages", "files"]);
}
/** Whoever asked deletes their account: what they wrote and what they were written goes, with its files. */
async function forgotten(k) {
  const s = await open(k), one = await s.asked(), other = await s.asked("Otra"), of = k.w.of(s.owner); for (const x of [one, other]) await x.look("bookings.attach_message", { requestId: x.id, ...FILE }); await of.accountDeleted({ owner: s.owner, person: one.person });
  assert.deepEqual((await of.sqlOf("select request_id r from messages union all select entity_id from files where entity = 'message' union all select request_id from message_reads")).map((r) => r.r), [other.id, other.id, other.id]);
  assert.deepEqual((await of.outbox(1000)).filter((m) => m.topic === "file").map((m) => [m.key.split("/")[1], m.value]), [[one.id, '"pro-work-message-files"']]); assert.deepEqual([...new Set((await of.filesOf({ owner: s.owner })).map((f) => f.entity))].sort(), ["message", "pro-work-message-files"]);
}
async function byRoute(s) {
  const o = await open(web), { owner } = o, { id, job, person } = await o.asked(), stranger = await web.account({ name: "Ajena", email: `s${uid()}@example.test` }), out = await o.member("admin", "Quien Salió"), as = { person, owner: person }, not = { person: stranger, owner: stranger }; let last = null;
  const plain = (v) => JSON.parse(JSON.stringify(v, (key, x) => (key === "path" ? "path" : x)));
  const then = await offAndOn({ all, s, owner, least: 14, plain, account: [], w: web.w, day: async (h) => {
    const send = (body, who) => h.post("work-messages", { action: "post", actionId: uid(), requestId: id, body }, who), file = (more, who) => h.post("work-message-files", { requestId: id, actionId: uid(), body: "", name: "plano.pdf", base64: PDF.toString("base64"), ...more }, who);
    await h.get("work-messages", { view: "threads", workId: job }); await send("Hola"); await send("Buenas", as); const again = { action: "post", actionId: uid(), requestId: id, body: "Una vez" }; await h.post("work-messages", again); await h.post("work-messages", again); await h.post("work-messages", { ...again, body: "Otra cosa" });
    await h.get("work-messages", { view: "thread", requestId: id }); await h.get("work-messages", { view: "thread", requestId: id }, as); await h.post("work-messages", { action: "read", requestId: id }, as); await h.get("work-messages", { view: "threads", workId: job }); await h.get("notifications", { view: "count" });
    const a = await file({}); assert.equal(a.status, 200, JSON.stringify(a.body)); const b = await file({ name: "otro.pdf", body: "Vea" }, as); assert.equal(b.status, 200, JSON.stringify(b.body)); last = b.body.file.id; await h.get("work-message-files", { requestId: id }); await h.get("work-message-files", { requestId: id }, as);
    const got = await h.get("work-message-files", { fileId: a.body.file.id }, as); assert.equal(got.status, 200); assert.ok(got.body.startsWith("%PDF")); await h.get("work-message-files", { fileId: last }); assert.equal(all.files.size, 2);
    // Another account, by all the doors: nothing is written, also not its file.
    for (const v of [await send("x", not), await h.get("work-messages", { view: "thread", requestId: id }, not), await h.get("work-message-files", { requestId: id }, not), await h.get("work-message-files", { fileId: last }, not), await file({}, not)]) assert.ok([403, 404].includes(v.status), JSON.stringify(v)); assert.equal(all.files.size, 2); await h.get("work-messages", { view: "thread", requestId: uid() }); await h.get("work-message-files", { fileId: uid() });
    return [["get", "work-messages", { view: "threads", workId: job }], ["get", "work-messages", { view: "thread", requestId: id }], ["get", "work-messages", { view: "thread", requestId: id }, as], ["post", "work-messages", { action: "post", actionId: uid(), requestId: id, body: "x" }, as], ["get", "work-message-files", { requestId: id }, as], ["get", "work-message-files", { fileId: last }, as]];
  } });
  on(true); await web.w.of(owner).sqlOf("update members set active = 0 where person = ?", out.person); const late = await then.get("work-messages", { view: "thread", requestId: id }, { person: out.person, owner, role: "admin" }); assert.equal(late.status, 403); assert.equal(JSON.stringify(late.body).includes("Hola"), false);
  assert.equal((await rows(web.w.datos, "select 1 from pro_index where kind = 'given' and person = ? and live = 1", person)).length, 2); on(false);
}
part("scenes", () => {
  for (const [what, scene] of [["what the two sides write", talk], ["so many in a minute", pages], ["page by page", long], ["the files of a message", files], ["the notice of a message", told], ["who may", roles]]) test(what, () => scene(c));
  test("whoever asked deletes their account", async () => { const k = await comparator({ functions, states: { postgres: async () => ({}), object: async () => ({}) }, db: c.db }); try { await forgotten(k); } finally { await k.w.stop(); } });
  test("by their routes, off and on", async () => byRoute(await load()));
});
part("mistakes", () => { const m = "messages.ts";
  for (const [what, scene, f, from, to] of [["the conversation of another", talk, m, 'side === "pro" || r.client === ctx.session.person.id', "true"], ["what is not agreed any more", talk, m, '(r.status === "confirmed" || r.status === "completed") && ', ""], ["what was read is still new", talk, m, "and created_at > coalesce(", "and 0 <= coalesce("], ["one's own is new", talk, m, "side <> ?2", "side = ?2"],
    ["the next page repeats", long, m, "n < ?2", "n <= ?2"], ["without a limit", pages, m, ">= MOST)", ">= 1000)"], ["the file of another", files, m, 'talk(ctx, f.entity_id, side, "P0002");', ""], ["any kind of file", files, m, "sizeBytes > BYTES", "false"], ["what the business wrote is told", told, "notices.ts", "where side = 'client' and", "where"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[f, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
  test("noticed: the bytes of whoever may not stay", async () => { const s = await load([["work-message-files/route.ts", "if(path.error)return proDbError(path.error,'El hilo cambió.');", ""]]); await assert.rejects(byRoute(s), { code: "ERR_ASSERTION" }); });
});
