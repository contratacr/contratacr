// Run: node --test tests/direct-chat/canal-de-publicaciones.test.mjs
// Which button goes first in a request, a job and a promotion, for the two people (docs/infra/reglas-de-publicaciones.md). 936 as shipped over an
// in-memory Postgres; the channel, over tables in memory. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { load, memory } from "./_tablas.mjs";

console.error = console.warn = () => {};
const app = await load(`export * from './src/lib/direct-chat/availability';export {canalDeElegida} from './src/lib/projects/canal-elegida';export * from './src/lib/publications/reglas-server';`, {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/lib/direct-chat/reach-copy": "export const reachFromCopy=async()=>null;",
  "@/lib/email/send": "export const sendBrevoEmail=async()=>({}),emailLogoMarkup=()=>'',EMAIL_LOGO_DARK_MODE_STYLES='';",
});
const now = Date.now, days = (n) => new Date(now() - n * 86_400_000).toISOString();
let later = 0; Date.now = () => now() + later;
let t, on;
beforeEach(() => {
  later += 61_000; // the switches are remembered for a minute
  on = (state) => { t.publication_rules = [{ rule: "channel", state, since: days(0) }]; };
  t = {
    user_push_tokens: [], direct_conversations: [], publication_rules: [],
    professionals: [{ id: "pro", profile_id: "pablo", whatsapp: "8888-0000" }, { id: "pro2", profile_id: "paula", whatsapp: "" }],
    projects: [{ id: "s", client_id: "carla", client_phone_snapshot: "87770000", profiles: { phone: null } }],
  };
  globalThis.__db = memory(t);
});
const app30 = (id, ago = 1, is_active = true) => t.user_push_tokens.push({ user_id: id, is_active, last_seen_at: days(ago) });
const canal = async (viewer = "carla") => (await app.publicationAvailability(viewer, [{ id: "pro", profileId: "pablo" }])).pro;

test("in a job or a promotion: Mensajes only when the two of them use the app", async () => {
  on("on"); assert.equal(await canal(), false); later += 61_000;
  app30("pablo"); assert.equal(await canal(), false, "whoever looks only uses the web"); later += 61_000;
  app30("carla"); assert.equal(await canal(), true); later += 61_000;
  t.user_push_tokens = []; app30("carla"); assert.equal(await canal(), false, "whoever published only uses the web"); later += 61_000;
  t.user_push_tokens = []; app30("pablo"); app30("carla", 31); assert.equal(await canal(), false, "not opened in a month"); later += 61_000;
  t.user_push_tokens = []; app30("pablo"); app30("carla", 1, false); assert.equal(await canal(), false, "its notices are off");
});

test("a blocked chat stays in Mensajes for whoever has it, and says nothing to anybody else", async () => {
  on("on"); t.direct_conversations.push({ id: "h", client_id: "carla", professional_id: "pro", status: "blocked" });
  assert.equal(await canal(), true); assert.equal(await canal("otra"), false);
});

test("off, or without its table, it depends on whoever receives, as in a profile", async () => {
  app30("pablo"); assert.equal(await canal(), true); on("off"); later += 61_000; assert.equal(await canal(), true);
  globalThis.__db = memory(t, { fails: { publication_rules: { code: "PGRST205", message: "missing" } } }); later += 61_000; assert.equal(await canal(), true);
  on("on"); globalThis.__db = memory(t); later += 61_000; assert.equal(await canal(), false);
  assert.deepEqual(await app.contactAvailability("carla", [{ id: "pro", profileId: "pablo" }]), { pro: true }, "a profile and the search do not change");
});

test("without a session nothing is asked, and a failure is not taken for an answer", async () => {
  on("on"); const db = globalThis.__db; assert.deepEqual((await app.initialContactAvailability(undefined, [{ id: "pro" }], true)).values, {}); assert.deepEqual(db.asked, []);
  globalThis.__db = memory(t, { fails: { user_push_tokens: true } });
  await assert.rejects(app.publicationAvailability("carla", [{ id: "pro", profileId: "pablo" }]), /unavailable/);
  assert.deepEqual((await app.initialContactAvailability("carla", [{ id: "pro", profileId: "pablo" }], true)).values, {});
});

test("the chosen one: the same order for both, a blocked chat or no number leaves only Mensajes", async () => {
  const de = (quien, proId = "pro") => app.canalDeElegida(globalThis.__db, { projectId: "s", proId, quien });
  assert.equal(await de("cliente"), undefined, "off: as always"); on("on"); later += 61_000;
  assert.equal(await de("cliente"), "whatsapp"); assert.equal(await de("profesional"), "whatsapp");
  app30("pablo"); assert.equal(await de("cliente"), "whatsapp"); app30("carla"); assert.equal(await de("cliente"), "mensajes"); assert.equal(await de("profesional"), "mensajes");
  assert.equal(await de("cliente", "pro2"), "solo_mensajes", "this professional has no number");
  t.direct_conversations.push({ id: "h", client_id: "carla", professional_id: "pro", status: "blocked" });
  assert.equal(await de("cliente"), "solo_mensajes"); assert.equal(await de("profesional"), "solo_mensajes");
  globalThis.__db = memory(t, { fails: { direct_conversations: true } }); assert.equal(await de("cliente"), undefined);
});

test("936: every rule is born off, the date is the one of turning it on, and only the server reads it", async () => {
  const pg = new PGlite(), one = async (sql) => (await pg.query(sql)).rows[0];
  await pg.exec("create role anon;create role authenticated;create role service_role bypassrls;grant usage on schema public to anon,authenticated,service_role;");
  await pg.exec(readFileSync("supabase/migrations/936_publication_rules.sql", "utf8"));
  assert.deepEqual(await one("select count(*)::int n,count(*) filter(where state='on')::int prendidas from publication_rules"), { n: 8, prendidas: 0 });
  await pg.exec("set role service_role");
  const primera = (await one("select publication_rule_set('jobs','on') r")).r; assert.equal(primera.state, "on"); assert.ok(Math.abs(Date.parse(primera.since) - Date.now()) < 60_000);
  await pg.query("select pg_sleep(0.02)"); assert.equal((await one("select publication_rule_set('jobs','on') r")).r.since, primera.since, "already on: it does not start again");
  await one("select publication_rule_set('jobs','off') r"); await pg.query("select pg_sleep(0.02)"); assert.notEqual((await one("select publication_rule_set('jobs','on') r")).r.since, primera.since);
  for (const args of ["'otra','on'", "'jobs','quizas'", "'jobs',null"]) await assert.rejects(pg.query(`select publication_rule_set(${args})`), { code: "22023" });
  await assert.rejects(pg.exec("update publication_rules set state='on'"), /permission denied/);
  for (const role of ["anon", "authenticated"]) { await pg.exec(`reset role;set role ${role}`); await assert.rejects(pg.query("select * from publication_rules"), /permission denied/); await assert.rejects(pg.query("select publication_rule_set('jobs','on')"), /permission denied/); }
  await pg.exec("reset role"); await pg.exec(readFileSync("docs/infra/rollback/936_publication_rules.sql", "utf8"));
  assert.equal((await one("select to_regclass('publication_rules') t")).t, null); await pg.close();
});
