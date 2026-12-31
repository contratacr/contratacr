// Run: node --test tests/pro-core/sin-puerta.test.mjs
// Nobody writes the rows of a business behind its back: with a business in its object, what is written in the database is lost, and stops its way back. Everything of the site that
// writes a table that travels, by a function of the database or by itself, goes through the door (door.ts, outside-today.ts) or is here with the reason why it does not; and every
// route of /api/pro that answers without a session is here too. Something new that is in neither fails. No network, no accounts.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { build } from "esbuild";
import { transfer } from "./_pase.mjs";
import { postgres } from "./_postgres.mjs";

const DOOR = /\b(proActor|proApiAccess|businessDb|routeDb|onlyInBase|leftInBusiness)\(/, SESSION = /\b(safeGetUser|proActor|proApiAccess)\(/;
/** Writes a table that travels without the door in the same file. */
const WHY = {
  "src/app/api/internal/pro/appointment-reminders-tick/route.ts": "leaves out the businesses that are not in the database, and asks their objects (recordatorios.test.mjs)",
  "src/app/api/quotes/own-answer/route.ts": "answers of the quotes outside of Mi negocio (quotes), which do not travel; the ones that do are of a publication",
  "src/lib/quote-answers.ts": "the same, by their link; the ones of a publication ask the object (enlace.test.mjs)",
  "src/lib/asistente/tools/negocio/actualizar_trabajo.ts": "the assistant asks the object first (asistente.test.mjs)",
  "src/lib/asistente/tools/negocio/crear_cotizacion.ts": "the assistant asks the object first (asistente.test.mjs)",
  "src/lib/asistente/tools/negocio/crear_factura.ts": "the assistant asks the object first (asistente.test.mjs)",
  "src/lib/pro/assistant/core.ts": "its client comes from businessDb (asistente.test.mjs)",
  "src/lib/pro/field-flow-server.ts": "its client comes from businessDb, or from the assistant",
  "src/lib/pro/integrations/esign/service.ts": "whoever has signatures asked for does not go (WRITES_BEHIND)",
  "src/lib/pro/integrations/payments/service.ts": "whoever has links to be paid does not go (WRITES_BEHIND)",
  "src/lib/pro/integrations/workspace/service.ts": "only from connectors, which waits, and by its owner",
  "src/lib/pro/workspace-gate.ts": "the gate itself: it asks the object, and only with the business in the database its function (lugar.test.mjs)",
};
/** Answers without a session of the site. What of a business it touches, if anything, and what closes it. */
const OPEN = {
  "app-manifest": "always the same", "brand-info": "a place, by whoever pro-place-route.ts lets in", demo: "made-up data", "place-events": "a place, by whoever pro-place-route.ts lets in", "place-hub": "its own library checks who asks (pro-place-hub.ts)",
  "dir-listings": "the directory", "dir-listing-photos": "the directory; who may is asked in src/lib/directory/listing-photos-route.ts", "table-reservations": "a place, by whoever pro-place-route.ts lets in", pay: "payment links: WRITES_BEHIND", "bid-portal": "invitations to bid: they do not travel", "bid-portal/files": "invitations to bid: they do not travel", "bid-portal/questions": "invitations to bid: they do not travel",
  "po-portal": "orders of purchase: they do not travel", "sub-portal/files": "by the link of whoever collaborates (sub-comment-files-route.ts, with the door)", "subcontractors/files": "the same library, with the door", "esign/mock-sign": "signatures: WRITES_BEHIND",
  "marketing-confirm": "consents: they do not travel", "marketing-unsubscribe": "consents: they do not travel", "marketing-unsubscribe/one-click": "consents: they do not travel", "oauth/mock-authorize": "a step of a connection, which writes nothing of a business",
  "integrations/webhooks/esign": "signatures: WRITES_BEHIND", "integrations/webhooks/tilopay": "payment links: WRITES_BEHIND",
};
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "src"], { encoding: "utf8" }).trim().split("\n").filter((f) => /\.tsx?$/.test(f) && !f.startsWith("src/lib/pro/core/")).map((path) => ({ path, text: readFileSync(path, "utf8") }));
const { TABLES } = await transfer(), db = await postgres(); after(() => db.close());
const source = new Map((await db.query("select proname n, string_agg(prosrc, ' ') s from pg_proc p join pg_namespace x on x.oid = p.pronamespace where nspname = 'public' group by 1")).rows.map((r) => [r.n, r.s])), known = new Map();
const calls = (n, seen = new Set()) => { if (seen.has(n) || !source.has(n)) return seen; seen.add(n); for (const m of source.get(n).matchAll(/\b(\w+)\s*\(/g)) if (m[1] !== n) calls(m[1], seen); return seen; };
/** The tables that travel and that a function writes, by itself or by the ones that it calls. */
const writes = (n) => known.get(n) ?? known.set(n, [...new Set([...calls(n)].flatMap((f) => [...source.get(f).matchAll(/\b(?:insert\s+into|update|delete\s+from)\s+(?:only\s+)?(?:public\.)?"?(\w+)/gi)].map((m) => m[1])).filter((t) => TABLES.has(t)))]).get(n);
const written = (text) => [...new Set([...text.matchAll(/["'`](\w+)["'`]/g)].map((m) => m[1]))].filter((n) => source.has(n) && writes(n).length).concat([...text.matchAll(/from\(\s*["'](\w+)["']\s*\)\s*\.(?:insert|update|delete|upsert)\b/g)].map((m) => m[1]).filter((t) => TABLES.has(t)));
const { placeOf } = await build({ entryPoints: ["src/lib/pro/core/routes.ts"], bundle: true, write: false, format: "esm" }).then((o) => import(`data:text/javascript,${encodeURIComponent(o.outputFiles[0].text)}`)), routeOf = (path) => /^src\/app\/api\/pro\/(.+)\/route\.ts$/.exec(path)?.[1];
/** What is wrong with these files. */
function wrong(all) {
  const out = [], used = new Set(), open = new Set();
  for (const { path, text } of all) {
    const route = routeOf(path), what = /\.rpc\(|\.from\(|\brpc\b/.test(text) ? written(text) : [], session = SESSION.test(text);
    if (route && !session && !DOOR.test(text)) { open.add(route); if (!OPEN[route]) out.push(`${route}: answers without a session and nobody says why`); }
    if (!what.length || DOOR.test(text)) continue;
    // A route of /api/pro with a session is closed by the gate when it is of a business (place-gate.ts).
    if (route && session && ["object", "waits"].includes(placeOf(`/api/pro/${route}`))) continue;
    // `cost-codes` asks by itself for the only thing of a business that it writes.
    if (route && session && /\binItsObject\(/.test(text) && /\bwaiting\(/.test(text)) continue;
    used.add(path); if (!WHY[path]) out.push(`${path}: writes ${what.join(", ")} without the door`);
  }
  return { out, used, open };
}

test("nobody writes the rows of a business behind its back", () => {
  assert.ok(source.size > 1_000 && TABLES.size > 80 && files.length > 1_000, "there is something to look at"); assert.ok(writes("pro_site_submit").includes("pro_clients")); const { out, used, open } = wrong(files);
  assert.deepEqual(out, []); assert.deepEqual(Object.keys(WHY).filter((f) => !used.has(f)), [], "no longer needed: take it out"); assert.deepEqual(Object.keys(OPEN).filter((r) => !open.has(r)), [], "no longer needed: take it out");
});
test("noticed: a page without a session that writes in a business", () => {
  const site = files.find((f) => routeOf(f.path) === "site-public"), before = { ...site, text: site.text.replaceAll("leftInBusiness(", "other(") }; assert.notEqual(before.text, site.text); assert.equal(wrong([before]).out.length, 2);
  assert.equal(wrong([{ path: "src/lib/other.ts", text: "db.from('pro_clients').update({})" }]).out.length, 1); assert.equal(wrong([{ path: "src/app/api/other/route.ts", text: "db.rpc('pro_client_write_record',{})" }]).out.length, 1); assert.equal(wrong([{ path: "src/app/api/pro/other/route.ts", text: "return Response.json({})" }]).out.length, 1);
});
