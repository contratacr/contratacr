// Run: node --test tests/datos/*.test.mjs
// The door of the data in the site (docs/infra/puerta-de-datos.md): accountsFetch, who asks, what is remembered, going and coming back with the real migration 987 on an in-memory Postgres, and that nobody
// reaches these tables without going through it. Everybody is invented. Never a hosted database.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import test, { after, before, beforeEach } from "node:test";
import { uid } from "./_motor.mjs";
import { ANA, LUIS } from "./_llamadas.mjs";
import { apaga, app, asked, db, engine, L, m, pg, prende, read, reinicia, token } from "./_puerta.mjs";

before(prende); after(apaga); beforeEach(reinicia);

test("off, nothing is asked of the engine nor of D1; and what is not of an area never goes through it", async () => {
  delete process.env.DATA_DOOR_D1; assert.equal((await db().from(L).select("id").limit(1)).error, null); assert.deepEqual([asked, engine], [[`GET ${L}`], []]);
  assert.equal(await app.entregaAvisos(), 0); await app.olvidaEnDatos(ANA); assert.equal(await app.runDataNotices(null, { DATOS: {} }, {}), "off"); assert.deepEqual(engine, []);
  process.env.DATA_DOOR_D1 = "1"; await db().from("profiles").select("*").eq("id", `x`); assert.deepEqual(engine, []);
});
test("in Supabase it is asked once and remembered; without the engine nobody guesses", async () => {
  await m.estado("listas", "base"); const d = db(); for (let i = 0; i < 3; i++) assert.equal((await d.from(L).select("id").limit(1)).error, null); assert.deepEqual(engine, ["estado"]); assert.equal(asked.length, 3);
  app.olvidaRecuerdo(); globalThis[Symbol.for("__cloudflare-context__")] = { env: {} }; assert.equal((await d.from(L).select("id").limit(1)).status, 503); assert.equal(asked.length, 3);
  await m.estado("listas", "d1"); app.olvidaRecuerdo(); globalThis[Symbol.for("__cloudflare-context__")] = { env: { DATOS: { estado: async () => { throw new Error("x"); } } } }; assert.equal((await d.from(L).insert({ id: uid(9), owner_id: ANA, name: "x" })).status, 503); assert.equal(asked.length, 3);
});
test("who asks: the site, nobody, an open session, and each one that is refused", async () => {
  await m.estado("listas", "d1"); await m.estado("prueba", "d1"); const p = { p_actor: ANA };
  assert.equal((await db().rpc("dir_saved_lists_mine", p)).status, 200); assert.deepEqual(asked, []);
  for (const [key, bearer, status, message] of [["anon", null, 401, /permission denied/], ["anon", token(ANA), 403, /permission denied/], ["anon", token(LUIS), 403, /ACCOUNT_CLOSED/], ["anon", token(uid(5)), 403, /ACCOUNT_CLOSED/], ["anon", token(uid(3)), 403, /MFA_REQUIRED/], ["anon", token(uid(3), "aal2"), 403, /permission denied/], ["anon", token(uid(4)), 403, /MFA_REQUIRED/], ["anon", "inventado", 401, /No suitable key/], ["anon", token(uid(6)), 503, /not available/], ["otra", null, 401, /No suitable key/]]) {
    const r = await db(key, bearer).rpc("dir_saved_lists_mine", p); assert.equal(r.status, status, `${bearer}`); assert.match(r.error.message, message);
  }
  // The code of "reload" is the one that the routes know.
  assert.equal((await db().rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(80_000), action: "create", listId: uid(80_001), name: "x" } })).error, null);
  const r = await db().rpc("dir_saved_list_mutate", { p_actor: ANA, p_input: { actionId: uid(80_002), action: "rename", listId: uid(80_001), name: "y", revision: 7 } }); assert.deepEqual([r.status, r.error.code], [409, "40001"]);
});
test("there and back with the real 987: every row, the codes, the numbers, and no trigger runs", async () => {
  await m.datos.prepare("delete from datos_dir_saved_lists").run(); await m.datos.prepare("delete from datos_espejo").run(); await m.estado("listas", "yendo"); let ms = 0;
  const minute = async () => { ms += 20_000; await m.claro("minuto", [], { ms }); return (await m.filas("select estado,aviso from datos_areas where area='listas'"))[0]; }, one = async (q) => (await pg.query(q)).rows[0];
  let e; for (let i = 0; i < 9 && (e = await minute()).estado === "yendo"; i++); assert.deepEqual(e, { estado: "d1", aviso: null });
  for (const t of [L, "dir_saved_list_items", "dir_saved_list_changes"]) assert.equal((await m.filas(`select count(*) n from datos_${t}`))[0].n, Number((await one(`select count(*) n from ${t}`)).n), t); assert.equal((await m.filas("select count(*) n from datos_dir_place_actions"))[0].n, 1);
  const { data } = await db().from(L).select("id,share_token").eq("id", uid(70_002)).single(); assert.equal(data.share_token, (await one(`select share_token t from ${L} where id='${uid(70_002)}'`)).t); assert.ok(!JSON.stringify(await m.filas(`select * from datos_${L}`)).includes(data.share_token));
  await assert.rejects(pg.exec(`update ${L} set name='x' where id='${uid(70_001)}'`), /saved in another place/); await pg.exec("delete from rastro");
  const act = (n, o) => db().rpc("dir_saved_list_mutate", { p_actor: LUIS, p_input: { actionId: uid(81_000 + n), listId: uid(81_100), ...o } }); assert.equal((await act(1, { action: "create", name: "Nueva" })).error, null); const s = await act(2, { action: "share_on", revision: 1 }); assert.equal(s.error, null);
  await minute(); assert.deepEqual(await one(`select name,revision,share_token t,shared from ${L} where id='${uid(81_100)}'`), { name: "Nueva", revision: 2, t: s.data.shareToken, shared: true }); assert.equal(Number((await one("select count(*) n from rastro")).n), 0);
  // An account that goes away: here and in Supabase before the database deletes its own.
  await app.olvidaEnDatos(LUIS); assert.deepEqual(await one(`select name,status,share_token t from ${L} where id='${uid(81_100)}'`), { name: "-", status: "deleted", t: null });
  await m.estado("listas", "volviendo"); assert.equal((await act(3, { action: "rename", name: "z", revision: 3 })).status, 503); for (let i = 0; i < 9 && (e = await minute()).estado === "volviendo"; i++); assert.deepEqual(e, { estado: "base", aviso: null });
  await pg.exec(`update ${L} set name='x' where id='${uid(70_001)}'`); assert.deepEqual((await pg.query("select tgname,tgenabled::text e from pg_trigger where not tgisinternal and tgrelid in('dir_saved_lists'::regclass,'dir_place_actions'::regclass) order by 1")).rows, [{ tgname: "apagado", e: "D" }, { tgname: "rastrea", e: "O" }]);
  const { id } = await one(`insert into dir_saved_list_changes(list_id,actor_id,action_id,action) values('${uid(70_001)}','${ANA}',gen_random_uuid(),'rename') returning id`); assert.ok(id > 10); assert.equal((await m.filas(`select count(*) n from datos_${L}`))[0].n, 0);
  // What it had encrypted goes when nobody can be reading it any more.
  for (let i = 0; i < 4; i++) await minute();
  assert.equal((await m.contacto.prepare("select count(*) n from datos_sellados where tabla='dir_saved_lists'").all()).results[0].n, 0);
  await m.llama(null, [], { ms: 0 });
});
test("the mark written by hand: only the steps of a trip, and one that is on its way can be stopped", async () => {
  const guard = /create trigger datos_areas_orden[^\n]*end;/.exec(read("cloudflare/d1/datos/migrations/0077_data_door.sql"))[0], put = (e) => m.datos.prepare("update datos_areas set estado=?1,desde=0,paso=null where area='listas'").bind(e).run().then(() => "ok", () => "no"), from = async (e, to) => { await m.datos.prepare("drop trigger if exists datos_areas_orden").run(); await m.estado("listas", e); await m.datos.prepare(guard).run(); return put(to); };
  try { for (const [a, b, r] of [["base", "yendo", "ok"], ["d1", "volviendo", "ok"], ["volviendo", "base", "ok"], ["yendo", "d1", "ok"], ["base", "d1", "no"], ["base", "volviendo", "no"], ["yendo", "volviendo", "no"], ["d1", "base", "no"], ["d1", "yendo", "no"]]) assert.equal(await from(a, b), r, `${a} > ${b}`); } finally { await m.datos.prepare("drop trigger if exists datos_areas_orden").run(); }
  const now = async () => (await m.filas("select estado,paso from datos_areas where area='listas'"))[0], closed = async () => (await pg.query("select cerrada c from datos_tablas where tabla='dir_saved_lists'")).rows[0].c;
  await m.estado("listas", "yendo"); await m.claro("minuto", [], { ms: 1 }); assert.deepEqual([(await now()).estado, await closed()], ["yendo", true]);
  await m.datos.prepare("update datos_areas set paso='cancela' where area='listas'").run(); await m.claro("minuto", [], { ms: 2 }); assert.deepEqual([await now(), await closed()], [{ estado: "base", paso: null }, false]); assert.equal((await m.filas(`select count(*) n from datos_${L}`))[0].n, 0); await m.llama(null, [], { ms: 0 });
});
test("with the businesses in D1, a list or a search of all of them reads the mirror; what says which ones, and every write, goes to the engine", async () => {
  const q = (s) => new URLSearchParams(s), mirror = (path, method, search) => app.delEspejo(path, method, q(search));
  for (const [path, search] of [["dir_places", "select=slug&status=eq.published&vertical_id=eq.restaurant"], ["dir_places", "select=id&name_normalized=ilike.%25soda%25"], ["dir_places", "select=id&or=(name_normalized.like.*a*)"], ["dir_places", "select=id&slug=not.is.null"], ["dir_place_media", "select=id&status=eq.pending&origin=neq.seed"]]) for (const method of ["GET", "HEAD"]) assert.equal(mirror(path, method, search), true, search);
  for (const [path, method, search] of [["dir_places", "GET", "slug=eq.soda"], ["dir_places", "GET", "id=in.(a,b)&status=eq.draft"], ["dir_place_media", "GET", "place_id=eq.a"], ["dir_place_media", "GET", "uploader_id=eq.a"], ["dir_place_media", "PATCH", "status=eq.x"], ["dir_place_media", "POST", ""], ["dir_place_managers", "GET", ""], ["rpc/dir_place_mutate", "POST", ""], ["constructor", "GET", ""], ["dir_place_media", "GET", "select=id&kind=eq.logo&status=eq.active&attribution->>sha256=eq.a"], ["dir_place_media", "GET", "select=id&attribution->>importer=eq.collected"]]) assert.equal(mirror(path, method, search), false, `${method} ${path} ${search}`);
  await m.estado("negocios", "d1"); await db().from("dir_places").select("id").eq("status", "published"); assert.deepEqual(engine, []); assert.ok(asked.includes("GET dir_places"));
  await db().from("dir_places").select("id").eq("slug", "nada"); assert.ok(engine.includes("pide"));
  await m.estado("negocios", "base");
});
test("the notices of the engine are given by avisar, and taken away only then", async () => {
  await m.estado("prueba", "d1"); const areas = app.AREAS; areas.prueba = { tablas: ["zz_padre"], funciones: { zz_toma: "escribe" } };
  try { await db().from("zz_padre").insert({ id: uid(82_000), owner_id: ANA }); assert.equal((await db().rpc("zz_toma", { p_id: uid(82_000), p_n: 1, p_quien: "a" })).error, null); } finally { delete areas.prueba; }
  assert.deepEqual(globalThis.__avisos.map((a) => [a.user_id, a.llave]), [[ANA, "prueba:a"]]); assert.equal(await app.entregaAvisos(), 0);
});

// ── What must go on being true ──
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? files(`${d}/${f.name}`) : /\.(tsx?|js)$/.test(f.name) ? [`${d}/${f.name}`] : []));
test("the list of the site, the engine, the tables of D1 and the ones of Supabase say the same", async () => {
  const real = app.REGISTRO.filter((a) => a.nombre !== "prueba"); assert.deepEqual(Object.keys(app.AREAS).sort(), real.map((a) => a.nombre).sort());
  const { rows } = await pg.query("select tabla,area,compartida from datos_tablas where area<>'prueba'");
  for (const a of real) {
    const mine = app.AREAS[a.nombre]; assert.deepEqual([...mine.tablas].sort(), a.tablas.filter((t) => !t.parte || app.SOLO_ESCRITURA.includes(t.nombre)).map((t) => t.nombre).sort(), a.nombre); assert.deepEqual(mine.funciones, Object.fromEntries(Object.entries(a.funciones).map(([n, f]) => [n, "escribe" in f ? "escribe" : "lee"])));
    assert.deepEqual(rows.filter((r) => r.area === a.nombre).map((r) => [r.tabla, r.compartida]).sort(), a.tablas.map((t) => [t.alla ?? t.nombre, !!t.parte]).sort());
    for (const t of a.tablas) {
      const cols = (await m.datos.prepare(`select name,"notnull" n,pk from pragma_table_info('${t.en}')`).all()).results; assert.deepEqual(cols.map((c) => c.name).sort(), Object.keys(t.columnas).flatMap((c) => (t.huellas?.includes(c) ? [c, `${c}_h`] : [c])).sort(), t.en);
      assert.deepEqual(cols.filter((c) => c.pk).sort((x, y) => x.pk - y.pk).map((c) => c.name), [...t.clave]); for (const c of cols) if (t.columnas[c.name] && !c.pk) assert.equal(!c.n, t.columnas[c.name].nula, `${t.en}.${c.name}`);
    }
    assert.ok(a.olvida || !a.tablas.some((t) => Object.keys(t.columnas).some((c) => /owner|user|client|actor|profile/.test(c))), `${a.nombre}: what happens when an account is deleted?`);
  }
  assert.equal(app.PUBLICO, app.PUBLIC);
});
test("nobody asks for these tables without the door: neither the browser, nor a request made by hand", () => {
  const names = Object.values(app.AREAS).flatMap((a) => [...a.tablas, ...Object.keys(a.funciones)]), src = files("src").filter((f) => !f.startsWith("src/lib/datos/")), left = {};
  for (const f of [...src, ...readdirSync(".").filter((f) => /^cloudflare-worker.*\.js$/.test(f))]) {
    const code = read(f);
    // Files that write the address of the API by themselves, or a helper that does: none may name something of an area.
    if (/\/rest\/v1\/|supabaseRpc\(/.test(code)) { left[f] = true; for (const n of names) assert.ok(!new RegExp(`["'\`/]${n}\\b`).test(code), `${f} asks for ${n} without the door`); }
    // The client of the browser is only for the session and realtime.
    if (/@\/lib\/supabase\/client/.test(code)) assert.ok(!/\bsupabase(?:\(\))?\s*\.(?:from|rpc)\(|createClient\(\)\s*\.(?:from|rpc)\(/.test(code), `${f}: the browser asks for rows by itself`);
  }
  // One more is decided, not found out later (docs/infra/puerta-de-datos.md, section 7).
  assert.deepEqual(Object.keys(left).sort(), ["src/app/api/datos/rest/v1/[...ruta]/route.ts", "src/lib/contact/copy.ts", "src/lib/counters/sync.ts", "src/lib/cron/ask.ts", "src/lib/cuentas/espejo.ts", "src/lib/cuentas/minuto.ts", "src/lib/data-d1/sync.ts", "src/lib/directory/d1/sync.ts", "src/lib/outage-watch.ts", "src/lib/pro/admin-gate.ts", "src/lib/pro/integrations/registry.ts", "src/lib/pro/request-gate.ts", "src/lib/pro/workspace-gate.ts", "src/lib/professionals/d1/sync.ts", "src/lib/realtime/avisar-escritura.ts", "src/middleware.ts"].filter((f) => existsSync(f)));
});
test("the engine is not in the site: only its door", () => {
  for (const f of ["puerta", "quien", "minuto", "areas"]) for (const [, from] of read(`src/lib/datos/${f}.ts`).matchAll(/^import (?!type).*from '(\.\/[\w-]+)'/gm)) assert.ok(["./areas", "./quien"].includes(from), `${f} loads ${from}`);
  for (const f of files("src").filter((x) => !x.startsWith("src/lib/datos/"))) for (const [, what] of read(f).matchAll(/["'](?:@\/lib|\.\.)\/datos\/([\w-]+)["']/g)) assert.equal(what, "puerta", f);
});
test("the deploy: off nothing changes; on, the engine and the variable go together, or it stops", async () => {
  const { spawnSync } = await import("node:child_process"), { mkdtempSync, writeFileSync } = await import("node:fs"), { tmpdir } = await import("node:os"), dir = mkdtempSync(`${tmpdir()}/puerta-`);
  const pone = (env, name = "wrangler.jsonc", text = '{"vars": {"X": "1"}}') => { writeFileSync(`${dir}/${name}`, text); const r = spawnSync("node", ["scripts/cloudflare/data-door-binding.mjs", `${dir}/${name}`], { env: { PATH: process.env.PATH, ...env } }); return r.status ? "stops" : read(`${dir}/${name}`); };
  const on = { D1_SWITCHES: "A=1 DATA_DOOR_D1=1", DATOS_WORKER: "contratacr-datos-motor-preview" }; for (const e of [{}, { D1_SWITCHES: "DATA_DOOR_D1=0" }, { D1_SWITCHES: "X_DATA_DOOR_D1=1" }]) assert.equal(pone(e), '{"vars": {"X": "1"}}');
  for (const n of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) assert.deepEqual(JSON.parse(pone(on, n)), { services: [{ binding: "DATOS", service: on.DATOS_WORKER }], vars: { DATA_DOOR_D1: "1", X: "1" } });
  for (const [e, ...o] of [[{ ...on, DATOS_WORKER: "" }], [{ ...on, EFFECTIVE_TARGET_ENVIRONMENT: "production" }], [on, "wrangler.push.jsonc"], [on, "wrangler.jsonc", '{"services":[{"binding":"DATOS"}],"vars":{}}'], [on, "wrangler.jsonc", "{}"]]) assert.equal(pone(e, ...o), "stops");
  const yml = read(".github/workflows/cloudflare-compatibility.yml"); for (const f of ["", ".pro", ".aux"]) assert.ok(yml.indexOf(`data-door-binding.mjs wrangler${f}.jsonc`) > 0, f);
});

// The engine does not have the lists of places nor the catalogue: a read of an area that embeds one of them works while the area is in Supabase and answers 501 the day it moves (it happened with the
// requests received by a professional). Their names come from the lists of the site.
test("no file that reads a publication asks for a place or a category embedded in it", () => {
  const T = /\.from\(\s*["'](projects|proposals|job_posts|job_applications|professional_offers|cv_documents|whatsapp_contact_followups)["']\s*\)/, LISTA = /(["'`,:]\s*)(provincias|cantones|categories)(![a-z_]+)?\(/;
  const malos = readdirSync("src", { recursive: true }).filter((f) => /\.tsx?$/.test(f) && !f.startsWith("lib/datos")).filter((f) => { const s = readFileSync(`src/${f}`, "utf8").replace(/^\s*(\/\/|\*|\/\*).*$/gm, ""); return T.test(s) && LISTA.test(s); });
  // professionals.ts embeds them only in the profiles, which are in Supabase.
  assert.deepEqual(malos, ["lib/queries/professionals.ts"]);
});
