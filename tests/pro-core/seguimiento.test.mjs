// Run: node --test tests/pro-core/seguimiento.test.mjs
// What /seguimiento/<link> shows, which real businesses give to their clients: from the database while the job is there, from the object once it lives in it, and never
// something old or of somebody else (docs/infra/negocio-en-objetos.md, section 5). The code of the page, with the real functions of the database and the real object.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { build } from "esbuild";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { functions, ROUTES, states } from "./_trabajos.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); delete process.env.PRO_NEGOCIO_DO; });

/** openTracking, as the page calls it, with this database and these objects. `changes` as in the comparator. */
async function page(changes = []) {
  const FAKE = {
    "./place-today": "export const homeOf=async(o)=>globalThis.__homes ? globalThis.__homes(o):'object',livesThere=(h)=>h==='object'||h==='to_base';",
    "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__sigue.db;",
    "./session-today": "export const sessionToday=(...a)=>globalThis.__sigue.source(...a);",
  };
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export { openTracking } from "./src/lib/pro/core/tracking-today"; export { ownerIn } from "./src/lib/pro/core/tracking-page";` }, bundle: true, write: false, format: "esm", plugins: [{ name: "fakes", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in FAKE ? { path: a.path, namespace: "fake" } : undefined)); b.onLoad({ filter: /.*/, namespace: "fake" }, (a) => ({ contents: FAKE[a.path] }));
    b.onLoad({ filter: /tracking-(page|today)\.ts$/ }, async ({ path }) => { let contents = await readFile(path, "utf8"); for (const [from, to] of changes) if (contents.includes(from)) contents = contents.replace(from, to); return { contents, loader: "ts" }; });
  } }] });
  return import(`data:text/javascript,${encodeURIComponent(`${out.outputFiles[0].text}\n//${Math.random()}`)}`);
}
const calls = { rpc: 0, object: 0, needs: [] }, down = { db: false, object: false }, zero = () => { calls.rpc = calls.object = 0; calls.needs = []; };
globalThis[Symbol.for("__cloudflare-context__")] = { env: { get NEGOCIO() { return globalThis.__sigue.objects; } } };
globalThis.__sigue = {
  db: {
    async rpc(name, args) { calls.rpc++; if (down.db) return { data: null, error: { code: "x" } }; return { data: (await c.q(`select ${name}($1) v`, Object.values(args)))[0].v, error: null }; },
    from: (table) => ({ select: (names) => ({ eq: (column, value) => { const end = { limit: () => end, async maybeSingle() { return down.db ? { data: null, error: { code: "x" } } : { data: (await c.q(`select ${names} from ${table} where ${column}=$1`, [value]))[0] ?? null, error: null }; } }; return end; } }) }),
  },
  objects: { idFromName: (n) => n, get: (n) => ({ ask: async (call) => { calls.object++; if (down.object) throw new Error("cut"); return c.w.of(n).ask(call); } }) },
  source: async (owner, needs) => { calls.needs.push(needs); return c.session(null, owner); },
};
const on = (yes) => { if (yes) process.env.PRO_NEGOCIO_DO = "todos"; else delete process.env.PRO_NEGOCIO_DO; };
const today = async (token) => { const v = (await c.q("select pro_work_tracking_public($1) v", [token]))[0].v; if (v) delete v.slug; return v; }, shape = (v) => { if (!v) return v; const { slug: _, ...rest } = v, hour = (t) => Math.round(Date.parse(t) / 10_000); return { ...rest, receivedAt: hour(v.receivedAt), events: v.events.map((e) => ({ ...e, at: hour(e.at) })) }; };
const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10), words = (p) => p.events.map((e) => e.status);

/** A business whose job, and its link, are where it says: "database", "object", or "both" (it was moved, and the row of before is still there). */
async function business(where, patch = {}) {
  const owner = await c.business(patch), client = { id: uid(), name: "Clienta De Prueba", email: "clienta@example.test", phone: "8888-0000", notes: "Nota interna", archived: false }, job = uid(), work = { id: job, client: client.name, clientId: client.id, service: "Pintar la sala", stage: "new", start: "", end: "", cancelled: false };
  await c.q("update professionals set whatsapp='8777-0000' where profile_id=$1", [owner]); await c.q("update profiles set avatar_url='https://example.test/logo.png' where id=$1", [owner]);
  const object = async (command, args) => { const r = await c.w.of(owner).ask(c.call(owner, owner, command, args)); assert.equal(r.ok, true, `${command}: ${r.message}`); return r.value; };
  const database = async (command, args) => { const [text, values] = functions[command]({ person: owner, owner, id: uid(), args }); return Object.values((await c.q(text, values))[0])[0]; };
  const sides = [...(where !== "object" ? [database] : []), ...(where !== "database" ? [object] : [])], both = async (command, args) => { for (const go of sides) await go(command, args); };
  await both("clients.save", { mode: "create", revision: 0, row: client }); await both("agenda.save", { revision: 1, work }); await both("tracking.enable", { workId: job, description: "Dos cuartos", promisedOn: day(3), showBalance: true });
  const linkOf = async (go) => (await go("tracking.read", { workId: job })).tracking.token; let token = await linkOf(sides[0]);
  // Whoever brings a business to its object brings the link as it is: it was given already.
  if (where === "both") await c.w.of(owner).sqlOf("update tracking set token = ?", token);
  return { owner, job, client, token, object, database, both, linkOf };
}

async function off(open) {
  on(false); zero(); const b = await business("both"), other = "x".repeat(43); await b.object("tracking.status", { workId: b.job, status: "Entregado" });
  assert.deepEqual(await open(b.token), await (async () => { const v = (await c.q("select pro_work_tracking_public($1) v", [b.token]))[0].v; return v; })()); assert.equal(await open(other), null); await b.database("tracking.revoke", { workId: b.job }); assert.equal(await open(b.token), null);
  assert.deepEqual([calls.rpc, calls.object, calls.needs.length], [3, 0, 0], "one call each, and nobody else is asked"); down.db = true; assert.equal(await open(b.token), null, "as today"); down.db = false;
}
async function before(open) {
  on(true); const b = await business("database"); await b.database("tracking.status", { workId: b.job, status: "En proceso", note: "Primera mano" });
  assert.deepEqual(shape(await open(b.token)), shape(await today(b.token))); assert.deepEqual((await c.w.of(b.owner).left()).tables, [], "to look leaves nothing there"); await b.database("tracking.revoke", { workId: b.job }); assert.equal(await open(b.token), null); assert.equal(await open("x".repeat(43)), null);
  // The object of the business is in use, but this job did not come to it.
  const half = await business("database"); await half.object("clients.read", { id: "x" }).catch(() => {}); assert.equal((await c.w.of(half.owner).ask(c.call(half.owner, half.owner, "team.read"))).ok, true); assert.deepEqual(shape(await open(half.token)), shape(await today(half.token)));
}
async function moved(open) {
  on(true); const b = await business("both"); await b.both("tracking.status", { workId: b.job, status: "En proceso", note: "Primera mano" });
  zero(); assert.deepEqual(shape(await open(b.token)), shape(await today(b.token)), "the same page"); assert.equal(calls.rpc, 0, "the page of before is not even asked for"); assert.deepEqual(calls.needs, [{ unsigned: true }]);
  // From here on only the object changes, and the database is behind.
  await b.object("tracking.status", { workId: b.job, status: "Listo para entregar", note: "Ya puede pasar" }); await b.object("tracking.settings", { workId: b.job, description: "Tres cuartos", promisedOn: null, showBalance: false });
  const now = await open(b.token); assert.equal(now.status, "Listo para entregar"); assert.deepEqual(words(now), ["Listo para entregar", "En proceso", "Recibido"]); assert.equal(now.description, "Tres cuartos"); assert.equal(now.promisedOn, null); assert.equal(now.balanceCents, null); assert.equal((await today(b.token)).status, "En proceso");
  // Taken back in the object: it opens nothing, though the row of before is still open. And the new one opens, though the database never heard of it.
  await b.object("tracking.revoke", { workId: b.job }); assert.equal(await open(b.token), null); assert.ok(await today(b.token)); await b.object("tracking.enable", { workId: b.job }); const fresh = await b.linkOf(b.object); assert.notEqual(fresh, b.token); assert.deepEqual(words(await open(fresh)), ["Recibido"]); assert.equal(await open(b.token), null); assert.equal(await today(fresh), null);
  // The job came without its link: closed, rather than old.
  const bare = await business("both"); await c.w.of(bare.owner).sqlOf("delete from tracking_events"); await c.w.of(bare.owner).sqlOf("delete from tracking"); assert.equal(await open(bare.token), null);
}
async function born(open, ownerIn) {
  on(true); const b = await business("object"), other = await business("object"); assert.equal(ownerIn(b.token), b.owner); assert.match(b.token, /^[A-Za-z0-9_-]{43}$/); const shown = await open(b.token); assert.equal(shown.business, "Negocio de Prueba"); assert.equal(shown.clientFirstName, "Clienta");
  // Only what the page shows: nothing of the client but the first name, nothing of the business but what is public.
  assert.deepEqual(Object.keys(shown).sort(), ["balanceCents", "business", "clientFirstName", "description", "events", "logo", "promisedOn", "receivedAt", "service", "status", "whatsapp"]); for (const secret of ["Nota interna", "8888-0000", "clienta@example.test", "De Prueba\",\"service", b.job, b.owner, b.client.id]) assert.equal(JSON.stringify(shown).includes(secret), false, secret);
  // The half of one business with the chance of another opens neither, and nor does a link with one letter changed.
  const half = Buffer.concat([Buffer.from(other.token, "base64url").subarray(0, 16), Buffer.from(b.token, "base64url").subarray(16)]).toString("base64url"); assert.equal(ownerIn(half), other.owner); assert.equal(await open(half), null);
  assert.equal(await open(b.token.slice(0, 30) + (b.token[30] === "A" ? "B" : "A") + b.token.slice(31)), null); assert.notEqual(other.token.slice(22), b.token.slice(22));
}
async function unknown(open) {
  on(true); const b = await business("both"), alone = await business("object"); await b.object("tracking.revoke", { workId: b.job });
  zero(); down.object = true; assert.equal(await open(b.token), "busy", "it may have something newer: nothing old is shown"); assert.equal(await open(alone.token), "busy"); assert.equal(calls.rpc, 0); down.object = false; down.db = true; assert.equal(await open(b.token), "busy"); down.db = false; assert.equal(await open(b.token), null);
  // The business is erased: its row of before does not bring it back.
  const gone = await business("both"); await c.w.of(gone.owner).accountDeleted({ owner: gone.owner, person: gone.owner }); assert.equal(await open(gone.token), null);
}
/** The name and the contact, with the rule of the database for each kind of account. */
async function faces(open) {
  on(true);
  for (const patch of [{}, { banned: true }, { disabled: true }, { businessName: "" }, { businessName: "  " }, { businessName: "", name: " " }, { grant: null }]) {
    const b = await business("both"); if (Object.keys(patch).length) await c.account({ id: b.owner, ...patch }); if ("businessName" in patch) await c.q("update professionals set business_name=$2 where profile_id=$1", [b.owner, patch.businessName]);
    assert.deepEqual(shape(await open(b.token)), shape(await today(b.token)), JSON.stringify(patch));
  }
}

/** Each business where its mark says: one that did not go is shown from the database, without its object; if it is not known, it is said. */
async function each(open) {
  process.env.PRO_NEGOCIO_DO = "1"; const b = await business("both"); await b.object("tracking.status", { workId: b.job, status: "Entregado" }); let home = "base"; globalThis.__homes = () => home; zero();
  try {
    for (home of ["base", "to_object"]) assert.equal((await open(b.token)).status, "Recibido"); assert.deepEqual([calls.rpc, calls.object], [2, 0]); for (home of ["object", "to_base"]) assert.equal((await open(b.token)).status, "Entregado"); home = null; assert.equal(await open(b.token), "busy");
    home = "base"; down.db = true; assert.equal(await open(b.token), "busy"); down.db = false; assert.equal(await open("x".repeat(43)), null);
  } finally { delete globalThis.__homes; down.db = false; }
}

const real = await page();
part("scenes", () => {
  test("with the switch off: the function of the database, one call, and nothing else", () => off(real.openTracking));
  test("on, and the job is still in the database: the page of always", () => before(real.openTracking));
  test("on, and the job lives in the object: what it says now, never the row of before", () => moved(real.openTracking));
  test("each business where its mark says", () => each(real.openTracking));
  test("a link made in the object: it says whose it is, and gives nothing more than the page", () => born(real.openTracking, real.ownerIn));
  test("when it is not known, it is said: not shown old, not shown as a link that does not exist", () => unknown(real.openTracking));
  test("the name, the picture and the WhatsApp, with the rule of migration 935", () => faces(real.openTracking));
});
part("mistakes", () => {
  for (const [what, scene, ...change] of [
    ["the switch is not looked at", off, "if (!from.on)", "if (false)"],
    ["the job of the object is looked for in the database", moved, "if (!here) return", "if (!tracking) return"],
    ["the job is not asked about, only the link", moved, "workId: origin?.workId ?? null });", "workId: null });"],
    ["without an answer, what was before", unknown, `return answer.code === "42501" || answer.code === "22023" ? null : "busy";`, "return from.before(token);"],
    ["without an answer, there is no link", unknown, `"22023" ? null : "busy";`, `"22023" ? null : null;`],
    ["it is not looked for before", before, "return origin ? await from.before(token) : null;", "return null;"],
    ["who opens the page is looked at", moved, "{ unsigned: true }", "{ anybody: true }"],
    ["a suspended business gives its WhatsApp", faces, "own.is_banned !== true && ", ""],
    ["a closed account gives its WhatsApp", faces, "profile.is_disabled !== true", "true"],
    ["it is not looked at where it is", each, `if (home === "base" || home === "to_object")`, "if (false)"],
  ]) test(`noticed: ${what}`, async () => { const { openTracking } = await page([change]); await assert.rejects(scene(openTracking), { code: "ERR_ASSERTION" }); down.db = down.object = false; });
});
