// Run: node --test tests/direct-chat/anuncios-primero-d1.test.mjs
// The vehicles and properties of a seller, with their photos, first in the encrypted base (docs/infra/anuncios-primero-d1.md): the real routes, engine and readers (_sellado.mjs) over 310, 590, 599, 818 and
// 985. The files are kept in memory and the photos are made here.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import test, { after, before, beforeEach } from "node:test";
import sharp from "sharp";
import { ADMIN, ANA, EVA, LUIS, MARTA, VARS, sealedSite } from "./_sellado.mjs";
import { d1, migration, read, uid } from "./_d1-primero.mjs";

process.env.DIRECTORY_LISTINGS_ENABLED = process.env.NEXT_PUBLIC_DIRECTORY_LISTINGS_ENABLED = "true";
const files = new Map(), LOT = uid(150), HOMES = uid(151), actor = "async()=>{const w=globalThis.__who;return !w||globalThis.__closed===w.id?{error:Response.json({},{status:w?403:401})}:{error:null,user:w,db:globalThis.__db};}";
globalThis.__bucket = { upload: async (p, bytes) => (files.has(p) ? { error: { statusCode: "409" } } : (files.set(p, bytes), { error: null })), download: async (p) => (files.has(p) ? { data: new Blob([files.get(p)]), error: null } : { data: null, error: { message: "no" } }), remove: async (all) => { all.forEach((p) => files.delete(p)); return { error: null }; } };
const own = {
  "@/lib/pro/route-common": `export class ProBodyError extends Error{};export const proBoundedForm=(r)=>r.formData(),proRouteHeaders={},proSameOrigin=(r)=>r.headers.get('origin')==='https://site.test',proBoundedJson=(r)=>r.json(),proActor=${actor};`,
  "@/lib/pro/api-access-module": "export const proHasModule=async(db,a,m)=>!!(await db.rpc('pro_has_module',{p_owner:a,p_module:m})).data;", "@/lib/files": "export const fileBucket=()=>globalThis.__bucket;",
};
const place = (id, slug, vertical) => `insert into dir_places(id,slug,name,vertical_id,status,claim_status) values('${id}','${slug}','Negocio ${slug}','${vertical}','published','claimed');insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(id === LOT ? 450 : 451)}','${id}','${LUIS}','manager','${ADMIN}');`;
const b = await sealedSite(`export * as mine from './src/app/api/negocio/anuncios/route';export * as old from './src/app/api/pro/dir-listings/route';export * as oldPhotos from './src/app/api/pro/dir-listing-photos/route';export * as photo from './src/app/api/anuncios/foto/[id]/route';
 export {forgetWaitingPhotos} from './src/lib/directory/anuncio-primero';export {noSeGuardoTexto,detenidoTexto} from './src/lib/notifications/no-se-guardo-texto';`, own, { listings: true, seed: place(LOT, "autos-uno", "vehicle_dealer") + place(HOMES, "casas-uno", "real_estate") });
const { s, on, many, count, admin, waits, age, drain, asked, set, told, outside } = b, F = "dir_first_apply_listing", PATH = "/api/negocio/anuncios", call = (who, f, body, o) => b.call(who, f, body, { path: PATH, ...o });
let CAR, OTHER, pictures;
before(async () => { pictures = await Promise.all(Array.from({ length: 8 }, async (_, i) => Object.fromEntries(await Promise.all([1600, 800, 320].map(async (w) => [w, new Uint8Array(await sharp({ create: { width: w, height: w * 0.75, channels: 3, background: { r: 20 * i, g: 90, b: 160 } } }).webp().toBuffer())]))))); });
const start = async (o) => { await b.start(o); files.clear(); await admin("create table without_module(id uuid);grant select on without_module to service_role;create or replace function pro_has_module(p_owner uuid,p_module text) returns boolean language sql stable as 'select not exists(select 1 from without_module w where w.id=p_owner)'");
  [CAR, OTHER] = await many("select o.id \"modelId\",o.make_id \"makeId\" from ref_vehicle_models o where o.id in(select min(id) from ref_vehicle_models group by make_id) order by 1 limit 2"); };
beforeEach(() => start()); after(() => s.pg?.close());
let n = 0; const next = () => uid(900000 + ++n), SECRET = ["PLACA77", "1HGCM82633A004352", "Pickup de un solo dueno", "9.912345", "Descripcion con todo el detalle"];
const send = (who, body) => call(who, b.app.mine.POST, body), see = async (who, vertical = "vehiculos") => (await call(who, b.app.mine.GET, null, { method: "GET", query: `?vertical=${vertical}` })).body, item = async (who, id) => (await see(who)).items.find((i) => i.id === id);
const car = (more = {}, listing = {}) => ({ action: "create", actionId: next(), listingId: next(), revision: 0, listing: { vertical: "vehiculos", sellerKind: "private", title: SECRET[2], description: SECRET[4], priceMinor: 900000000, currency: "CRC", countryCode: "CR", adminArea1: "Alajuela", adminArea2: "Grecia", lat: 9.912345, lng: -84.1, ...listing }, vehicle: { ...CAR, year: 2020, condition: "used", platePrivate: SECRET[0], vinPrivate: SECRET[1] }, ...more });
const change = (listingId, revision, listing) => ({ action: "update", actionId: next(), listingId, revision, listing }), to = (listingId, revision, status) => ({ action: "status", actionId: next(), listingId, revision, status });
const photo = async (who, listingId, i, uploadId = next(), handler = b.app.mine.POST) => {
  const f = new FormData(); [["file", 1600], ["v800", 800], ["v320", 320]].forEach(([k, w]) => f.set(k, new Blob([pictures[i][w]], { type: "image/webp" }), "f.webp")); f.set("listingId", listingId); f.set("uploadId", uploadId); globalThis.__who = who && { id: who };
  const r = await handler(new Request(`https://site.test${PATH}?fotos=1`, { method: "POST", headers: { origin: "https://site.test" }, body: f })); return { status: r.status, body: await r.json() };
};
const photos = (who, body) => call(who, b.app.mine.POST, { actionId: next(), ...body }, { query: "?fotos=1" }), show = async (who, id) => { globalThis.__who = who && { id: who }; return (await b.app.photo.GET(new Request("https://site.test/x?s=320"), { params: Promise.resolve({ id }) })).status; };
/** A listing with its four photos, saved by the usual way. */
const full = async (who, { status = "draft", ...listing } = {}) => { const c = car({}, listing); assert.equal((await send(who, c)).status, 200); for (let i = 0; i < 4; i++) assert.equal((await photo(who, c.listingId, i)).status, 200); if (status === "published") assert.equal((await send(who, to(c.listingId, 1, "published"))).status, 200); return c.listingId; };
const rows = () => many("select id,title,status,revision,price_minor::int p from dir_listings order by created_at,id"), notices = () => many("select user_id u,title,message,data->>'link' link from notifications order by created_at"), none = () => { for (const x of SECRET) assert.ok(!outside().includes(x), `outside the seal: ${x}`); };
const refresh = async () => { await b.copies(); s.asked.length = 0; };

test("off, comparing and on: the same answers and the same listings in Supabase", async () => {
  const seen = [];
  for (const mode of ["off", "zero", "compare", "1"]) {
    await start(); n = 0; if (mode !== "off") await on({ listings: mode === "zero" ? "0" : mode }); const out = [], a = car(), z = car({}, { sellerKind: "business", placeId: LOT }), up = next();
    for (const f of [() => send(ANA, a), () => send(ANA, a), () => send(ANA, { ...a, listing: { ...a.listing, title: "Otra cosa distinta" } }), () => send(ANA, car()), () => send(ANA, car()), () => send(EVA, { ...car(), vehicle: { ...CAR, modelId: OTHER.modelId, year: 2020, condition: "used" } }), () => send(LUIS, z), () => send(EVA, car({}, { sellerKind: "business", placeId: LOT })), () => send(null, car()),
      () => send(ANA, to(a.listingId, 1, "published")), () => photo(ANA, a.listingId, 0, up), () => photo(ANA, a.listingId, 0, up), () => photo(ANA, a.listingId, 0), () => photo(ANA, a.listingId, 1), () => photo(ANA, a.listingId, 2), () => photo(ANA, a.listingId, 3), () => photo(LUIS, a.listingId, 4),
      () => send(ANA, change(a.listingId, 1, { title: "Corregido con cuidado" })), () => send(ANA, change(a.listingId, 1, { title: "Con lo de antes" })), () => send(LUIS, change(a.listingId, 2, { title: "De otra persona" })), () => send(ANA, to(a.listingId, 2, "published")), () => send(ANA, change(a.listingId, 3, { description: "Corta" })), () => send(ANA, change(a.listingId, 3, { currency: "USD" })), () => send(ANA, to(a.listingId, 3, "rented")),
      () => send(ANA, { action: "renew", actionId: next(), listingId: a.listingId, revision: 3 }), () => send(ANA, to(a.listingId, 4, "archived")), () => send(ANA, change(next(), 1, { title: "No existe ninguno" }))]) out.push(await f());
    const text = JSON.stringify([out, await rows(), await many("select listing_id,sha256,sort,status from dir_listing_media order by sha256,listing_id"), await many("select action,revision,actor_id from dir_listing_history order by id"), (await see(ANA)).items.length, [...files.keys()].sort()]).replace(/"(\w+At)":"[^"]+"/g, '"$1":"x"');
    seen.push(text); assert.equal(asked(F) > 0, mode === "1", mode); if (mode !== "off") assert.deepEqual(waits(), []);
    if (mode === "compare") assert.deepEqual([told("listings_db_no"), Number(told("listings_same")) > 12], [undefined, true]); if (mode === "1") none();
  }
  assert.equal(new Set(seen).size, 1, seen.map((x) => x.slice(0, 3000)).join("\n\n"));
  assert.deepEqual(JSON.parse(seen[0])[0].map((r) => r.status), [200, 200, 400, 200, 409, 400, 200, 403, 401, 422, 200, 200, 409, 200, 200, 200, 404, 200, 409, 404, 200, 422, 503, 409, 200, 200, 404]);
});

test("Supabase does not answer: each thing is told as saved, only its seller sees it, and it arrives once", async () => {
  const id = await full(LUIS, { sellerKind: "business", placeId: LOT }); await on(); await admin(`insert into dir_place_managers(id,place_id,user_id,role,granted_by) values('${uid(460)}','${LOT}','${EVA}','manager','${ADMIN}')`);
  s.next = ["down"]; const c = car(), r = await send(ANA, c); assert.deepEqual([r.status, r.body.status, r.body.revision], [200, "draft", 1]); assert.match(r.body.code, /^[2-9a-hjkmnp-z]{6}$/); none();
  s.next = ["down"]; assert.deepEqual(await send(ANA, c), r, "another tap of it"); assert.equal(waits().length, 1); assert.equal((await send(ANA, { ...c, listing: { ...c.listing, title: "La misma llave" } })).status, 400);
  const mine = await see(ANA); assert.deepEqual([mine.items.map((i) => [i.id, i.code, i.title, i.status, i.vehicle.platePrivate]), mine.counts.active], [[[c.listingId, r.body.code, SECRET[2], "draft", SECRET[0]]], 1]); assert.equal((await see(ANA, "inmuebles")).items.length, 0); assert.equal(await item(LUIS, c.listingId), undefined); assert.equal(await count("dir_listings"), 1);
  age(); assert.equal(await drain(), 1); assert.deepEqual(waits(), []); const [row] = await many("select public_code,plate_private from dir_listings l join dir_listing_vehicle v on v.listing_id=l.id where l.id=$1", [c.listingId]); assert.deepEqual([row.public_code, row.plate_private], [r.body.code, SECRET[0]]);
  // Published, corrected, paused and archived; whoever manages the same business sees what Supabase has.
  await refresh();
  for (const [body, status, revision] of [[to(id, 1, "published"), "published", 2], [change(id, 2, { title: "Con otro titulo", priceMinor: 800000000 }), "published", 3], [to(id, 3, "draft"), "draft", 4], [to(id, 4, "archived"), "archived", 5]]) {
    const was = await item(EVA, id); s.next = ["down"]; const a = await send(LUIS, body); assert.deepEqual([a.status, a.body.status, a.body.revision], [200, status, revision], body.action); none();
    if (body.status === "published") { assert.ok(Date.parse(a.body.expiresAt) > Date.now() + 59 * 86_400_000); assert.equal((await see(LUIS)).counts.published, 1); }
    const now = await item(LUIS, id); assert.deepEqual([now.status, now.revision], [status, revision]); if (body.listing) assert.deepEqual([now.title, now.priceMinor, now.vehicle.platePrivate], ["Con otro titulo", 800000000, SECRET[0]]); assert.deepEqual(await item(EVA, id), was);
    assert.equal((await many("select revision from dir_listings where id=$1", [id]))[0].revision, revision - 1); age(); assert.equal(await drain(), 1); await refresh(); assert.deepEqual((await many("select status,revision from dir_listings where id=$1", [id]))[0], { status, revision });
  }
  assert.deepEqual(waits(), []); assert.deepEqual(await notices(), []);
});

test("its photos wait one next to the other, in order, and until then only their seller sees them", async () => {
  const id = await full(ANA); await on(); const got = [];
  for (const i of [4, 5]) { s.next = ["down"]; const r = await photo(ANA, id, i); assert.deepEqual([r.status, r.body.photoCount], [200, i + 1]); got.push(r.body.photo.id); assert.ok(files.has(r.body.photo.path320)); } assert.equal(waits().length, 2);
  s.next = ["down"]; assert.equal((await photo(ANA, id, 4)).status, 503, "the same picture is for Supabase, after what waits");
  assert.deepEqual((await item(ANA, id)).photos.map((p) => p.sort), [0, 1, 2, 3, 4, 5]); assert.equal(await show(ANA, got[0]), 200); for (const who of [LUIS, null]) assert.equal(await show(who, got[0]), 404);
  age(); assert.equal(await drain(), 2); assert.deepEqual(waits(), []); assert.deepEqual((await many("select id from dir_listing_media where listing_id=$1 order by sort", [id])).slice(4).map((x) => x.id), got); assert.equal(files.size, 18);
  await refresh(); const order = (await item(ANA, id)).photos.map((p) => p.id).reverse(); s.next = ["down"]; assert.equal((await photos(ANA, { action: "reorder", listingId: id, order })).status, 200); assert.deepEqual((await item(ANA, id)).photos.map((p) => p.id), order); age(); await drain();
  await refresh(); s.next = ["down"]; const less = await photos(ANA, { action: "remove", listingId: id, mediaId: order[0] }); assert.deepEqual([less.status, less.body.photoCount], [200, 5]); assert.equal((await item(ANA, id)).photoCount, 5); age(); await drain(); assert.deepEqual((await many("select id from dir_listing_media where status='active' order by sort")).map((x) => x.id), order.slice(1)); assert.deepEqual(waits(), []);
});

test("another account, one without a session, a member without permission and a closed account cannot", async () => {
  const id = await full(ANA), shop = await full(LUIS, { sellerKind: "business", placeId: LOT }); await on(); s.asked.length = 0; const was = await rows();
  for (const who of [LUIS, EVA, null]) for (const f of [() => send(who, change(id, 1, { title: "De otra persona" })), () => send(who, to(id, 1, "published")), () => send(who, to(id, 1, "archived")), () => photo(who, id, 5), () => photos(who, { action: "remove", listingId: id, mediaId: uid(1) })]) assert.ok([401, 404].includes((await f()).status));
  assert.equal(asked(F), 0); assert.equal(files.size, 24);
  // Who does not manage the business, and who no longer does, also when the copy does not know it yet.
  assert.equal((await send(EVA, car({}, { sellerKind: "business", placeId: LOT }))).status, 403); assert.equal((await send(ANA, change(id, 1, { placeId: LOT }))).status, 400);
  await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoked_by=user_id,revoke_reason='left' where place_id='${LOT}'`); assert.equal((await send(LUIS, car({}, { sellerKind: "business", placeId: LOT }))).status, 403); assert.equal((await photo(LUIS, shop, 5)).status, 403); assert.equal((await photos(LUIS, { action: "reorder", listingId: shop, order: [uid(1)] })).status, 403); assert.equal(files.size, 24, "nothing is left of it");
  // Without the module of its edition, the same.
  await admin(`insert into without_module values('${LUIS}')`); const no = await send(LUIS, to(shop, 1, "archived")); assert.deepEqual([no.status, no.body.reason], [403, "module_unavailable"]);
  // Closed: the route says no; and if the account closes in between, the function does.
  globalThis.__closed = ANA; assert.equal((await send(ANA, to(id, 1, "archived"))).status, 403); globalThis.__closed = null; await admin(`update profiles set is_disabled=true where id='${ANA}'`); assert.equal((await send(ANA, to(id, 1, "archived"))).status, 403); globalThis.__d1.sql.exec(`update account_states set is_disabled=1 where id='${MARTA}'`);
  assert.deepEqual(await rows(), was); assert.deepEqual(waits(), []);
  // A row passed to another person does not open.
  await start(); await on(); s.next = ["down"]; const c = car(); await send(ANA, c); globalThis.__sealed.sql.exec(`update sealed_writes set actor='${LUIS}'`); assert.equal((await see(LUIS)).items.length, 0);
});

test("two at once: two taps are one listing, and of two changes over the same version one stays", async () => {
  await on(); const c = car(), [x, y] = await Promise.all([send(ANA, c), send(ANA, c)]); assert.deepEqual([x.status, y.status, x.body.code], [200, 200, y.body.code]); assert.equal(await count("dir_listings"), 1); await refresh();
  const two = await Promise.all(["Primera version buena", "Segunda version buena"].map((title) => send(ANA, change(c.listingId, 1, { title })))); assert.deepEqual(two.map((r) => r.status).sort(), [200, 409]); assert.equal((await rows())[0].revision, 2); assert.deepEqual(waits(), []);
  // While one waits, the next of the same listing goes after it or is not told as saved.
  await refresh(); s.next = ["down"]; assert.equal((await send(ANA, change(c.listingId, 2, { title: "La que espera ahora" }))).status, 200); s.next = ["down"]; assert.equal((await send(ANA, to(c.listingId, 3, "archived"))).status, 503); assert.equal(waits().length, 1);
  assert.equal((await send(ANA, to(c.listingId, 3, "archived"))).status, 200); assert.deepEqual((await rows()).map((r) => [r.title, r.status, r.revision]), [["La que espera ahora", "archived", 4]]); age(); await drain(); assert.deepEqual(waits(), []);
});

test("the limits count what waits: a private seller does not get more drafts while Supabase is away", async () => {
  await on(); for (let i = 0; i < 2; i++) { s.next = ["down"]; assert.equal((await send(ANA, car())).status, 200); }
  const third = await send(ANA, car()); assert.deepEqual([third.status, third.body.reason], [200, undefined], "Supabase answered, and it has none yet"); assert.equal(asked("dir_listing_mutate"), 1); assert.equal(waits().length, 2);
  // It took the place of one that waited: that one is refused later, and its seller is told.
  age(); await drain(); assert.equal(await count("dir_listings"), 2); assert.deepEqual(await notices().then((l) => l.map((x) => [x.u, x.title, x.link])), [[ANA, "Su anuncio sigue como estaba", "/dashboard/pro/inventario/vehiculos"]]); assert.deepEqual(waits(), []);
});

test("Supabase answers with an error, or cuts halfway: nothing is done twice and nothing is lost", async () => {
  const id = await full(ANA); await on();
  s.next = ["lost"]; const r = await send(ANA, to(id, 1, "published")); assert.deepEqual([r.status, r.body.revision], [200, 2]); assert.equal((await rows())[0].revision, 2); assert.equal((await item(ANA, id)).revision, 2, "it is shown once"); age(); await drain(); assert.equal((await rows())[0].revision, 2); assert.deepEqual(waits(), []);
  // It answers, and does not take it now.
  await refresh(); const busy = () => ({ data: null, error: { code: "55P03", message: "lock" }, status: 500 }); s.next = [busy]; assert.equal((await send(ANA, change(id, 2, { title: "Mientras esta ocupada" }))).status, 200); assert.equal(waits().length, 1); age(); await drain(); assert.equal((await rows())[0].title, "Mientras esta ocupada");
  // The usual way, after going back, when the receipt is already there.
  await refresh(); s.next = ["lost"]; const c = to(id, 3, "reserved"); await send(ANA, c); set("listings", "0"); const again = await send(ANA, c); assert.deepEqual([again.status, again.body.revision, again.body.status], [200, 4, "reserved"]); assert.equal((await rows())[0].revision, 4);
});

test("refused later: its seller is told once, in both languages, and the files of a photo go away", async () => {
  const id = await full(ANA); await on(); s.next = ["down"]; const p = await photo(ANA, id, 5); assert.equal(files.size, 15); await admin(`update dir_listings set status='suspended' where id='${id}'`); age(); await drain();
  assert.equal(files.size, 12); assert.equal(await show(ANA, p.body.photo.id), 404); const [one, ...rest] = await notices(); assert.deepEqual([one.u, one.title, rest.length], [ANA, "Su anuncio sigue como estaba", 0]); assert.match(one.message, /uno de sus anuncios.*inténtelo de nuevo\./); assert.deepEqual(waits(), []); await drain();
  assert.deepEqual([b.app.noSeGuardoTexto("anuncio", "Toyota", true).title, b.app.detenidoTexto("anuncio", null, true).message.split(" is saved")[0]], ["Your listing was not changed", "The last thing you did with a listing"]); assert.equal((await notices()).length, 1);
  assert.equal(await show(ANA, (await many("select id from dir_listing_media limit 1"))[0].id), 200);
});

test("put aside after many tries: it is told as detained, it is still shown, and it holds nobody", async () => {
  await on(); s.next = ["down"]; const c = car(); await send(ANA, c); globalThis.__sealed.sql.exec("update sealed_writes set answered=11,since=1"); s.next = [() => ({ data: null, error: { code: "XX000", message: "x" }, status: 500 })]; age(); await drain();
  assert.equal(waits()[0].parked, 1); assert.deepEqual((await notices()).map((x) => x.title), ["Algo que guardó está detenido"]); const i = await item(ANA, c.listingId); assert.deepEqual([i.status, i.canEdit], ["draft", false]); s.asked.length = 0; assert.equal((await send(ANA, car())).status, 200);
});

test("going back with one that waits: it is still shown, it is sent, and the next one is as always", async () => {
  for (const back of [() => set("listings", "0"), () => { process.env.LISTINGS_D1_WRITE = "0"; }]) {
    await start(); await on(); s.next = ["down"]; const c = car(); await send(ANA, c); back(); s.asked.length = 0; assert.equal((await item(ANA, c.listingId)).title, SECRET[2]);
    assert.equal((await send(ANA, change(c.listingId, 1, { title: "Despues de regresar" }))).status, 200); assert.deepEqual([asked(F), asked("dir_listing_mutate")], [1, 1], "what waited goes before"); assert.deepEqual((await rows()).map((r) => [r.title, r.revision]), [["Despues de regresar", 2]]); age(); await drain(); assert.deepEqual(waits(), []);
  }
  // An agent is set after what waited, and not before it.
  const home = car({ vehicle: undefined, property: { operation: "sale", propertyType: "house" } }, { vertical: "inmuebles", sellerKind: "business", placeId: HOMES }); await start(); await on(); s.next = ["down"]; assert.equal((await send(LUIS, home)).status, 200);
  const agent = { action: "assign_agent", actionId: next(), listingId: home.listingId, revision: 1, agentId: null }; s.next = ["down"]; age(); assert.equal((await send(LUIS, agent)).status, 503); assert.equal(asked("dir_listing_assign_agent"), 0); age(); assert.notEqual((await send(LUIS, agent)).status, 404); assert.equal(await count("dir_listings"), 1);
});

test("what is not clearly allowed goes to Supabase, and so does everything without its variable, its base, its key, 0076 or 985", async () => {
  const usual = async (what) => { assert.equal((await send(ANA, car())).status, 200, what); assert.equal(asked("dir_listing_mutate"), 1, what); assert.deepEqual(waits(), [], what); };
  await on({ vars: VARS.slice(0, 4) }); await usual("without its variable"); assert.equal(asked(F), 0); await start({ sql: false }); await on().catch(() => {}); VARS.forEach((k) => { process.env[k] = "1"; }); s.asked.length = 0; await usual("without 985");
  await start(); await on(); globalThis.__d1.sql.exec(read("docs/infra/rollback/d1_0076_listing_states.sql")); await usual("without 0076"); await start(); await on(); globalThis.__keys = ""; await usual("without its key"); await start(); await on(); globalThis.__sealed.down = true; await usual("its base is away");
  await start(); await on(); globalThis.__d1.sql.exec("update copy_state set v='0' where area='inventario' and k='fresh_at'"); await usual("an old copy");
  // The addresses of the screens that were already open answer as before, and never use the encrypted base.
  await start(); await on(); const c = car(); assert.equal((await call(ANA, b.app.old.POST, c)).status, 200); assert.equal((await photo(ANA, c.listingId, 0, next(), b.app.oldPhotos.POST)).status, 200); assert.equal(asked(F), 0);
});

test("a deleted account: what waited is erased with its files, and one that was left behind does nothing", async () => {
  const id = await full(ANA); await on(); s.next = ["down"]; await photo(ANA, id, 5); s.next = ["down"]; await b.app.forgetWaitingPhotos(globalThis.__db, ANA); assert.equal(files.size, 12); await b.app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, ANA); assert.deepEqual(waits(), []);
  await assert.rejects(many(`select ${F}('dir_listing_mutate',$1,'{}',now()-interval '1 second')`, [ANA]), /Too late/);
});

test("985 and 0076: the copy says how each listing is and never what it says; only the two calls, only for the service; and they go and come back", async () => {
  await full(LUIS, { sellerKind: "business", placeId: LOT, status: "published" }); await on(); const q = globalThis.__d1.sql, all = ["listing_states", "listing_photo_states", "listing_sellers", "listing_models"], text = () => JSON.stringify(all.slice(0, 3).map((t) => q.prepare(`select * from ${t}`).all()));
  for (const x of SECRET) assert.ok(!text().includes(x), x); assert.equal(q.prepare("select count(*) n from listing_photo_states").get().n, 4); assert.equal(q.prepare("select complete from listing_states").get().complete, 1);
  await admin("update dir_listings set moderation_status='review'"); await admin("update dir_listing_media set status='removed',sort=null,removed_at=now() where sort=3"); await b.copies(); assert.deepEqual([q.prepare("select moderation_status m from listing_states").get().m, q.prepare("select count(*) n from listing_photo_states").get().n], ["review", 3]);
  assert.equal(createHash("sha256").update(pictures[0][1600]).digest("hex").length, 64);
  const run = async (c, a, i) => (await many(`select ${F}($1,$2,$3,now()+interval '1 minute') j`, [c, a, JSON.stringify(i)]))[0].j; for (const [c, a] of [["dir_listing_assign_agent", ANA], ["dir_listing_mutate", null], ["dir_place_mutate", ANA]]) assert.equal((await run(c, a, {})).code, "22023"); assert.equal((await run("dir_listing_mutate", MARTA, car())).hint, "dir_account_disabled");
  for (const role of ["anon", "authenticated"]) { await s.pg.exec(`reset role;set role ${role}`); await assert.rejects(run("dir_listing_mutate", ANA, {}), /permission denied/); for (const t of all) await assert.rejects(many(`select 1 from ${t}`), /permission denied/); } await s.pg.exec("reset role");
  await s.pg.exec(read("docs/infra/rollback/985_listings_from_d1.sql")); assert.equal(await count("pg_trigger where tgname like 'area_sync_inventory%'"), 0); assert.equal(await count(`pg_proc where proname='${F}'`), 0); await s.pg.exec(migration("985"));
  const c = d1(["0001_contact", "0002_more_kinds", "0003_quotes", "0004_sealed_writes", "0005_sealed_links", "0006_support_first", "0007_mail_waits", "0008_guest_reviews", "0009_listings_first"], "contacto").sql, has = () => c.prepare("select count(*) n from contact_state where k='first:listings'").get().n; assert.equal(has(), 1); c.exec(read("docs/infra/rollback/d1_contacto_0009_listings_first.sql")); assert.equal(has(), 0);
});
