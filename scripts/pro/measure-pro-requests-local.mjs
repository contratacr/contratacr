// LOCAL ONLY. What each of five screens of Pro asks of Supabase when it opens, and what a change asks, with the real middleware and the real routes
// (docs/infra/pro-permiso-una-pregunta.md, section 9). Three ways: as today, with the question of the route (851) and with the one of the middleware (927).
// The same three settings as verify-pro-permission-routes-local.mjs, which must have run before with --keep (--only=workspace is enough): it makes the people. It prints quantities.
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { network, proBundle, serve, uid } from "../../tests/direct-chat/_pro-permiso.mjs";

const { PRO_PERMISSION_REST_URL: REST, PRO_PERMISSION_DB_CONTAINER: CONTAINER, PRO_PERMISSION_KEYS: KEYS } = process.env;
if (!KEYS || !/^http:\/\/127\.0\.0\.1:\d+$/.test(REST ?? "") || !/^[a-z0-9_-]+$/.test(CONTAINER ?? "")) { console.error("Local only: see the head of verify-pro-permission-routes-local.mjs."); process.exit(2); }
const real = globalThis.fetch, keys = JSON.parse(readFileSync(KEYS, "utf8")); console.error = console.warn = () => {};
const sql = (input) => { const r = spawnSync("docker", ["exec", "-i", CONTAINER, "psql", "-U", "postgres", "-d", "postgres", "-X", "-qAt", "-v", "ON_ERROR_STOP=1"], { input, encoding: "utf8" }); if (r.status !== 0) throw new Error(r.stderr.slice(-300)); return r.stdout.trim(); };
// What each screen asks for when it opens, with the same parameters as its components (src/components/pro). `W`: a work of the owner; `L`: the request that is open.
const W = "medida-1", L = "00000000-0000-4000-8000-000000007999", q = (r, x = "") => `${r}?workId=${W}${x}`, SCREENS = {
  "Resumen de un trabajo": [q("work-header"), q("work-header"), q("work-header"), ...["client", "schedule", "finance", "activity", "open"].map((part) => q("work-overview", `&part=${part}`)), "overview-layout", q("project-extras", "&scope=work&kind=prefs"), q("work-sidebar"), q("time-clock"), "work-timers", `work-tracking?work=${W}`, q("work-client-invitations"), q("private-estimate-work", "&view=mapping")],
  Facturación: ["invoice-management", `invoice-management?id=${L}`, "payment-receipts", "payment-overview", "service-packages"],
  Solicitudes: ["lead-private-quotes?view=capability", "lead-center?view=assignees", `lead-followups?view=batch&ids=${L}`, "request-pipeline", "lead-private-core", `lead-private-quotes?view=list&leadId=${L}`],
  Citas: ["agenda?day=2026-12-28&month=2026-12&mode=day", "appointment-list", "appointment-preferences", "appointment-reminders", "field-flow", "workspace"], Tareas: ["task-center?view=options", "task-center?view=planning", "task-templates?view=list", "task-center?view=jobs", "task-views"],
}, uuid = () => crypto.randomUUID(), WRITES = { "work-tasks": () => ({ action: "create", workId: W, taskId: uuid(), actionId: uuid(), revision: 0, title: "Tarea", details: "", dueDate: null, assignee: "" }), "project-notes": () => ({ action: "create", actionId: uuid(), workId: W, id: uuid(), kind: "note", body: "Texto", occurredAt: null, durationMinutes: null, direction: null, contact: null }) };
const P = { owner: uid(7100), member: uid(7103), siteAdmin: uid(7114) }, totp = [{ factor_type: "totp", status: "verified" }];
sql(`insert into public.pro_workspace_core(user_id,document,revision) select u::uuid,'{"version":1}',1 from unnest(array['${P.owner}','${P.siteAdmin}']) u on conflict do nothing;
 insert into public.pro_clients(user_id,id,name,email,phone,notes,archived) select u::uuid,'c1','Cliente','','','',false from unnest(array['${P.owner}','${P.siteAdmin}']) u on conflict do nothing;
 insert into public.pro_work(user_id,id,client,service,stage,start,"end","clientId",cancelled) select u::uuid,'${W}','Cliente','Servicio','scheduled','2026-12-28T09:00','2026-12-28T10:00','c1',false from unnest(array['${P.owner}','${P.siteAdmin}']) u on conflict do nothing;`);
const service = { apikey: keys.service, Authorization: `Bearer ${keys.service}` }, ec = { name: "ECDSA", namedCurve: "P-256" };
const net = await network({ keys: { privateKey: await crypto.subtle.importKey("jwk", keys.private, ec, true, ["sign"]), publicKey: await crypto.subtle.importKey("jwk", { ...keys.public, key_ops: ["verify"] }, ec, true, ["verify"]) }, serviceKey: keys.service,
  roleOf: async (id) => (await (await real(`${REST}/profiles?select=role&id=eq.${id}`, { headers: service })).json())[0]?.role, rest: (path, url, init) => real(`${REST}/${path}${url.search}`, { method: init.method, headers: init.headers, body: init.body }) });
const names = [...new Set([...Object.values(SCREENS).flat().map((r) => r.split("?")[0]), ...Object.keys(WRITES)])], bundle = await proBundle(names), WAYS = { hoy: ["off", "0", "0"], "con la 851": ["all", "1", "0"], "con la 927": ["gate", "1", "1"] };
const WHO = { "Equipo del sitio (hoy, solo administradores)": ["admins", "siteAdmin"], "Dueño (Pro abierto)": ["all", "owner"], "Miembro del equipo (Pro abierto)": ["all", "member", P.owner] };
for (const [id, factors] of [[P.owner], [P.member], [P.siteAdmin, totp]]) net.people.set(id, { factors });
for (const [title, [mode, who, ws]] of Object.entries(WHO)) {
  const app = bundle.load({ PRO_ACCESS: mode }), token = await net.token(P[who], { mfa: who === "siteAdmin" }), table = new Map();
  for (const [way, [scope, one, gate]] of Object.entries(WAYS)) {
    sql(`update public.pro_permission_state set v='${scope}' where k='scope';`); Object.assign(process.env, { PRO_PERMISSION_ONE_QUESTION: one, PRO_PERMISSION_GATE: gate });
    const ask = async (list, method) => { const n = { auth: 0, permission: 0, data: 0, status: {} };
      for (const r of list) { net.calls.length = 0; const [route] = r.split("?"), handler = app.routes[route][method]; if (!handler) throw new Error(`${method} ${route}`);
        const res = await serve(app, { path: `/api/pro/${r}`, method, cookies: net.cookies(token, ws), body: method === "GET" ? undefined : WRITES[route]() }, (req) => handler(req, { params: Promise.resolve({}) })); n.status[res.status] = (n.status[res.status] ?? 0) + 1; if (process.argv.includes("--detail")) console.log(way, method, r, res.status, res.status === 400 ? String(res.body).slice(0, 160) : "", net.calls.join(" | "));
        for (const c of net.calls) { if (c.includes("auth:")) n.auth++; else if (/session_mfa_satisfied|pro_team_route_authorize|pro_request_(gate|permission)|pro_has_module|GET rest:(profiles|professionals|pro_memberships)$/.test(c)) n.permission++; else n.data++; } } return n; };
    for (const [name, list] of [...Object.entries(SCREENS).map(([k, l]) => [k, l, "GET"]), ["Dos cambios: una tarea y una nota", Object.keys(WRITES), "POST"]].map((x) => [`${x[0]} (${x[1].length})`, x])) { const n = await ask(list[1], list[2]); table.set(name, [...table.get(name) ?? [], n]); }
  }
  console.log(`\n${title}\n| Pantalla (pedidos) | ${Object.keys(WAYS).join(" | ")} | respuestas |\n|---|---|---|---|---|`);
  const said = (n) => `${n.auth + n.permission + n.data} (cuentas ${n.auth}, permiso ${n.permission}, datos ${n.data})`, sum = [0, 0, 0];
  for (const [name, ways] of table) { ways.forEach((n, i) => { sum[i] += n.auth + n.permission + n.data; }); const st = new Set(ways.map((n) => JSON.stringify(n.status))); console.log(`| ${name} | ${ways.map(said).join(" | ")} | ${[...st].join(" ≠ ")} |`); }
  console.log(`| Total | ${sum.join(" | ")} | |`);
}
sql("update public.pro_permission_state set v='off' where k='scope';");
