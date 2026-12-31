// Run: node --test tests/direct-chat/negocio-primero-d1.test.mjs
// A business that is created, asked for or corrected, first in the encrypted base (docs/infra/negocio-primero-d1.md): the real routes, engine and readers (_sellado.mjs). Contracts: off, everything as
// always; only its owner sees or sends what waits; repeated, it is done once; nothing is lost halfway; going back leaves nothing behind; no contact outside the seal.
import assert from "node:assert/strict";
import test, { after, beforeEach } from "node:test";
import { ANA, EVA, LUIS, MARTA, P, said, sealedSite } from "./_sellado.mjs";
import { uid } from "./_d1-primero.mjs";

const b = await sealedSite("export * as create from './src/app/api/negocio/crear/route';export * as request from './src/app/api/negocio/solicitud/route';export * as profile from './src/app/api/negocio/perfil/route';export * as code from './src/app/api/negocio/crear/verificar/route';");
const { s, start, on, call, many, count, admin, waits, age, drain, asked, set, told, outside } = b;
beforeEach(() => start()); after(() => s.pg?.close());
let n = 0; const act = () => uid(9000 + ++n), PHONE = "7012-3456", MAIL = "nuevo@correo.test";
const make = (who, more = {}, extra = {}) => call(who, b.app.create.POST, { actionId: act(), place: { vertical: "restaurant", name: "Marisqueria Azul", adminArea1: "Alajuela", adminArea2: "Grecia", phone: PHONE, ...more }, hours: [{ weekday: 1, opens: "08:00", closes: "17:00" }], ...extra });
const ask = (who, more = {}, extra = {}) => call(who, b.app.request.POST, { actionId: act(), place: { vertical: "restaurant", name: "Fonda Verde", adminArea1: "Alajuela", adminArea2: "Grecia", phone: PHONE, ...more }, ...extra });
const contact = (who, place = { phone: PHONE, email: MAIL }, more = {}) => call(who, b.app.profile.POST, { action: "contact", actionId: act(), placeId: P(1), revision: 1, place, ...more });
const form = async (who, id = P(1)) => (await call(who, b.app.profile.GET, null, { method: "GET", query: `?placeId=${id}` })).body;
const mine = async (who) => (await call(who, b.app.profile.GET, null, { method: "GET" })).body.places.map((p) => [p.name, p.status]);
const of = async (id = P(1)) => (await many("select phone,email,website,address_line a,revision r,status from dir_places where id=$1", [id]))[0];
const notices = () => many("select user_id u,title,data->>'link' link,data->>'nombre' nombre from notifications");
const none = () => { for (const x of [PHONE, MAIL, "70123456"]) assert.ok(!outside().includes(x), `outside the seal: ${x}`); };
const id = (r) => r.body.placeId;

test("off, comparing and on: the same answers and the same business in Supabase", async () => {
  const seen = [];
  for (const mode of ["off", "zero", "compare", "1"]) {
    await start(); n = 0; if (mode !== "off") await on({ places: mode === "zero" ? "0" : mode });
    const out = [];
    for (const f of [() => make(ANA), () => make(ANA), () => make(EVA, { name: "Soda Uno" }), () => make(EVA, { name: "Taller Nuevo" }), () => make(EVA, { name: "Taller Nuevo" }, { ignoreDuplicates: true }), () => make(MARTA, { name: "Cerrajeria" }), () => make(EVA, { name: "X" }), () => ask(EVA), () => ask(EVA, { name: "Otra Fonda" }),
      () => contact(ANA), () => contact(ANA), () => contact(ANA, { phone: null, website: "https://negocio.test" }, { revision: 2 }), () => contact(ANA, { website: "https://a b" }, { revision: 3 }), () => contact(EVA), () => contact(ANA, { phone: PHONE }, { placeId: P(2) }), () => contact(ANA, {}, { revision: 3 })]) out.push(await f());
    seen.push(JSON.stringify([out, await many("select slug,name,phone,website,email,status,claim_status,revision from dir_places order by slug"), await many("select place_id,user_id,role from dir_place_managers order by 1,2"), await count("dir_place_actions")]));
    assert.deepEqual(mode === "off" ? [] : waits(), []); assert.equal(asked("dir_first_apply") > 0, mode === "1", mode);
    if (mode === "compare") assert.ok(Number(told("places_same")) >= 6 && !told("places_db_no"), JSON.stringify(b.sealed("select * from contact_state")));
    if (mode === "1") none();
  }
  assert.equal(new Set(seen).size, 1, seen.join("\n\n"));
  const first = JSON.parse(seen[0])[0].map((r) => r.status); assert.deepEqual(first, [200, 409, 409, 409, 200, 403, 400, 200, 200, 200, 409, 200, 400, 403, 403, 400]);
});

test("Supabase does not answer: it is told as saved, only its owner sees it, and it arrives once", async () => {
  await on(); s.next = ["down"]; const body = { actionId: uid(8001) }, r = await make(ANA, {}, body); assert.equal(r.status, 200); assert.equal(r.body.status, "pending_verification");
  assert.equal(await count(`dir_places where id='${id(r)}'`), 0); assert.equal(waits().length, 1); none();
  assert.deepEqual((await mine(ANA)).find(([x]) => x === "Marisqueria Azul"), ["Marisqueria Azul", "draft"]); assert.ok(!(await mine(LUIS)).some(([x]) => x === "Marisqueria Azul")); assert.deepEqual(await mine(EVA), []);
  s.next = ["down"]; assert.deepEqual(await make(ANA, {}, body), r, "the same request, the same answer"); assert.equal(waits().length, 1);
  assert.equal((await make(ANA, { phone: "7000-0000" }, body)).status, 400, "another one with that action"); assert.equal(waits().length, 1);
  age(); assert.equal(await drain(), 1); assert.equal(await drain(), 0); assert.deepEqual(waits(), []);
  assert.equal(await count("dir_places where name='Marisqueria Azul' and status='draft' and phone='7012-3456'"), 1); assert.equal(await count(`dir_place_managers where user_id='${ANA}' and place_id='${id(r)}'`), 1);
  assert.deepEqual(await make(ANA, {}, body), r); assert.equal(await count("dir_places where name='Marisqueria Azul'"), 1); assert.deepEqual(await notices(), []);
});

test("while Supabase does not answer, one after another: each one is saved, and all of them arrive", async () => {
  await on(); s.next = Array(4).fill("down"); assert.equal((await make(ANA)).status, 200); assert.equal((await make(EVA, { name: "Heladeria Norte" })).status, 200); assert.equal((await contact(ANA)).body.revision, 2); assert.equal((await contact(LUIS, { phone: PHONE }, { placeId: P(2) })).body.revision, 2);
  assert.equal(waits().length, 4); age(); assert.equal(await drain(), 4); assert.equal(await count("dir_places where status='draft'"), 2); assert.equal((await of(P(2))).phone, PHONE); assert.equal((await of()).phone, PHONE);
});

test("saved in Supabase and the answer lost, or D1 without erasing it: it is done once", async () => {
  await on(); s.next = ["lost"]; const r = await make(ANA); assert.equal(r.status, 200); assert.equal(waits().length, 1); assert.equal(await count("dir_places where name='Marisqueria Azul'"), 1);
  age(); await drain(); assert.deepEqual(waits(), []); assert.equal(await count("dir_places where name='Marisqueria Azul'"), 1);
  await b.copies(); s.next = ["lost"]; assert.equal((await contact(ANA)).body.revision, 2); age(); await drain(); assert.equal((await of()).r, 2); assert.equal((await of()).phone, PHONE);
});

test("the contact of a business that waits: its form shows it to whoever saved it, and what comes after goes after", async () => {
  await on(); s.next = ["down"]; const r = await contact(ANA, { phone: PHONE, email: "", addressLine: " Avenida 2 " }); assert.deepEqual([r.status, r.body.revision], [200, 2]); none(); assert.equal((await of()).phone, "8888-7777");
  const f = await form(ANA); assert.deepEqual([f.phone, f.email, f.addressLine, f.revision], [PHONE, null, "Avenida 2", 2]); const other = await form(LUIS); assert.deepEqual([other.phone, other.revision], ["8888-7777", 1]); assert.equal((await form(EVA)).phone, undefined);
  // Hours, a second contact or the edit of another manager: first what waits. If it cannot be sent, nothing is written.
  s.next = ["down", "down", "down"]; const hours = { action: "hours", actionId: act(), placeId: P(1), revision: 2, hours: [{ weekday: 2, opens: "09:00", closes: "12:00" }] };
  assert.equal((await call(ANA, b.app.profile.POST, hours)).status, 503); assert.equal((await contact(LUIS)).status, 503); assert.equal((await contact(ANA, { phone: "7000-1111" }, { revision: 2 })).status, 503); assert.equal((await of()).r, 1);
  assert.equal((await call(ANA, b.app.profile.POST, hours)).status, 200); assert.deepEqual(await of(), { phone: PHONE, email: null, website: null, a: "Avenida 2", r: 3, status: "published" }); assert.deepEqual(waits(), []);
  assert.equal((await contact(LUIS)).status, 409, "the revision of before");
});

test("another account cannot: neither what waits, nor its action, nor a business that is not theirs", async () => {
  await on(); s.next = ["down"]; const a = uid(8002); await contact(ANA, { phone: PHONE }, { actionId: a });
  s.next = ["down"]; assert.equal((await contact(EVA, { phone: "7000-9999" }, { actionId: a })).status, 503); assert.equal(waits().length, 1); assert.equal(waits()[0].actor, ANA);
  assert.equal((await contact(EVA, { phone: "7000-9999" }, { actionId: a })).status, 403); assert.equal((await of()).phone, PHONE, "the one of its owner went first");
  assert.equal((await contact(ANA, { phone: "7000-9999" }, { placeId: P(2) })).status, 403); assert.deepEqual(waits(), []);
  // A row moved to another account does not open.
  await b.copies(); s.next = ["down"]; await contact(ANA, { phone: "7000-2222" }, { revision: 2 }); globalThis.__sealed.sql.prepare("update sealed_writes set actor=?").run(LUIS); age(); await drain(); assert.equal((await of()).phone, PHONE); assert.equal(waits().length, 1);
});

test("refused later, they are told once, without the contact; refused while they wait, they hear why", async () => {
  await on(); s.next = ["down", "down"]; const r = await make(ANA); await contact(ANA); await admin(`insert into dir_places(id,slug,name,vertical_id,status,admin_area_2) values('${uid(777)}','ya-estaba','Marisqueria Azul','restaurant','published','Grecia');update dir_places set revision=5 where id='${P(1)}'`);
  age(); await drain(); assert.deepEqual(waits(), []); assert.equal((await of()).phone, "8888-7777"); assert.equal(await count(`dir_places where id='${id(r)}'`), 0);
  const list = await notices(); assert.deepEqual(list.map((x) => [x.u, x.nombre, x.link]).sort(), [[ANA, "Marisqueria Azul", "/dashboard/negocio"], [ANA, "Soda Uno", "/dashboard/negocio/perfil"]]); assert.ok(!JSON.stringify(await many("select * from notifications")).includes(PHONE)); none();
  age(); await drain(); assert.equal((await notices()).length, 2);
  s.next = [async () => { await admin(`update dir_place_managers set status='revoked',revoked_at=now(),revoke_reason='left' where user_id='${ANA}' and place_id='${P(3)}'`); }];
  assert.equal((await contact(ANA, { phone: PHONE }, { placeId: P(3) })).status, 403); assert.deepEqual(waits(), []); assert.equal((await notices()).length, 2);
});

test("going back, with its switch or its variable: nothing new waits, and what waited is sent before anything else", async () => {
  for (const back of [() => set("places", "0"), () => { process.env.BUSINESS_D1_WRITE = "0"; }]) {
    await start(); await on(); s.next = ["down"]; await contact(ANA); back();
    assert.equal((await form(ANA)).phone, PHONE, "they go on seeing it");
    assert.equal((await contact(ANA, { phone: "7000-1111" }, { revision: 2 })).status, 200); assert.deepEqual([(await of()).phone, (await of()).r, (await of()).email], ["7000-1111", 3, MAIL]); assert.deepEqual(waits(), []);
    const before = asked("dir_first_apply"); await contact(ANA, { phone: "7000-1112" }, { revision: 3 }); assert.equal(asked("dir_first_apply"), before);
  }
  // Also with the variable erased, the minute sends it.
  await start(); await on(); s.next = ["down"]; await make(ANA); delete process.env.BUSINESS_D1_WRITE; age(); process.env.CRON_SECRET = "s".repeat(40);
  const minute = () => b.app.runSealedWrites((r) => b.app.drainRoute.POST(r), { CONTACTO_D1: globalThis.__sealed, CRON_SECRET: process.env.CRON_SECRET }, {});
  assert.equal(await minute(), "done"); assert.equal(await count("dir_places where name='Marisqueria Azul'"), 1); assert.equal(await minute(), "empty"); assert.equal(await b.app.runSealedWrites(null, {}, {}), "off"); delete process.env.CRON_SECRET;
});

test("what is not clearly allowed goes to Supabase as always; without its base, its key, its table or 955 too", async () => {
  await on(); s.next = ["down"];
  for (const f of [() => make(EVA, { name: "Soda Uno" }), () => make(EVA, { name: "Taller Nuevo" }), () => contact(EVA), () => contact(ANA, { phone: PHONE }, { revision: 9 })]) await f(); assert.equal(asked("dir_first_apply"), 0); assert.deepEqual(waits(), []);
  globalThis.__d1.sql.exec("update copy_state set v='0' where k='fresh_at'"); await contact(ANA); assert.equal(asked("dir_first_apply"), 0, "old copies"); assert.equal((await of()).phone, PHONE);
  for (const broken of [() => { globalThis.__sealed = undefined; }, () => { globalThis.__keys = "k1:mala"; }, () => { globalThis.__sealed.down = true; }]) { await start(); await on(); broken(); assert.equal((await contact(ANA)).status, 200); assert.equal((await make(EVA)).status, 200); assert.equal((await mine(ANA)).length, 2); assert.equal((await of()).phone, PHONE); }
  await start({ sql: false }); await on(); assert.equal((await contact(ANA)).status, 200); assert.equal((await of()).phone, PHONE); assert.deepEqual(waits(), []);
  await start({ d1: false }); process.env.BUSINESS_D1_WRITE = "1"; assert.equal((await contact(ANA)).status, 200); assert.equal((await of()).phone, PHONE); assert.equal(await b.app.runSealedWrites(null, { CONTACTO_D1: globalThis.__sealed }, {}), "off");
});

test("a deleted account: what waited is erased, nothing new enters, and a request that was left behind does nothing", async () => {
  await on(); let late; s.next = [async (a) => { late = a; throw new Error("down"); }]; await contact(ANA); assert.equal(waits().length, 1);
  await b.app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, ANA); assert.deepEqual(waits(), []);
  await admin(`update profiles set is_disabled=true where id='${ANA}'`); const r = await globalThis.__db.rpc("dir_first_apply", late); assert.deepEqual([r.data.ok, r.data.hint], [false, "dir_account_disabled"]);
  assert.ok((await globalThis.__db.rpc("dir_first_apply", { ...late, p_until: new Date(Date.now() - 1).toISOString() })).error); assert.equal((await of()).phone, "8888-7777");
  s.next = ["down"]; await contact(ANA); assert.deepEqual(waits(), []);
  await start({ d1: false }); await b.app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, ANA); globalThis.__sealed.down = true; await assert.rejects(b.app.forgetPerson({ CONTACTO_D1: globalThis.__sealed }, ANA));
});

test("two taps at once are one business, and a code waits for the business to arrive", async () => {
  await on(); const body = { actionId: uid(8003) }, [x, y] = await Promise.all([make(ANA, {}, body), make(ANA, {}, body)]); assert.deepEqual([x.status, y.status], [200, 200]); assert.equal(x.body.placeId, y.body.placeId); assert.equal(await count("dir_places where name='Marisqueria Azul'"), 1); assert.deepEqual(waits(), []);
  await b.copies(); s.next = ["down"]; const r = await ask(EVA); assert.equal(r.status, 200); s.next = ["down"]; assert.equal(await b.app.first.settleItem(waits()[0].item), false); assert.equal(await b.app.first.settleItem(waits()[0].item), true); assert.equal(await count("dir_places where name='Fonda Verde'"), 1);
});

test("955: only the four calls, only for the service, and it goes and comes back", async () => {
  const run = (call, input, more = {}) => globalThis.__db.rpc("dir_first_apply", { p_call: call, p_actor: ANA, p_input: input, p_until: new Date(Date.now() + 9e3).toISOString(), ...more });
  for (const [c, i] of [["dir_place_mutate", { action: "status", placeId: P(1), actionId: act(), revision: 1, status: "hidden" }], ["dir_place_mutate", { action: "create", source: { id: "contratacr" }, actionId: act() }], ["dir_owner_place_update", { action: "hours", actionId: act(), placeId: P(1), revision: 1, hours: [] }], ["finalize_account_deletion", {}], ["dir_owner_place_update", null]]) { const r = await run(c, i); assert.deepEqual([r.data.ok, r.data.code], [false, "22023"], c); }
  await admin("set role authenticated"); await admin("reset role"); const { rows } = await s.pg.query("select has_function_privilege('anon',o,'execute') a,has_function_privilege('authenticated',o,'execute') u from (select 'dir_first_apply(text,uuid,jsonb,timestamptz)'::regprocedure o) x"); assert.deepEqual(rows, [{ a: false, u: false }]);
  for (let i = 0; i < 6; i++) { const r = await run("dir_place_mutate", { action: "create", actionId: uid(8100 + i), placeId: uid(8200 + i), revision: 0, source: { id: "owner" }, place: { slug: `pedido-${i}`, name: `Pedido ${i}`, vertical: "restaurant" } }); assert.equal(r.data.ok, i < 5); if (i === 5) assert.equal(r.data.hint, "dir_signup_open_cap"); }
  const { read, migration } = await import("./_d1-primero.mjs"); await admin(read("docs/infra/rollback/955_first_apply.sql")); assert.equal((await run("dir_place_mutate", {})).error.code, "PGRST202"); await admin(migration("955")); assert.equal((await run("x", {})).data.ok, false);
  globalThis.__sealed.sql.exec(read("docs/infra/rollback/d1_contacto_0004_sealed_writes.sql")); for (const f of ["0004_sealed_writes", "0012_sealed_turns"]) globalThis.__sealed.sql.exec(read(`cloudflare/d1/contacto/migrations/${f}.sql`)); assert.equal(told("places"), "0"); assert.ok(said);
});
