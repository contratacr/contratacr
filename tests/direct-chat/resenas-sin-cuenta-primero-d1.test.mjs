// Run: node --test tests/direct-chat/resenas-sin-cuenta-primero-d1.test.mjs
// A review of a place without an account, and the contact that lets it, first in the encrypted base (docs/infra/resenas-sin-cuenta-primero-d1.md): the real routes, engine and readers
// (_sellado.mjs) over 274 and 980.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, P, sealedSite } from "./_sellado.mjs";
import { migration, read, uid } from "./_d1-primero.mjs";

process.env.DIR_VISITOR_PEPPER = "x".repeat(40);
const b = await sealedSite("export * as contact from './src/app/api/lugar/[slug]/contacto/route';export * as review from './src/app/api/lugar/[slug]/resenas/route';");
const { s, on, call, many, count, admin, waits, age, drain, asked, set, told, outside } = b, V = "GUEST_REVIEWS_D1_WRITE", SAID = "Muy buena atencion", NAME = "Rosa Mora";
const device = (n) => ({ ccr_dir_device: uid(8000 + n) }), use = (jar) => { globalThis.__cookies = jar; };
beforeEach(async () => { await b.start(); use(device(1)); }); after(() => s.pg?.close());
let n = 0; const next = () => uid(7000 + ++n), DOOR = "dir_first_apply_guest";
const tap = (slug = "soda-uno", channel = "whatsapp") => call(null, b.app.contact.POST, { channel }, { params: { slug } });
const write = (more = {}, slug = "soda-uno", who = null) => call(who, b.app.review.POST, { actionId: next(), rating: 4.5, comment: SAID, authorName: NAME, ...more }, { params: { slug } });
const own = async (slug = "soda-uno") => (await call(null, b.app.review.GET, null, { method: "GET", query: "?propia=1", params: { slug } })).body.propia;
const list = async (slug = "soda-uno") => (await call(null, b.app.review.GET, null, { method: "GET", params: { slug } })).body.items.map((r) => [r.name, r.rating, r.comment, r.guest]);
const rows = () => many("select id,place_id p,author_name_snapshot n,rating::float r,comment c,revision v,author_id a from dir_reviews order by created_at"), notices = () => many("select user_id u,data->>'review_id' r from notifications order by user_id");
const left = () => waits().filter((x) => !x.arrived), none = () => { for (const x of [SAID, NAME, "whatsapp", ...(globalThis.__cookies ? Object.entries(globalThis.__cookies).filter(([k]) => k !== "ccr_dir_espera_soda_uno").map(([, v]) => v) : [])]) assert.ok(!outside().replace(/"act":"[^"]*"/g, "").includes(x), `outside the seal: ${x}`); };
/** Everything of Supabase down, not only the door. */
const dark = async (f) => { const { from, rpc } = globalThis.__db, no = async () => ({ data: null, error: { message: "fetch failed" } }), q = new Proxy({}, { get: (_, k) => (k === "then" ? (ok) => no().then(ok) : () => q) }); Object.assign(globalThis.__db, { from: () => q, rpc: no }); try { return await f(); } finally { Object.assign(globalThis.__db, { from, rpc }); } };

test("off, in 0, comparing and on: the same answers and the same rows", async () => {
  const seen = [];
  for (const mode of ["off", "0", "compare", "1"]) {
    await b.start(); use(device(1)); n = 0; if (mode !== "off") await on({ guests: mode }); const K = next(), out = [];
    for (const f of [() => write(), () => tap(), () => tap(), () => tap("soda-uno", "call"), () => tap("no-existe"), () => write({ actionId: K }), () => write({ actionId: K }), () => write({ actionId: K, comment: "Otra cosa" }), () => write(), () => write({}, "soda-dos"), () => tap("soda-dos"), () => write({ authorName: "" }, "soda-dos"), () => write({ comment: "vea www.sitio.test" }, "soda-dos"), () => write({ rating: 9 }, "soda-dos"), () => write({}, "soda-dos")]) { const r = await f(); delete r.body.reviewId; out.push(r); }
    // Without the variable, the same send repeated is a refusal, since each one had another number; with it, it is the same review.
    const [repeated] = out.splice(6, 1); assert.equal(repeated.status, mode === "off" ? 400 : 200, mode);
    seen.push(JSON.stringify([out, (await rows()).map(({ id: _, ...r }) => r), (await notices()).map((x) => x.u), await many("select place_id,channel,visitor_hash from dir_place_contacts order by created_at")]));
    assert.equal(asked(DOOR) > 0, mode === "1", mode); assert.deepEqual(waits(), [], mode); if (mode === "compare") assert.equal(told("guests_db_no"), undefined); if (mode === "1") none();
  }
  assert.equal(new Set(seen).size, 1, seen.join("\n\n")); assert.deepEqual(JSON.parse(seen[0])[0].map((r) => r.status), [403, 200, 200, 200, 404, 200, 400, 409, 403, 200, 400, 400, 400, 200]);
});

test("Supabase does not answer: it is kept, its device sees it, and it is published once with its notice", async () => {
  await on(); await tap(); const K = next();
  const r = await dark(() => write({ actionId: K })); assert.deepEqual([r.status, r.body.status], [200, "waiting"]); none(); assert.deepEqual(await rows(), []);
  assert.deepEqual(await dark(() => write({ actionId: K })), r); assert.equal((await dark(() => write({ actionId: K, comment: "Otra" }))).status, 400); assert.deepEqual(await dark(() => write()), r, "the same, sent again as another"); assert.equal((await dark(() => write({ comment: "Distinta" }))).status, 503); assert.equal(waits().length, 1);
  assert.deepEqual(await own(), { estado: "espera", rating: 4.5, comment: SAID }); assert.deepEqual(await list(), []); assert.equal(globalThis.__cookies.ccr_dir_espera_soda_uno, "1");
  const mine = globalThis.__cookies; use(device(2)); assert.equal(await own(), null); use(null); assert.equal(await own(), null); use(mine);
  age(); assert.equal(await drain(), 1); assert.deepEqual(waits(), []); const all = await rows(); assert.deepEqual(all.map((x) => [x.id, x.p, x.n, x.r, x.c, x.a]), [[r.body.reviewId, P(1), NAME, 4.5, SAID, null]]);
  assert.deepEqual(await notices(), [ANA, LUIS].map((u) => ({ u, r: r.body.reviewId }))); assert.equal(await own(), null); assert.equal(globalThis.__cookies.ccr_dir_espera_soda_uno, undefined); assert.deepEqual(await list(), [[NAME, 4.5, SAID, true]]);
  assert.equal((await write()).status, 409); assert.equal((await rows()).length, 1);
});

test("the answer lost, or cut before the notice: one review and one notice", async () => {
  await on(); await tap(); s.next = ["lost"]; assert.equal((await write()).status, 200); assert.equal((await rows()).length, 1); assert.equal(left().length, 1);
  const from = globalThis.__db.from; globalThis.__db.from = () => { throw new Error("down"); }; age(); await drain(); globalThis.__db.from = from; assert.equal(waits().length, 1); assert.deepEqual(await notices(), []);
  age(); await drain(); age(); await drain(); assert.deepEqual(waits(), []); assert.equal((await rows()).length, 1); assert.equal((await notices()).length, 2);
});

test("the contact waits too, and a review goes after it; without the word of Supabase nothing is told as saved", async () => {
  await on(); assert.equal((await dark(() => tap())).status, 200); assert.equal(waits().length, 1); none(); assert.equal((await dark(() => tap())).status, 200); assert.equal(waits().length, 1);
  assert.equal((await dark(() => write())).status, 503); assert.equal(waits().length, 1); assert.equal(await own(), null);
  assert.equal((await write()).status, 200); assert.equal((await rows()).length, 1); assert.equal(await count("dir_place_contacts"), 1); age(); await drain(); assert.deepEqual(waits(), []); assert.equal(await count("dir_place_contacts"), 1);
});

test("another device, another place, an old contact or a proof that was changed cannot", async () => {
  await on(); await tap(); const good = { ...globalThis.__cookies }, contact = "ccr_dir_contact_soda_uno", proof = "ccr_dir_prueba_soda_uno"; assert.ok(good[proof]);
  const bad = async (jar, what, slug) => { use(jar); assert.ok((await dark(() => write({}, slug))).status >= 403, what); assert.deepEqual(waits(), [], what); assert.notEqual((await write({}, slug)).status, 200, what); };
  await bad({}, "no cookies"); await bad(device(2), "no contact"); await bad({ ...good, ...device(2) }, "the cookies of another device"); await bad({ ...good, [contact]: uid(9999) }, "another contact");
  await bad({ ...device(1), ccr_dir_contact_soda_dos: good[contact], ccr_dir_prueba_soda_dos: good[proof] }, "another place", "soda-dos");
  for (const p of ["", "x", `${Date.now()}.${good[proof].split(".")[1]}`, `${good[proof].slice(0, -1)}_`]) { use({ ...good, [proof]: p }); assert.equal((await dark(() => write())).status, 503, p); assert.deepEqual(waits(), []); }
  const now = Date.now; Date.now = () => now() + 89 * 86_400_000; try { use({ ...good }); assert.equal((await dark(() => write())).status, 503); assert.deepEqual(waits(), []); } finally { Date.now = now; }
  // A row passed to another device is refused by Supabase.
  use({ ...good }); await dark(() => write()); globalThis.__sealed.sql.exec("update sealed_writes set actor='visitor:x'"); age(); await drain(); assert.deepEqual(await rows(), []);
});

test("one review for each device and place, also when it was written another way", async () => {
  await on(); await tap(); await dark(() => write()); assert.equal((await dark(() => write({ comment: "Otra" }))).status, 503); assert.equal(waits().length, 1);
  // Reviewed long before, with another number: at the next contact Supabase says so, and nothing is signed.
  await b.start(); use(device(1)); await tap(); assert.equal((await write()).status, 200); await on(); use(device(1)); await tap("soda-uno", "call"); assert.equal(globalThis.__cookies.ccr_dir_prueba_soda_uno, undefined); assert.equal((await dark(() => write())).status, 503); assert.deepEqual(waits(), []); assert.equal((await write()).status, 409);
  // With a proof kept, once the copy has it.
  await b.start(); use(device(1)); await on(); await tap(); const jar = { ...globalThis.__cookies }; assert.equal((await write()).status, 200); use(jar); assert.equal((await dark(() => write())).status, 503); assert.deepEqual(waits(), []);
});

test("refused when it arrives: the page tells its device, with what it wrote, and nobody else", async () => {
  await on(); await tap(); await dark(() => write()); await admin(`update dir_places set status='draft' where id='${P(1)}'`).catch(() => admin(`set session_replication_role=replica;update dir_places set status='draft' where id='${P(1)}';set session_replication_role=origin`));
  for (let i = 0; i < 2; i++) { age(); if (i) break; await drain(); } assert.deepEqual(await rows(), []); assert.deepEqual(await notices(), []); assert.deepEqual(await own(), { estado: "rechazada", rating: 4.5, comment: SAID });
  const mine = globalThis.__cookies; use(device(2)); assert.equal(await own(), null); use(mine);
  await admin(`set session_replication_role=replica;update dir_places set status='published' where id='${P(1)}';set session_replication_role=origin`); assert.equal((await write()).status, 200); assert.equal(globalThis.__cookies.ccr_dir_espera_soda_uno, undefined);
  age(); await drain(); assert.deepEqual(waits(), [], "after its time it leaves");
});

test("going back with something that waits: it is sent, and nothing else is left here", async () => {
  for (const back of [() => set("guests", 0), () => { process.env[V] = "0"; }]) {
    await b.start(); use(device(1)); await on(); await tap(); await dark(() => write()); back(); assert.equal((await own()).estado, "espera"); await tap("soda-dos"); assert.equal((await dark(() => write({}, "soda-dos"))).status, 503); assert.equal(waits().length, 1);
    age(); await drain(); assert.deepEqual(waits(), []); assert.equal((await rows()).length, 1); assert.equal((await write({}, "soda-dos")).status, 200);
  }
});

test("two taps at once are one; with an account nothing changes", async () => {
  await on(); await tap(); const K = next(), two = await Promise.all([write({ actionId: K }), write({ actionId: K })]); assert.deepEqual(two.map((r) => r.status), [200, 200]); assert.equal((await rows()).length, 1);
  s.asked.length = 0; const r = await write({}, "soda-dos", EVA); assert.equal(asked(DOOR), 0); assert.equal(r.status, 200); assert.equal((await dark(() => write({}, "soda-dos", EVA))).status, 503); assert.deepEqual(waits(), []);
});

test("a place that takes no reviews, or without its base, its key, the copies or 980, as always", async () => {
  await on(); await tap(); globalThis.__d1.sql.exec(`update dir_places set status='draft' where id='${P(1)}'`); assert.equal((await dark(() => write())).status, 503); assert.deepEqual(waits(), []);
  const usual = async (what) => { use(device(3)); assert.equal((await tap()).status, 200, what); assert.equal((await write()).status, 200, what); assert.ok(asked("dir_review_submit") > 0, what); };
  await b.start({ sql: false }); await on(); await usual("without 980"); await b.start({ d1: false }); await on(); await usual("without 0004 and 0008"); await b.start(); await on(); globalThis.__keys = ""; await usual("without its key"); await b.start(); process.env[V] = "1"; set("guests", 1); await usual("without the copies");
  await b.start(); await on(); globalThis.__sealed.down = true; use(device(3)); await tap(); assert.equal((await write()).status, 200);
});

test("980: only the two calls, only without an account, only for the service, and it goes and comes back; 0008 too", async () => {
  await assert.rejects(many(`select ${DOOR}('dir_review_submit',null,'{}',now()-interval '1 second')`), /Too late/);
  for (const [f, who, input] of [["dir_review_moderate", null, { visitorHash: "a" }], ["dir_review_submit", ADMIN, { visitorHash: "a" }], ["dir_review_submit", null, {}]]) assert.equal((await many(`select ${DOOR}($1,$2,$3,now()+interval '1 minute') r`, [f, who, JSON.stringify(input)]))[0].r.ok, false);
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(many(`select ${DOOR}('dir_review_submit',null,'{}',now())`), /permission denied/); await assert.rejects(many("select dir_guest_review_facts(null,'a')"), /permission denied/); }
  await s.pg.exec("reset role"); await s.pg.exec(read("docs/infra/rollback/980_guest_reviews_from_d1.sql")); assert.equal(await count("pg_proc where proname in('dir_first_apply_guest','dir_guest_review_facts')"), 0); await s.pg.exec(migration("980"));
  globalThis.__sealed.sql.exec(read("docs/infra/rollback/d1_contacto_0008_guest_reviews.sql")); globalThis.__sealed.sql.exec(read("cloudflare/d1/contacto/migrations/0008_guest_reviews.sql")); assert.equal(told("guests"), "0");
});
