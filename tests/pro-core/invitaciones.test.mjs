// Run: node --test tests/pro-core/invitaciones.test.mjs
// The account of a customer in a job (src/lib/pro/core/jobinvites.ts): the codes that serve once, whoever accepts one, what that account then sees, and whoever asks to join
// the job of a quote. The same as the functions of the database, and the same by its routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make, unmake } from "./_indice.mjs";
import { functions, ROUTES, states } from "./_invitaciones.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
/** The same code in the two halves of a test, so that both say the same. */
const TOKEN = `import{createHash}from"node:crypto";export const workInviteNewToken=()=>"T".repeat(43);export const workInviteHash=(t)=>createHash("sha256").update("ccr-work-invite:v1:"+t,"utf8").digest("hex");`;
/** `limits`: the buckets that were asked, and the one that says no. */
const limits = { asked: [], full: null }; globalThis.prueba_limits = limits;
const RATE = `const no=(b)=>{const l=globalThis.prueba_limits;l.asked.push(b);return l.full&&b.startsWith(l.full)?Response.json({error:"Demasiadas solicitudes"},{status:429}):null;};export const enforceRateLimit=async(_,b)=>no(b);export const enforceRateLimitKey=async(k)=>no(k);`;
const load = (changes = []) => all.load(["work-client-invitations", "project-invitation"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes, fakes: { "@/lib/rate-limit": RATE, "@/lib/pro/work-client-invitations-server": TOKEN } });
const hash = () => createHash("sha256").update(uid()).digest("hex");

async function codes(k) {
  const s = await open(k), { owner, go, no } = s, job = await s.job("trabajo-1"), person = await k.account({ name: " Persona Invitada ", email: `i${uid()}@example.test` }), other = await k.account({ name: "Otra Persona" }), theirs = (command, args, who = person, id) => k.step(who, owner, command, args, id);
  assert.equal((await go("invitations.read", { workId: job })).canInvite, true); assert.equal(await go("invitations.read", { workId: "nada" }), "P0002"); assert.equal((await go("invitations.jobs", { clientId: s.one.id })).items.length, 1); assert.equal(await go("invitations.jobs", { clientId: "nada" }), "P0002");
  const first = hash(), make = { workId: job, invitationId: uid(), expiresInDays: 7, tokenHash: first }; await k.twice(owner, owner, "invitations.create", make);
  await no("invitations.create", { ...make, invitationId: uid(), tokenHash: hash() }, [[{ expiresInDays: 0 }, "22023"], [{ expiresInDays: 31 }, "22023"], [{ expiresInDays: "7" }, "22023"], [{ tokenHash: "x" }, "22023"], [{ workId: "nada" }, "42501"], [{ invitationId: make.invitationId }, "40001"], [{ tokenHash: first }, "40001"]]);
  assert.equal((await theirs("invitation.preview", { codeHash: first })).state, "valid"); assert.equal((await go("invitation.preview", { codeHash: first })).state, "own"); assert.equal((await theirs("invitation.preview", { codeHash: hash() })).state, "unknown"); assert.equal(await theirs("invitation.accept", { codeHash: hash() }), "P0002"); assert.equal(await go("invitation.accept", { codeHash: first }), "42501");
  // A new one takes back the one that was open.
  const second = hash(), two = uid(); await go("invitations.create", { ...make, invitationId: two, tokenHash: second }); assert.equal((await theirs("invitation.preview", { codeHash: first })).state, "revoked"); assert.equal(await theirs("invitation.accept", { codeHash: first }), "P0002");
  await k.twice(owner, owner, "invitations.revoke", { workId: job, invitationId: two }); await go("invitations.revoke", { workId: job, invitationId: two }); assert.equal(await theirs("invitation.accept", { codeHash: second }), "P0002"); for (const bad of [{ workId: job, invitationId: uid() }, { workId: "nada", invitationId: two }]) assert.equal(await go("invitations.revoke", bad), "42501");
  const third = hash(), three = uid(); await go("invitations.create", { ...make, invitationId: three, tokenHash: third }); assert.equal((await go("jobs.overview", { workId: job, part: "client" })).pendingInvitation, true);
  const key = uid(), done = await theirs("invitation.accept", { codeHash: third }, person, key); assert.equal(done.alreadyLinked, false); assert.deepEqual(await theirs("invitation.accept", { codeHash: third }, person, key), { ...done, replayed: true }); assert.equal((await theirs("invitation.accept", { codeHash: third })).alreadyLinked, true);
  assert.equal((await theirs("invitation.preview", { codeHash: third })).state, "linked"); assert.equal((await theirs("invitation.preview", { codeHash: third }, other)).state, "used"); assert.equal(await theirs("invitation.accept", { codeHash: third }, other), "P0002");
  assert.equal(await go("invitations.revoke", { workId: job, invitationId: three }), "40001"); assert.equal(await go("invitations.create", { ...make, invitationId: uid(), tokenHash: hash() }), "40001"); assert.equal((await go("invitations.read", { workId: job })).linked.origin, "project_invite"); assert.equal((await go("jobs.overview", { workId: job, part: "client" })).linked.name, "Persona Invitada");
  return { s, job, person, other, theirs, request: done.requestId, make };
}

async function lived(k) {
  const { s, job, person, other, theirs, request, make } = await codes(k), { owner, go } = s, ask = { requestId: request };
  // It is not an appointment, nor an opportunity, and the job goes on by itself.
  assert.deepEqual((await go("appointments.list", {})).items, []); assert.deepEqual((await go("appointments.inbox", { status: "all" })).items.map((i) => i.source), ["manual"]); assert.deepEqual((await go("leads.list", {})).items, []);
  assert.equal(await go("appointments.cancel", { id: request, revision: 0, note: "" }), "40001"); assert.equal(await theirs("bookings.cancel", { id: request, revision: 0, note: "" }), "40001");
  const second = { id: uid(), name: "Segunda Clienta", email: "", phone: "8888-1111", notes: "", archived: false }; s.done(await go("clients.save", { mode: "create", revision: (await go("clients.page")).revision, row: second }));
  const { work } = await go("agenda.item", { id: job }); assert.equal(await go("agenda.save", { revision: (await go("clients.page")).revision, work: { ...work, clientId: second.id, client: second.name } }), "23514"); s.done(await go("agenda.save", { revision: (await go("clients.page")).revision, work: { ...work, service: "Pintar todo", stage: "completed" } }));
  assert.equal((await theirs("bookings.links", { ids: [request] })).items.length, 1); assert.deepEqual((await theirs("bookings.links", { ids: [request] }, other)).items, []);
  await go("messages.post", { ...ask, body: "Hola" }); assert.equal((await theirs("bookings.messages", ask)).items.length, 1); assert.equal(await theirs("bookings.messages", ask, other), "42501"); await theirs("bookings.view", ask); await theirs("bookings.charges", ask); await theirs("bookings.folders", ask); await theirs("bookings.files", { id: request });
  await go("handover.save", { workId: job, revision: 0, content: { summary: "Listo", checklist: [], recommendations: "", photoIds: [] }, internalNote: "Adentro" }); await go("handover.publish", { workId: job, revision: 1 }); assert.equal((await theirs("bookings.handover", ask)).versions.length, 1); assert.equal(await theirs("bookings.handover", ask, other), "P0002"); assert.equal(await theirs("bookings.view", ask, other), "P0002");
  await k.twice(owner, owner, "invitations.unlink", { workId: job, requestId: request }); assert.equal(await go("invitations.unlink", { workId: job, requestId: request }), "40001"); assert.equal(await go("invitations.unlink", { workId: job, requestId: uid() }), "42501");
  // Taken out, it reads what the database lets it read, and no more.
  assert.deepEqual((await theirs("bookings.links", { ids: [request] })).items, []); assert.equal(await theirs("bookings.messages", ask), "42501"); assert.equal(await theirs("bookings.post_message", { ...ask, body: "x" }), "42501"); await theirs("bookings.view", ask); await theirs("bookings.charges", ask); await theirs("bookings.folders", ask); await theirs("bookings.files", { id: request }); await theirs("bookings.handover", ask);
  // The place of the job is used again for the next one.
  const again = hash(); await go("invitations.create", { ...make, invitationId: uid(), tokenHash: again }); assert.equal((await theirs("invitation.accept", { codeHash: again }, other)).requestId, request); assert.equal(await theirs("bookings.view", ask), "P0002"); assert.equal((await theirs("bookings.handover", ask, other)).versions.length, 0);
  // Whoever booked is unlinked by their appointment, not from here.
  const booked = await s.asked(); assert.equal(await go("invitations.unlink", { workId: booked.job, requestId: booked.id }), "40001"); assert.equal(await go("invitations.create", { ...make, workId: booked.job, invitationId: uid(), tokenHash: hash() }), "40001"); void person;
}

async function stopped(k) {
  const s = await open(k), { owner, go, no } = s, job = await s.job("trabajo-1"), person = await k.account({ name: "Persona Invitada" }), theirs = (command, args) => k.step(person, owner, command, args), make = { workId: job, invitationId: uid(), expiresInDays: 1, tokenHash: hash() };
  await go("invitations.create", make);
  // A code that expired: the hour is moved by hand, on both sides.
  await k.db.exec("set session_replication_role = replica"); await k.q("update pro_work_client_invitations set created_at=now()-interval '3 days', expires_at=now()-interval '2 days' where id=$1", [make.invitationId]); await k.db.exec("set session_replication_role = origin");
  const of = k.w.of(owner); await of.sqlOf("drop trigger job_invites_fixed"); await of.sqlOf("update job_invites set created_at = created_at - 259200000, expires_at = created_at - 172800000");
  assert.equal((await theirs("invitation.preview", { codeHash: make.tokenHash })).state, "expired"); assert.equal(await theirs("invitation.accept", { codeHash: make.tokenHash }), "P0002");
  const open2 = { ...make, invitationId: uid(), tokenHash: hash(), expiresInDays: 7 }; await go("invitations.create", open2);
  // A business without Pro opens nothing; one that comes back does.
  await k.account({ id: owner, grant: { status: "inactive", expires_at: null } }); assert.equal((await theirs("invitation.preview", { codeHash: open2.tokenHash })).state, "unavailable"); assert.equal(await theirs("invitation.accept", { codeHash: open2.tokenHash }), "40001"); assert.equal(await go("invitations.read", { workId: job }), "42501"); assert.equal(await go("invitations.create", { ...make, invitationId: uid(), tokenHash: hash() }), "42501"); await k.account({ id: owner, grant: { status: "active", expires_at: null } });
  const { work } = await go("agenda.item", { id: job }); s.done(await go("agenda.save", { revision: (await go("clients.page")).revision, work: { ...work, cancelled: true } })); assert.equal((await theirs("invitation.preview", { codeHash: open2.tokenHash })).state, "unavailable"); assert.equal(await theirs("invitation.accept", { codeHash: open2.tokenHash }), "40001"); await no("invitations.create", { ...make, invitationId: uid(), tokenHash: hash() }, [[{}, "40001"]]);
}
async function many(k) {
  const s = await open(k), { go } = s, job = await s.job("trabajo-1"), make = () => ({ workId: job, invitationId: uid(), expiresInDays: 7, tokenHash: hash() }); for (let n = 0; n < 50; n++) await go("invitations.create", make()); assert.equal(await go("invitations.create", make()), "54000"); assert.equal((await go("invitations.read", { workId: job })).invitations.length, 10);
}
async function roles(k) {
  const s = await open(k), job = await s.job("trabajo-1"), id = uid(); await s.go("invitations.create", { workId: job, invitationId: id, expiresInDays: 7, tokenHash: hash() });
  await whoMay(k, s.owner, [["invitations.read", { workId: job }, "read_only"], ["invitations.jobs", { clientId: s.one.id }, "read_only"], ["invitations.create", { workId: job, invitationId: uid(), expiresInDays: 7, tokenHash: hash() }, "member"], ["invitations.revoke", { workId: job, invitationId: id }, "member"], ["invitations.unlink", { workId: job, requestId: uid() }, "member"]], ["job_invites", "requests"]);
}

/** Who accepted a quote asks to join its job: at once when there is one, or when the business makes it. */
async function consent(k) {
  const s = await open(k), { owner, go } = s, asked = await s.asked(), { person, clientId } = asked, theirs = (command, args, who = person, id) => k.step(who, owner, command, args, id), other = await k.account({ name: "Otra Persona" });
  s.done(await go("issuer.save", { revision: 0, issuer: { issuerName: "Negocio de Prueba", issuerIdType: "company", issuerId: "3101000000", issuerEmail: "ventas@example.test", issuerPhone: "2222-0000", issuerAddress: "Atenas", issuerActivity: "4330.0" } }));
  const shared = async (title) => {
    const c2 = await go("quotes.context", { clientId }), estimateId = uid(), publicationId = uid();
    s.done(await go("quotes.save", { estimateId, revision: 0, clientId, clientFingerprint: c2.clientFingerprint, source: c2.source, issuer: c2.issuer, title, notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [{ id: uid(), description: "Pintura", unit: "m²", qtyMilli: 1000, unitPriceCents: 5000, discountBps: 0, taxBps: 0, catalogProductId: null }] }));
    s.done(await go("quotes.publish", { estimateId, estimateRevision: 1, publicationId, recipient: { kind: "linked", requestId: asked.id, recipientId: person } }));
    return publicationId;
  };
  const accept = async (publicationId) => { const { publication: p } = await theirs("received.read", { publicationId }); s.done(await theirs("received.accept", { publicationId, revision: p.revision, contentHash: p.contentHash })); };
  const first = await shared("Uno"), ask = { publicationId: first };
  assert.deepEqual([(await theirs("bookings.consent_read", ask)).eligible, await theirs("bookings.consent", ask)], [false, "40001"]); assert.equal(await theirs("bookings.consent_read", ask, other), "P0002"); assert.equal(await theirs("bookings.consent", ask, other), "42501"); assert.equal(await theirs("bookings.consent_read", { publicationId: uid() }), "P0002");
  await accept(first); assert.equal((await theirs("bookings.consent_read", ask)).jobReady, true); const key = uid(), v = await theirs("bookings.consent", ask, person, key); assert.equal(v.status, "linked"); assert.deepEqual(await theirs("bookings.consent", ask, person, key), { ...v, replayed: true });
  // A second one stays without a job; whoever accepted it asks to join, and joins when the business makes the job.
  const second = await shared("Dos"); await accept(second); assert.equal((await theirs("bookings.consent", { publicationId: second })).status, "pending"); assert.equal((await theirs("bookings.consent_read", { publicationId: second })).jobReady, true);
  const { publication } = await go("quotes.job_context", { publicationId: second }).then(async (x) => ({ publication: x })); const made = uid();
  s.done(await go("quotes.to_job", { publicationId: second, publicationRevision: publication.publicationRevision, contentHash: publication.contentHash, target: { kind: "new", workId: made, conversionActionId: null, leadRevision: null } }));
  assert.equal((await theirs("bookings.consent_read", { publicationId: second })).jobReady, true); assert.equal((await go("invitations.read", { workId: made })).linked.origin, "project_invite"); assert.equal((await theirs("bookings.links", { ids: [(await go("invitations.read", { workId: made })).linked.requestId, asked.id] })).items.length, 2);
}

/** Whoever was invited deletes their account: their place in the jobs, their code and what they asked go. */
async function forgotten(k) {
  const { s, person, make } = await codes(k), of = k.w.of(s.owner), rows = () => of.sqlOf("select (select count(*) from requests) requests, (select count(*) from job_invites where accepted_by is not null) accepted, (select count(*) from job_invites) codes, (select count(*) from jobs) jobs");
  const before = (await rows())[0]; assert.deepEqual([before.requests, before.accepted], [1, 1]); await of.accountDeleted({ owner: s.owner, person });
  assert.deepEqual((await rows())[0], { requests: 0, accepted: 0, codes: before.codes - 1, jobs: before.jobs }); void make;
}

/** By its routes, off and on: the code goes and comes as in the site, and every door is tried by somebody else. */
async function byRoute(routes) {
  const o = await open(web), { owner } = o, job = await o.job("trabajo-1"), person = await web.account({ name: "Persona Invitada", email: `i${uid()}@example.test` }), stranger = await web.account({ name: "Ajena" }), out = await o.member("admin", "Quien Salió"), I = "work-client-invitations", P = "project-invitation";
  // A new database side for each: the two halves do the same day.
  const as = { person, owner: person }, not = { person: stranger, owner: stranger }, invitation = uid(); let token = "";
  const then = await offAndOn({ all: routes, s: routes.routes, owner, least: 8, w: web.w, plain: (v) => JSON.parse(JSON.stringify(v).replace(/[A-Za-z0-9_-]{43}(?![A-Za-z0-9_-])/g, "code").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at").replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#")), day: async (h, side) => {
    // The first half is taken back, so that both find the job as it was.
    if (side === "on") await web.w.of(owner).sqlOf("delete from job_invites");
    const make = { action: "create", actionId: uid(), workId: job, invitationId: side === "on" ? invitation : uid(), expiresInDays: 7 };
    await h.get(I, { workId: job }); await h.get(I, { clientId: o.one.id }); const made = await h.post(I, make); assert.equal(made.status, 200, JSON.stringify(made.body)); token = made.body.token; assert.match(token, /^[A-Za-z0-9_-]{43}$/);
    // Somebody else at the business.
    for (const r of [await h.get(I, { workId: job }, not), await h.post(I, { ...make, actionId: uid(), invitationId: uid() }, not), await h.post(I, { action: "revoke", actionId: uid(), workId: job, invitationId: make.invitationId }, not)]) assert.ok([403, 404].includes(r.status), JSON.stringify(r));
    assert.equal((await h.post(P, { action: "preview", token }, as)).body.state, "valid"); assert.equal((await h.post(P, { action: "preview", token: "A".repeat(43) }, as)).body.state, "unknown"); assert.equal((await h.post(P, { action: "accept", actionId: uid(), token: "B".repeat(43) }, as)).status, 404); await h.post(P, { action: "preview", token: "corto" }, as);
    const take = { action: "accept", actionId: uid(), token }; assert.equal((await h.post(P, take, as)).status, 200); await h.post(P, take, as); assert.equal((await h.post(P, { action: "accept", actionId: uid(), token }, not)).status, 410); await h.post(P, { action: "preview", token }, not);
    const links = await h.get(P, {}, as); assert.equal(links.body.items.length, 1); assert.deepEqual((await h.get(P, {}, not)).body.items, []); const linked = (await h.get(I, { workId: job })).body.linked;
    await h.get(P, { publicationId: uid() }, as);
    await h.post(I, { action: "unlink", actionId: uid(), workId: job, requestId: linked.requestId }); assert.deepEqual((await h.get(P, {}, as)).body.items, []);
    return [["get", I, { workId: job }], ["post", I, { action: "revoke", actionId: uid(), workId: job, invitationId: make.invitationId }], ["post", P, { action: "preview", token }, as], ["post", P, take, as], ["get", P, {}, as]];
  } });
  on(true);
  // Somebody who left the team makes no code, and no code of theirs is kept.
  await web.w.of(owner).sqlOf("update members set active = 0 where person = ?", out.person); const late = await then.post(I, { action: "create", actionId: uid(), workId: job, invitationId: uid(), expiresInDays: 7 }, { person: out.person, owner, role: "admin" }); assert.equal(late.status, 403);
  // Trying codes has a limit, by account and by address, before anybody is asked.
  for (const bucket of ["project-invitation-ip", `project-invitation-${person}`]) { limits.full = bucket; limits.asked.length = 0; routes.calls.object = 0; assert.equal((await then.post(P, { action: "preview", token }, as)).status, 429); assert.equal(routes.calls.object, 0); } limits.full = null;
  // Without the index it is not said that the code is unknown.
  await unmake(web.w.datos); try { const r = await then.post(P, { action: "preview", token }, as); assert.equal(r.status, 503, JSON.stringify(r.body)); } finally { await make(web.w.datos); await web.w.of(owner).retell({ owner }); }
  assert.equal((await then.post(P, { action: "preview", token }, as)).status, 200); on(false);
}

part("scenes", () => {
  for (const [what, scene] of [["a code serves once", codes], ["what the account sees, and no more", lived], ["expired, without Pro, cancelled", stopped], ["fifty a day", many], ["who may", roles], ["who accepted a quote joins its job", consent]]) test(what, () => scene(c));
  test("whoever was invited deletes their account", async () => { const k = await comparator({ functions, states: { postgres: async () => ({}), object: async () => ({}) }, db: c.db }); try { await forgotten(k); } finally { await k.w.stop(); } });
  test("by its routes, off and on", async () => { const s = await load(); await byRoute({ ...all, routes: s }); });
});
part("mistakes", () => { const m = "jobinvites.ts";
  for (const [what, scene, from, to, f = m] of [["a code that serves twice", codes, 'if (state !== "active") refuse("P0002"', 'if (state === "revoked") refuse("P0002"'], ["a second account over the first", stopped, "linkedTo(ctx, j.id) || !receives(ctx)", "linkedTo(ctx, j.id)"], ["a consent of somebody else", consent, "return v && v.recipient === ctx.session.person.id ? v", "return v ? v"], ["the jobs of another account", lived, "r && r.client === ctx.session.person.id && r.job_id", "r && r.job_id"], ["as many codes as one wants", many, ">= A_DAY)", ">= 500)"], ["an appointment made of it", lived, 'else where.push("origin = \'booking\'")', 'else where.push("1")', "appointments.ts"], ["an opportunity made of it", lived, "where r.origin = 'booking' and coalesce", "where coalesce", "opportunity.ts"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[f, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
