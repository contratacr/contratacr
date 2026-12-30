// Run: node --test tests/pro-core/enlace.test.mjs
// The link of a quote of "Mi negocio" (/cotizacion/<code>), which whoever receives it opens and answers without an account: in the database while the quote is there, in the
// object once it lives in it, and never an old version or one of somebody else (docs/infra/negocio-en-objetos.md, section 5). The code of the page and of the route.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test, { after } from "node:test";
import { build } from "esbuild";
import { comparator, uid } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_cotizaciones.mjs";
import { part } from "./_partes.mjs";

const c = await comparator({ functions, states });
await c.db.exec(ROUTES);
after(async () => { await c.stop(); await c.db.close(); delete process.env.PRO_NEGOCIO_DO; });

async function site(changes = []) {
  globalThis[Symbol.for("__cloudflare-context__")] = { env: { get NEGOCIO() { return globalThis.__enlace.objects; } } };
  const FAKE = { "./place-today": "export const homeOf=async(o)=>globalThis.__homes ? globalThis.__homes(o):'object',livesThere=(h)=>h==='object'||h==='to_base';", "./session-today": "export const sessionToday=(...a)=>globalThis.__enlace.source(...a);" };
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export { openQuoteLink, answerQuoteLink } from "./src/lib/pro/core/quote-link-today"; export { newLinkCode, ownerInCode } from "./src/lib/pro/core/quote-code";` }, bundle: true, write: false, format: "esm", plugins: [{ name: "fakes", setup(b) {
    b.onResolve({ filter: /.*/ }, (a) => (a.path in FAKE ? { path: a.path, namespace: "fake" } : undefined)); b.onLoad({ filter: /.*/, namespace: "fake" }, (a) => ({ contents: FAKE[a.path] }));
    b.onLoad({ filter: /quote-link(-today)?\.ts$/ }, async ({ path }) => { let contents = await readFile(path, "utf8"); for (const [from, to] of changes) if (contents.includes(from)) contents = contents.replace(from, to); return { contents, loader: "ts" }; });
  } }] });
  const all = await import(`data:text/javascript,${encodeURIComponent(`${out.outputFiles[0].text}\n//${Math.random()}`)}`);
  return { ...all, open: (code) => all.openQuoteLink(db, code), answer: (code, action, seen, name = "Persona Interesada") => all.answerQuoteLink(db, { code, action, seen, name }) };
}
const calls = { rpc: 0, object: 0, needs: [] }, down = { db: false, object: false }, zero = () => { calls.rpc = calls.object = 0; calls.needs = []; };
const db = {
  async rpc(name, args) { calls.rpc++; if (down.db) return { data: null, error: { code: "x" } }; const all = Object.values(args); return { data: (await c.q(`select ${name}(${all.map((_, n) => `$${n + 1}`).join(",")}) v`, all))[0].v, error: null }; },
  from: (table) => ({ select: (names) => ({ eq: (column, value) => ({ async maybeSingle() { return down.db ? { data: null, error: { code: "x" } } : { data: (await c.q(`select ${names} from ${table} where ${column}=$1`, [value]))[0] ?? null, error: null }; } }) }) }),
};
globalThis.__enlace = {
  objects: { idFromName: (n) => n, get: (n) => ({ ask: async (call) => { calls.object++; if (down.object) throw new Error("cut"); return c.w.of(n).ask(call); } }) },
  source: async (owner, needs) => { calls.needs.push(needs); return c.session(null, owner); },
};
const on = (yes) => { if (yes) process.env.PRO_NEGOCIO_DO = "todos"; else delete process.env.PRO_NEGOCIO_DO; };
const issuer = { issuerName: "Negocio de Prueba", issuerIdType: "", issuerId: "", issuerEmail: "", issuerPhone: "", issuerAddress: "", issuerActivity: "" };
/** A business with a quote that was shared: in the database ("before"), in the object ("object"), or in both, moved with its code. */
async function shared(where) {
  const owner = await c.business(), client = { id: uid(), name: "Clienta Prueba", email: "clienta@example.test", phone: "8888-0000", notes: "", archived: false }, id = uid();
  const run = async (side, command, args) => { if (side === "object") { const a = await c.w.of(owner).ask(c.call(owner, owner, command, args)); assert.ok(a.ok, `${command}: ${a.message}`); return a.value; } const [text, values] = functions[command]({ person: owner, owner, id: uid(), args }); return (await c.q(text, values))[0].v; };
  const out = {};
  for (const side of where === "both" ? ["before", "object"] : [where]) {
    await run(side, "clients.save", { mode: "create", revision: 0, row: client }); const s = await run(side, "quotes.context", { clientId: client.id });
    await run(side, "quotes.save", { estimateId: id, revision: 0, clientId: client.id, clientFingerprint: s.clientFingerprint, source: null, issuer, title: side === "object" ? "Lo de ahora" : "Lo de antes", notes: "", currency: "CRC", validUntil: null, refreshClient: false, lines: [{ id: uid(), description: "Pintura", unit: "", qtyMilli: 1000, unitPriceCents: 500_000, discountBps: 0, taxBps: 0, catalogProductId: null, unitCostCents: 123_456 }] });
    out[side] = await run(side, "quotes.share", { estimateId: id, estimateRevision: 1, email: null });
  }
  // Moved: the version keeps its code of before.
  if (where === "both") { const o = c.w.of(owner); await o.sqlOf("drop trigger quote_versions_fixed"); await o.sqlOf("update quote_versions set code = ?", out.before.code); }
  return { owner, code: (out.before ?? out.object).code, id };
}
const statusBefore = async (code) => (await c.q("select s.status from pro_estimate_links l join pro_private_estimate_publication_states s on s.publication_id=l.publication_id where l.public_code=$1", [code]))[0]?.status;

async function off({ open, answer }) {
  on(false); const b = await shared("before"); zero(); const p = await open(b.code); assert.equal(p?.content?.title, "Lo de antes"); assert.deepEqual([calls.rpc, calls.object], [1, 0]); assert.equal((await answer(b.code, "accept", p?.seen))?.ok, true); assert.deepEqual([calls.rpc, calls.object], [2, 0]); assert.equal(await statusBefore(b.code), "accepted");
  assert.equal(await open("x".repeat(20)), null); assert.equal((await answer("x".repeat(20), "accept", "x"))?.reason, "not_found"); down.db = true; assert.equal(await open(b.code), null); assert.equal(await answer(b.code, "accept", p?.seen), null); down.db = false;
}
async function before({ open, answer }) {
  on(true); const b = await shared("before"), p = await open(b.code); assert.equal(p?.content?.title, "Lo de antes"); assert.equal((await answer(b.code, "accept", p?.seen))?.ok, true); assert.equal(await statusBefore(b.code), "accepted"); assert.deepEqual((await c.w.of(b.owner).left()).tables, [], "asking leaves nothing");
}
async function moved({ open, answer }) {
  on(true); const b = await shared("both"); zero(); const p = await open(b.code); assert.equal(p?.content?.title, "Lo de ahora"); assert.equal(calls.rpc, 0); assert.deepEqual(calls.needs, [{ unsigned: true }]);
  const r = await answer(b.code, "accept", p?.seen); assert.equal(r.ok, true); assert.equal(r.owner, b.owner); assert.equal(r.estimateId, b.id); assert.ok(r.at); assert.equal((await answer(b.code, "accept", p?.seen))?.repeated, true); assert.equal((await answer(b.code, "decline", p?.seen))?.reason, "answered"); assert.equal(await statusBefore(b.code), "awaiting_claim", "the row of before is not touched"); assert.equal(calls.rpc, 0); assert.equal((await open(b.code)).status, "accepted");
}
async function born({ open, answer, ownerInCode, newLinkCode }) {
  on(true); const b = await shared("object"), other = await shared("object"); assert.equal(ownerInCode(b.code), b.owner); assert.equal(b.code.length, 45); const p = await open(b.code); assert.equal(p.status, "awaiting_claim"); assert.equal(/123456|8888-0000|clienta@/.test(JSON.stringify(p)), false);
  // The half of one business with the key of another opens nothing, and neither does a key that was made up.
  const mixed = other.code.slice(0, 25) + b.code.slice(25), made = newLinkCode(b.owner); for (const code of [mixed, made, "z".repeat(45), newLinkCode(uid())]) { assert.equal(await open(code), null); assert.equal((await answer(code, "accept", p?.seen))?.reason, "not_found"); }
  assert.equal((await answer(b.code, "accept", p?.seen, " ")).reason, "name"); assert.equal((await answer(b.code, "decline", p?.seen, null)).ok, true); assert.equal(new Set(Array.from({ length: 200 }, () => newLinkCode(b.owner))).size, 200);
}
async function unknown({ open, answer }) {
  on(true); const b = await shared("both"), alone = await shared("object"), p = await open(b.code);
  down.object = true; assert.equal(await open(b.code), "busy", "it may have something newer"); assert.equal(await open(alone.code), "busy"); assert.equal(await answer(b.code, "accept", p?.seen), null); assert.equal(await statusBefore(b.code), "awaiting_claim", "nobody says yes to what was before"); down.object = false; down.db = true; assert.equal(await open(b.code), "busy"); assert.equal(await answer(b.code, "accept", p?.seen), null); down.db = false;
  await c.w.of(b.owner).accountDeleted({ owner: b.owner, person: b.owner }); assert.equal(await open(b.code), null); assert.equal((await answer(b.code, "accept", p?.seen))?.reason, "not_found");
}

/** Each business where its mark says: one that did not go is shown and answered in the database, without its object; on its way nobody answers; if it is not known, it is said. */
async function each({ open, answer }) {
  process.env.PRO_NEGOCIO_DO = "1"; const b = await shared("before"), b2 = await shared("both"); let home = "base"; globalThis.__homes = () => home; zero();
  try {
    const p = await open(b.code); assert.equal(p.content.title, "Lo de antes"); assert.deepEqual([calls.rpc, calls.object], [1, 0]);
    home = "to_object"; assert.equal((await open(b.code)).content.title, "Lo de antes"); assert.equal(await answer(b.code, "accept", p.seen), null); assert.equal(await statusBefore(b.code), "awaiting_claim"); home = null; assert.equal(await open(b.code), "busy"); assert.equal(await answer(b.code, "accept", p.seen), null); assert.equal(await statusBefore(b.code), "awaiting_claim");
    home = "base"; assert.equal((await answer(b.code, "accept", p.seen)).ok, true); assert.equal(await statusBefore(b.code), "accepted"); assert.equal(calls.object, 0); assert.equal((await open(b2.code)).content.title, "Lo de antes");
    for (home of ["object", "to_base"]) assert.equal((await open(b2.code)).content.title, "Lo de ahora"); home = "object"; const now = await open(b2.code); assert.equal((await answer(b2.code, "accept", now.seen)).ok, true); assert.equal(await statusBefore(b2.code), "awaiting_claim");
    home = "base"; down.db = true; assert.equal(await open(b.code), "busy"); down.db = false; assert.equal(await open("x".repeat(20)), null);
  } finally { delete globalThis.__homes; down.db = false; }
}

const real = await site();
part("scenes", () => {
  test("with the switch off: the functions of the database, one call, and nothing else", () => off(real));
  test("on, and the quote is still in the database: shown and answered there", () => before(real));
  test("on, and the quote lives in the object: shown and answered there, never the row of before", () => moved(real));
  test("each business where its mark says", () => each(real));
  test("a link made in the object: it says whose it is, and nothing opens but the whole of it", () => born(real));
  test("when it is not known, it is said: neither old, nor answered, nor as a link that does not exist", () => unknown(real));
});
part("mistakes", () => {
  for (const [what, scene, ...change] of [
    ["the switch is not looked at", off, "if (!from.on) return from.read", "if (false) return from.read"],
    ["the answer does not look at the switch", off, "if (!from.on) return await", "if (false) return await"],
    ["the one of the object is looked for in the database", moved, "return here && quote ? { owner, quote }", `return !here && quote ? { owner, quote }`],
    ["without an answer, what was before", unknown, `a.code === "22023" ? null : "busy";`, `a.code === "22023" ? null : "before";`],
    ["without an answer, there is no link", unknown, `a.code === "22023" ? null : "busy";`, "null;"],
    ["it is not looked for before", before, `made ? null : "before"`, "null"],
    ["who opens it is looked at", moved, "{ unsigned: true }", "{ anybody: true }"],
    ["it is answered in the database", moved, `if (all === "before") return await from.answer(input);`, "return await from.answer(input);"],
    ["it is not looked at where it is", each, `if (home === "base" || home === "to_object") return "before";`, ""], ["on its way it is answered", each, `(answering && home === "to_object")`, "false"],
  ]) test(`noticed: ${what}`, async () => { await assert.rejects(scene(await site([change])), (e) => e.code === "ERR_ASSERTION" || e instanceof TypeError); down.db = down.object = false; });
});
