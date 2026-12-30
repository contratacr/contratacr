// Run: node --test tests/pro-core/pase.test.mjs
// A whole business goes from the database to its object, is used there and comes back (docs/infra/negocio-en-objetos.md, section 8), on an in-memory Postgres with the
// shipped migrations. The same with the scenes of every other file: PASE=1 PARTE=scenes node --test tests/pro-core/*.test.mjs. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { build } from "esbuild";
import { comparator, uid, worker } from "./_comparador.mjs";
import { functions, ROUTES, states } from "./_pantallas.mjs";
import { part } from "./_partes.mjs";
import { equal, roundTrip, rowsOf, transfer } from "./_pase.mjs";

const c = await comparator({ functions, states }), t = await transfer(), made = [], object = async () => { const w = await worker(); made.push(w); return w; };
await c.db.exec(ROUTES);
after(async () => { for (const w of made) await w.stop(); await c.stop(); await c.db.close(); });
const day = (n) => new Date(Date.now() - 6 * 3_600_000 + n * 86_400_000).toISOString().slice(0, 10);

/** A business with something of each thing, on the two sides. */
async function open() {
  const owner = await c.business(), go = (command, args = {}, id) => c.step(owner, owner, command, args, id), one = { id: uid(), name: "Clienta Prueba", email: "clienta@example.test", phone: "8888-0000", notes: "Dijo \"mañana\", y 'pronto'\\", archived: false }, job = "trabajo-a";
  await go("clients.save", { mode: "create", revision: 0, row: one });
  await go("agenda.save", { revision: 1, work: { id: job, client: one.name, clientId: one.id, service: "Pintar la sala", stage: "new", start: `${day(1)}T09:00:00-06:00`, end: `${day(1)}T11:00:00-06:00`, cancelled: false } });
  await go("ledger.record", { clientId: one.id, workId: job, kind: "agreement", amountCents: 500_000, revision: 2 }); const paid = uid(); await go("ledger.record", { clientId: one.id, workId: job, kind: "payment", amountCents: 1_000, note: "Abono", revision: 3 }, paid);
  await go("ledger.record", { clientId: one.id, workId: job, kind: "payment_void", entryId: paid, note: "Era de otro", revision: 4 });
  await go("jobdetails.save", { workId: job, revision: 0, color: "teal", typeId: null, code: "OBRA-1", budgetCents: null, address: null, billingAddress: null, shippingAddress: null, defaultVatCode: null, tags: ["Urgente"] });
  const s = await go("charges.source", { kind: "work", sourceId: job }); await go("charges.create", { kind: "work", sourceId: job, clientId: one.id, fingerprint: s.fingerprint, title: "Cobro de la sala", notes: "", receiver: s.receiver });
  return { owner, go, one, job };
}
const here = await open(), { owner, one, job } = here;
const asks = (w, extra = {}) => async (command, args = {}, id) => { const a = await w.of(owner).ask({ ...c.call(owner, owner, command, args, id), ...extra }); assert.equal(a.ok, true, `${command}: ${a.message}`); return a.value; };

/** What stands on something that travels and stays, and stops nobody. */
const KEPT = [
  // Goes on being used from the database: the products, the library of the business and its people, the suppliers and the public profile.
  "pro_products", "pro_product_details", "pro_company_file_copies", "pro_company_folder_access", "pro_company_vendor_profiles", "pro_company_vendor_history", "pro_portfolio_publications", "pro_time_activity_defaults",
  // It travels in another way, or its row cannot travel and `left` says it.
  "pro_invoice_draft_copies", "pro_lead_origin_creates", "pro_project_catalog_history", "pro_invoice_materials", "pro_movements", "pro_quote_links", "pro_time_clock_details",
  // Of something that already keeps the business in the database.
  "pro_quote_line_decision_history", "pro_subcontractor_access", "pro_subcontractor_comments", "pro_work_allowance_surcharges", "pro_work_selection_areas", "pro_work_selection_history", "pro_work_takeoff_history", "pro_mood_board_history", "pro_estimate_proposal_history", "pro_estimate_proposal_snapshots", "pro_daily_log_duplicates",
  // Only what was done once: nothing is asked of it again. A quote given by a code that nobody used has to be sent by a link.
  "pro_estimate_schedule_runs", "pro_private_estimate_destination_copies", "pro_private_estimate_publication_copies", "pro_private_estimate_publication_invites", "pro_email_outbox", "pro_inbox_messages", "pro_lead_attributions",
];
part("scenes", () => {
  test("there and back without a change; used there, only what changed comes back", async () => {
    const w = await object(); await roundTrip({ t, q: c.q, db: c.db, states, owner, fresh: w, native: c.w });
    const go = asks(w), rows = await rowsOf(c.q, t, owner), changed = async () => { const { tables } = await w.of(owner).everything({ owner }); return { tables, ...t.compare(rows, tables, owner, Date.now()) }; };
    await go("clients.save", { mode: "edit", revision: 5, row: { ...one, phone: "7777-0000" } });
    const two = { ...one, id: uid(), name: "O'Brien \\ hijos", email: "", notes: "" }; await go("clients.save", { mode: "create", revision: 6, row: two });
    await go("jobdetails.save", { workId: job, revision: 1, color: null, typeId: null, code: "OBRA-1", budgetCents: 100, address: "Atenas", billingAddress: null, shippingAddress: null, defaultVatCode: null, tags: [] });
    await go("charges.create_direct", { clientId: one.id, title: "Visita", notes: "", lines: [{ kind: "service", productId: null, sku: "", description: "Visita", unit: "h", cabys: "", quantity: "1.5", unitPrice: "10000.00001", discountType: "amount", discount: "0", discountReason: "", taxTreatment: "vat", taxRate: "13" }] });
    const { tables, differences } = await changed(), said = t.counted(differences);
    assert.equal(said["pro_clients update"], 1); assert.equal(said["pro_clients insert"], 1); assert.equal(said["pro_project_tag_links delete"], 1); assert.equal(said["pro_invoice_drafts insert"], 1); assert.equal(said["pro_work update"], undefined);
    assert.deepEqual(differences.find((d) => d.table === "pro_clients" && d.what === "update").after, { phone: "7777-0000" }, "only the column that changed");
    // What was brought and used is not covered by another arrival.
    const again = t.toObject(rows, owner, Date.now()); assert.equal((await w.of(owner).receive({ owner, tables: again.tables, version: t.MIGRATIONS.length })).why, "used");
    await c.db.exec(t.backSql(differences, tables, owner));
    equal(await states.object((queries) => w.of(owner).tables(queries), owner), await states.postgres(c.q, owner), "back"); assert.deepEqual(t.compare(await rowsOf(c.q, t, owner), tables, owner, Date.now()).differences, []);
    // Erased, it may go again.
    await w.of(owner).erase({ owner }); assert.equal(await w.of(owner).everything({ owner }), null); const now = await rowsOf(c.q, t, owner), next = t.toObject(now, owner, Date.now()); assert.equal((await w.of(owner).receive({ owner, tables: next.tables, version: t.MIGRATIONS.length })).ok, true);
    // Not used, it may arrive again over itself, and it is not written twice.
    assert.equal((await w.of(owner).receive({ owner, tables: next.tables, version: t.MIGRATIONS.length })).ok, true); assert.deepEqual(t.compare(now, (await w.of(owner).everything({ owner })).tables, owner, Date.now()).differences, []);
  });
  test("one row that does not fit, another version or another business: nothing stays", async () => {
    const w = await object(), of = w.of(owner), { tables } = t.toObject(await rowsOf(c.q, t, owner), owner, Date.now()), version = t.MIGRATIONS.length;
    for (const [bad, why] of [[{ owner, tables: { ...tables, jobs: [{ ...tables.jobs[0], stage: "otra" }] }, version }, "rows"], [{ owner, tables: { ...tables, clients: [] }, version }, "rows"], [{ owner, tables: { ...tables, nada: [] }, version }, "rows"], [{ owner, tables, version: version - 1 }, "newer"], [{ owner: uid(), tables, version }, "used"]]) {
      assert.equal((await of.receive(bad)).why, why); assert.equal(await of.everything({ owner }), null);
    }
  });
  test("coming back that would leave a row on nothing is undone whole", async () => {
    const all = await rowsOf(c.q, t, owner), { tables } = t.toObject(all, owner, Date.now()), broken = { ...tables, clients: tables.clients.filter((r) => r.id !== one.id).map((r) => ({ ...r, name: "Otro nombre" })) }, sql = t.backSql(t.compare(all, broken, owner, Date.now()).differences, broken, owner);
    await assert.rejects(c.db.exec(sql), /Coming back leaves/); await c.db.exec("rollback"); assert.deepEqual(await rowsOf(c.q, t, owner), all);
  });
  test("every table that stands on what travels is in the map, keeps the business in the database, or is here with its reason", async () => {
    const rows = await c.q("select distinct a.conrelid::regclass::text t, a.confrelid::regclass::text b from pg_constraint a where a.contype='f' and a.conrelid::regclass::text like 'pro\\_%' and a.confrelid::regclass::text like 'pro\\_%'", []), on = (n) => rows.filter((r) => r.t === n).map((r) => r.b);
    const covered = (n, seen = []) => !seen.includes(n) && (n in t.ELSEWHERE || n in t.OF_A_QUOTE || on(n).some((b) => !t.TABLES.has(b) && covered(b, [...seen, n]))), loose = [...new Set(rows.filter((r) => t.TABLES.has(r.b) && !t.TABLES.has(r.t) && !covered(r.t)).map((r) => r.t))].filter((n) => !/_(actions|requests|receipts)$/.test(n)).sort();
    assert.deepEqual(loose, KEPT.sort(), "a new one: give it a place in transfer.ts, or say in KEPT why not");
  });
  test("what has no place in the object stays, with what stands on it, and is not touched when coming back", async () => {
    const quote = uid(), payment = uid(), all = await rowsOf(c.q, t, owner), draft = all.pro_invoice_drafts.at(-1), at = new Date().toISOString();
    const rows = { ...all, pro_invoice_drafts: [...all.pro_invoice_drafts, { ...draft, id: quote, source_kind: "quote", source_id: quote }], pro_invoice_payments: [...all.pro_invoice_payments, { user_id: owner, id: payment, client_id: one.id, work_id: null, entry_id: null, amount_cents: 100, received_on: day(0), method: "cash", reference: "", created_at: at }], pro_invoice_payment_applications: [...all.pro_invoice_payment_applications, { user_id: owner, id: payment, draft_id: quote, payment_id: payment, amount_cents: 100, created_at: at }] };
    const { tables, left } = t.toObject(rows, owner, Date.now()); assert.deepEqual(left.map((l) => [l.table, l.rows]), [["pro_invoice_drafts", 1], ["pro_invoice_payment_applications", 1]]);
    const w = await object(); assert.equal((await w.of(owner).receive({ owner, tables, version: t.MIGRATIONS.length })).ok, true); assert.deepEqual(t.compare(rows, (await w.of(owner).everything({ owner })).tables, owner, Date.now()).differences, []);
  });
  test("by its route: not there when off, only for the administration, and never over a business that is open", async () => {
    const w = await object(), stubs = { "@/lib/auth/admin": "export const getApiAdmin = async () => globalThis.pase.admin;", "@/lib/supabase/admin": "export const createAdminClient = () => globalThis.pase.db;", "@/lib/moderation/admin": 'export const privateHeaders = { "Cache-Control": "no-store" };', "next/server": "export const NextResponse = Response;" };
    const out = await build({ entryPoints: ["src/app/api/admin/negocio-en-objetos/route.ts"], bundle: true, write: false, format: "esm", platform: "node", plugins: [{ name: "stubs", setup(b) { b.onResolve({ filter: /.*/ }, ({ path }) => (path in stubs ? { path, namespace: "stub" } : undefined)); b.onLoad({ filter: /.*/, namespace: "stub" }, ({ path }) => ({ contents: stubs[path] })); } }] });
    // The database as the site asks for it: a table, whose, in order and by pages.
    let moved = 0; const from = (name) => { const wanted = []; let by = [], limit = [0, 999], cols = "*"; const run = async () => { try { const values = wanted.map(([, , v]) => v), where = wanted.map(([k, op], n) => (op === "in" ? `"${k}"::text = any($${n + 1})` : `"${k}" ${op === "neq" ? "<>" : "="} $${n + 1}`)).join(" and "); const rows = (await c.q(`select to_jsonb(whole) r${cols === "*" ? "" : `, "${cols}"`} from ${name} whole where ${where}${by.length ? ` order by ${by.map((k) => `"${k}"`).join()}` : ""} offset ${limit[0]} limit ${limit[1] - limit[0] + 1}`, values)).map((r) => r.r); if (name === "pro_clients" && moved) rows[0].name += moved++; return { data: rows, error: null }; } catch (e) { return { data: null, error: { code: e.code } }; } };
      const q = { select: (k) => { cols = k; return q; }, eq: (k, v) => { wanted.push([k, "eq", v]); return q; }, in: (k, v) => { wanted.push([k, "in", v]); return q; }, neq: (k, v) => { wanted.push([k, "neq", v]); return q; }, order: (k) => { by.push(k); return q; }, limit: (n) => { limit = [0, n - 1]; return run(); }, range: (a, b) => { limit = [a, b]; return run(); } }; return q; };
    globalThis.pase = { admin: true, db: { from } }; const context = Symbol.for("__cloudflare-context__"), before = globalThis[context], value = process.env.PRO_NEGOCIO_DO; globalThis[context] = { env: { NEGOCIO: { idFromName: (n) => n, get: (n) => w.of(n) } } };
    try {
      const { POST } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`), ask = async (action, more = {}, origin = "https://sitio.test") => { const r = await POST(new Request("https://sitio.test/api/admin/negocio-en-objetos", { method: "POST", headers: { origin }, body: JSON.stringify({ owner, action, ...more }) })); return [r.status, r.status === 404 && !r.headers.get("content-type")?.includes("json") ? null : await r.json()]; };
      delete process.env.PRO_NEGOCIO_DO; assert.equal((await ask("go"))[0], 404); process.env.PRO_NEGOCIO_DO = "pase";
      globalThis.pase.admin = false; assert.equal((await ask("go"))[0], 403); globalThis.pase.admin = true; assert.equal((await ask("go", {}, "https://otro.test"))[0], 403); assert.equal((await ask("otra"))[0], 400); assert.equal((await ask("go", { owner: "x" }))[0], 400);
      assert.equal((await ask("compare"))[1].error, "not_there"); moved = 1; assert.equal((await ask("go"))[1].error, "changed_meanwhile"); moved = 0;
      // What only the whole mode has keeps it in the database, and it says so. The products stay there for everybody: they stop nobody.
      const only = "delete from pro_lead_close_dates where owner_id=$1"; await c.q("insert into pro_lead_close_dates(owner_id,kind,lead_id,close_on) values($1,'manual',gen_random_uuid(),current_date)", [owner]); await c.q("insert into pro_products(user_id,id,sku,name,stock,minimum,cost,price,archived) values($1,'p1','','Pintura',0,0,0,0,false)", [owner]); { const [status, body] = await ask("go"); assert.equal(status, 409); assert.equal(body.error, "it_waits"); assert.deepEqual(body.missing, ["fechas de cierre de solicitudes"]); assert.equal(body.message, "Este negocio se queda en la base porque usa partes que su objeto no tiene: fechas de cierre de solicitudes. No se movió nada."); assert.equal((await ask("compare"))[1].error, "not_there"); } await c.q(only, [owner]);
      const [status, body] = await ask("go"); assert.equal(status, 200, JSON.stringify(body)); assert.equal(body.tables.clients, 2);
      const same = (await ask("compare"))[1]; assert.equal(same.same, true); assert.equal(same.used, false); assert.match((await ask("back"))[1].sql, /^-- Nothing changed/);
      await asks(w)("clients.save", { mode: "edit", revision: 7, row: { ...one, phone: "6666-0000" } }); const other = (await ask("compare"))[1]; assert.deepEqual(other.differences["pro_clients update"], 1); assert.ok(!JSON.stringify(other).includes("6666"), "it says how many, not what"); assert.match((await ask("back"))[1].sql, /6666-0000/); assert.equal((await ask("go", { anyway: true }))[1].error, "used");
      process.env.PRO_NEGOCIO_DO = "todos"; for (const action of ["go", "erase"]) assert.equal((await ask(action, { anyway: true }))[1].error, "switch_on"); assert.equal((await ask("compare"))[0], 200);
      process.env.PRO_NEGOCIO_DO = "pase"; assert.equal((await ask("erase"))[0], 200); assert.equal((await ask("compare"))[0], 404);
    } finally { delete globalThis.pase; globalThis[context] = before; if (value === undefined) delete process.env.PRO_NEGOCIO_DO; else process.env.PRO_NEGOCIO_DO = value; }
  });
});

part("mistakes", () => {
  const FILE = "transfer.ts";
  for (const [name, change] of [
    ["a column that goes to another", [FILE, "phone notes archived:b identification", "phone=notes notes=phone archived:b identification"]],
    ["the lines of a quote or a charge that are forgotten", [FILE, 'for (const [id, lines] of grouped(all.rows(TAKEN), "draft_id"))', "for (const [id, lines] of [])"]],
    ["yes and no the other way round", [FILE, "typeof v === \"boolean\" ? Number(v)", "typeof v === \"boolean\" ? Number(!v)"]],
    ["an hour that is moved", [FILE, 'Date.parse(v as string) : v);', 'Date.parse(v as string) + 1000 : v);']],
    ["a history that does not travel", [FILE, 'past("job_details",', 'if (false) past("job_details",']],
    ["coming back with another decimal", [FILE, "names.map((n) => [n, Number(v[n])])", "names.map((n) => [n, Math.round(Number(v[n]))])"]],
  ]) test(`noticed: ${name}`, async () => {
    const wrong = await transfer([change]), w = await object();
    await assert.rejects(async () => { await roundTrip({ t: wrong, q: c.q, db: c.db, states, owner, fresh: w, native: c.w }); await usedAndBack(wrong); });
  });
  test("without a mistake there is nothing to notice", async () => { await roundTrip({ t, q: c.q, db: c.db, states, owner, fresh: await object(), native: c.w }); await usedAndBack(t); });
  /** The part of the first scene that asks for decimals. */
  async function usedAndBack(wrong) {
    const w = await object(), rows = await rowsOf(c.q, wrong, owner), { tables } = wrong.toObject(rows, owner, Date.now()); assert.equal((await w.of(owner).receive({ owner, tables, version: wrong.MIGRATIONS.length })).ok, true);
    await asks(w)("charges.create_direct", { clientId: one.id, title: "Visita", notes: "", lines: [{ kind: "service", productId: null, sku: "", description: "Visita", unit: "h", cabys: "", quantity: "1.5", unitPrice: "10000.00001", discountType: "amount", discount: "0", discountReason: "", taxTreatment: "vat", taxRate: "13" }] });
    const now = (await w.of(owner).everything({ owner })).tables; await c.db.exec("begin"); try { await c.db.exec(wrong.backSql(wrong.compare(rows, now, owner, Date.now()).differences, now, owner).replace(/^begin;\n/, "").replace(/\ncommit;\n$/, "\n")); equal(await states.object((queries) => w.of(owner).tables(queries), owner), await states.postgres(c.q, owner), "back"); } finally { await c.db.exec("rollback"); }
  }
});
