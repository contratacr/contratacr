// Run: node --test tests/direct-chat/reclamo-primero-d1.test.mjs
// The claim of a business that the team reviews, first in the encrypted base (docs/infra/negocio-primero-d1.md): the real routes, engine and readers (_sellado.mjs) over 272, 277 and 955.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ADMIN, ANA, EVA, LUIS, P, sealedSite } from "./_sellado.mjs";
import { uid } from "./_d1-primero.mjs";

const b = await sealedSite("export * as claim from './src/app/api/lugar/[slug]/reclamo/route';");
const { s, start, on, call, many, count, admin, waits, age, drain, asked, set, told, outside } = b;
beforeEach(() => start()); after(() => s.pg?.close());
let n = 0; const next = () => uid(7000 + ++n), CEDULA = "3101123456", NOTE = "Soy el encargado, 7012-3456";
const claim = (who, slug, body) => call(who, b.app.claim.POST, body, { params: { slug } });
const juridica = (who, slug = "libre", more = {}) => claim(who, slug, { actionId: next(), claimId: next(), method: "hacienda_juridica", cedula: CEDULA, legalName: "Negocio de prueba", note: NOTE, ...more });
const docs = async (who, slug = "libre", more = {}, upload = who) => {
  const claimId = more.claimId ?? next(), path = `dir-claims/${claimId}/other-0123456789abcdef.pdf`;
  if (upload) await many("select dir_claim_upload_record($1,$2)", [upload, JSON.stringify({ claimId, path, kind: "other", mime: "application/pdf", size: 99, sha256: "a".repeat(64) })]);
  return claim(who, slug, { actionId: next(), claimId, method: "document_review", documents: [{ kind: "other", path }], ...more });
};
const mine = (who) => b.app.openClaims(globalThis.__db, who), of = async (n) => (await many("select claim_status c from dir_places where id=$1", [P(n)]))[0].c;
const rows = () => many("select id,place_id,claimant_id,method,status,note from dir_place_claims order by id"), notices = () => many("select user_id u,title,data->>'link' link,data->>'nombre' nombre from notifications");
const none = () => { for (const x of [CEDULA, NOTE, "NEGOCIO DE PRUEBA", "dir-claims/"]) assert.ok(!outside().includes(x), `outside the seal: ${x}`); };

test("off, comparing and on: the same answers and the same claims in Supabase", async () => {
  const seen = [], plain = (r) => JSON.parse(JSON.stringify(r, (k, v) => (k === "expiresAt" ? v.slice(0, 10) : v)));
  for (const mode of ["off", "zero", "compare", "1"]) {
    await start(); n = 0; if (mode !== "off") await on({ claims: mode === "zero" ? "0" : mode }); const out = [];
    for (const f of [() => juridica(EVA), () => juridica(EVA), () => docs(LUIS), () => docs(EVA, "otra-libre"), () => docs(LUIS, "soda-uno"), () => docs(EVA, "soda-uno"), () => docs(EVA, "no-existe"), () => juridica(EVA, "libre", { cedula: "1" }), () => claim(EVA, "libre", { actionId: next(), claimId: next(), method: "email_domain", email: "a@b.test" })]) out.push(plain(await f()));
    seen.push(JSON.stringify([out, await rows(), await many("select slug,claim_status,revision from dir_places order by slug")])); assert.equal(asked("dir_first_apply") > 0, mode === "1", mode); if (mode !== "off") assert.deepEqual(waits(), []);
    if (mode === "compare") assert.deepEqual([told("claims_same"), told("claims_db_no"), told("claims_d1_no")], ["7", undefined, undefined]);
    if (mode === "1") none();
  }
  assert.equal(new Set(seen).size, 1, seen.join("\n\n")); assert.deepEqual(JSON.parse(seen[0])[0].map((r) => r.status), [200, 409, 409, 200, 409, 409, 404, 400, 409]);
});

test("Supabase does not answer: it is told as received, only they see it, it grants nothing, and it arrives once", async () => {
  await on(); s.next = ["down"]; const body = { actionId: uid(6001), claimId: uid(6002) }, r = await juridica(EVA, "libre", body); assert.equal(r.status, 200); assert.deepEqual([r.body.status, r.body.claimId, r.body.officialName], ["open", uid(6002), "NEGOCIO DE PRUEBA SA"]); none();
  assert.deepEqual(await mine(EVA), [{ slug: "libre", name: "Panaderia Libre", waitingCode: false }]); assert.deepEqual(await mine(LUIS), []); assert.deepEqual(await b.app.shownPlaces(globalThis.__db, EVA), []); assert.equal(await of(4), "unclaimed");
  // The hour of the lookup is another one in each try: it is the same request.
  await new Promise((ok) => setTimeout(ok, 5)); s.next = ["down"]; assert.equal((await juridica(EVA, "libre", body)).status, 200); assert.equal(waits().length, 1); assert.equal((await juridica(EVA, "libre", { ...body, note: "Otra" })).status, 400);
  age(); assert.equal(await drain(), 1); assert.deepEqual(waits(), []); assert.equal(await of(4), "claim_pending"); const [row] = await rows(); assert.deepEqual([row.id, row.claimant_id, row.status, row.note], [uid(6002), EVA, "open", NOTE]);
  assert.deepEqual(await mine(EVA), [{ slug: "libre", name: "Panaderia Libre", waitingCode: false }]); assert.equal(await count(`dir_place_managers where user_id='${EVA}'`), 0); assert.deepEqual(await notices(), []);
});

test("the answer lost: it is one claim", async () => {
  await on(); s.next = ["lost"]; assert.equal((await docs(EVA)).status, 200); assert.equal((await rows()).length, 1); assert.equal(waits().length, 1); age(); await drain(); assert.deepEqual(waits(), []); assert.equal((await rows()).length, 1); assert.deepEqual(await notices(), []);
});

test("another account cannot: neither the claim, nor its documents, nor go ahead of the one that waits", async () => {
  await on(); s.next = ["down"]; const a = { actionId: uid(6101), claimId: uid(6102) }; await docs(EVA, "libre", a);
  s.next = ["down"]; assert.equal((await juridica(LUIS)).status, 503); assert.equal((await juridica(LUIS)).status, 409, "the first one arrived first"); assert.equal((await rows())[0].claimant_id, EVA); assert.deepEqual(await mine(LUIS), []);
  await b.copies(); assert.equal((await docs(LUIS, "otra-libre", { claimId: uid(6103) }, EVA)).status, 400, "the document of another account"); assert.equal((await rows()).length, 1); assert.deepEqual(waits(), []);
  // Its action, sent by another account, is of that account.
  s.next = ["down"]; await juridica(EVA, "otra-libre", { actionId: uid(6104) }); const seen = await juridica(LUIS, "otra-libre", { actionId: uid(6104) }); assert.equal(seen.status, 409); assert.equal(await of(5), "claim_pending"); assert.equal((await rows()).filter((r) => r.claimant_id === LUIS).length, 0);
});

test("refused later: they are told once, and nothing of the claim is in the notice", async () => {
  await on(); s.next = ["down"]; await juridica(EVA); await admin(`insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(499)}','${P(4)}','${LUIS}','manager','${ADMIN}');update dir_places set claim_status='claimed' where id='${P(4)}'`);
  age(); await drain(); assert.deepEqual(waits(), []); assert.deepEqual(await notices(), [{ u: EVA, title: "Su reclamo no se envió", link: "/negocios/libre", nombre: "Panaderia Libre" }]); assert.ok(!JSON.stringify(await many("select * from notifications")).includes(CEDULA)); assert.deepEqual(await mine(EVA), []); age(); await drain(); assert.equal((await notices()).length, 1);
});

test("the notice waits when it cannot be given, and the claim is not sent again", async () => {
  await on(); s.next = ["down"]; await juridica(EVA); await admin(`update dir_places set status='hidden' where id='${P(4)}'`); s.down = true; age(); s.next = [() => { s.down = false; }]; const from = globalThis.__db.from; globalThis.__db.from = () => { throw new Error("down"); };
  await drain(); assert.equal(waits()[0].refused, 1); globalThis.__db.from = from; s.down = false; const sent = asked("dir_first_apply"); age(); await drain(); assert.equal(asked("dir_first_apply"), sent); assert.equal((await notices()).length, 1); assert.deepEqual(waits(), []);
});

test("going back with one that waits: they still see it, it goes before anything else, and the next one is as always", async () => {
  for (const back of [() => set("claims", "0"), () => { process.env.CLAIMS_D1_WRITE = "0"; }]) {
    await start(); await on(); s.next = ["down"]; await juridica(EVA); back(); s.asked.length = 0; assert.equal((await mine(EVA)).length, 1);
    s.next = ["down"]; assert.equal((await claim(LUIS, "libre", { actionId: next(), claimId: next(), method: "email_listed" })).status, 503); assert.equal(asked("dir_claim_open"), 0);
    age(); await drain(); assert.equal((await rows()).length, 1); assert.deepEqual(waits(), []); const sent = asked("dir_first_apply"); assert.equal((await docs(EVA, "otra-libre")).status, 200); assert.equal(asked("dir_first_apply"), sent); assert.equal(asked("dir_claim_open_reviewed"), 1);
  }
});

test("what is not clearly allowed goes to Supabase, and each part has its own switch", async () => {
  await on({ places: "0" }); s.next = ["down"];
  assert.equal((await docs(ANA, "soda-uno")).status, 409); assert.equal((await docs(EVA, "soda-dos")).status, 409); assert.equal(asked("dir_first_apply"), 0);
  await start(); await on({ claims: "0" }); assert.equal((await juridica(EVA)).status, 200); assert.equal(asked("dir_first_apply"), 0);
  await start(); await on({ vars: ["BUSINESS_D1_WRITE"] }); assert.equal((await juridica(EVA)).status, 200); assert.equal(asked("dir_first_apply"), 0);
  // With three that wait for the team, the limits of a day are of Supabase.
  await start(); await admin([1, 2, 3].map((i) => `insert into dir_place_claims(id,place_id,claimant_id,method,status,evidence,expires_at) values('${uid(6200 + i)}','${P(i)}','${EVA}','document_review','open','{"documents":[{"kind":"other","path":"dir-claims/${uid(6200 + i)}/other-1.pdf"}]}','2030-01-01')`).join(";")); await on(); assert.equal((await juridica(EVA)).status, 200); assert.equal(asked("dir_first_apply"), 0);
});

test("a deleted account: its claim that waited is not sent", async () => {
  await on(); s.next = ["down"]; await juridica(EVA); await b.app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, EVA); assert.deepEqual(waits(), []); age(); await drain(); assert.equal((await rows()).length, 0);
});
