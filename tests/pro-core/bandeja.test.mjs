// Run: node --test tests/pro-core/bandeja.test.mjs
// The screen of requests: its list, what is put off until a day, what is brought from a file, and the routes that do not ask for a public profile. The same as the functions of
// the database, by command and by route with the switch off and on; who may; and nothing when the object is silent. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { day, offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions as before, ROUTES, states as beforeStates } from "./_comercial.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { site } from "./_sitio.mjs";

const again = (table) => `(select case when exists(select 1 from ${table} where owner_id=$1 and action_id=($2::jsonb->>'actionId')::uuid) then '{"replayed":true}'::jsonb else '{}'::jsonb end)`;
const sends = (name, table, action, kind = {}) => ({ owner, id, args }) => [`select ${name}($1,$2::jsonb)||${again(table)} v`, [owner, { ...kind, action, actionId: id, ...args }]];
const core = (action) => sends("pro_lead_private_core_mutate", "pro_lead_center_actions", action, { kind: "manual" }), stage = (action) => sends("pro_lead_private_stage_mutate", "pro_lead_center_catalog_actions", action), put = (name, action) => sends(name, "pro_lead_inbox_actions", action);
export const functions = {
  ...before,
  "inbox.list": ({ owner, args: a }) => ["select pro_lead_inbox_read_assigned($1,$2,$3,$4,$5,$6,$7::date,$8::date,$9,$10,$11) v", [owner, a.box ?? "active", a.stageId ?? null, a.q ?? "", a.service ?? null, a.channelId ?? null, a.from ?? null, a.to ?? null, a.after ?? null, a.snapshot ?? null, a.assignee ?? null]],
  "inbox.snooze_read": ({ owner, args }) => ["select pro_lead_snooze_read($1,$2,$3) v", [owner, args.kind, args.id]], "inbox.funnel": ({ owner, args }) => ["select pro_lead_inbox_funnel($1,$2::date,$3::date) v", [owner, args.from, args.to]],
  "inbox.imports": ({ owner, args }) => ["select pro_lead_imports_read($1,$2) v", [owner, args.after ?? null]], "inbox.preview": ({ owner, args }) => ["select pro_lead_import_preview($1,$2::jsonb) v", [owner, JSON.stringify(args.rows)]],
  "inbox.snooze": put("pro_lead_inbox_mutate", "snooze"), "inbox.wake": put("pro_lead_inbox_mutate", "wake"), "inbox.import": put("pro_lead_import_mutate", "import"), "inbox.undo_import": put("pro_lead_import_mutate", "undo_import"),
  "private.leads.list": ({ owner, args: a }) => ["select pro_lead_private_core_read($1,$2,$3,$4,$5,$6) v", [owner, a.status ?? "active", a.stageId ?? null, a.q ?? "", a.after ?? null, a.snapshot ?? null]],
  "private.leads.read": ({ owner, args }) => ["select pro_lead_private_core_detail($1,$2,$3) v", [owner, args.kind ?? "manual", args.id]], "private.leads.history": ({ owner, args }) => ["select pro_lead_private_core_history_read($1,$2,$3,$4) v", [owner, args.kind ?? "manual", args.id, args.after ?? null]],
  ...Object.fromEntries(["create", "update", "set_stage", "return_auto", "archive", "restore"].map((a) => [`private.leads.${a}`, core(a)])),
  "private.stages.read": ({ owner }) => ["select pro_lead_private_stage_catalog($1) v", [owner]], "private.stages.save": stage("stage_save"), "private.stages.reorder": stage("stage_reorder"), "private.stages.show": stage("stage_visibility"), "private.stages.retire": stage("stage_retire"),
  "private.leads.job": ({ owner, args }) => ["select pro_lead_commercial_work_context($1,$2) v", [owner, args.leadId]], "private.leads.convert": sends("pro_lead_commercial_work_convert", "pro_manual_lead_works", "convert"),
  "lead_quotes.capability": ({ owner }) => ["select pro_private_lead_quote_capability($1) v", [owner]], "lead_quotes.context": ({ owner, args }) => ["select pro_private_lead_quote_context($1,$2) v", [owner, args.leadId]], "lead_quotes.list": ({ owner, args }) => ["select pro_private_lead_quote_list($1,$2,$3) v", [owner, args.leadId, args.after ?? null]],
};
export const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)),
      snoozes: await rows("select kind,id::text lead_id,to_char(until_date,'YYYY-MM-DD') until,note,active::int active,revision from pro_lead_snoozes where owner_id=$1"), snoozed: await rows("select kind,id::text lead,action_id::text id,action,before_state before,after_state after from pro_lead_snooze_history where owner_id=$1"),
      imports: await rows("select id::text,file_name,total_rows,created_leads,created_clients,reused_clients,skipped_duplicates,revision,(undone_at is not null)::int undone,undo_action_id::text,archived_on_undo from pro_lead_imports where owner_id=$1"),
      importRows: await rows("select import_id::text,row_number,status,lead_id::text,client_id,client_created::int client_created from pro_lead_import_rows where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      snoozes: ["select kind, lead_id, until, note, active, revision from lead_snoozes"], snoozed: ["select replace(replace(entity, '_snooze', ''), 'lead', 'manual') kind, entity_id lead, id, action, before, after from events where entity in ('lead_snooze', 'request_snooze')"],
      imports: ["select id, file_name, total_rows, created_leads, created_clients, reused_clients, skipped_duplicates, revision, undone_at is not null undone, undo_action_id, archived_on_undo from lead_imports"], importRows: ["select * from lead_import_rows"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, snoozed: t.snoozed.map((r) => ({ ...r, before: JSON.parse(r.before), after: JSON.parse(r.after) })) };
  },
};
const c = await comparator({ functions, states }); await c.db.exec(ROUTES); after(async () => { await c.stop(); await c.db.close(); });

const forecast = { projectType: "", expectedStart: null, currency: "CRC", revenueCents: null, budgetCents: null, profitCents: null };
const lead = (clientId, title, more = {}) => ({ id: uid(), revision: 0, catalogRevision: 0, clientId, title, description: "", address: "", sourceLabel: "", forecast, stageMode: "automatic", stageId: null, ...more });
const row = (name, service, more = {}) => ({ name, email: "", phone: "", service, projectType: "", channel: "", address: "", description: "", ...more });
const snooze = (kind, id, revision, until, note = "Llamar luego") => ({ kind, id, revision, until, note });
/** The assignments are a map by the id of each one, which each half invents. */
const listed = (v) => (v.body?.assignments ? { ...v, body: { ...v.body, assignments: Object.values(v.body.assignments) } } : v);
const TABLES = ["clients", "leads", "stages", "lead_snoozes", "lead_imports", "lead_import_rows", "lead_jobs", "jobs", "events"];

part("scenes", () => {
  test("the list: its three boxes, its filters and its pages, as in the database", async () => {
    const b = await open(c), { go, owner } = b, booked = await b.asked(), own = lead(b.one.id, "Pintar la casa"), typed = lead(b.one.id, "Otra cosa", { forecast: { ...forecast, projectType: "Remodelación" } });
    assert.deepEqual((await go("inbox.list")).page.items.map((i) => i.id), [booked.id]);
    await go("private.leads.create", own); await go("private.leads.create", typed);
    const member = await b.member("member"); await go("leads.assign", { id: own.id, revision: 0, assigneeId: member.person }); const { channel } = await go("origins.channel", { channelId: "referral" }); await go("origins.assign", { kind: "manual", id: typed.id, revision: 0, channelId: "referral", channelRevision: channel.revision });
    const all = await go("inbox.list"); assert.deepEqual([all.inboxes.active, all.services.length, all.assignments[`manual:${own.id}`].assigneeId], [3, 3, member.person]);
    for (const args of [{ q: "pintar" }, { service: "REMODELACIÓN" }, { channelId: "referral" }, { channelId: "unspecified" }, { assignee: member.person }, { assignee: "unassigned" }, { from: day(0), to: day(0) }, { from: day(1) }, { to: day(-1) }, { stageId: "new" }, { stageId: "won" }, { box: "snoozed" }, { box: "archived" }]) await go("inbox.list", args);
    await b.no("inbox.list", {}, [[{ box: "otra" }, "22023"], [{ stageId: "nada" }, "22023"], [{ channelId: uid() }, "22023"], [{ from: day(1), to: day(0) }, "22023"], [{ from: "2026-02-30" }, "22023"], [{ q: "x".repeat(101) }, "22023"], [{ service: "x".repeat(161) }, "22023"], [{ assignee: "nadie" }, "22023"], [{ after: `manual:${own.id}` }, "22023"], [{ after: `manual:${own.id}`, snapshot: "0".repeat(32) }, "40001"]]);
    // What is put off is not of today; what is put away is not put off.
    await go("inbox.snooze", snooze("request", booked.id, 0, day(3))); await go("inbox.snooze", snooze("manual", own.id, 0, day(1))); await go("inbox.list"); assert.deepEqual((await go("inbox.list", { box: "snoozed" })).inboxes.snoozed, 2);
    await go("private.leads.archive", { id: own.id, revision: 1 }); await go("private.leads.archive", { kind: "request", id: booked.id, revision: 0 }); assert.equal((await go("inbox.list", { box: "archived" })).inboxes.archived, 2);
    for (let n = 0; n < 20; n++) await go("private.leads.create", lead(b.one.id, `Visita ${n}`));
    const first = await go("inbox.list"); assert.equal(first.page.items.length, 20); const next = await go("inbox.list", { after: first.page.nextCursor, snapshot: first.page.snapshotToken }); assert.equal(next.page.items.length, 1); assert.equal(next.page.nextCursor, null);
    await go("inbox.snooze", snooze("manual", typed.id, 0, day(9))); assert.equal(await go("inbox.list", { after: first.page.nextCursor, snapshot: first.page.snapshotToken }), "40001");
    await c.same(owner);
  });
  test("what is put off until a day, and seen again", async () => {
    const b = await open(c), { go, owner } = b, own = lead(b.one.id, "Techo"), booked = await b.asked(); await go("private.leads.create", own);
    for (const [kind, id] of [["manual", own.id], ["request", booked.id]]) {
      const base = snooze(kind, id, 0, day(2)); assert.deepEqual((await go("inbox.snooze_read", { kind, id })).history, []);
      await b.no("inbox.snooze", base, [[{ until: day(0) }, "22023"], [{ until: day(367) }, "22023"], [{ until: "2026-02-30" }, "22023"], [{ note: "x".repeat(501) }, "22023"], [{ note: "a\u0007b" }, "22023"], [{ revision: 1 }, "40001"], [{ id: uid() }, "P0002"], [{ kind: "otro" }, "22023"]]); assert.equal(await go("inbox.wake", { kind, id, revision: 0 }), "40001");
      await c.twice(owner, owner, "inbox.snooze", { ...base, until: day(366), note: "  Con\nlínea  " }); await go("inbox.snooze", { ...base, revision: 1 }); await c.twice(owner, owner, "inbox.wake", { kind, id, revision: 2 }); assert.equal(await go("inbox.wake", { kind, id, revision: 3 }), "40001");
      assert.equal((await go("inbox.snooze_read", { kind, id })).history.length, 3);
    }
    await go("private.leads.archive", { id: own.id, revision: 1 }); assert.equal(await go("inbox.snooze", snooze("manual", own.id, 3, day(1))), "40001");
    // The day comes by itself.
    await go("inbox.snooze", snooze("request", booked.id, 3, day(1))); assert.equal((await go("inbox.list")).inboxes.active, 0);
    const of = c.w.of(owner), ask = () => of.ask({ ...c.call(owner, owner, "inbox.list"), session: { ...c.session(owner, owner), readAt: Date.now() + 86_400_000 } }); await of.clock(86_400_000); try { const r = await ask(); assert.ok(r.ok, r.message); assert.deepEqual([r.value.inboxes.active, r.value.snoozes[0].snoozed, r.value.snoozes[0].active], [1, false, true]); } finally { await of.clock(0); }
    await go("leads.delete", { leadId: own.id }); assert.equal(await go("inbox.snooze_read", { kind: "manual", id: own.id }), "P0002");
  });
  test("how many became a job", async () => {
    const b = await open(c), { go } = b, one = lead(b.one.id, "Cerca"), two = lead(b.one.id, "Portón"), period = { from: day(-1), to: day(1) }; assert.equal((await go("inbox.funnel", period)).conversionRate, null);
    await go("private.leads.create", one); await go("private.leads.create", two); await b.asked(); await go("private.leads.job", { leadId: one.id }); await go("private.leads.convert", { leadId: one.id, leadRevision: 1, workId: uid() });
    const f = await go("inbox.funnel", period); assert.deepEqual([f.received, f.converted, f.conversionRate], [3, 2, 66.7]); await go("inbox.snooze", snooze("manual", two.id, 0, day(1))); await go("private.leads.archive", { id: one.id, revision: 1 }); await go("inbox.funnel", period); await go("inbox.funnel", { from: day(1), to: day(1) });
    await b.no("inbox.funnel", period, [[{ from: day(2) }, "22023"], [{ from: "2000-01-01" }, "22023"], [{ to: null }, "22023"]]);
  });
  test("what is brought from a file, row by row, and undone", async () => {
    const b = await open(c), { go, owner } = b, booked = await b.asked("Persona Que Pide"), old = lead(b.one.id, "Pintura"); await go("private.leads.create", old);
    const bad = [row("", "", {}), row("x".repeat(161), "y".repeat(161), { email: "no", phone: "12" }), row("A", "B", { phone: "abc", projectType: "x".repeat(81), address: "x".repeat(501), description: "x".repeat(2001) }), row("A\tB", "C", { phone: "8888-1111", description: "con\nlínea\u0007" }), row("Uno", "C", { phone: "+506 8888 1111", channel: "Nada" })]; await go("inbox.preview", { rows: bad });
    const rows = [row("Nueva Persona", "Jardín", { email: " NUEVA@Example.test ", channel: "recomendación", description: "Grande\nfrente" }), row("Clienta Prueba", "Techo", { phone: "+506 8888-0000" }), row("Clienta Prueba", " pintura", { email: "CLIENTA@example.test" }), row("Otra", "Piso", { phone: "7000 1234", projectType: "Casa", address: "Atenas" })];
    assert.deepEqual((await go("inbox.preview", { rows })).rows.map((r) => r.status), ["new", "existing_client", "duplicate", "new"]);
    const file = { fileName: " lista.csv ", rows }, id = uid(); assert.equal((await go("inbox.imports")).total, 0); for (const [extra, code] of [[{ rows: bad }, "22023"], [{ rows: [] }, "22023"], [{ rows: [{ name: "x" }] }, "22023"], [{ fileName: " " }, "22023"], [{ fileName: "a\nb" }, "22023"], [{ rows: [row("Uno", "C", { phone: "8888-1111", channel: "Nada" })] }, "40001"]]) assert.equal(await go("inbox.import", { ...file, ...extra }), code);
    const made = await c.twice(owner, owner, "inbox.import", file, id); assert.deepEqual([made.import.createdLeads, made.import.createdClients, made.import.skippedDuplicates], [3, 2, 1]); await go("inbox.list"); await go("inbox.imports");
    // Again, everything is there; one that somebody touched is not undone, and the clients stay.
    assert.deepEqual((await go("inbox.preview", { rows })).summary.duplicate, 4); const mine = (await go("private.leads.list")).items.filter((i) => ["Jardín", "Piso", "Techo"].includes(i.manual?.title)), touched = mine.find((i) => i.manual.title === "Piso"), gone = mine.find((i) => i.manual.title === "Techo");
    await go("inbox.snooze", snooze("manual", touched.id, 0, day(1))); await go("leads.delete", { leadId: gone.id }); assert.equal(await go("inbox.undo_import", { importId: id, revision: 2 }), "40001"); assert.equal(await go("inbox.undo_import", { importId: uid(), revision: 1 }), "P0002");
    assert.equal((await c.twice(owner, owner, "inbox.undo_import", { importId: id, revision: 1 })).archived, 1); assert.equal(await go("inbox.undo_import", { importId: id, revision: 2 }), "40001"); await go("inbox.imports"); await go("private.leads.history", { id: old.id });
    for (let n = 0; n < 21; n++) await go("inbox.import", { fileName: `l${n}.csv`, rows: [row("Clienta Prueba", `S${n}`, { phone: "88880000" })] }); const page = await go("inbox.imports"); assert.equal((await go("inbox.imports", { after: page.nextCursor })).items.length, 2); assert.equal(await go("inbox.imports", { after: uid() }), "40001"); void booked;
  });
  test("a business without a public profile writes its own down, orders its stages and makes a job", async () => {
    const owner = await c.business({ businessName: "" }), go = (command, args = {}, id) => c.step(owner, owner, command, args, id), one = { id: uid(), name: "Clienta", email: "", phone: "", notes: "", archived: false }; await go("clients.save", { mode: "create", revision: 0, row: one });
    const own = lead(one.id, "Muebles"); assert.equal(await go("leads.create", own), "42501"); assert.equal(await go("stages.read"), "42501"); await c.twice(owner, owner, "private.leads.create", own); await go("private.leads.list"); await go("inbox.list"); assert.equal((await go("lead_quotes.capability")).reason, "issuer_required");
    const st = uid(), saved = await c.twice(owner, owner, "private.stages.save", { catalogRevision: 0, stageId: st, name: "Visitar" }); await go("private.stages.read"); await go("private.leads.set_stage", { id: own.id, revision: 1, catalogRevision: 1, stageId: st }); await go("private.stages.reorder", { catalogRevision: 1, stageIds: [st, ...saved.catalog.stages.map((s) => s.id).filter((s) => s !== st)] }); await go("private.stages.show", { catalogRevision: 2, stageId: st, hidden: true, reassignToId: "new" }); await go("private.stages.retire", { catalogRevision: 3, stageId: st, reassignToId: "connected" });
    const l = (await go("private.leads.read", { id: own.id })).item.manual; await go("private.leads.return_auto", { id: own.id, revision: l.revision, catalogRevision: 4 }); const { catalogRevision: _, stageId: __, stageMode: ___, ...more } = own; await go("private.leads.update", { ...more, revision: l.revision + 1, title: "Muebles de cocina" });
    await go("lead_quotes.context", { leadId: own.id }); await go("lead_quotes.list", { leadId: own.id }); assert.equal(await go("lead_quotes.list", { leadId: uid() }), "P0002"); await go("private.leads.archive", { id: own.id, revision: l.revision + 2 }); assert.equal(await go("lead_quotes.context", { leadId: own.id }), "40001"); await go("private.leads.restore", { id: own.id, revision: l.revision + 3 });
    await go("private.leads.job", { leadId: own.id }); await c.twice(owner, owner, "private.leads.convert", { leadId: own.id, leadRevision: l.revision + 4, workId: uid() }); await go("private.leads.history", { id: own.id }); await go("inbox.list");
  });
  test("another account cannot, nor who left, nor whoever only looks", async () => {
    const b = await open(c), { go, owner } = b, own = lead(b.one.id, "Baño"); await go("private.leads.create", own); const id = uid(), K = { kind: "manual", id: own.id }, rows = [row("Alguien", "Algo", { phone: "7000-0000" })]; await go("inbox.import", { fileName: "a.csv", rows }, id);
    await whoMay(c, owner, [
      ["inbox.list", {}, "read_only"], ["inbox.snooze_read", K, "read_only"], ["inbox.funnel", { from: day(0), to: day(0) }, "read_only"], ["inbox.imports", {}, "read_only"], ["inbox.preview", { rows }, "member"], ["inbox.snooze", snooze("manual", own.id, 0, day(1)), "member"], ["inbox.wake", { ...K, revision: 0 }, "member"], ["inbox.import", { fileName: "b.csv", rows }, "member"], ["inbox.undo_import", { importId: id, revision: 1 }, "member"],
      ["private.leads.list", {}, "read_only"], ["private.leads.read", K, "read_only"], ["private.leads.history", K, "read_only"], ["private.leads.create", lead(b.one.id, "Otro"), "member"], ["private.leads.archive", { id: own.id, revision: 1 }, "member"], ["private.leads.job", { leadId: own.id }, "read_only"], ["private.leads.convert", { leadId: own.id, leadRevision: 1, workId: uid() }, "member"], ["private.stages.read", {}, "read_only"], ["private.stages.save", { catalogRevision: 0, stageId: uid(), name: "X" }, "member"], ["lead_quotes.capability", {}, "read_only"], ["lead_quotes.context", { leadId: own.id }, "read_only"], ["lead_quotes.list", { leadId: own.id }, "read_only"],
    ], TABLES);
  });
  test("by their routes, off and on", async () => {
    const all = site(c), NAMES = ["lead-inboxes", "lead-private-core", "lead-private-stages", "lead-private-work", "lead-private-quotes"], [I, C, S, W, Q] = NAMES, s = await all.load(NAMES.map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""));
    const b = await open(c), { owner } = b, booked = await b.asked(), stranger = await c.business(), not = { person: stranger, owner: stranger };
    await offAndOn({ all, s, owner, least: 25, w: c.w, plain: listed, day: async (h) => {
      const made = { action: "create", kind: "manual", actionId: uid(), ...lead(b.one.id, "Pared") }, st = uid(), work = uid(), ok = async (r) => { const v = await r; assert.equal(v.status, 200, JSON.stringify(v.body)); return v.body; }, K = { kind: "manual", id: made.id };
      await ok(h.post(C, made)); await ok(h.post(C, made)); assert.equal((await h.post(C, { ...made, title: "Otra" })).status, 400); await ok(h.get(C, { view: "action", actionId: made.actionId })); await ok(h.get(C, { view: "action", actionId: uid() })); await ok(h.get(C)); await ok(h.get(C, { view: "catalog" })); await ok(h.get(C, { view: "detail", ...K })); await ok(h.get(C, { view: "history", ...K })); assert.equal((await h.get(C, { view: "detail", kind: "manual", id: uid() })).status, 404);
      const save = { action: "stage_save", actionId: uid(), catalogRevision: 0, stageId: st, name: "Visitar" }; await ok(h.post(S, save)); await ok(h.get(S)); await ok(h.get(S, { view: "action", actionId: save.actionId })); assert.equal((await h.post(S, { ...save, actionId: uid() })).status, 409);
      await ok(h.get(I, { view: "list" })); await ok(h.get(I, { view: "list", box: "archived", stageId: st })); await ok(h.get(I, { view: "funnel", from: day(-1), to: day(0) })); const z = { action: "snooze", actionId: uid(), ...snooze("manual", made.id, 0, day(2)) }; await ok(h.post(I, z)); await ok(h.post(I, z)); await ok(h.get(I, { view: "snooze", ...K })); await ok(h.get(I, { view: "action", actionId: z.actionId })); await ok(h.get(I, { view: "action", actionId: uid() })); assert.equal((await h.post(I, { ...z, actionId: uid() })).status, 409);
      await ok(h.get(I, { view: "list", box: "snoozed" })); await ok(h.post(I, { action: "wake", actionId: uid(), kind: "manual", id: made.id, revision: 1 }));
      const csv = "nombre,telefono,servicio,canal\nNueva,7000-1111,Jardín,Recomendación\n", bring = { action: "import", actionId: uid(), fileName: "lista.csv", csv }; await ok(h.post(I, { action: "preview", fileName: "lista.csv", csv })); assert.equal((await h.post(I, { action: "preview", fileName: "x.csv", csv: "a,b\n1,2" })).status, 400); await ok(h.post(I, bring)); await ok(h.get(I, { view: "imports" })); await ok(h.get(I, { view: "action", actionId: bring.actionId })); await ok(h.post(I, { action: "undo_import", actionId: uid(), importId: bring.actionId, revision: 1 }));
      await ok(h.get(Q, { view: "capability" })); await ok(h.get(Q, { view: "context", leadId: made.id })); await ok(h.get(Q, { view: "list", leadId: made.id })); await ok(h.get(Q, { view: "action", actionId: uid() }));
      await ok(h.get(W, { view: "context", leadId: made.id })); await ok(h.get(W, { view: "mapping", leadId: made.id })); const turn = { action: "convert", actionId: uid(), leadId: made.id, leadRevision: 1, workId: work }; await ok(h.post(W, turn)); await ok(h.get(W, { view: "action", actionId: turn.actionId })); await ok(h.get(W, { view: "mapping", leadId: made.id }));
      await ok(h.post(C, { action: "archive", kind: "request", actionId: uid(), id: booked.id, revision: 0 })); await ok(h.get(I, { view: "list", box: "archived" }));
      // Another account by all the doors finds nothing of this one.
      assert.deepEqual((await ok(h.get(I, { view: "list" }, not))).page.items, []); for (const r of [await h.get(I, { view: "snooze", ...K }, not), await h.post(I, { ...z, actionId: uid() }, not), await h.get(C, { view: "detail", ...K }, not), await h.post(C, { action: "archive", kind: "manual", actionId: uid(), id: made.id, revision: 1 }, not), await h.get(W, { view: "context", leadId: made.id }, not), await h.post(W, { ...turn, actionId: uid(), workId: uid() }, not), await h.get(Q, { view: "context", leadId: made.id }, not)]) assert.ok(r.status >= 400 && r.status < 500, JSON.stringify(r));
      return [["get", I, { view: "list" }], ["get", I, { view: "imports" }], ["post", I, { ...z, actionId: uid() }], ["get", C], ["post", C, { ...made, actionId: uid() }], ["get", S], ["post", S, { ...save, actionId: uid() }], ["get", W, { view: "context", leadId: made.id }], ["get", Q, { view: "capability" }]];
    } });
  });
});
part("mistakes", () => {
  const MISTAKES = [
    ["inbox.ts", "s.until > dayInCostaRica(ctx.now)", "s.until >= dayInCostaRica(ctx.now + 86400000 * 3)"], ["inbox.ts", "revision = revision + 1, updated_at = excluded.updated_at\", kind, id, next.until", "updated_at = excluded.updated_at\", kind, id, next.until"],
    ["opportunity.ts", "delete from lead_import_rows where lead_id = ?", "delete from lead_import_rows where lead_id is null and lead_id = ?"],
  ];
  for (const change of MISTAKES) test(`the comparator notices: ${change[1].slice(0, 40)}`, async () => {
    const k = await comparator({ functions, states, changes: [change] }); await k.db.exec(ROUTES);
    try {
      await assert.rejects(async () => {
        const b = await open(k), { go } = b, own = lead(b.one.id, "Techo"); await go("private.leads.create", own); await go("inbox.snooze", snooze("manual", own.id, 0, day(1))); await go("inbox.snooze", snooze("manual", own.id, 1, day(2)));
        const id = uid(); await go("inbox.import", { fileName: "a.csv", rows: [row("Clienta Prueba", "Piso", { phone: "88880000" })] }, id); const l = (await go("private.leads.list", { q: "piso" })).items[0]; await go("leads.delete", { leadId: l.id });
      }, /another answer|other rows/);
    } finally { await k.stop(); await k.db.close(); }
  });
});
