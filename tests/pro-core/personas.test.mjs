// Run: node --test tests/pro-core/personas.test.mjs
// What a person asked of several businesses and what they were given: their list, each thing, and what they answer, by the routes of /api/pro, off and on
// (docs/infra/negocio-en-objetos.md, section 9). No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { comparator, uid, worker } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_cobros.mjs";
import { breakable, make, unmake } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { handsOf, sameDay } from "./_rutas.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states, index: true }); await make(c.w.datos); await c.db.exec(ROUTES);
after(async () => { on(false); await c.stop(); await c.db.close(); });
const all = site(c), { touched, down, files, mails } = all, d1 = breakable(c.w.datos); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = d1.db;
const NAMES = ["catalog", "appointment-preferences", "appointment-requests", "appointment-reschedule", "visit-preparation", "work-files", "private-estimates", "private-estimate-publications", "quote-print"];
const load = (changes = []) => all.load(NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes });
const DAY = 86_400_000, day = (n) => new Date(Date.now() - DAY / 4 + n * DAY).toISOString().slice(0, 10), at = (n, time) => `${day(n)}T${time}:00-06:00`;
const HOURS = { durationMinutes: 60, weekly: [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({ weekday, start: "08:00", end: "16:00" })), closedDates: [], specialHours: [] };
const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" };
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"), R = "appointment-requests", M = "appointment-reschedule", V = "visit-preparation", P = "private-estimate-publications", F = "work-files";

/** A person, somebody else, and two businesses that receive requests; the first one asks something before a visit. */
async function open(s) {
  const [one, two] = [await c.business({ hours: HOURS }), await c.business({ hours: HOURS })], person = await c.account({ name: "Persona Interesada", email: `p${uid()}@example.test` }), other = await c.account({ name: "Otra Persona", email: `o${uid()}@example.test` }), h = handsOf(all, s, one), { get, post } = h;
  for (const o of [one, two]) await c.q("insert into pro_appointment_notice_rollout(owner_id,enabled) values($1,true) on conflict do nothing", [o]);
  const as = (p) => ({ person: p, owner: p }), them = as(person), act = (route, body, who) => post(route, { actionId: uid(), ...body }, who); for (const o of [one, two]) await act("appointment-preferences", { enabled: true, revision: 0 }, as(o));
  const question = uid(); await act(V, { action: "settings", revision: 0, bufferMinutes: 15, noticeMinutes: 60, questions: [{ id: question, label: "Tiene parqueo", service: "", required: false }] }, as(one));
  const request = async (professionalId, start, who = them, id = uid()) => { const r = await act(R, { action: "create", id, professionalId, service: "Limpieza", durationMinutes: 60, locationKind: "agree", locationText: "", note: "", start, preferredDay: start ? null : day(6), preference: "" }, who); return { id, r }; };
  return { one, two, person, other, as, them, h, get, post, act, question, request };
}
/** What they were given by one business: a quote of its own to the person of that request. */
async function given(o, owner, requestId) {
  const { get, act, as, person } = o, me = as(owner), I = await get("private-estimates", { view: "context", clientId: `reservation-${person}` }, me), s = I.body; assert.equal(I.status, 200, JSON.stringify(s));
  const q = { estimateId: uid() }; await act("private-estimates", { action: "save", ...q, revision: 0, clientId: s.client.id, clientFingerprint: s.clientFingerprint, source: s.source, issuer, title: "Limpieza de sala", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [{ id: uid(), description: "Limpieza", unit: "m2", qtyMilli: 1000, unitPriceCents: 5000, discountBps: 0, taxBps: 1300, catalogProductId: null }] }, me);
  const publicationId = uid(), r = await act(P, { action: "publish", publicationId, ...q, estimateRevision: 1, recipient: { kind: "linked", requestId, recipientId: person } }, me); assert.equal(r.status, 200, JSON.stringify(r.body)); return { publicationId, contentHash: r.body.publication.contentHash };
}

async function whole(s) {
  const o = await open(s), { one, two, other, as, them, h, get, post, act, question, request } = o, [me, you, else_] = [as(one), as(two), as(other)];
  const a = (await request(one, at(5, "09:00"))).id, b = (await request(two, null)).id, d = (await request(two, at(7, "10:00"))).id; await request(one, at(6, "09:00"), else_);
  await get(R, { view: "client" }, them); await get(R, { view: "client", status: "requested" }, them); await get(R, { view: "client", status: "confirmed" }, them); await get(R, { view: "client" }, else_); await get(R, { view: "client" }, you);
  for (const id of [a, b, uid()]) for (const who of [them, else_]) await get(R, { view: "detail", id }, who);
  // What it asks before the visit, and what they answer.
  const p = (await request(one, null)).id, said = { action: "answers", requestId: p, revision: 0, answers: [{ id: question, value: "Hay" }] }; await get(V, { requestId: a }, them); await get(V, { requestId: a }, else_); await act(V, said, else_); assert.equal((await act(V, said, them)).status, 200); await act(V, said, them); await get(V, { requestId: p }, them); await get(V, { requestId: p }, me);
  // Proposed by the business, accepted or cancelled by them, and by nobody else.
  await act(R, { action: "propose", id: b, revision: 0, start: at(6, "13:00"), durationMinutes: 60, note: "En la tarde" }, you); await act(R, { action: "accept", id: b, revision: 1 }, else_); await act(R, { action: "accept", id: b, revision: 1 }, me); await act(R, { action: "accept", id: b, revision: 0 }, them); const key = { action: "accept", actionId: uid(), id: b, revision: 1 }; await post(R, key, them); await post(R, key, them);
  await act(R, { action: "confirm", id: uid(), revision: 0 }, me); await act(M, { action: "propose", requestId: b, id: uid(), requestRevision: 2, start: at(8, "11:00"), durationMinutes: 60, note: "" }, me);
  await act(R, { action: "cancel", id: d, revision: 0, note: "" }, else_); await act(R, { action: "cancel", id: d, revision: 0, note: "Ya no" }, them); await get(R, { view: "client", status: "cancelled" }, them); await act(R, { action: "confirm", id: a, revision: 0 }, me); await get(R, { view: "client" }, them);
  // Moved to another day.
  const rev = (await get(R, { view: "detail", id: a }, them)).body.request.revision, move = (id, note = "") => act(M, { action: "propose", requestId: a, id, requestRevision: rev, start: at(8, "09:00"), durationMinutes: 60, note }, me), first = uid(), second = uid(), answer = (action, id, who) => act(M, { action, requestId: a, id, revision: 1 }, who);
  await move(first); await get(M, { requestId: a }, them); await get(M, { requestId: a }, else_); await get(M, { requestId: a, day: day(8), duration: "60" }, them); await answer("decline", first, else_); await answer("decline", first, them); await move(second, "Mejor"); await answer("accept", second, else_); await answer("accept", second, you); await answer("accept", second, them); await get(M, { requestId: a }, them); await get(R, { view: "detail", id: a }, them);
  // Files that were given to them.
  const workId = (await get(R, { view: "detail", id: a }, me)).body.request.workId, fileId = uid(); assert.ok(workId); await post(F, { action: "upload", workId, fileId, name: "Plano.pdf", data: PDF.toString("base64") }, me); await get(F, { fileId }, them); await get(F, { requestId: a }, them); await act(F, { action: "publish", workId, fileId, revision: 1, recipientId: o.person }, me);
  assert.equal((await get(F, { fileId }, them)).status, 200); assert.equal((await get(F, { requestId: a }, them)).body.items.length, 1); await get(F, { fileId }, else_); await get(F, { requestId: a }, else_); await get(F, { requestId: b }, them); await get(F, { fileId: uid() }, them);
  // Quotes of the two.
  const q = await given(o, one, a), r = await given(o, two, b), t = await given(o, two, b), L = { view: "list", side: "client" }, of = (x) => ({ publicationId: x.publicationId }), reply = (action, x, who, more = {}) => act(P, { action, ...x, revision: 1, ...more }, who); assert.equal((await get(P, L, them)).body.items.length, 3); await get(P, L, else_); await get(P, L, you);
  for (const who of [them, else_, me]) { await get(P, { view: "detail", ...of(q) }, who); await get(P, { view: "history", ...of(q) }, who); await get("quote-print", of(q), who); } await get(P, { view: "detail", publicationId: uid() }, them);
  await reply("accept", q, else_); await reply("accept", q, me); await reply("accept", { ...q, contentHash: "b".repeat(64) }, them); mails.length = 0; const yes = { action: "accept", actionId: uid(), ...q, revision: 1 }; assert.equal((await post(P, yes, them)).status, 200); await post(P, yes, them); assert.equal(mails[0].kind, "quote_accepted"); await reply("decline", r, them); await reply("request_changes", t, else_, { note: "Otro color" }); await reply("request_changes", t, them, { note: "Otro color" });
  const receipt = await get(P, { view: "action", actionId: yes.actionId }, them); assert.ok(receipt.body.receipt, "what they answered is found again"); await get(P, { view: "action", actionId: yes.actionId }, else_); await get(P, { view: "action", actionId: uid() }, them); await get(P, L, them); await get(P, { view: "detail", ...of(q) }, them); await get(P, { view: "history", ...of(t) }, them);
  return h.said;
}
const ACCOUNT = new Set(["professionals", "profiles", "pro_memberships", "pro_document_branding_for_print", "pro_lead_origins"]);
/** Today the function of a quote says of one that is not there that it is not there, and of somebody else's that it is closed; now both are the same. */
const otherwise = (name, off, then) => name.startsWith(`GET ${P} {"view":"detail"`) && off.status === 404 && then?.status === 403;
const same = (s) => sameDay(all, () => whole(s), { account: ACCOUNT, otherwise, least: 45 });

/** Pages, in the order of all the businesses together, and the hundred a day. */
async function pages(s) {
  on(true); const o = await open(s), { one, two, person, them, get, request } = o, made = []; for (let n = 0; n < 21; n++) made.unshift((await request(n % 2 ? one : two, null)).id);
  const a = (await get(R, { view: "client" }, them)).body, b = (await get(R, { view: "client", after: a.nextCursor }, them)).body; assert.deepEqual([...a.items, ...b.items].map((r) => r.id), made); assert.equal(a.items.length, 20); assert.equal(b.nextCursor, null);
  const put = c.w.datos.prepare("insert into pro_index(kind, key, owner, person, status, place, live, life, n) values('request', ?, ?, ?, 'declined', ?, 1, 1, 1)"); await c.w.datos.batch(Array.from({ length: 79 }, (_, n) => put.bind(uid(), uid(), person, Date.now() * 1000 + n)));
  assert.equal((await request(one, null)).r.status, 429, "a hundred, with all the businesses together"); const other = await c.account({ name: "Otra", email: `z${uid()}@example.test` }); assert.equal((await request(one, null, o.as(other))).r.status, 200);
}
/** Whoever is in the team of a business does not see in it what is of the account of its owner, nor the owner what is of the member. */
async function apart(s) {
  on(true); const o = await open(s), { one, two, person, as, get, act, request } = o, a = (await request(two, null, as(one))).id, b = (await request(two, null)).id, of = c.w.of(one), codeHash = "c".repeat(64), email = c.people.get(person).email;
  assert.ok((await of.ask(c.call(one, one, "team.invite", { email, role: "admin", codeHash, locale: "es" }))).ok); assert.ok((await of.ask(c.call(person, one, "team.accept", { codeHash }))).ok); const inside = { person, owner: one, role: "admin" };
  for (const id of [a, b]) { const r = await get(R, { view: "detail", id }, inside); assert.notEqual(r.status, 200, JSON.stringify(r.body)); assert.notEqual((await act(R, { action: "cancel", id, revision: 0, note: "" }, inside)).status, 200); }
  const list = await get(R, { view: "client" }, inside); assert.ok(list.status !== 200 || list.body.items.length === 0, "of the owner, nobody of the team");
  assert.deepEqual((await get(R, { view: "client" }, as(one))).body.items.map((r) => r.id), [a]); assert.deepEqual((await get(R, { view: "client" }, as(person))).body.items.map((r) => r.id), [b]);
  // The index is only where to ask: with a row that says that it is of somebody else, the business says no.
  const { as: who, other } = o; await c.w.datos.prepare("update pro_index set person = ? where key = ?").bind(other, b).run(); assert.deepEqual((await get(R, { view: "client" }, who(other))).body.items, []); assert.equal((await get(R, { view: "detail", id: b }, who(other))).status, 404); assert.equal((await act(R, { action: "cancel", id: b, revision: 0, note: "" }, who(other))).status, 403);
}
/** One business, the index or its table without an answer: it is said, and it is never that there is nothing. */
async function unknown(s) {
  on(true); const o = await open(s), { one, two, them, get, act, request } = o, a = (await request(one, null)).id, b = (await request(two, at(6, "09:00"))).id; await act(R, { action: "confirm", id: b, revision: 0 }, o.as(two)); const q = await given(o, two, b); touched.length = 0; files.clear();
  const asks = [[R, { view: "client" }], [R, { view: "detail", id: a }], [V, { requestId: a }], [M, { requestId: b }], [F, { requestId: b }], [F, { fileId: uid() }], [P, { view: "list", side: "client" }], [P, { view: "detail", publicationId: q.publicationId }], [P, { view: "history", publicationId: q.publicationId }], [P, { view: "action", actionId: uid() }]];
  const does = [[R, { action: "cancel", id: a, revision: 0, note: "" }], [V, { action: "answers", requestId: a, revision: 0, answers: [] }], [M, { action: "accept", requestId: b, id: uid(), revision: 1 }], [P, { action: "accept", ...q, revision: 1 }]];
  const silent = async (why, skip = []) => { for (const [route, query] of asks) if (!skip.includes(query)) assert.equal((await get(route, query, them)).status, 503, `${why}: ${route} ${JSON.stringify(query)}`); for (const [route, body] of does) assert.equal((await act(route, body, them)).status, 503, `${why}: ${route} ${body.action}`); };
  down.object = true; try { await silent("the business"); } finally { down.object = false; } d1.state.down = true; try { await silent("the index"); } finally { d1.state.down = false; }
  // Only one of the two: a list without it would look like all of it.
  down.command = "bookings.some"; try { assert.equal((await get(R, { view: "client" }, them)).status, 503); } finally { down.command = null; }
  await unmake(c.w.datos); try { await silent("no table", [asks[9][1]]); assert.equal((await request(one, null)).r.status, 200, "to ask goes on"); } finally { await make(c.w.datos); } for (const owner of [one, two]) await c.w.of(owner).retell({ owner }); assert.equal((await get(R, { view: "client" }, them)).body.items.length, 3);
  assert.deepEqual([...new Set(touched)].filter((t) => !ACCOUNT.has(t)), []);
}

part("scenes", () => {
  let s; const real = async () => (s ??= await load());
  test("a person with two businesses, off and on: the same", async () => same(await real())); test("by pages, and a hundred a day", async () => pages(await real())); test("each one what is theirs", async () => apart(await real())); test("without an answer it is said", async () => unknown(await real()));
});
part("mistakes", () => {
  const person = "core/database-person.ts";
  for (const [what, scene, ...change] of [
    ["the business does not answer, and the list is shorter", unknown, person, "else if (!notTheirs(r)) return null;", ""],
    ["without the index there is nothing", unknown, person, "if (typeof found === \"string\") return null;", "if (typeof found === \"string\") return { items: [], last: null };"], ["what is not known is not there", unknown, person, "if (typeof found === \"string\") return no(NOT_KNOWN);\n  if", "if (typeof found === \"string\") return tell(nobody);\n  if"],
    ["only the first page", pages, person, "before: after", "before: null"], ["the hundred of each business", pages, person, "return n >= 100", "return n >= 1000"], ["asked with the person of the page and not of the account", apart, "core/where-today.ts", "where person = ?1 and kind = ?2 and live = 1 and place", "where ?1 is not null and kind = ?2 and live = 1 and place"],
    ["their answer goes to nobody", same, person, "const found = await businessOf(kind, key, work.owner);", "const found = { rows: [] };"],
  ]) test(`noticed: ${what}`, async () => { const s = await load([change]); try { await assert.rejects(scene(s), (e) => e.code === "ERR_ASSERTION" || e instanceof TypeError); } finally { down.object = false; down.command = null; d1.state.down = false; } });
  test("noticed: a business that believes who the index says", async () => {
    const good = c.w, env = globalThis[Symbol.for("__cloudflare-context__")].env; c.w = await worker([["appointments.ts", 'return r?.client === ctx.session.person.id ? [recordOf(ctx, r, "client")]', 'return r ? [recordOf(ctx, r, "client")]']], { index: true }); await make(c.w.datos); env.DATOS_D1 = c.w.datos;
    try { await assert.rejects(apart(await load()), (e) => e.code === "ERR_ASSERTION"); } finally { await c.w.stop(); c.w = good; env.DATOS_D1 = d1.db; }
  });
});
