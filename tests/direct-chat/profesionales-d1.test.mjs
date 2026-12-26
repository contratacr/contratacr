// The copy of the public professional profiles in Cloudflare D1 (docs/infra/profesionales-d1.md), on SQLite with the real
// tables: what is kept, how a search is answered, and when the copy steps aside. Against the real database: scripts/professionals/d1.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { build } from "esbuild";

const bundle = async (contents, plugins = []) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);
};
const code = await bundle("export * from './src/lib/professionals/d1/sync';export * from './src/lib/professionals/d1/read';export {redactContactEnListado} from './src/lib/contact/redact';");

/** The part of D1 that the copy uses. */
function d1() {
  const sql = new DatabaseSync(":memory:");
  sql.exec(readFileSync("cloudflare/d1/directorio/migrations/0003_professionals.sql", "utf8"));
  const prepare = (text, values = []) => ({
    bind: (...v) => prepare(text, v),
    all: async () => ({ results: sql.prepare(text).all(...values) }),
    run: async () => ({ meta: { changes: Number(sql.prepare(text).run(...values).changes) } }),
    now() { return /^\s*select/i.test(text) ? { results: sql.prepare(text).all(...values) } : { results: [], meta: { changes: Number(sql.prepare(text).run(...values).changes) } }; },
  });
  return { prepare: (t) => prepare(t), batch: async (list) => { sql.exec("begin"); try { const r = list.map((s) => s.now()); sql.exec("commit"); return r; } catch (e) { sql.exec("rollback"); throw e; } } };
}
const profile = (n, p = {}, x = {}, k = {}) => ({
  h: `h${n}`,
  p: { id: `id-${n}`, slug: `persona-${n}`, bio: `Texto ${n}`, business_name: null, category_id: "pintura", professions: ["pintura"], services: [{ category: "pintura", name: "Pintura", active: true, priceAmount: 100 }], rating_avg: n, review_count: 1, is_verified: false, verification_status: "pending", videoconsulta: false, coverage_country: false, full_name: `Persona ${n}`, avatar_url: null, province: "San José", canton: null, ...p },
  x: { hasWhatsapp: true, hasCallPhone: false, phone: null, cvFile: false, followers: 2, moved: false, reviews: [], offers: [], jobs: [], ...x },
  k: { created: n, provincia_id: "sj", canton_id: null, search_provincias: ["sj"], search_cantones: [], names: [], ...k },
});
const NOW = 1_800_000_000_000, options = { source: "db.test", maxAgeMs: 600_000, now: NOW };
async function filled(rows) {
  const db = d1();
  await code.applyProfiles(db, { at: 10, rows, gone: [] }, 1);
  await db.batch([["source", "db.test"], ["complete", "1"], ["fresh_at", String(NOW)]].map(([k, v]) => db.prepare("insert into pro_state(k,v) values(?1,?2) on conflict(k) do update set v=excluded.v").bind(k, v)));
  return db;
}
const names = (rows) => rows.map((r) => r.slug);
const best = (q) => q.from("professionals").select("*").eq("is_banned", false).eq("oculto_del_buscador", false).neq("verification_status", "rejected");

test("the filters and the order of the search", async () => {
  const db = await filled([profile(1), profile(2, { business_name: "Taller ÑOÑO", category_id: "taller", professions: [], services: [] }), profile(3, { professions: ["taller", "otro"], coverage_country: true, rating_avg: null }, {}, { search_provincias: [], provincia_id: "li" })]);
  const run = (f) => f(best(new code.CopySearch())).order("rating_avg", { ascending: false }).limit(500).run(db, options).then(names);
  assert.deepEqual(await run((q) => q), ["persona-3", "persona-2", "persona-1"], "nulls first when descending, as Postgres");
  assert.deepEqual(await run((q) => q.or('category_id.eq.taller,professions.cs.{taller},services.cs.[{"category":"taller"}]')), ["persona-3", "persona-2"]);
  assert.deepEqual(await run((q) => q.or('services.cs.[{"category":"pintura"}]').or("search_provincias.cs.{sj},provincia_id.eq.sj")), ["persona-1"]);
  assert.deepEqual(await run((q) => q.or("provincia_id.eq.al,coverage_country.eq.true")), ["persona-3"]);
  assert.deepEqual(await run((q) => q.or("bio.ilike.%taller ñoño%,business_name.ilike.%taller ñoño%")), ["persona-2"]);
  assert.deepEqual(await run((q) => q.eq("verification_status", "verified")), []);
});
test("a filter that the copy does not know is left to the database", async () => {
  for (const f of [(q) => q.eq("is_banned", true), (q) => q.or("contact_email.eq.a"), (q) => q.or("bio.ilike.%a_b%"), (q) => q.order("bio"), (q) => q.from("profiles"), (q) => q.overlaps("bio", ["a"])])
    assert.throws(() => f(best(new code.CopySearch())), code.NotInCopy);
});
test("a page by its address, by an old one and by the short one", async () => {
  const db = await filled([profile(1, {}, { phone: "22223333" }, { names: ["antes", "persona"] })]);
  for (const slug of ["persona-1", "antes", "persona"]) assert.equal((await code.profileRow(db, slug, options)).rest.phone, "22223333");
  assert.equal(await code.profileRow(db, "nadie", options), null);
});
test("never with an old, incomplete, foreign or half refreshed copy", async () => {
  const db = await filled([profile(1)]);
  assert.equal(await code.profileRow(db, "persona-1", { ...options, now: NOW + 600_001 }), null);
  assert.equal(await code.profileRow(db, "persona-1", { ...options, source: "other" }), null);
  for (const [k, v, good] of [["hold", "5", "0"], ["complete", "0", "1"], ["schema", "0", "1"]]) {
    const set = (x) => db.prepare("update pro_state set v=?1 where k=?2").bind(x, k).run();
    await set(v); assert.equal(await code.profileRow(db, "persona-1", options), null, k); await set(good);
  }
  assert.ok(await code.profileRow(db, "persona-1", options));
});
test("who left does not come back with an older answer, and comes back with a newer one", async () => {
  const db = await filled([profile(1)]);
  assert.equal(await code.applyProfiles(db, { at: 20, rows: [], gone: ["id-1"] }, 1), 1);
  await code.applyProfiles(db, { at: 15, rows: [profile(1)], gone: [] }, 1);
  assert.equal(await code.profileRow(db, "persona-1", options), null);
  await code.applyProfiles(db, { at: 30, rows: [profile(1)], gone: [] }, 1);
  assert.ok(await code.profileRow(db, "persona-1", options));
});
test("services that are off leave only their category, and the card has no numbers", () => {
  const { row } = code.encodeProfile(profile(1, { services: [{ category: "a", active: false, description: "reservado" }], coverage_areas: [{ level: "canton", cantonName: "Uno", nota: "reservado" }], certifications: [{ name: "x" }] }));
  assert.ok(!`${row.s}${row.d}`.includes("reservado"));
  const card = JSON.parse(row.s);
  assert.deepEqual([card.services, card.certifications, card.whatsapp], [[{ category: "a", active: false }], [0], ""]);
  const shown = code.redactContactEnListado({ whatsapp: "", allowPhoneCall: true, hasWhatsapp: true, hasCallPhone: true });
  assert.deepEqual([shown.hasWhatsapp, shown.hasCallPhone, shown.whatsapp], [true, true, ""]);
});
/** src/lib/professionals/d1/index.ts with its D1 and its database replaced. */
const loadApp = () => {
  const stubs = { "server-only": "", "@/lib/directory/d1": "export const directoryDatabase=async()=>globalThis.__copyDb;", "@/lib/supabase/admin": "export const createAdminClient=()=>({rpc:(n,a)=>globalThis.__rpc(n,a)});" };
  return bundle("export * from './src/lib/professionals/d1';", [{ name: "stubs", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(stubs, a.path) ? { path: a.path, namespace: "stub" } : undefined));
    b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path] }));
  } }]);
};
test("a profile that shows only the business name keeps no other name", async () => {
  const { publicPersonName } = await bundle("export * from './src/lib/professionals/public-name';");
  const only = { full_name: "Ana Mora Solís", business_name: " Taller Central ", public_business_name_only: true };
  const kept = (p) => JSON.parse(code.encodeProfile(profile(9, p)).row.s).profiles.full_name;
  assert.equal(kept(only), "Taller Central");
  assert.ok(!JSON.stringify(code.encodeProfile(profile(9, only))).includes("Ana Mora"));
  assert.equal(kept({ ...only, public_business_name_only: false }), "Ana Mora Solís");
  assert.equal(kept({ ...only, business_name: "  " }), "Ana Mora Solís", "the choice needs a business name");
  // The same rule for a row of the database and for a row of the copy.
  assert.equal(publicPersonName({ business_name: "Taller Central", public_business_name_only: true, profiles: { full_name: "Ana Mora Solís" } }), "Taller Central");
  assert.equal(publicPersonName({ business_name: "Taller Central", public_business_name_only: true, profiles: [{ full_name: "Ana Mora Solís" }] }), "Taller Central");
  assert.equal(publicPersonName({ business_name: "Taller Central", profiles: { full_name: "Ana Mora Solís" } }), "Ana Mora Solís");
  assert.equal(publicPersonName({ business_name: null, public_business_name_only: true, profiles: { full_name: "Ana Mora Solís" } }), "Ana Mora Solís");
  assert.equal(publicPersonName(null), undefined);
});
test("a decision of the panel takes the profile out in the same action; if that fails, the copy is not used", async () => {
  const db = globalThis.__copyDb = await filled([profile(1), profile(2)]), app = await loadApp(), state = (k) => db.prepare("select v from pro_state where k=?1").bind(k).all().then((r) => r.results[0].v);
  Object.assign(process.env, { PROFESSIONALS_D1_SYNC: "1", PROFESSIONALS_D1_READ: "1", NEXT_PUBLIC_SUPABASE_URL: "https://db.test" });
  await db.prepare("update pro_state set v=?1 where k='fresh_at'").bind(String(Date.now())).run();
  assert.ok(await app.profileCopy("persona-1"));
  globalThis.__rpc = async (name, args) => { assert.equal(name, "prof_sync_changes"); assert.deepEqual(args.p_done, []); return { data: { at: 99, ids: [1], rows: [], gone: ["id-1"], gap: false, more: false }, error: null }; };
  await app.refreshProfessionalsCopy();
  assert.equal(await app.profileCopy("persona-1"), null); assert.ok(await app.profileCopy("persona-2")); assert.equal(await state("hold"), "0");
  globalThis.__rpc = async () => ({ data: null, error: { message: "timeout" } });
  await app.refreshProfessionalsCopy();
  assert.notEqual(await state("hold"), "0"); assert.equal(await app.profileCopy("persona-2"), null);
  for (const k of ["PROFESSIONALS_D1_SYNC", "PROFESSIONALS_D1_READ", "NEXT_PUBLIC_SUPABASE_URL"]) delete process.env[k];
});
test("off by default; an error or a slow copy goes on to the database and rests", async () => {
  let asked = 0, answer = async () => { throw new Error("down"); };
  globalThis.__copyDb = { prepare: () => ({ bind() { return this; } }), batch: () => { asked++; return answer(); } };
  const app = await loadApp();
  delete process.env.PROFESSIONALS_D1_READ;
  assert.equal(await app.profileCopy("a"), null); assert.equal(asked, 0);
  process.env.PROFESSIONALS_D1_READ = "1";
  assert.equal(await app.searchCopy((q) => q.or("contact_email.eq.a")), null); assert.equal(asked, 0);
  assert.equal(await app.profileCopy("a"), null); assert.equal(asked, 1);
  answer = async () => [{ results: [] }, { results: [] }];
  assert.equal(await app.profileCopy("a"), null); assert.equal(asked, 1, "rests after a failure");
  delete process.env.PROFESSIONALS_D1_READ;
});
test("how many professionals there are by trade and province: the same count from the copy as from the database", async () => {
  const rows = [
    profile(1), profile(2, { professions: ["pintura", "taller"], verification_status: "verified", coverage_provincias: ["al", "sj"] }), profile(3, { professions: [], category_id: "taller", coverage_country: true }, {}, { provincia_id: null }),
    profile(4, { professions: null, category_id: null, coverage_provincias: null }), profile(5, { professions: ["pintura", "pintura"], coverage_provincias: ["li"] }, {}, { provincia_id: "li" }), profile(6, { professions: ["otro"], coverage_country: null, coverage_provincias: [] }, {}, { provincia_id: null }),
  ];
  // The database answers those same profiles and one of a closed account, which the copy never has.
  const data = [...rows, profile(7)].map(({ p, k }, i) => ({ category_id: p.category_id, professions: p.professions, provincia_id: k.provincia_id, coverage_provincias: p.coverage_provincias ?? null, coverage_country: p.coverage_country, verification_status: p.verification_status, is_banned: false, profiles: { is_disabled: i === 6 } }));
  let asked = 0; globalThis.__copyDb = await filled(rows); globalThis.__from = () => { asked++; const q = { select: () => q, eq: () => q, neq: () => q, then: (ok) => ok({ data, error: null }) }; return q; };
  const stubs = { "server-only": "", "@/lib/directory/d1": "export const directoryDatabase=async()=>globalThis.__copyDb;", "@/lib/supabase/admin": "export const createAdminClient=()=>({from:()=>globalThis.__from()});", "@/lib/edge-cache/clean-cache": "export const cleanCache=(f)=>f;" };
  const load = () => bundle("export * from './src/lib/queries/supply';", [{ name: "stubs", setup(b) { b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(stubs, a.path) ? { path: a.path, namespace: "stub" } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: stubs[a.path] })); } }]);
  const set = (k, v) => globalThis.__copyDb.prepare("update pro_state set v=?1 where k=?2").bind(v, k).run();
  delete process.env.PROFESSIONALS_D1_READ; process.env.NEXT_PUBLIC_SUPABASE_URL = "https://db.test"; await set("fresh_at", String(Date.now()));
  const app = await load(), want = await app.getSupplyCounts();
  assert.deepEqual([want.total, want.verified, want.byCategory.pintura, want.byCategoryProvince["taller|li"], want.byCategoryProvince["pintura|al"]], [6, 1, 4, 1, 1]); assert.equal(asked, 1);
  process.env.PROFESSIONALS_D1_READ = "1";
  assert.deepEqual(await app.getSupplyCounts(), want); assert.equal(asked, 1, "the database was not asked");
  await set("fresh_at", "1"); assert.deepEqual(await app.getSupplyCounts(), want); assert.equal(asked, 2, "an old copy: the database");
  for (const k of ["PROFESSIONALS_D1_READ", "NEXT_PUBLIC_SUPABASE_URL"]) delete process.env[k];
});
test("the deploy adds the switches off unless each one is 1", () => {
  const file = join(mkdtempSync(join(tmpdir(), "d1-")), "wrangler.jsonc"), run = (env) => { writeFileSync(file, '{\n "vars": {"A":"1"},\n "d1_databases": []\n}'); execFileSync(process.execPath, ["scripts/cloudflare/directory-d1-binding.mjs", file], { env: { PATH: process.env.PATH, ...env }, stdio: "pipe" }); return readFileSync(file, "utf8"); };
  const base = { DIRECTORY_D1_DATABASE_ID: "11111111-1111-1111-1111-111111111111", DIRECTORY_D1_DATABASE_NAME: "copia-de-prueba" };
  assert.doesNotMatch(run({ PROFESSIONALS_D1_READ: "1" }), /PROFESSIONALS/);
  assert.match(run(base), /"PROFESSIONALS_D1_SYNC": "0",\s+"PROFESSIONALS_D1_READ": "0"/);
  assert.match(run({ ...base, PROFESSIONALS_D1_SYNC: "1" }), /"PROFESSIONALS_D1_SYNC": "1",\s+"PROFESSIONALS_D1_READ": "0"/);
});
