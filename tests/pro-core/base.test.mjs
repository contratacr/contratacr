// Run: node --test tests/pro-core/base.test.mjs
// What every command of a business stands on (docs/infra/negocio-en-objetos.md): its tables, everything or nothing, the key of each change, the clock, what is
// written down of it, erasing it, and the way in, which is off. The real Worker in workerd; without a database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after } from "node:test";
import { build } from "esbuild";
import { uid, worker } from "./_comparador.mjs";

const w = await worker(); after(() => w.stop());
const account = (id, more = {}) => ({ id, role: "professional", disabled: false, provider: true, banned: false, grant: { status: "active", expires_at: null }, name: "Persona Reservada", businessName: "Negocio Reservado", professional: null, ...more });
const session = (person, owner = person, at = Date.now()) => ({ person: { ...account(person), email: "reservado@example.test" }, owner: account(owner), readAt: at, paywall: false });
const call = (owner, command, args = {}, id = uid(), person = owner) => ({ owner, session: session(person, owner), command, id, args });
const hash = (n) => String(n).padStart(64, "a"), invite = (n = 1) => ({ email: `invitada${n}@example.test`, role: "member", codeHash: hash(n), locale: "es" });
const rows = (of, table) => of.sqlOf(`select * from ${table}`);

test("a business that nobody opened leaves nothing, and only its owner opens it", async () => {
  const owner = uid(), of = w.of(owner), stranger = uid();
  assert.equal((await of.ask(call(owner, "team.read", {}, uid(), stranger))).code, "42501");
  assert.deepEqual((await of.ask(call(owner, "team.workspace", {}, uid(), stranger))).value, null); assert.deepEqual((await of.ask(call(owner, "team.authorize", { method: "GET", path: "/api/pro/x" }, uid(), stranger))).value, { allowed: false, reason: "not_member" });
  assert.equal((await of.ask(call(owner, "team.accept", { codeHash: hash(1) }, uid(), stranger))).code, "42501"); assert.deepEqual(await of.outbox(), []);
  assert.deepEqual((await of.left()).tables, []);
  assert.equal((await of.ask(call(owner, "team.read"))).ok, true); assert.ok((await of.left()).tables.includes("clients"));
  // The object of one business does not answer for another.
  assert.equal((await of.ask(call(stranger, "team.read"))).code, "42501");
});

test("the tables go up by versions, and a version that fails leaves the previous one whole", async () => {
  const before = await worker([["migrations.ts", "= [axis, ", "= [axis]; void ["], ["commands.ts", "= { ...team, ", `= { "x": { write: false, route: ["GET", "/api/pro/x"], run: () => 1 }, ...team, `]]);
  try { const of = before.of(uid()), owner = uid(); assert.equal((await before.of(owner).ask(call(owner, "x"))).ok, true); const { tables } = await before.of(owner).left(); assert.ok(tables.includes("jobs") && !tables.includes("members")); assert.deepEqual((await of.left()).tables, []); } finally { await before.stop(); }
  const owner = uid(), of = w.of(owner); await of.ask(call(owner, "team.read"));
  // As it was with the first version, with something of its own.
  for (const undo of ["drop view covered", "drop trigger jobs_with_money", "drop trigger jobs_with_budget"]) await of.sqlOf(undo);
  for (const t of ["folder_access", "comparisons", "lead_answers", "job_opens", "hidden_documents", "job_covers", "recurring_made", "recurring_charges", "file_notes", "file_mention_notices", "file_mentions", "job_managers", "crew_file_events", "crew_files", "crew_notices", "crew_mentions", "crew_comments", "task_crew", "crew_notes", "crew_events", "crew_invites", "crew", "task_template_tags", "task_template_rows", "task_templates", "punch_items", "charge_items", "file_comment_events", "file_comments", "file_versions", "file_family_members", "file_families", "file_purges", "task_files", "task_comment_versions", "task_comments", "lead_import_rows", "lead_imports", "lead_snoozes", "budget_sync_actions", "budget_syncs", "budget_extra_actions", "budget_shares", "budget_extra", "budget_settings", "budget_actions", "budget_assignments", "budget_codes", "budget_state", "client_fiscal", "reminders", "plan_charges", "plan_client_notices", "plan_reminders", "plan_history", "plan_acceptances", "plan_items", "plan_revisions", "plans", "link_consents", "job_invites", "handovers", "handover_photos", "handover_drafts", "job_file_places", "job_folders", "message_reads", "messages", "expense_receipts", "expense_payments", "expense_details", "client_tags", "client_merges", "client_imports", "client_field_values", "client_channels", "client_extras", "client_fields", "notices", "notice_settings", "notice_channels", "notice_extras", "charge_delivery_events", "charge_deliveries", "job_views", "job_hub", "job_statuses", "job_tag_links", "job_details", "job_tags", "job_types", "contacts", "job_notes", "charge_settings", "allocations", "charges", "payment_receipts", "payment_details", "entries", "quote_jobs", "quote_answers", "quote_events", "quote_versions", "quotes", "issuer", "preferences", "tracking_events", "old_links", "tracking", "job_files", "timers", "time_entries", "activities", "job_costs", "expenses", "suppliers", "work_calendar", "job_milestones", "task_waits", "task_plans", "job_phases", "job_plans", "job_tasks", "lead_origins", "channels", "lead_tasks", "lead_tags", "lead_notes", "stages", "request_shelf", "request_stages", "preparation_events", "preparations", "reschedules", "request_events", "requests", "visit_settings", "booking_settings", "openings", "lead_jobs", "lead_assignments", "lead_followups", "leads", "member_roles", "custom_roles", "members", "invites", "module_denies"]) await of.sqlOf(`drop table ${t}`);
  for (const undo of ["drop trigger jobs_with_quote", "drop trigger jobs_with_costs", "drop index clients_identification", "drop index clients_page", "drop trigger jobs_from_lead", "alter table clients drop column search", "drop index jobs_time", "alter table jobs drop column starts_at", "alter table jobs drop column ends_at", "alter table jobs drop column booking_person"]) await of.sqlOf(undo);
  await of.sqlOf("update meta set value = '1' where key = 'version'"); await of.sqlOf("insert into clients(id, position, name, created_at, updated_at) values('uno', 1, 'x', 1, 1)");
  await of.sqlOf("create table custom_roles(estorbo text)"); await of.reopen();
  assert.equal((await of.ask(call(owner, "team.read"))).ok, false); assert.equal((await of.left()).tables.includes("members"), false, "nothing of the version that failed"); assert.equal((await of.sqlOf("select value from meta where key = 'version'"))[0].value, "1");
  await of.sqlOf("drop table custom_roles"); assert.equal((await of.ask(call(owner, "team.read"))).ok, true);
  assert.equal((await of.sqlOf("select value from meta where key = 'version'"))[0].value, "30"); assert.equal((await rows(of, "clients")).length, 1);
});

test("everything or nothing, and the same key once: repeated, at the same time, and cut in the middle", async () => {
  const owner = uid(), of = w.of(owner), one = call(owner, "team.invite", invite(1));
  const all = await Promise.all(Array.from({ length: 20 }, () => of.ask(one)));
  assert.equal(all.filter((a) => a.ok && !a.repeated).length, 1); assert.equal(all.filter((a) => a.repeated && a.value.replayed).length, 19); assert.equal((await rows(of, "invites")).length, 1); assert.equal((await rows(of, "events")).length, 1);
  // The order of the keys of what was sent is not another change; another value is.
  assert.equal((await of.ask({ ...one, args: Object.fromEntries(Object.entries(one.args).reverse()) })).repeated, true); assert.equal((await of.ask({ ...one, args: { ...one.args, role: "admin" } })).code, "22023"); assert.equal((await of.ask({ ...one, command: "team.remove" })).code, "22023");
  // Ten changes at once over the same revision: one is made.
  const roleId = uid(), saves = await Promise.all(Array.from({ length: 10 }, (_, n) => of.ask(call(owner, "roles.save", { roleId, revision: 0, name: `Rol ${n}`, baseRole: "member", capabilities: ["read"] })))); assert.deepEqual(saves.map((a) => (a.ok ? "ok" : a.code)).sort(), [...Array(9).fill("40001"), "ok"]);
  const shot = async () => JSON.stringify([await rows(of, "invites"), await rows(of, "events"), await rows(of, "receipts"), await rows(of, "outbox")]), before = await shot(), two = call(owner, "team.invite", invite(2));
  await of.sqlOf("create trigger corte before insert on receipts begin select raise(abort, 'disk'); end"); assert.deepEqual({ ...(await of.ask(two)) }, { ok: false, code: "23514", message: "A rule of the table refuses it" }); assert.equal(await shot(), before);
  await of.sqlOf("drop trigger corte"); assert.equal((await of.ask(two)).repeated, false); assert.equal((await rows(of, "invites")).length, 2);
});

test("one clock: the hour of the change, the end of an invitation and the end of Pro", async () => {
  const owner = uid(), guest = uid(), of = w.of(owner), hour = 3_600_000; await of.ask(call(owner, "team.invite", invite(1)));
  const later = (ms, c) => ({ ...c, session: { ...c.session, readAt: Date.now() + ms } }), accept = (ms) => { const c = later(ms, call(owner, "team.accept", { codeHash: hash(1) }, uid(), guest)); c.session.person.email = "invitada1@example.test"; return c; };
  await of.clock(72 * hour + 1000); assert.equal((await of.ask(accept(72 * hour + 1000))).code, "P0002"); assert.equal((await of.ask(call(owner, "team.read"))).code, "42501", "a session from before");
  await of.clock(71 * hour); const { value } = await of.ask(accept(71 * hour)); assert.ok(Math.abs(Date.parse(value.member.since) - Date.now() - 71 * hour) < 5000);
  const ends = later(71 * hour, call(owner, "team.read")); ends.session.owner.grant.expires_at = new Date(Date.now() + 70 * hour).toISOString(); assert.equal((await of.ask(ends)).code, "42501"); await of.clock(0);
});

test("what is written down of a request has no person, no business and no text", async () => {
  const owner = uid(), of = w.of(owner); await of.lines();
  await of.ask(call(owner, "team.invite", invite(7))); await of.ask(call(owner, "team.invite", invite(7))); await of.ask({ ...call(owner, "team.read"), command: "Persona Reservada" });
  await of.sqlOf("create trigger falla before insert on receipts begin select raise(abort, 'Persona Reservada'); end"); const failed = await of.ask(call(owner, "team.invite", invite(8))); assert.equal(JSON.stringify(failed).includes("Reservada"), false);
  const lines = (await of.lines()).map((l) => JSON.parse(l)); assert.equal(lines.length, 4); for (const l of lines) assert.deepEqual(Object.keys(l), ["core", "code", "repeated", "read", "written"]);
  assert.deepEqual(lines.map((l) => [l.core, l.code]), [["team.invite", "ok"], ["team.invite", "23505"], ["unknown", "22023"], ["team.invite", "23514"]]); assert.ok(lines[0].written > 0);
});

test("what the outside has to know leaves with the change, in order, and stays until it is said to have arrived", async () => {
  const owner = uid(), guest = uid(), of = w.of(owner); await of.ask(call(owner, "team.invite", invite(1))); const accept = call(owner, "team.accept", { codeHash: hash(1) }, uid(), guest); accept.session.person.email = "invitada1@example.test";
  const { value } = await of.ask(accept); await of.ask(call(owner, "team.remove", { memberId: value.member.id, revision: 1 }));
  const out = await of.outbox(); assert.deepEqual(out.map((o) => [o.topic, o.key, JSON.parse(o.value) && (JSON.parse(o.value).left ? "left" : (JSON.parse(o.value).role ?? "open"))]), [["invite", hash(1), "open"], ["invite", hash(1), null], ["member", guest, "member"], ["member", guest, "left"]]);
  await of.outboxDone(out[1].n); assert.equal((await of.outbox()).length, 2);
});

test("the tables refuse by themselves: cents that are not whole, more than what was paid, another client, a changed amount, a rewritten history", async () => {
  const owner = uid(), of = w.of(owner), no = async (sql, form) => assert.match(String(await of.refused("sqlOf", sql)), form, sql); await of.ask(call(owner, "team.invite", invite(1)));
  for (const n of [1, 2]) await of.sqlOf(`insert into clients(id, position, name, created_at, updated_at) values('c${n}', ${n}, 'x', 1, 1)`);
  const charge = (id, client, cents) => `insert into charges(id, client_id, kind, source_id, title, notes, receiver, basis, lines, total_cents, mark, revision, created_at, updated_at) values('${id}', '${client}', 'direct', '${id}', 'x', '', '{}', 'manual', '[]', ${cents}, '', 1, 1, 1)`;
  const entry = (id, client, kind, cents, back = "null", job = "null") => `insert into entries(id, client_id, job_id, kind, amount_cents, note, reversal_id, person, created_at) values('${id}', '${client}', ${job}, '${kind}', ${cents}, '', ${back}, 'x', 1)`, cover = (id, of, by, cents) => `insert into allocations(id, charge_id, payment_id, amount_cents, created_at) values('${id}', '${of}', '${by}', ${cents}, 1)`;
  for (const sql of [charge("a", "c1", 10000), charge("b", "c1", 5000), charge("z", "c2", 5000), entry("p", "c1", "payment", 12000)]) await of.sqlOf(sql);
  await no(charge("d", "c1", 10.5), /cannot store|constraint/); await no(charge("d", "nadie", 1), /FOREIGN KEY/); await no(entry("q", "c1", "payment", 0), /constraint/); await no(entry("q", "c1", "agreement", 5), /constraint/); await no(entry("q", "c1", "payment_void", 11999, "'p'"), /another thing/); await no(entry("q", "c2", "payment_void", 12000, "'p'"), /another thing/);
  await of.sqlOf(cover("1", "a", "p", 10000)); await no(cover("2", "b", "p", 2001), /over the payment/); await no(cover("2", "a", "p", 1), /over the charge/); await no(cover("2", "z", "p", 1), /over the charge/); await no(cover("2", "b", "p", 0), /constraint/); await of.sqlOf(cover("2", "b", "p", 2000));
  await no("update allocations set amount_cents = 1 where id = '1'", /written amount/); await no("update charges set total_cents = 9999 where id = 'a'", /under what was paid/); await no("update charges set client_id = 'c2' where id = 'a'", /under what was paid/); await no("update entries set amount_cents = 1", /history/); await no("update events set action = 'x'", /history/); await no("update receipts set result = '{}'", /history/);
  // Taken back, a payment covers nothing, once.
  await of.sqlOf("update allocations set voided_at = 2, void_reason = 'x' where id = '2'"); await no("update allocations set voided_at = null, void_reason = null where id = '2'", /written amount/); await of.sqlOf("update charges set total_cents = 1 where id = 'b'");
  await of.sqlOf("insert into jobs(id, position, client_id, client_name, service, stage, quote_id, created_at, updated_at) values('j', 1, 'c1', 'x', 'x', 'new', 'q', 1, 1)"); await no("insert into jobs(id, position, client_id, client_name, service, stage, quote_id, created_at, updated_at) values('k', 2, 'c1', 'x', 'x', 'new', 'q', 1, 1)", /UNIQUE/);
});

test("the account of the owner is deleted: nothing is left, and a request from before opens nothing", async () => {
  const owner = uid(), of = w.of(owner), before = call(owner, "team.invite", invite(1)); await of.ask(before);
  assert.equal(await of.refused("accountDeleted", { owner: uid(), person: owner }), "Another business"); assert.ok((await of.left()).tables.length); await of.accountDeleted({ owner, person: owner });
  const left = await of.left(); assert.deepEqual(left.tables, []); assert.ok(left.alarm > Date.now() + 3_000_000); assert.equal((await of.ask(before)).code, "42501"); assert.deepEqual((await of.left()).tables, []);
  await of.ring(); assert.deepEqual(await of.outbox(), []);
});

test("the way in is off: nobody asks who it is, no object is called; on, a cut is said and the same key does not repeat it", async () => {
  const out = await build({ stdin: { resolveDir: process.cwd(), loader: "ts", contents: `export * from "./src/lib/pro/core/client";` }, bundle: true, write: false, format: "esm" });
  globalThis[Symbol.for("__cloudflare-context__")] = { get env() { return globalThis.__env; } };
  const { askCore, coreOn, coreStatus } = await import(`data:text/javascript,${encodeURIComponent(out.outputFiles[0].text)}`), owner = uid(), id = uid(); let asked = 0, cut = true;
  const source = async () => { asked++; return session(owner); }, go = (more = {}) => askCore(source, { owner: null, command: "team.invite", id, args: invite(1), ...more });
  globalThis.__env = { NEGOCIO: { idFromName: (n) => n, get: (n) => ({ ask: async (c) => { const r = await w.of(n).ask(c); if (cut) throw new Error("cut"); return r; } }) } };
  delete process.env.PRO_NEGOCIO_DO; assert.equal(coreOn(), false); assert.equal((await go()).code, "unavailable"); assert.equal(asked, 0); assert.deepEqual((await w.of(owner).left()).tables, []);
  process.env.PRO_NEGOCIO_DO = "todos";
  try {
    assert.equal((await go()).code, "unavailable"); cut = false; assert.equal((await go()).repeated, true); assert.equal((await askCore(async () => null, { owner: null, command: "team.read" })).code, "signed_out");
    globalThis.__env = {}; assert.equal((await go()).code, "unavailable"); assert.equal(coreStatus("40001"), 409);
  } finally { delete process.env.PRO_NEGOCIO_DO; }
  // Nobody of the site calls it yet, and no workflow deploys it.
  const config = JSON.parse(readFileSync("wrangler.negocio.jsonc", "utf8").replace(/^\s*\/\/.*$/gm, "")); assert.equal(config.workers_dev, false); assert.deepEqual(config.migrations, [{ tag: "v1", new_sqlite_classes: ["Negocio"] }]); assert.equal(config.main, "cloudflare-worker-negocio.js");
  for (const f of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) assert.equal(readFileSync(f, "utf8").includes("NEGOCIO"), false);
});
