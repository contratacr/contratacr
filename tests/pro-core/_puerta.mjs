// The site whole, for the tests that need its middleware too: the real gate, the real session and the real routes of /api/pro, over the in-memory Postgres and the real
// objects of a comparator. Not a test. No network, no accounts.
import { createHash } from "node:crypto";
import { network, proBundle, serve } from "../direct-chat/_pro-permiso.mjs";

export async function gateway(c, names) {
  const json = (v, status = 200) => new Response(JSON.stringify(v), { status, headers: { "content-type": "application/json" } }), asked = [], down = { object: false };
  /** The part of PostgREST that these routes use. */
  async function rest(path, url, init) {
    try {
      if (path.startsWith("rpc/")) {
        const fn = path.slice(4), args = JSON.parse(init.body ?? "{}"), k = Object.keys(args); asked.push(fn);
        return json((await c.q(`select public.${fn}(${k.map((a, i) => `${a}=>$${i + 1}`)}) j`, k.map((a) => (args[a] && typeof args[a] === "object" ? JSON.stringify(args[a]) : args[a]))))[0].j);
      }
      asked.push(path); const where = [], values = [], limit = Number(url.searchParams.get("limit")) || 0;
      const order = (url.searchParams.get("order") ?? "").split(",").filter(Boolean).map((o) => o.replace(/^(\w+)(?:\.(asc|desc))?.*$/, "$1 $2")).join();
    for (const [key, v] of url.searchParams) if (!["select", "limit", "offset", "order"].includes(key)) { const all = v.startsWith("in.(") ? v.slice(4, -1).split(",").map((x) => x.replace(/"/g, "")) : [v.replace(/^eq\./, "")]; values.push(all); where.push(`${key}::text = any($${values.length})`); }
      const rows = await c.q(`select ${url.searchParams.get("select") ?? "*"} from public.${path}${where.length ? ` where ${where.join(" and ")}` : ""}${order ? ` order by ${order}` : ""}${limit ? ` limit ${limit} offset ${Number(url.searchParams.get("offset")) || 0}` : ""}`, values);
      return new Headers(init.headers).get("accept")?.includes("pgrst.object") ? (rows.length === 1 ? json(rows[0]) : json({ code: "PGRST116", details: `Results contain ${rows.length} rows`, message: "none" }, 406)) : json(rows);
    } catch (e) { return json({ code: e.code ?? "XX000", message: String(e.message) }, e.code === "PT409" ? 409 : 400); }
  }
  const net = await network({ rest, roleOf: async (id) => c.people.get(id)?.role }), theirs = globalThis.fetch;
  // Each account has its own e-mail, and it is confirmed.
  globalThis.fetch = async (input, init) => { const r = await theirs(input, init); if (!r.ok || !String(input.url ?? input).endsWith("/auth/v1/user")) return r; const user = await r.json(); return json({ ...user, email: c.people.get(user.id)?.email ?? user.email, email_confirmed_at: "2026-01-01T00:00:00Z" }); };
  const site = globalThis[Symbol.for("__cloudflare-context__")] = { env: { NEGOCIO: { idFromName: (n) => n, get: (n) => ({ ...Object.fromEntries(["receive", "everything", "erase", "retell", "hold", "edition", "outbox", "dueReminders", "reminderGiven", "reminderStale", "filesOf", "accountDeleted"].map((m) => [m, async (all) => { if (down.object === m) throw new Error("cut"); return c.w.of(n)[m](all); }])), ask: async (call) => { asked.push(`object:${call.command}`); if (down.object === true || down.object === call.command) throw new Error("cut"); return c.w.of(n).ask(JSON.parse(JSON.stringify(call))); } }) } } };

  const load = async (change) => (await proBundle(names, change)).load({ PRO_ACCESS: "all", PRO_PERMISSION_ONE_QUESTION: "0", PRO_PERMISSION_GATE: "0" });
  const hash = (code) => createHash("sha256").update(code).digest("hex"), totp = [{ factor_type: "totp", status: "verified" }];
  /** One request as the site serves it. `handler` null: only what the gate left for the route. */
  async function ask(app, person, route, { ws, method = "GET", query = "", body, handler = true, mfa = false } = {}) {
    if (person && !net.people.has(person)) net.people.set(person, { factors: mfa ? totp : undefined }); asked.length = 0;
    const r = await serve(app, { path: `/api/pro/${route}${query}`, method, body, cookies: net.cookies(person && await net.token(person, { mfa }), ws) }, async (req) => (handler ? app.routes[route][method](req) : Object.fromEntries(["owner", "member", "role"].map((k) => [k, req.headers.get(`x-pro-workspace-${k}`)]))));
    return { status: r.status ?? 200, by: r.by, body: typeof r.body === "string" ? (() => { try { return JSON.parse(r.body); } catch { return r.body; } })() : r.value, asked: [...asked] };
  }
  return { ask, load, net, asked, down, site, hash };
}
