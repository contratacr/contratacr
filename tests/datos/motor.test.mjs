// Run: node --test tests/datos/*.test.mjs
// The data engine (docs/infra/puerta-de-datos.md) as Cloudflare runs it: the real Worker and its two D1 in workerd, and supabase-js asking. It has to give what a real PostgREST answered to the same calls
// (grabado/, written by scripts/datos/comparador.mjs). Everybody is invented. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after, before } from "node:test";
import { cliente, de, fijo, modulo, motor, NADIE, SITIO, uid } from "./_motor.mjs";
import { ANA, corre, deArea, EVA, grabado, LUIS, NOMBRES_DE_AREAS } from "./_llamadas.mjs";
import { cortes, cupos, atributos, listas, preguntas, RESENAS, resenas } from "./_riesgo.mjs";
import { siembra } from "./_siembra.mjs";

const AREAS = ["motor", ...NOMBRES_DE_AREAS], postgres = (area) => JSON.parse(readFileSync(grabado(area), "utf8"));
const todos = (m) => ({ sitio: cliente(m, SITIO), anon: cliente(m, NADIE), ana: cliente(m, de(ANA)), luis: cliente(m, de(LUIS)), eva: cliente(m, de(EVA, { sinFactor: true })) });
const abre = async (o) => { const m = await motor(o); await siembra(m); return m; };
let m, sitio; before(async () => { m = await abre(); sitio = cliente(m, SITIO); }); after(() => m.stop());

for (const area of AREAS) // Each area on a base of its own, as comparador.mjs records it (--graba of one area): what an earlier area wrote is not in it.
test(`${area}: the same answers as Postgres, one by one, and the same rows at the end`, async () => {
  // The engine alone stays on the shared one: the tests below read what it wrote.
  const own = area === "motor" ? m : await abre(); let all; try { all = await corre(todos(own), area); } finally { if (own !== m) await own.stop(); }
  const mine = fijo(all), theirs = postgres(area); assert.equal(mine.length, theirs.length, `other calls: node scripts/datos/comparador.mjs ${area} --graba`); assert.ok(mine.length > (area === "motor" ? 120 : 5));
  for (const [i, [name, answer]] of theirs.entries()) { assert.equal(mine[i][0], name, `other calls: node scripts/datos/comparador.mjs ${area} --graba`); assert.deepEqual(mine[i][1], answer, name); }
});

const MOTOR = [["lectura.ts", "JSON.stringify(typeof k==='string'?JSON.parse(k):k)", "k as string"], ["motor.ts", "if(!f.pueden.includes(quien.rol))", "if(false)"], ["motor.ts", "if(q.sinFactor)", "if(false)"], ["escritura.ts", "!await cabe(c,t,nueva,f)||", ""], ["filtros.ts", "cols.every(c=>mine.includes(c))", "true"], ["filtros.ts", "puede(t,c.quien,'select',f.columna);const v=f.v", "const v=f.v"], ["lectura.ts", "puede(t,c.quien,'select',o.columna);if(t.selladas", "if(t.selladas"], ["filtros.ts", ".join(' or ')||'0'", ".join(' and ')||'0'"], ["_prueba.ts", "$es:['professional_id','en',s.retiradas]", "$es:['professional_id','en',[]]"], ["_prueba.ts", "$es:['professional_id','en',s.mias]", "$es:['professional_id','llena']"], ["decidir.ts", "this.directo&&", "false&&"], ["filtros.ts", "return `exists(select 1 from ${child.en}", "return `1 or exists(select 1 from ${child.en}"], ["lectura.ts", "x.en[0]===f.k||", ""], ["fuera.ts", "[...await lee(e,q(),'nadie'),", "[...await lee(e,q()),"], ["fuera.ts", "...t.suya&&quien.persona", "...false&&quien.persona"], ["motor.ts", "(lista.includes(v)===(f.op!=='neq'))", "true"], ["valores.ts", "ignorePunctuation:true", "ignorePunctuation:false"]];
for (const area of AREAS) test(`${area}: a mistake on purpose is noticed`, async () => {
  const changes = area === "motor" ? MOTOR : (await deArea(area)).CAMBIOS, unseen = []; assert.ok(changes?.length >= 3, "each permission and each cap needs its mistake");
  for (const c of changes) { const other = await abre({ cambios: [c] }); try { if (JSON.stringify(fijo(await corre(todos(other), area))) === JSON.stringify(postgres(area))) unseen.push(c.join(" | ")); } finally { await other.stop(); } }
  assert.deepEqual(unseen, []);
});

test("two people at once: 200 rounds over a quota, and nobody goes over it", { timeout: 300_000 }, async () => {
  const d = cliente(m, SITIO, { suelto: true }); assert.equal((await cupos(d, 200)).length, 200);
  for (const x of await listas(d, 5)) assert.deepEqual(x, [3, 50, ["PT409", "sí"], [2, 2]]);
  for (const x of await preguntas(d, 5, () => m.datos.prepare("update datos_dir_questions set created_at='2020-01-01T00:00:00+00:00'").run())) assert.deepEqual(x, [2, ["published", "published"], 3, 2, 2]);
  for (const x of await atributos(d, 3)) assert.deepEqual(x, [["54000", "54000", "sí"], ["sí", "sí", "sí", "sí"], 3]);
  for (const x of await resenas(d, 3)) assert.deepEqual(x, RESENAS);
  // Without the check of what was read, it does happen: the rounds are a real race.
  const other = await abre({ cambios: [["decidir.ts", "for(const l of this.leidas)", "for(const l of [] as Leida[])"]] }); try { await assert.rejects(cupos(cliente(other, SITIO, { suelto: true }), 60)); } finally { await other.stop(); }
});

test("cut anywhere between the two bases: all or nothing, and nothing encrypted is left behind", async () => {
  const r = await cortes(m, sitio); assert.ok(r.cortes >= 20 && r.nada >= 6 && r.todo >= 3, JSON.stringify(r));
  const other = await abre({ cambios: [["sellos.ts", "delete from datos_sellados where vigente=0 and ref in(", "delete from datos_sellados where vigente=9 and ref in("]] }); try { await assert.rejects(cortes(other, cliente(other, SITIO))); } finally { await other.stop(); }
});

test("what the engine does not know is an error that is seen, never an empty answer", async () => {
  const z = () => sitio.from("zz_padre"), ficha = () => sitio.from("zz_ficha");
  for (const [what, q] of Object.entries({ "text compared by size": z().select().gt("nombre", "a"), "a spread": z().select("...zz_hija(id)"), "a cast": z().select("cuota::text"), "full text": z().select().textSearch("nombre", "x"), "contained by": z().select().containedBy("etiquetas", ["a"]), csv: z().select().csv(), "an order by a text inside": z().select("id,zz_hija(id)").order("texto", { referencedTable: "zz_hija" }), "somebody's phone from another area": ficha().select("professionals(slug,whatsapp)"), "their e-mail, one level down": ficha().select("professionals(profiles(email))"), "all of a person": ficha().select("profiles(*)"), "narrowed by what is in another place": ficha().select("id,professionals!inner(slug)").eq("professionals.slug", "x"), "an answer narrowed that has no rows": sitio.rpc("dir_saved_lists_mine", { p_actor: ANA }).limit(1), "a look at something encrypted": z().select().like("correo", "a%"),
    "an equality that would need a mark": z().select().eq("correo", "a@b.c"), "a pattern with several pieces": z().select().like("nombre", "%a%b%"), "another schema": sitio.schema("auth").from("zz_padre").select(), "a table of nobody": sitio.from("profiles").select(), "a copy by its name": sitio.from("dir_verticals").select(), "a function of nobody": sitio.rpc("nada"), "the receipts by their name": sitio.from("dir_place_actions").select("id") })) {
    const { data, error, status } = await q; assert.equal(data, null, what); assert.ok(status === 501 || (status === 400 && error.code === "42703"), `${what}: ${status} ${error?.code}`);
  }
  assert.match((await sitio.from("profiles").select()).error.message, /does not answer this yet: profiles/);
});

test("people who are still in Supabase: one question for each embed, only when it is asked, and without it nothing is guessed", async () => {
  const f = m.fuente, ask = (d, s) => d.from("zz_ficha").select(s).order("id"); f.pedidas.length = 0;
  assert.equal((await ask(sitio, "id")).data.length, 5); assert.deepEqual(f.pedidas, []); assert.equal((await ask(sitio, "id,professionals(slug,profiles(is_disabled))")).data.length, 5); assert.deepEqual(f.pedidas, ["GET professionals"]);
  assert.equal((await ask(cliente(m, NADIE), "professionals!inner(slug)")).status, 501);
  f.state.corta = true; try { const r = await ask(sitio, "id,professionals(slug)"); assert.deepEqual([r.status, r.data], [503, null]); assert.equal((await ask(sitio, "id")).status, 200); } finally { f.state.corta = false; }
  // Closed a moment ago: it is seen in the next answer, not in ten minutes.
  const luis = f.filas.profiles.find((p) => p.id === LUIS), seen = async () => (await ask(sitio, "professionals(profiles(is_disabled))")).data[0].professionals.profiles.is_disabled; assert.equal(await seen(), false); luis.is_disabled = true; try { assert.equal(await seen(), true); } finally { luis.is_disabled = false; }
});

test("what cannot be answered is refused before saving: nothing changes", async () => {
  const id = uid(64_000), f = m.fuente, there = async () => (await m.filas("select monto from datos_zz_padre where id=?1", id)).map((r) => r.monto), ana = cliente(m, de(ANA)); await sitio.from("zz_padre").insert({ id, owner_id: ANA, monto: 1 });
  for (const d of [sitio, ana]) {
    assert.equal((await d.from("zz_padre").delete().eq("id", id).select("id,zz_hija(id)")).status, 501); assert.equal((await d.from("zz_padre").update({ monto: 2 }).eq("id", id).select("id,zz_hija(id)").order("texto", { referencedTable: "zz_hija" })).status, 501); assert.equal((await d.from("zz_padre").update({ monto: 2 }).eq("id", id).select("id,monto::text")).status, 501); assert.deepEqual(await there(), [1]);
  }
  // Neither when Supabase, that has to say who a person is, does not answer.
  const cuantas = async () => (await m.filas("select count(*) n from datos_zz_ficha where id in(90,14) and employer_id is null"))[0].n, before = await cuantas(); f.state.corta = true;
  try { assert.equal((await sitio.from("zz_ficha").insert({ id: 90, professional_id: f.filas.professionals[0].id }).select("id,professionals(slug)")).status, 503); assert.equal((await sitio.from("zz_ficha").update({ employer_id: f.filas.employer_profiles[0].id }).eq("id", 14).select("id,professionals(slug)")).status, 503); assert.equal((await ana.from("zz_ficha").select("id")).status, 503); } finally { f.state.corta = false; }
  assert.equal(await cuantas(), before);
});

test("refusals: another account, nobody, a closed account, without the second factor", async () => {
  const lista = uid(61_000), p = (o) => ({ p_actor: ANA, p_input: { actionId: uid(61_001), action: "create", listId: lista, name: "x", ...o } });
  for (const [who, code, status, message] of [[NADIE, "42501", 401, /permission denied/], [de(ANA), "42501", 403, /permission denied/], [de(ANA, { cerrada: true }), "42501", 403, /ACCOUNT_CLOSED/], [de(ANA, { sinFactor: true }), "42501", 403, /MFA_REQUIRED/], [de(null), "42501", 403, /ACCOUNT_CLOSED/]]) {
    const d = cliente(m, who);
    for (const r of [await d.rpc("dir_saved_list_mutate", p()), await d.rpc("dir_saved_lists_mine", { p_actor: ANA })]) { assert.equal(r.status, status); assert.equal(r.error.code, code); assert.match(r.error.message, message); }
    const read = await d.from("dir_saved_lists").select("*"); assert.equal((read.data ?? []).length, 0);
    assert.equal((await d.from("dir_saved_lists").insert({ id: lista, owner_id: ANA, name: "x" })).status, status);
  }
  assert.equal((await m.filas("select count(*) n from datos_dir_saved_lists where id=?1", lista))[0].n, 0);
  assert.equal((await sitio.rpc("dir_saved_list_mutate", p())).error, null); const other = await sitio.rpc("dir_saved_list_mutate", { p_actor: LUIS, p_input: { actionId: uid(61_002), action: "rename", listId: lista, name: "robada", revision: 1 } }); assert.equal(other.error.code, "P0002");
  // Postgres lets it pass without comparing (null <> 1 is not true); here it is refused. The route always sends it.
  assert.equal((await sitio.rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(61_003), action: "rename", listId: lista, name: "y" } })).error.code, "22023");
});

test("the codes and the contact details are not in the data base, nor in the receipts", async () => {
  const lista = uid(62_000), act = (n, action, o) => sitio.rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(62_000 + n), action, listId: lista, ...o } });
  await act(1, "create", { name: "x" }); const { data } = await act(2, "share_on", { revision: 1 }); assert.match(data.shareToken, /^[0-9a-f]{32}$/);
  await sitio.from("zz_padre").insert({ id: uid(62_100), owner_id: ANA, correo: "secreto@correo.test" }); await sitio.rpc("zz_toma", { p_id: uid(62_100), p_n: 1, p_quien: "sellado" });
  for (const { name } of await m.filas("select name from sqlite_master where type='table' and name like 'datos_%'")) { const all = JSON.stringify(await m.filas(`select * from ${name}`)); for (const x of [data.shareToken, "secreto@correo.test", "Cupo tomado"]) assert.ok(!all.includes(x), `${x} is in ${name}`); }
  assert.equal((await sitio.rpc("dir_saved_list_public", { p_token: data.shareToken })).data.name, "x"); assert.equal((await act(3, "share_off", { revision: 2 })).error, null); assert.equal((await sitio.rpc("dir_saved_list_public", { p_token: data.shareToken })).data, null);
});

test("notices: saved with the change, once, and taken away when they were given", async () => {
  const id = uid(63_000); await sitio.from("zz_padre").insert({ id, owner_id: ANA }); for (let left; (left = await m.claro("avisos")).length;) await m.claro("avisados", [left.map((a) => a.id)]);
  await sitio.rpc("zz_toma", { p_id: id, p_n: 1, p_quien: "a" }); assert.equal((await sitio.rpc("zz_toma", { p_id: id, p_n: 99, p_quien: "b" })).error.hint, "zz_full");
  const all = await m.claro("avisos"); assert.deepEqual(all.map(({ id, ...a }) => [typeof id, a]), [["string", { user_id: ANA, type: "prueba", title: "Cupo tomado", message: "Quedan 4", llave: "prueba:a" }]]);
  const { idDeAviso } = await modulo("export {idDeAviso} from './src/lib/notifications/avisar'", { "@/lib/push/notify": "" }); assert.equal(all[0].id, await idDeAviso(`prueba:a:${ANA}`));
  await m.claro("avisados", [[all[0].id]]); assert.deepEqual(await m.claro("avisos"), []);
});

test("an old copy of the places stops what needs it, and nothing is guessed", async () => {
  // The copy of the places is what the others read while the businesses are in Supabase.
  await m.estado("negocios", "base");
  await m.datos.prepare("update copy_state set v='1' where area='resenas' and k='fresh_at'").run();
  assert.equal((await sitio.rpc("dir_saved_lists_mine", { p_actor: ANA })).status, 503); assert.equal((await sitio.from("dir_saved_lists").select("id").limit(1)).status, 200); assert.equal((await sitio.from("dir_saved_list_items").select("dir_places(slug)")).status, 503); await m.fresca();
  assert.equal((await sitio.rpc("dir_saved_lists_mine", { p_actor: ANA })).status, 200);
  await m.estado("negocios", "d1");
});

test("where an area is: in Supabase the engine says so, and on the way nobody writes", async () => {
  const lee = () => sitio.from("zz_padre").select("id").limit(1), mete = () => sitio.from("zz_padre").insert({ id: crypto.randomUUID(), owner_id: ANA });
  for (const [e, a, b] of [["base", 421, 421], ["yendo", 421, 503], ["volviendo", 200, 503], ["d1", 200, 201]]) { await m.estado("prueba", e); assert.deepEqual([(await lee()).status, (await mete()).status], [a, b], e); }
  // In Supabase not even what the engine does not understand is refused.
  await m.estado("prueba", "base"); assert.equal((await sitio.from("zz_padre").select("...zz_hija(id)")).status, 421); await m.estado("prueba", "d1");
});

test("how many operations each request costs", async () => {
  await m.llama(null, [], { corte: { en: -1 } }); const n = async (...a) => { const r = await m.llama("pide", [{ metodo: a[0], ruta: a[1], consulta: a[2], cabeceras: {}, cuerpo: a[3] && JSON.stringify(a[3]) }, SITIO], { corte: { en: -1 } }); assert.ok(r.v.estado < 300, JSON.stringify(r)); return r.ops; };
  assert.equal(await n("GET", "zz_hija", "?select=id&limit=5"), 1); assert.equal(await n("GET", "zz_hija", "?select=id,zz_padre(nombre)&limit=5"), 1);
  assert.equal(await n("POST", "rpc/dir_saved_lists_mine", "", { p_actor: LUIS }), 2);
  const id = uid(64_000); assert.ok(await n("POST", "rpc/dir_saved_list_mutate", "", { p_actor: LUIS, p_input: { actionId: uid(64_001), action: "create", listId: id, name: "x" } }) <= 11);
  await m.llama(null, [], { corte: null });
});
