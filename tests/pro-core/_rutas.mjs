// Somebody in front of the screens of "Mi negocio", for the tests of its routes: the same requests with the switch off and on, and what each side said. Not a test.
import assert from "node:assert/strict";
import { on } from "./_sitio.mjs";

const BASE = "https://prueba.example.test", HOUR = /\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?(Z|[+-]\d\d:\d\d)/g, ID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** Somebody in front of the screens. What each side invents gets a name by the order in which it appears; where a list goes on is of each side. */
export function handsOf({ who }, s, owner) {
  const said = [], names = new Map();
  /** The minute of now, which the two halves of a test may not share. */
  const justNow = (key, v) => (key === "occurredAt" || key === "occurredLocal") && typeof v === "string" && Math.abs(Date.parse(key === "occurredLocal" ? `${v}:00-06:00` : v) - Date.now()) < 120_000;
  const clean = (v, key = "") => (justNow(key, v) ? "now" : ["fingerprint", "clientFingerprint", "currentFingerprint", "snapshotToken", "contentHash", "inputHash"].includes(key) && v ? "mark" : key === "revision" && typeof v === "string" ? "mark" : typeof v === "string" && /^\d+\.\d{5}$/.test(v) ? v.replace(/\.?0+$/, "") : key === "code" && typeof v === "string" && v.length > 19 ? "code" : key === "sourceId" && /^\d+$/.test(v) ? "place" : key === "position" && v !== 0 ? "place" : (key === "personName" || key === "name") && [null, "Propietario", "Persona Propietaria"].includes(v) ? "the owner" : (key === "key" || key === "personKey") && v === `person:${owner}` ? "owner" : key === "nextCursor" || key === "nextEntryCursor" ? (v ? "next" : null) : Array.isArray(v) ? v.map((x) => clean(x)) : v && typeof v === "object" ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, clean(v[k], k)])) : typeof v !== "string" ? v
    : v.replaceAll(owner, "owner").replace(HOUR, (t) => (Date.parse(t) % 900_000 === 0 ? new Date(t).toISOString() : "hour")).replace(/\b\d{1,2}:\d\d(?=\s[ap]\.\s?m\.)/g, "hour").replace(/(Referenc(?:ia|e) )[0-9A-F]{8}\b/g, "$1of it").replace(/(nonce(?:=\\?"|-))[\w-]+/g, "$1once").replace(ID, (u) => names.get(u) ?? names.set(u, `#${names.size}`).get(u)));
  const go = async (method, route, query, body, as = {}) => {
    Object.assign(who, { person: owner, owner, role: null, email: undefined, ...as });
    const r = await s[route.replaceAll("-", "_")][method](new Request(`${BASE}/api/pro/${route}${query ? `?${new URLSearchParams(query)}` : ""}`, { method, ...(body ? { body: body instanceof FormData ? body : JSON.stringify(body) } : {}), headers: { origin: BASE, host: "prueba.example.test", ...(body instanceof FormData ? {} : { "content-type": "application/json" }), ...(who.owner ? { "x-pro-expected-actor": who.owner } : {}) } }));
    const type = r.headers.get("content-type") ?? "", mail = r.headers.get("x-pro-email"), v = { status: r.status, ...(mail && { mail }), body: type.includes("json") ? await r.json() : new TextDecoder().decode(await r.arrayBuffer()) };
    if (typeof v.body === "string") v.body = v.body.replaceAll("Persona Propietaria", "Propietario");
    if (process.env.VER === "live") console.log(v.status, method, route, JSON.stringify(query ?? body ?? {}).slice(0, 160), v.status === 200 ? "" : JSON.stringify(v.body).slice(0, 160));
    said.push([`${method} ${route} ${JSON.stringify(query ?? {})} ${JSON.stringify(body ?? {}).slice(0, 200)}`, clean(v)]);
    return v;
  };
  return { said, get: (route, query, as) => go("GET", route, query, undefined, as), post: (route, body, as) => go("POST", route, undefined, body, as), patch: (route, body, as) => go("PATCH", route, undefined, body, as) };
}

/** The same day off and on: the same answers, and each side only in its own place. `day`: gives what was said. */
export async function sameDay({ touched, calls, files }, day, { account, otherwise = () => false, least }) {
  touched.length = calls.object = 0; files.clear(); on(false); const today = await day(); assert.equal(calls.object, 0, "off, the object is not asked");
  touched.length = 0; files.clear(); on(true); const then = await day(), wrong = [];
  for (const [n, [name, v]] of today.entries()) {
    const other = then[n]?.[1];
    try { assert.deepEqual(other, v); } catch { if (otherwise(name, v, other)) continue; wrong.push(`${name}\n  off ${JSON.stringify(v).slice(0, 700)}\n  on  ${JSON.stringify(other).slice(0, 700)}`); }
  }
  if (process.env.VER) console.log(today.map(([n, v]) => `${v.status} ${n}`).join("\n"));
  assert.ok(!wrong.length, `${wrong.length} other answers\n${wrong.slice(0, Number(process.env.VER ?? 6)).join("\n")}`); assert.equal(then.length, today.length); assert.ok(today.filter(([, v]) => v.status === 200).length > least, "most of it is done");
  assert.ok(calls.object > least); assert.deepEqual([...new Set(touched)].filter((t) => !account.has(t)), [], "on, nothing of the business is asked of the database");
}
