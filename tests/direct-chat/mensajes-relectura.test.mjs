// Run: node --test tests/direct-chat/mensajes-relectura.test.mjs      (REREAD_COUNT=1 prints the table of docs/infra/mensajes-relectura.md)
// Reading an open conversation again without what is not needed: the real chat routes over the real tables of _chat.mjs, the real switch of D1 (0035) and
// the two functions the inbox uses in the browser. Every story runs twice, as today and with the switch on, and what each tab shows, what the
// database keeps and what is told to each person must be the same after every step. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { ANA, BETO, C1, C2, CARLA, PATH, STUBS, asked, bundle, call, many, on as copyOn, read, send, uid } from "./_chat.mjs";

// Counted here, because _chat.mjs leaves them out: who has the app (one read of user_push_tokens) and the files held back (one of moderation_files).
STUBS["@/lib/direct-chat/outside-app-notify"] = "export const usersWithFreshPush=async()=>{globalThis.__extra.push('user_push_tokens');return new Set();},notifyRecipientOutsideApp=async()=>{};";
STUBS["@/lib/moderation/files"] = "export const quarantinedPaths=async(db,b,paths)=>{globalThis.__extra.push('moderation_files');return new Set(paths.filter((p)=>globalThis.__quarantined.includes(p)));};";
STUBS["@/lib/realtime/emitir"] = "const say=(k)=>(...a)=>{globalThis.__signals.push(JSON.parse(JSON.stringify([k,...a])));};export const avisar=say('avisar'),avisarBandeja=say('bandeja'),avisarHilo=say('hilo'),avisarMensaje=say('mensaje');";
const { rutaDeRelectura, faltaLaFila } = await bundle("export * from './src/lib/direct-chat/relectura-cliente';");

const scope = (v) => globalThis.__d1.sql.prepare("update chat_reread_state set v=? where k='scope'").run(v);
const lean = () => { process.env.CHAT_LEAN_REREAD = "1"; scope("all"); };
beforeEach(() => {
  delete process.env.CHAT_LEAN_REREAD;
  globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql"));
  Object.assign(globalThis, { __extra: [], __signals: [] });
});

const get = (who, query) => call(who, "chat", "GET", { query });
/** What a read asks of the database, sessions apart: reads and writes, one entry each. */
async function cost(work) {
  asked.length = 0; globalThis.__extra.length = 0;
  const answer = await work();
  const what = [...asked.filter((t) => !t.startsWith("session:")), ...globalThis.__extra];
  return { answer, what, n: what.length };
}
const state = async () => ({
  messages: (await many("select sender_id,body,read_at is not null r,delivered_at is not null d,deleted_at is not null x,edited_at is not null e,hidden_for from direct_messages order by conversation_id,created_at,id")),
  conversations: (await many("select id,status,blocked_by,client_unread_count c,professional_unread_count p,client_archived_at is not null ca,professional_archived_at is not null pa,last_message from direct_conversations order by id")),
});
/** Ids and hours differ between two runs: each id becomes its order of appearance, each hour only "there is one". */
function plain(value) {
  const ids = new Map(), known = new Set([ANA, BETO, CARLA, C1, C2]);
  return JSON.parse(JSON.stringify(value, (key, v) => {
    if (key === "a" && typeof v === "number") return "hour";
    if (typeof v !== "string") return v;
    if (/^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:\d\d)$/.test(v)) return "hour";
    if (/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(v) && !known.has(v) && !/^0{8}-/.test(v)) { if (!ids.has(v)) ids.set(v, `id${ids.size}`); return ids.get(v); }
    return v;
  }));
}

/** One tab, as direct-chat-inbox.tsx reads: the list, the open conversation, and the two rules of relectura-cliente.ts. */
class Tab {
  constructor(who) { Object.assign(this, { who, rows: [], id: null, messages: [], hilo: null, sinFila: null, vistos: null, error: null }); }
  take(r) {
    if (r.status !== 200) { this.error = r.status; return; }
    if (r.conversation) this.hilo = r.conversation;
    this.sinFila = r.conversation ? null : this.id;
    Object.assign(this, { messages: r.messages, vistos: r.vistos, error: null });
    this.rows = this.rows.map((c) => (c.id === this.id ? { ...c, client_unread_count: 0, professional_unread_count: 0 } : c));
  }
  async list() {
    const r = await get(this.who, "");
    if (r.status === 200) this.rows = r.conversations;
    if (faltaLaFila(this.rows.map((c) => c.id), this.id, this.sinFila)) this.take(await get(this.who, `?id=${this.id}`));
  }
  async open(id) { await this.list(); this.id = id; this.take(await get(this.who, `?id=${id}`)); }
  /** A signal, coming back to the tab, joining a channel again or the safety poll: the thread now, the list right after. */
  async again() {
    this.take(await get(this.who, rutaDeRelectura(`?id=${this.id}`, true, this.rows.some((c) => c.id === this.id))));
    await this.list();
  }
  seen() { return { rows: this.rows, open: this.rows.find((c) => c.id === this.id) ?? (this.hilo?.id === this.id ? this.hilo : null), messages: this.messages, vistos: this.vistos, error: this.error }; }
}

const ids = async (c = C1) => (await many("select id from direct_messages where conversation_id=$1 order by created_at,id", [c])).map((r) => r.id);
const STORIES = {
  // Each person on one device, the channel working: every change is followed by a read of whoever is told.
  "two people writing, editing and deleting": async ({ a, b, step }) => {
    await a.open(C1); await b.open(C1); await step();
    await send(BETO, { conversationId: C1, message: "uno" }); await a.again(); await b.again(); await step();
    await send(ANA, { conversationId: C1, message: "dos" }); await b.again(); await a.again(); await step();
    const [first, , , fourth] = await ids();
    await call(ANA, "message", "PATCH", { body: { messageId: first, body: "corregido" } }); await b.again(); await step();
    await call(BETO, "message", "DELETE", { body: { messageId: fourth, scope: "everyone" } }); await a.again(); await step();
    await call(ANA, "message", "DELETE", { body: { messageId: first, scope: "me" } }); await a.again(); await b.again(); await step();
  },
  // The channel is down: nobody is told. Whatever reads next (coming back, joining again) must bring everything, once and in order.
  "the channel is down": async ({ a, b, step }) => {
    await a.open(C1); await b.open(C1); await step();
    for (const text of ["uno", "dos", "tres"]) await send(BETO, { conversationId: C1, message: text });
    await send(ANA, { conversationId: C1, message: "cruzado" });
    await step();
    await a.again(); await step(); await a.again(); await step();
    await b.again(); await step(); await b.again(); await step();
  },
  // Ana in two tabs and Beto on his phone.
  "two tabs of the same person": async ({ a, b, step }) => {
    const a2 = new Tab(ANA);
    await a.open(C1); await a2.open(C1); await b.open(C1); await step(a2);
    await send(BETO, { conversationId: C1, message: "para las dos" }); await a.again(); await step(a2); await a2.again(); await b.again(); await step(a2);
    await call(ANA, "message", "DELETE", { body: { messageId: (await ids()).at(-1), scope: "me" } }); await a2.again(); await a.again(); await step(a2);
    // One tab archives the conversation: the other keeps it open, and its row has left the list.
    await call(ANA, "chat", "PATCH", { body: { conversationId: C1, status: "archived" } }); await a.again(); await step(a2); await a2.again(); await step(a2);
    await send(BETO, { conversationId: C1, message: "sigue llegando" }); await a.again(); await a2.again(); await step(a2);
  },
  // Ana's computer and her phone; Beto blocks her from another device.
  "two devices, and a block from the other side": async ({ a, b, step }) => {
    const phone = new Tab(ANA);
    await a.open(C1); await phone.open(C2); await b.open(C1); await step(phone);
    await send(BETO, { conversationId: C1, message: "antes del bloqueo" }); await phone.again(); await a.again(); await step(phone);
    await call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: false } }); await phone.again(); await a.again(); await step(phone);
    await call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }); await a.again(); await phone.again(); await b.again(); await step(phone);
    await a.again(); await step(phone);
  },
  // A photo that the team holds back must stop being shown, also when the read is the short one.
  "a file is held back": async ({ a, b, step }) => {
    await a.open(C1); await b.open(C1); await step();
    globalThis.__quarantined = [PATH]; await a.again(); await b.again(); await step();
    globalThis.__quarantined = []; await a.again(); await step();
  },
};

// The messages of _chat.mjs are written in the same instant: each one gets its own, so that their order is one.
const apart = () => many(`update direct_messages m set created_at=o.ts from (select id,now()-interval '1 hour'+row_number() over(order by conversation_id,case body when 'Buenas' then 2 when '' then 3 else 1 end)*interval '1 second' ts from direct_messages) o where o.id=m.id`);
const runs = {};
async function run(name) {
  await apart();
  const a = new Tab(ANA), b = new Tab(BETO), steps = [];
  const step = async (...more) => { steps.push({ tabs: [a, b, ...more].map((t) => t.seen()), db: await state(), told: globalThis.__signals.splice(0) }); };
  await STORIES[name]({ a, b, step });
  return plain(steps);
}
for (const name of Object.keys(STORIES)) {
  test(`${name}: as today`, async () => { runs[name] = await run(name); assert.ok(runs[name].length > 2); });
  test(`${name}: the short read shows, keeps and tells the same, step by step`, async () => {
    lean();
    const short = await run(name);
    assert.equal(short.length, runs[name].length);
    short.forEach((s, i) => assert.deepEqual(s, runs[name][i], `step ${i + 1}`));
  });
}

test("nothing is lost or doubled: after any read the thread is exactly the messages of the database that the person did not hide", async () => {
  lean();
  const a = new Tab(ANA), a2 = new Tab(ANA), b = new Tab(BETO);
  await a.open(C1); await a2.open(C1); await b.open(C1);
  for (let i = 0; i < 6; i++) {
    await send(i % 2 ? ANA : BETO, { conversationId: C1, message: `m${i}` });
    for (const tab of i % 3 ? [a, b] : [a2]) await tab.again();
  }
  await call(ANA, "message", "DELETE", { body: { messageId: (await ids())[1], scope: "me" } });
  for (const tab of [a, a2, b]) {
    await tab.again();
    const shown = tab.messages.map((m) => m.id), kept = (await many("select id from direct_messages where conversation_id=$1 and not hidden_for @> array[$2]::uuid[] order by created_at,id", [C1, tab.who])).map((r) => r.id);
    assert.deepEqual(shown, kept);
    assert.equal(new Set(shown).size, shown.length);
  }
  assert.equal(a.messages.length, 8); assert.equal(b.messages.length, 9);
});

test("a message that arrived is on screen after the very next read, and marked as today", async () => {
  for (const short of [false, true]) {
    if (short) lean();
    const a = new Tab(ANA); await a.open(C1);
    const text = `nuevo ${short}`;
    await send(BETO, { conversationId: C1, message: text });
    await a.again();
    assert.equal(a.messages.at(-1).body, text);
    assert.deepEqual((await many("select read_at is not null r,delivered_at is not null d from direct_messages where body=$1", [text]))[0], { r: true, d: true });
    assert.equal(a.rows.find((c) => c.id === C1).last_message, text);
  }
});

const VARIANTS = [`?id=${C1}`, `?id=${C1}&fila=0`, `?id=${C1}&copia=1`, `?id=${C1}&copia=1&fila=0`];
test("another account cannot read somebody else's conversation, in any of the reads that changed", async () => {
  for (const copy of [false, true]) {
    if (copy) { await get(ANA, `?id=${C1}`); await get(BETO, `?id=${C1}`); await copyOn(); globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql").replace("create table", "create table if not exists").replace("insert into", "insert or ignore into")); }
    lean(); globalThis.__signals.length = 0;
    const before = JSON.stringify(await state());
    for (const query of VARIANTS) {
      const stranger = await cost(() => get(CARLA, query));
      assert.equal(stranger.answer.status, 404, query);
      assert.deepEqual(Object.keys(stranger.answer).sort(), ["error", "status"]);
      // Whether the account is open, and the conversation: no message is read, nothing is marked, no name is asked.
      assert.deepEqual([...new Set(stranger.what)], ["profiles", "direct_conversations"], query);
      assert.ok(stranger.what.length <= 3, query);
      const nobody = await cost(() => get(null, query));
      assert.equal(nobody.answer.status, 401, query);
      assert.deepEqual(nobody.what, []);
      // A conversation that does not exist answers the same as one that is not theirs.
      assert.equal((await get(CARLA, query.replace(C1, uid(999)))).status, 404);
    }
    assert.equal(JSON.stringify(await state()), before);
    assert.deepEqual(globalThis.__signals, []);
  }
});

test("the short read gives less, never more: no row when asked without it, and never who hid a message", async () => {
  await send(BETO, { conversationId: C1, message: "oculto para Ana" });
  await call(ANA, "message", "DELETE", { body: { messageId: (await ids()).at(-1), scope: "me" } });
  await get(ANA, `?id=${C1}`);
  const today = await get(ANA, `?id=${C1}`);
  lean();
  const whole = await get(ANA, `?id=${C1}`), short = await get(ANA, `?id=${C1}&fila=0`);
  assert.deepEqual(plain(whole), plain(today));
  assert.equal("conversation" in short, false);
  assert.deepEqual(short.messages, whole.messages);
  assert.ok(!JSON.stringify([whole, short]).includes("hidden_for") && !JSON.stringify([whole.messages, short.messages]).includes("oculto para Ana"));
  assert.deepEqual(Object.keys(short.messages[0]).sort(), Object.keys(today.messages[0]).sort());
  // The person who deleted a conversation for themselves does not get it back by asking short.
  await call(ANA, "chat", "DELETE", { body: { conversationId: C1 } });
  assert.equal((await get(ANA, `?id=${C1}&fila=0`)).status, 404);
  assert.equal((await get(BETO, `?id=${C1}&fila=0`)).status, 200);
});

test("with the copy of D1 on, the short read answers the same messages and still writes nothing", async () => {
  const reset = () => globalThis.__d1.sql.exec(read("cloudflare/d1/datos/migrations/0035_chat_reread.sql").replace("create table", "create table if not exists").replace("insert into", "insert or ignore into"));
  for (const who of [ANA, BETO]) await get(who, `?id=${C1}`);
  await copyOn(); reset();
  const today = await cost(() => get(ANA, `?id=${C1}&copia=1`));
  assert.ok(!today.what.includes("direct_messages") && today.answer.conversation);
  const before = JSON.stringify(await state());
  lean();
  const whole = await cost(() => get(ANA, `?id=${C1}&copia=1`)), short = await cost(() => get(ANA, `?id=${C1}&copia=1&fila=0`));
  assert.deepEqual(whole.answer, today.answer);
  assert.deepEqual(short.answer.messages, today.answer.messages);
  assert.equal("conversation" in short.answer, false);
  assert.ok(!short.what.includes("direct_messages") && !short.what.includes("user_push_tokens") && short.n < today.n, String(short.what));
  assert.equal(JSON.stringify(await state()), before);
  // Something new: the copy steps aside and the database answers and marks, as today.
  await send(BETO, { conversationId: C1, message: "nuevo con copia" });
  const fresh = await get(ANA, `?id=${C1}&copia=1&fila=0`);
  assert.equal(fresh.messages.at(-1).body, "nuevo con copia");
  assert.deepEqual((await many("select read_at is not null r from direct_messages where body='nuevo con copia'"))[0], { r: true });
});

test("the browser asks without the row only in a quiet read of a conversation that is in its list", () => {
  assert.equal(rutaDeRelectura("/api/direct-chat?id=1", true, true), "/api/direct-chat?id=1&fila=0");
  assert.equal(rutaDeRelectura("/api/direct-chat", true, true), "/api/direct-chat?fila=0");
  assert.equal(rutaDeRelectura("/api/direct-chat?id=1&copia=1", true, true), "/api/direct-chat?id=1&copia=1&fila=0");
  assert.equal(rutaDeRelectura("/api/direct-chat?id=1", false, true), "/api/direct-chat?id=1"); // opening it
  assert.equal(rutaDeRelectura("/api/direct-chat?id=1", true, false), "/api/direct-chat?id=1"); // archived, blocked or past the first fifty
  assert.equal(faltaLaFila(["a"], "b", "b"), true);
  assert.equal(faltaLaFila(["a", "b"], "b", "b"), false);
  assert.equal(faltaLaFila(["a"], "b", null), false);
  assert.equal(faltaLaFila(["a"], "b", "c"), false);
  assert.equal(faltaLaFila([], null, null), false);
});

test("off is today: the variable alone, the switch alone, no table, a database that does not answer, and off again at once", async () => {
  const a = new Tab(ANA); await a.open(C1); await new Tab(BETO).open(C1);
  const reread = () => cost(() => get(ANA, `?id=${C1}&fila=0`));
  const today = await reread();
  assert.ok(today.answer.conversation);
  const same = async (why) => { const r = await reread(); assert.deepEqual(r.what, today.what, why); assert.ok(r.answer.conversation, why); };
  process.env.CHAT_LEAN_REREAD = "1"; await same("variable alone");
  delete process.env.CHAT_LEAN_REREAD; scope("all"); await same("switch alone");
  lean();
  const short = await reread();
  assert.ok(short.n < today.n && !short.answer.conversation);
  scope("off"); await same("off again, with no deployment");
  scope("all"); assert.equal((await reread()).n, short.n);
  globalThis.__d1.sql.exec("drop table chat_reread_state"); await same("no table");
  const real = globalThis.__d1; let began = 0;
  globalThis.__d1 = { prepare: () => ({ all: () => new Promise(() => {}) }) };
  began = Date.now(); await same("a database that does not answer"); assert.ok(Date.now() - began < 2_000);
  globalThis.__d1 = { prepare: () => { throw new Error("down"); } }; await same("a database that fails");
  globalThis.__d1 = undefined; await same("no database");
  globalThis.__d1 = real;
});

test("an open conversation that nobody wrote in writes nothing, and its row is not touched", async () => {
  await new Tab(ANA).open(C1); await new Tab(BETO).open(C1);
  const version = async () => (await many("select xmin::text x from direct_conversations where id=$1", [C1]))[0].x;
  const v0 = await version();
  await get(ANA, `?id=${C1}`);
  const v1 = await version();
  assert.notEqual(v1, v0, "today every read rewrites the row, which the channel then tells to both people");
  lean();
  const notes = async () => Number((await many("select count(*) n from direct_messages where conversation_id=$1 and (read_at is null or delivered_at is null)", [C1]))[0].n);
  assert.equal(await notes(), 0);
  for (const query of [`?id=${C1}`, `?id=${C1}&fila=0`]) await get(ANA, query);
  assert.equal(await version(), v1);
  // What this person wrote and the other one has not read is not theirs to mark: still no write.
  await send(ANA, { conversationId: C1, message: "sin leer por Beto" });
  const mine = await cost(() => get(ANA, `?id=${C1}&fila=0`));
  assert.deepEqual(mine.what.filter((t) => t === "direct_messages" || t === "direct_conversations"), ["direct_conversations", "direct_messages"]);
  await get(BETO, `?id=${C1}`);
  const v2 = await version();
  await get(ANA, `?id=${C1}&fila=0`);
  assert.equal(await version(), v2);
  // With something to mark, everything is marked as today.
  await send(BETO, { conversationId: C1, message: "nuevo" });
  await get(ANA, `?id=${C1}&fila=0`);
  assert.equal(await notes(), 0);
  assert.equal((await many("select client_unread_count n from direct_conversations where id=$1", [C1]))[0].n, 0);
  // Marked as unread: the count goes back to zero on opening, with no message left to mark.
  await call(ANA, "chat", "PATCH", { body: { conversationId: C1, read: false } });
  assert.equal((await many("select client_unread_count n from direct_conversations where id=$1", [C1]))[0].n, 1);
  await get(ANA, `?id=${C1}&fila=0`);
  assert.equal((await many("select client_unread_count n from direct_conversations where id=$1", [C1]))[0].n, 0);
  // A message this person hid is still marked as read for whoever sent it.
  await send(BETO, { conversationId: C1, message: "se oculta sin leer" });
  await many("update direct_messages set hidden_for=array[$1]::uuid[] where body='se oculta sin leer'", [ANA]);
  await get(ANA, `?id=${C1}&fila=0`);
  assert.equal(await notes(), 0);
});

test("who turned read receipts off still marks nothing as read", async () => {
  await many("update profiles set confirmaciones_de_lectura=false where id=$1", [ANA]);
  lean();
  await send(BETO, { conversationId: C1, message: "sin visto" });
  const r = await get(ANA, `?id=${C1}&fila=0`);
  assert.equal(r.vistos, false);
  assert.deepEqual((await many("select read_at is not null r,delivered_at is not null d from direct_messages where body='sin visto'"))[0], { r: false, d: true });
});

// conversation, messages and receipts; then the three updates, the names and who has the app; and the files held back, once per message with a file.
const COUNT = {}, PER_HOUR = 30;
async function measure() {
  await apart();
  // A second message with a photo: today the files held back are asked once for each.
  await send(ANA, { conversationId: C1, message: "", attachmentUrls: [{ path: `${C1}/${ANA}/otra.png`, name: "otra.png", type: "image/png", size: 10 }] });
  const a = new Tab(ANA); await a.open(C1); await new Tab(BETO).open(C1); await a.again();
  const out = {}, quiet = () => get(ANA, rutaDeRelectura(`?id=${C1}`, true, true));
  out.thread = (await cost(quiet)).what;
  out.list = (await cost(() => get(ANA, ""))).what;
  await send(BETO, { conversationId: C1, message: "llega" });
  out.arrives = (await cost(quiet)).what;
  out.first = (await cost(() => get(ANA, `?id=${C2}`))).what;
  return out;
}
const sizes = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v.length]));
test("the count, as today", async () => {
  COUNT.today = await measure();
  assert.deepEqual(sizes(COUNT.today), { thread: 11, list: 5, arrives: 11, first: 9 });
});
test("the count, with the short read", async () => {
  lean();
  const short = await measure(), before = sizes(COUNT.today), after = sizes(short);
  if (process.env.REREAD_COUNT) {
    console.log(`\n| | Before | After |\n|---|---|---|`);
    for (const [k, label] of [["thread", "The open conversation, nothing new"], ["list", "The list"], ["arrives", "The open conversation, a message arrived"], ["first", "Opening another conversation"]]) console.log(`| ${label} | ${before[k]} | ${after[k]} |`);
    console.log(`| One hour open with the site's channel (${PER_HOUR} safety reads) | ${PER_HOUR * (before.thread + before.list)} | ${PER_HOUR * (after.thread + after.list)} |`);
    console.log(`\nbefore ${JSON.stringify(COUNT.today)}\nafter  ${JSON.stringify(short)}`);
  }
  assert.deepEqual(after, { thread: 5, list: 5, arrives: 8, first: 8 });
  assert.deepEqual([...short.thread].sort(), ["direct_conversations", "direct_messages", "moderation_files", "profiles", "profiles"]);
  // The list is not touched by this change.
  assert.deepEqual(short.list, COUNT.today.list);
});
