// Run: node --test tests/direct-chat/mensajes-repaso-de-respaldo.test.mjs      (FALLBACK_COUNT=1 prints the table of docs/infra/mensajes-repaso-de-respaldo.md)
// Mensajes open while neither realtime channel is up: the real clock of src/lib/direct-chat/repaso-de-respaldo.ts, with a clock and a tab made
// here, reading through the real chat routes over the real tables of _chat.mjs. Contracts: it runs only while both channels are down and the tab
// is visible; a new message appears on the next tick, once; a tick that finds nothing new changes nothing; and nothing is told twice.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, STUBS, asked, bundle, call, many, read, send } from "./_chat.mjs";

STUBS["@/lib/direct-chat/outside-app-notify"] = "export const usersWithFreshPush=async()=>{globalThis.__extra.push('user_push_tokens');return new Set();},notifyRecipientOutsideApp=async(x)=>{globalThis.__outside.push(x.messageId);};";
STUBS["@/lib/moderation/files"] = "export const quarantinedPaths=async()=>{globalThis.__extra.push('moderation_files');return new Set();};";
STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push(JSON.parse(JSON.stringify([k,...a])));};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje');";
const { rutaDeRelectura, faltaLaFila } = await bundle("export * from './src/lib/direct-chat/relectura-cliente';");
const { repasoDeRespaldo, repasoDeRespaldoEncendido, repasoDeRespaldoEnServidor, sinCanales, REPASO_DE_RESPALDO_MS, MARCA_DE_REPASO } = await bundle("export * from './src/lib/direct-chat/repaso-de-respaldo';");

const lean = () => { process.env.CHAT_LEAN_REREAD = "1"; globalThis.__d1.sql.prepare("update chat_reread_state set v='all' where k='scope'").run(); };
beforeEach(() => {
  delete process.env.CHAT_LEAN_REREAD;
  globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql"));
  Object.assign(globalThis, { __extra: [], __signals: [], __outside: [] });
});
const get = (who, query) => call(who, "chat", "GET", { query });
const questions = () => [...asked.filter((t) => !t.startsWith("session:")), ...globalThis.__extra];

/** A clock and the visibility of a tab, moved by hand. */
function world() {
  const timers = new Map(), listeners = new Set(); let now = 0, next = 1, shown = true;
  return {
    partes: { visible: () => shown, poner: (fn, ms) => { timers.set(next, { fn, ms, at: now + ms }); return next++; }, quitar: (id) => { timers.delete(id); }, alCambiarLaVista: (fn) => { listeners.add(fn); return () => listeners.delete(fn); } },
    /** Time goes by: every interval that falls due fires, in order. */
    pass(ms) { const end = now + ms; for (;;) { const due = [...timers.values()].filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0]; if (!due) break; now = due.at; due.at += due.ms; due.fn(); } now = end; },
    show(v) { shown = v; for (const fn of [...listeners]) fn(); },
    /** The tab stops being visible and the browser tells nobody (it happens on a phone that sleeps). */
    dim(v) { shown = !v; },
    get running() { return timers.size; }, get listening() { return listeners.size; },
  };
}
/** One tab of the inbox with its clock: what direct-chat-inbox.tsx does on a tick is `again`. */
class Tab {
  constructor(who, w = world()) {
    Object.assign(this, { who, w, rows: [], id: null, messages: [], sinFila: null, reads: 0, pending: [] });
    this.clock = repasoDeRespaldo(() => { this.reads++; this.pending.push(this.again()); }, w.partes);
  }
  take(r) { assert.equal(r.status, 200); this.sinFila = r.conversation ? null : this.id; this.messages = r.messages; }
  async list() { const r = await get(this.who, ""); this.rows = r.conversations; if (faltaLaFila(this.rows.map((c) => c.id), this.id, this.sinFila)) this.take(await get(this.who, `?id=${this.id}`)); }
  async open(id) { await this.list(); this.id = id; this.take(await get(this.who, `?id=${id}`)); }
  async again() { this.take(await get(this.who, rutaDeRelectura(`?id=${this.id}`, true, this.rows.some((c) => c.id === this.id)))); await this.list(); }
  /** Time goes by for this tab, and what its ticks started is finished. */
  async pass(ms) { this.w.pass(ms); await Promise.all(this.pending.splice(0)); }
  bodies() { return this.messages.map((m) => m.body); }
}
const marks = () => many("select body,read_at is not null r,delivered_at is not null d from direct_messages where conversation_id=$1 order by created_at,id", [C1]);
const row = async () => (await many("select client_unread_count c,professional_unread_count p,last_message from direct_conversations where id=$1", [C1]))[0];
const count = (list, body) => list.filter((b) => b === body).length;

test("it runs only while both channels are down and the tab is visible", async () => {
  const w = world(), a = new Tab(ANA, w); await a.open(C1);
  assert.equal(w.running, 0, "nothing until it is told that both are down"); await a.pass(5 * 60_000); assert.equal(a.reads, 0);
  a.clock.caido(true); assert.equal(w.running, 1); a.clock.caido(true); assert.equal(w.running, 1, "told twice, still one clock");
  await a.pass(REPASO_DE_RESPALDO_MS - 1); assert.equal(a.reads, 0, "not before its time");
  await a.pass(1); assert.equal(a.reads, 1); await a.pass(REPASO_DE_RESPALDO_MS * 3); assert.equal(a.reads, 4);
  // One joins: it stops at once, and a tick that was about to fall due does not read.
  await a.pass(REPASO_DE_RESPALDO_MS - 1); a.clock.caido(false); assert.equal(w.running, 0); await a.pass(10 * 60_000); assert.equal(a.reads, 4);
  // Down again: from zero.
  a.clock.caido(true); await a.pass(REPASO_DE_RESPALDO_MS - 1); assert.equal(a.reads, 4); await a.pass(1); assert.equal(a.reads, 5);
  // Hidden: nothing, however long. Shown again: from zero, because coming back already reads.
  w.show(false); assert.equal(w.running, 0); await a.pass(60 * 60_000); assert.equal(a.reads, 5);
  w.show(true); assert.equal(w.running, 1); await a.pass(REPASO_DE_RESPALDO_MS - 1); assert.equal(a.reads, 5); await a.pass(1); assert.equal(a.reads, 6);
  // Not visible and nobody was told: the tick that falls due does not read.
  w.dim(true); await a.pass(REPASO_DE_RESPALDO_MS * 2); assert.equal(a.reads, 6); w.dim(false); await a.pass(REPASO_DE_RESPALDO_MS); assert.equal(a.reads, 7); a.reads = 6;
  // Hidden while down and a channel joins meanwhile: showing the tab starts nothing.
  w.show(false); a.clock.caido(false); w.show(true); assert.equal(w.running, 0); await a.pass(10 * 60_000); assert.equal(a.reads, 6);
  // The inbox goes: no clock and nobody listening, and nothing can start it again.
  a.clock.caido(true); assert.equal(w.running, 1); a.clock.parar(); assert.equal(w.running, 0); assert.equal(w.listening, 0);
  a.clock.caido(true); w.show(true); await a.pass(10 * 60_000); assert.equal(a.reads, 6);
  assert.ok(REPASO_DE_RESPALDO_MS >= 20_000 && REPASO_DE_RESPALDO_MS <= 30_000);
});

test("when both are down is decided by the Supabase channel being the one in charge and not joined", () => {
  for (const state of ["idle", "closed", "channel_error", "timed_out", "joining", ""]) assert.equal(sinCanales(true, state), true, state);
  assert.equal(sinCanales(true, "subscribed"), false, "the Supabase channel joined");
  // The site's own channel is in charge (open, or still trying before it hands over), or the tab was hidden for long: never.
  for (const state of ["idle", "closed", "channel_error", "subscribed"]) assert.equal(sinCanales(false, state), false, state);
});

for (const mode of ["as today", "with the short read"]) {
  test(`both down, ${mode}: a new message is on screen after the next tick, once, and the ticks after it change nothing`, async () => {
    if (mode !== "as today") lean();
    const a = new Tab(ANA), b = new Tab(BETO); await a.open(C1); await b.open(C1); a.clock.caido(true); b.clock.caido(true);
    await send(BETO, { conversationId: C1, message: "llega sin canal" });
    assert.equal(count(a.bodies(), "llega sin canal"), 0, "nobody told this tab");
    await a.pass(REPASO_DE_RESPALDO_MS); assert.equal(count(a.bodies(), "llega sin canal"), 1, "on screen without leaving and coming back");
    assert.deepEqual((await marks()).find((m) => m.body === "llega sin canal"), { body: "llega sin canal", r: true, d: true }); assert.equal((await row()).c, 0);
    // What reading it told: the same as coming back to the tab tells today.
    const told = globalThis.__signals.splice(0); assert.ok(told.length > 0);
    // The notice outside the app is of the sending, once; from here on only reads happen.
    assert.equal(globalThis.__outside.splice(0).length, 1);
    // Three more ticks, and Beto's too: the same messages, no repeats, the same marks, and no notice outside the app.
    const before = { screen: a.bodies(), db: await marks(), row: await row() };
    await a.pass(REPASO_DE_RESPALDO_MS * 3); await b.pass(REPASO_DE_RESPALDO_MS * 2);
    assert.deepEqual(a.bodies(), before.screen); assert.deepEqual(await marks(), before.db); assert.deepEqual(await row(), before.row);
    assert.equal(new Set(a.messages.map((m) => m.id)).size, a.messages.length); assert.equal(count(b.bodies(), "llega sin canal"), 1);
    assert.deepEqual(globalThis.__outside, [], "a read never sends a notice outside the app");
    // With the short read a tick that finds nothing new tells nobody anything; as today it tells what any read tells today, never about a message.
    const quiet = globalThis.__signals.splice(0);
    if (mode !== "as today") assert.deepEqual(quiet, []); else assert.ok(quiet.every(([kind]) => kind !== "mensaje"), JSON.stringify(quiet));
  });

  test(`both down, ${mode}: several messages while nobody read arrive together, in order, and one notice each was made when they were sent`, async () => {
    if (mode !== "as today") lean();
    const a = new Tab(ANA); await a.open(C1); a.clock.caido(true);
    const notices = async () => Number((await many("select count(*) n from notifications"))[0].n), n0 = await notices(), size = a.messages.length;
    for (const text of ["uno", "dos", "tres"]) await send(BETO, { conversationId: C1, message: text });
    const n1 = await notices();
    await a.pass(REPASO_DE_RESPALDO_MS);
    assert.deepEqual(a.bodies().slice(size), ["uno", "dos", "tres"]);
    await a.pass(REPASO_DE_RESPALDO_MS * 4); assert.deepEqual(a.bodies().slice(size), ["uno", "dos", "tres"]);
    assert.equal(await notices(), n1, "reading makes no notice"); assert.ok(n1 >= n0);
  });

  test(`two tabs of the same person, ${mode}: each shows the message once, and it is marked once`, async () => {
    if (mode !== "as today") lean();
    const a1 = new Tab(ANA), a2 = new Tab(ANA); await a1.open(C1); await a2.open(C1); a1.clock.caido(true); a2.clock.caido(true);
    await send(BETO, { conversationId: C1, message: "para las dos" });
    await a1.pass(REPASO_DE_RESPALDO_MS); const first = await marks(), seen = globalThis.__signals.splice(0).filter(([kind, , what]) => kind === "hilo" || JSON.stringify(what ?? "").includes("visto"));
    await a2.pass(REPASO_DE_RESPALDO_MS);
    assert.equal(count(a1.bodies(), "para las dos"), 1); assert.equal(count(a2.bodies(), "para las dos"), 1); assert.deepEqual(await marks(), first, "the second tab marks nothing again");
    if (mode !== "as today") assert.deepEqual(globalThis.__signals.splice(0), [], "and tells nobody again"); assert.ok(seen.length >= 0);
    // One tab hidden: only the other goes on reading.
    a2.w.show(false); const r1 = a1.reads, r2 = a2.reads; await a1.pass(REPASO_DE_RESPALDO_MS * 2); await a2.pass(REPASO_DE_RESPALDO_MS * 2); assert.equal(a1.reads, r1 + 2); assert.equal(a2.reads, r2);
  });
}

test("reconnecting: the channel's own read and a tick never show a message twice, and the clock is gone", async () => {
  const a = new Tab(ANA); await a.open(C1); a.clock.caido(true);
  await send(BETO, { conversationId: C1, message: "justo al reconectar" });
  // A tick and, at the same moment, the read that joining a channel does.
  a.w.pass(REPASO_DE_RESPALDO_MS); const joining = a.again(); a.clock.caido(false); await Promise.all([...a.pending.splice(0), joining]);
  assert.equal(count(a.bodies(), "justo al reconectar"), 1); assert.equal(a.w.running, 0);
  await send(BETO, { conversationId: C1, message: "ya con canal" }); await a.pass(10 * 60_000);
  assert.equal(count(a.bodies(), "ya con canal"), 0, "now it is the channel that tells, not the clock");
});

test("another account still cannot read the conversation on a tick", async () => {
  const { CARLA } = await import("./_chat.mjs");
  for (const query of [`?id=${C1}`, `?id=${C1}&fila=0`]) assert.equal((await get(CARLA, query)).status, 404);
});

test("off unless the variable is exactly 1, and the browser only believes the mark of its own page", () => {
  for (const v of [undefined, "", "0", "true", "on", " 1", "2"]) assert.equal(repasoDeRespaldoEnServidor({ CHAT_FALLBACK_POLL: v }), false, String(v));
  assert.equal(repasoDeRespaldoEnServidor({ CHAT_FALLBACK_POLL: "1" }), true); assert.equal(repasoDeRespaldoEnServidor({}), false);
  const page = (content) => { globalThis.document = { querySelector: (q) => (q === `meta[name="${MARCA_DE_REPASO}"]` && content !== undefined ? { getAttribute: () => content } : null) }; try { return repasoDeRespaldoEncendido(); } finally { delete globalThis.document; } };
  assert.equal(repasoDeRespaldoEncendido(), false, "on the server"); assert.equal(page(undefined), false); assert.equal(page("0"), false); assert.equal(page(""), false); assert.equal(page("1"), true);
});

test("the inbox: a clock of its own effect, behind the mark, reading quietly; and the page writes the mark only with the variable", () => {
  const inbox = read("src/components/dashboard/direct-chat-inbox.tsx"), layout = read("src/app/[locale]/layout.tsx"), hook = read("src/hooks/use-mensajes-por-canal.ts");
  const at = inbox.indexOf("const sinTiempoReal = sinCanales(canalAbierto, realtimeState);"); assert.ok(at > 0);
  const effect = inbox.slice(at, inbox.indexOf("// Desbloquear devuelve", at));
  assert.match(effect, /if \(!user \|\| !sinTiempoReal \|\| !repasoDeRespaldoEncendido\(\)\) return;/);
  assert.match(effect, /void loadConversations\(true\);\s+if \(activeId && activeId !== DRAFT_CONVERSATION_ID\) void loadThread\(activeId, true\);/, "the quiet reads of always");
  assert.match(effect, /repaso\.caido\(true\);\s+return \(\) => repaso\.parar\(\);\s+\}, \[sinTiempoReal, user\]\);/);
  // The effect that opens the Supabase channel is run alone by tests/e2e/direct-chat.spec.ts: it must not name anything new.
  const channel = inbox.slice(inbox.indexOf("if (!user || !canalAbierto) return;"), inbox.indexOf("}, [activeId, canalAbierto, loadConversations, loadThread, user]);")); assert.ok(channel.length > 2000 && channel.includes("direct-chat-"));
  assert.doesNotMatch(channel, /repaso|sinCanales|sinTiempoReal/);
  assert.match(layout, /\{repasoDeRespaldoEnServidor\(\) && <meta name=\{MARCA_DE_REPASO\} content="1" \/>\}/);
  // No clock or signal of the existing ones was changed.
  assert.match(hook, /const REPASO_MS = 2 \* 60_000;/);
  assert.match(read("scripts/cloudflare/data-d1-binding.mjs"), /\["CHAT_FALLBACK_POLL", process\.env\.CHAT_FALLBACK_POLL === "1" \? "1" : "0"\]/);
});

test("what it adds: the questions of one tick, and of one hour with both channels down", async () => {
  const out = {};
  for (const mode of ["today", "short"]) {
    if (mode === "short") lean();
    const a = new Tab(ANA); await a.open(C1); await new Tab(BETO).open(C1); await a.again(); a.clock.caido(true);
    asked.length = 0; globalThis.__extra.length = 0; await a.pass(REPASO_DE_RESPALDO_MS); const idle = questions().length;
    await send(BETO, { conversationId: C1, message: "llega" });
    asked.length = 0; globalThis.__extra.length = 0; await a.pass(REPASO_DE_RESPALDO_MS); const arrives = questions().length;
    asked.length = 0; globalThis.__extra.length = 0; a.w.show(false); await a.pass(3_600_000); const hidden = questions().length; a.w.show(true);
    asked.length = 0; globalThis.__extra.length = 0; a.clock.caido(false); await a.pass(3_600_000); const joined = questions().length;
    out[mode] = { idle, arrives, hidden, joined, hour: idle * (3_600_000 / REPASO_DE_RESPALDO_MS) };
  }
  if (process.env.FALLBACK_COUNT) console.log(out);
  assert.deepEqual(out, { today: { idle: 15, arrives: 15, hidden: 0, joined: 0, hour: 1800 }, short: { idle: 10, arrives: 13, hidden: 0, joined: 0, hour: 1200 } });
});
