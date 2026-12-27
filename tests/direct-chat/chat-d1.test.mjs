// Run: node --test tests/direct-chat/chat-d1.test.mjs
// The copy of direct messages in D1 (docs/infra/chat-d1.md) and the message sent once (envio-una-vez.md); the base is in _chat.mjs.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { HOST, ANA, bundle, read, part, migration, base, pg, many, client, rpc, session, d1, TABLE_NAMES, copy, source, sorted, same, count, PATH, fill, on, minute, call, list, thread, send, askedMessages, readAll, uid, BETO, CARLA, C1, C2, asked, app, sentBy, undo824, NOTICES } from "./_chat.mjs";

test("the columns are the same in the application, D1 and the tables of the source", async () => {
  for (const table of TABLE_NAMES) {
    const spec = app.TABLES[table];
    const columns = await many(`select column_name c,data_type d from information_schema.columns where table_schema='public' and table_name='${table}'`);
    assert.deepEqual(columns.map((r) => r.c).sort(), [...Object.keys(spec), ...(app.WITHDRAWN_COLUMNS[table] ?? [])].sort(), table);
    assert.deepEqual(globalThis.__d1.sql.prepare(`select name from pragma_table_info('${table}')`).all().map((r) => r.name).filter((n) => !n.startsWith("_")).sort(), Object.keys(spec).sort(), table);
    for (const { c, d } of columns) if (spec[c]) assert.equal(spec[c], d === "boolean" ? "bool" : d === "integer" ? "num" : d === "jsonb" || d === "ARRAY" ? "json" : d === "text" ? "text" : "id", `${table}.${c}`);
  }
});

test("off: the database answers as before, also when the browser allows the copy, and D1 is not touched", async () => {
  const plain = await list(ANA, ""), allowed = await list(ANA);
  assert.deepEqual(allowed, plain);
  assert.equal(plain.conversations.length, 2);
  assert.equal((await thread(ANA)).messages.length, 3);
  assert.ok(askedMessages() && !asked.some((t) => t.startsWith("session:")));
  for (const t of TABLE_NAMES) assert.equal(globalThis.__d1.sql.prepare(`select count(*) n from ${t}`).get().n, 0);
});

test("lists and history answer the same from the copy as from the database, without asking it for messages", async () => {
  await readAll();
  const all = async () => {
    const out = {};
    for (const who of [ANA, BETO, CARLA]) for (const q of ["", "?status=archived"]) out[`${who}${q}`] = await list(who, q ? `${q}&copia=1` : "?copia=1");
    for (const [who, id] of [[ANA, C1], [BETO, C1], [ANA, C2], [CARLA, C2]]) out[`${who} ${id}`] = await thread(who, id);
    return out;
  };
  const before = await all();
  await on(); const after = await all();
  assert.deepEqual(after, before);
  assert.ok(!askedMessages(), "the copy answered the messages");
  asked.length = 0; await list(ANA);
  assert.ok(!asked.includes("direct_conversations"), "the copy answered the list");
  await same();
  asked.length = 0; await list(ANA, "");
  assert.ok(asked.includes("direct_conversations"), "without copia=1 the database answers");
});

test("the copy never answers when opening a thread would have to mark something, and unread counts stay the same", async () => {
  await on();
  const unread = () => many(`select id,client_unread_count c,professional_unread_count p from direct_conversations order by id`);
  asked.length = 0;
  const opened = await thread(BETO);
  assert.ok(askedMessages(), "unread messages: the database answers and marks them");
  assert.equal(opened.messages.length, 3);
  assert.deepEqual((await unread()).map((r) => [r.c, r.p]), [[1, 0], [1, 0]]);
  // Ana's side of the first conversation and the second conversation were not touched.
  assert.equal(await count(`select count(*) n from direct_messages where conversation_id='${C2}' and read_at is not null`), 0);
  await minute();
  const listed = await list(ANA);
  assert.deepEqual(listed.conversations.map((c) => [c.id, c.client_unread_count]), [[C2, 1], [C1, 1]]);
});

test("a send gives one message, one notice and one push, and it is never missing from the history", async () => {
  await readAll(); await on();
  const toBeto = () => count(`select count(*) n from notification_push_outbox o join notifications n on n.id=o.notification_id where n.user_id='${BETO}' and n.type='direct_message' and o.status='pending' and n.message='nuevo'`);
  const sent = await send(ANA, { conversationId: C1, message: "nuevo" });
  assert.equal(sent.status, 200);
  assert.equal(await count("select count(*) n from direct_messages where body='nuevo'"), 1);
  assert.equal(await toBeto(), 1);
  assert.equal(await count(`select count(*) n from notifications where user_id='${BETO}' and type='direct_message' and data->>'conversation_id'='${C1}'`), 1);
  assert.equal(await count(`select professional_unread_count n from direct_conversations where id='${C1}'`), 1);
  assert.equal((await thread(ANA)).messages.at(-1).body, "nuevo");
  await same();
  // Written only by SQL and not copied yet: the conversation names a newer message than the copy has.
  await thread(BETO, C1, false); await minute();
  await pg.exec(`select send_direct_message_atomic('${C1}','${BETO}','solo en la base')`);
  asked.length = 0;
  assert.equal((await thread(BETO)).messages.at(-1).body, "solo en la base");
  assert.ok(askedMessages());
});

test("a conversation row that reached the copy before its message does not hide the message", async () => {
  await readAll(); await on();
  await send(ANA, { conversationId: C1, message: "nuevo" });
  await thread(BETO, C1, false); await minute();
  globalThis.__d1.sql.exec("delete from direct_messages where body='nuevo'");
  asked.length = 0;
  assert.equal((await thread(ANA)).messages.at(-1).body, "nuevo");
  assert.ok(askedMessages());
});

test("a copy that is behind never takes back a tick; with read receipts off the copy still answers", async () => {
  await on();
  await thread(BETO, C1, false); await minute();
  // Delivered and read in the database, not copied yet: Ana's messages have no mark in the copy.
  await thread(ANA, C1, false); await minute();
  await send(ANA, { conversationId: C1, message: "visto" });
  await minute();
  await thread(BETO, C1, false);
  globalThis.__d1.sql.prepare("update copy_state set v=? where area='chat' and k='fresh_at'").run(String(Date.now()));
  assert.ok(!copy("direct_messages").find((m) => m.body === "visto").read_at);
  asked.length = 0;
  assert.ok((await thread(ANA)).messages.at(-1).read_at);
  assert.ok(askedMessages(), "a mark of one's own is pending in the copy");
  await pg.exec(`reset role;update profiles set confirmaciones_de_lectura=false where id='${ANA}';set role service_role`);
  await minute(); asked.length = 0;
  assert.equal((await thread(ANA)).messages.at(-1).read_at, null);
  assert.ok(!askedMessages(), "receipts off: nothing of read marks is waited for");
});

test("editing, deleting and hiding are in the copy when the answer leaves", async () => {
  await readAll(); await on();
  const mine = (await many(`select id from direct_messages where conversation_id='${C1}' and sender_id='${ANA}' order by created_at`)).map((r) => r.id);
  assert.equal((await call(ANA, "message", "PATCH", { body: { messageId: mine[0], body: "corregido" } })).status, 200);
  assert.equal(copy("direct_messages").find((m) => m.id === mine[0]).body, "corregido");
  assert.equal((await call(ANA, "message", "DELETE", { body: { messageId: mine[1], scope: "everyone" } })).status, 200);
  const gone = copy("direct_messages").find((m) => m.id === mine[1]);
  assert.deepEqual([gone.body, gone.attachment_urls, !!gone.deleted_at], ["", [], true]);
  assert.equal((await call(BETO, "message", "DELETE", { body: { messageId: mine[0], scope: "me" } })).status, 200);
  asked.length = 0;
  assert.ok(!(await thread(BETO)).messages.some((m) => m.id === mine[0]), "hidden for Beto");
  assert.ok((await thread(ANA)).messages.some((m) => m.id === mine[0]), "Ana keeps it");
  assert.ok(!askedMessages(), "from the copy");
  await same();
});

test("the notice of an edited or deleted message does not keep the previous text, nor does its copy", async () => {
  await readAll(); await on();
  NOTICES.forEach((k) => { process.env[k] = "1"; });
  await send(ANA, { conversationId: C1, message: "texto anterior" });
  await fill("avisos");
  const notice = () => copy("notifications").find((n) => n.user_id === BETO && n.type === "direct_message" && n.data.conversation_id === C1).message;
  assert.equal(notice(), "texto anterior");
  const [{ id: messageId }] = await many("select id from direct_messages where body='texto anterior'");
  assert.equal((await call(ANA, "message", "PATCH", { body: { messageId, body: "texto nuevo" } })).status, 200);
  assert.equal(notice(), "texto nuevo");
  assert.equal((await call(ANA, "message", "DELETE", { body: { messageId, scope: "everyone" } })).status, 200);
  assert.equal(notice(), (await many("select message m from notifications where type='direct_message' and user_id=$1 and data->>'conversation_id'=$2", [BETO, C1]))[0].m);
  assert.doesNotMatch(notice(), /texto/);
});

test("a closed account with an open session gets 401 from every handler and changes nothing, off and on", async () => {
  await readAll();
  const [{ id: messageId }] = await many(`select id from direct_messages where conversation_id='${C1}' and sender_id='${ANA}' limit 1`);
  await pg.exec(`reset role;update profiles set is_disabled=true where id='${ANA}';set role service_role`);
  const all = async () => sorted([...await source("direct_messages"), ...await source("direct_conversations"), ...await source("user_blocks")]);
  const before = await all();
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    for (const [route, method, o] of [
      ["chat", "GET", {}], ["chat", "GET", { query: `?id=${C1}&copia=1` }], ["chat", "POST", { body: { conversationId: C1, message: "x" } }], ["chat", "PATCH", { body: { conversationId: C1, status: "archived" } }], ["chat", "DELETE", { body: { conversationId: C1 } }],
      ["message", "PATCH", { body: { messageId, body: "x" } }], ["message", "DELETE", { body: { messageId, scope: "me" } }],
      ["block", "GET", {}], ["block", "POST", { body: { profileId: BETO } }], ["block", "DELETE", { query: `?profileId=${BETO}` }],
    ]) assert.equal((await call(ANA, route, method, o)).status, 401, `${mode} ${method} ${route}`);
  }
  assert.deepEqual(await all(), before);
});

test("another account cannot read, write in, change nor delete a conversation of others, off and on", async () => {
  await readAll();
  for (const mode of ["off", "on"]) {
    if (mode === "on") await on();
    const before = await source("direct_messages"), conversations = await source("direct_conversations");
    const [message] = await many(`select id from direct_messages where conversation_id='${C1}' and sender_id='${ANA}' limit 1`);
    for (const who of [CARLA, null]) {
      assert.deepEqual((await list(who)).conversations?.map((c) => c.id), who ? [C2] : undefined, mode);
      for (const [route, method, o] of [
        ["chat", "GET", { query: `?id=${C1}&copia=1` }], ["chat", "POST", { body: { conversationId: C1, message: "x" } }], ["chat", "PATCH", { body: { conversationId: C1, read: true } }],
        ["chat", "PATCH", { body: { conversationId: C1, status: "archived" } }], ["chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "abuso" } }],
        ["chat", "DELETE", { body: { conversationId: C1 } }], ["message", "PATCH", { body: { messageId: message.id, body: "otro" } }], ["message", "DELETE", { body: { messageId: message.id, scope: "everyone" } }],
      ]) assert.ok((await call(who, route, method, o)).status >= 400, `${mode} ${method} ${route}`);
    }
    assert.deepEqual(sorted(await source("direct_messages")), sorted(before), mode);
    assert.deepEqual(sorted(await source("direct_conversations")), sorted(conversations), mode);
  }
});

test("with the copy on, a closed account and a missing second factor read nothing", async () => {
  await readAll(); await on();
  for (const who of [{ id: ANA, totp: true }]) for (const q of ["", "?copia=1", "?conteo=1", `?id=${C1}&copia=1`]) assert.equal((await call(who, "chat", "GET", { query: q })).status, 403, q);
  assert.equal((await call({ id: ANA, totp: true, aal: "aal2" }, "chat", "GET", {})).status, 200);
  await pg.exec(`reset role;update profiles set is_disabled=true where id='${ANA}';set role service_role`);
  for (const q of ["", "?copia=1", "?status=archived&copia=1", "?status=blocked", "?conteo=1", `?id=${C1}`, `?id=${C1}&copia=1`]) assert.equal((await call(ANA, "chat", "GET", { query: q })).status, 401, q);
});

test("a block is in the copy at once: the blocked person loses the conversation from the list", async () => {
  await readAll(); await on();
  assert.equal((await call(ANA, "block", "POST", { body: { profileId: BETO, reason: "abuso" } })).status, 200);
  asked.length = 0;
  assert.deepEqual((await list(BETO)).conversations, []);
  assert.deepEqual((await list(ANA)).conversations.map((c) => c.id), [C2]);
  assert.equal((await send(BETO, { conversationId: C1, message: "x" })).status, 403);
  assert.equal(copy("user_blocks").length, 1);
  await same();
  assert.equal((await call(ANA, "block", "DELETE", { query: `?profileId=${BETO}` })).status, 200);
  assert.equal(copy("user_blocks").length, 0);
  assert.equal((await list(BETO)).conversations.length, 1);
  await same();
});

test("archiving, deleting a conversation and blocking from the chat are in the copy at once", async () => {
  await readAll(); await on();
  assert.equal((await call(ANA, "chat", "PATCH", { body: { conversationId: C2, status: "archived" } })).status, 200);
  assert.deepEqual((await list(ANA)).conversations.map((c) => c.id), [C1]);
  assert.deepEqual((await list(ANA, "?status=archived&copia=1")).conversations.map((c) => c.id), [C2]);
  assert.equal((await call(BETO, "chat", "DELETE", { body: { conversationId: C1 } })).status, 200);
  assert.deepEqual((await list(BETO)).conversations, []);
  assert.equal((await thread(BETO)).status, 404);
  assert.equal((await list(ANA)).conversations.length, 1, "Ana keeps hers");
  assert.equal((await call(CARLA, "chat", "PATCH", { body: { conversationId: C2, action: "block_and_report", reason: "abuso" } })).status, 200);
  assert.deepEqual((await list(ANA, "?status=archived&copia=1")).conversations, []);
  await same();
});

test("an account that is deleted leaves the copy with its conversations, messages and blocks", async () => {
  await on();
  await call(CARLA, "block", "POST", { body: { profileId: ANA } });
  await pg.exec(`reset role;delete from auth.users where id='${ANA}';set role service_role`);
  await app.refreshAreas();
  for (const t of TABLE_NAMES) assert.ok(!JSON.stringify(copy(t)).includes(ANA), t);
  await same();
  assert.match(read("src/lib/account-deletion/process.ts"), /await refreshAreas\(\)/);
});

test("when the copy is old or incomplete the database answers", async () => {
  await readAll(); await on();
  globalThis.__d1.sql.exec("update copy_state set v='1' where area='chat' and k='fresh_at'");
  asked.length = 0;
  assert.equal((await list(ANA)).conversations.length, 2);
  assert.equal((await thread(ANA)).messages.length, 3);
  assert.ok(asked.includes("direct_conversations") && askedMessages());
});

test("a file removed by moderation has no address, also from the copy", async () => {
  await readAll(); await on();
  globalThis.__quarantined = [PATH];
  asked.length = 0;
  const found = (await thread(BETO)).messages.find((m) => m.attachment_urls.length);
  assert.equal(found.attachment_urls[0].url, null);
  assert.ok(!askedMessages());
});

test("undoing 824 leaves messages, notices and sending as they were", async () => {
  await pg.exec("reset role");
  await pg.exec(undo824);
  const before = await count("select count(*) n from direct_messages");
  await pg.exec(`select send_direct_message_atomic('${C1}','${ANA}','después')`);
  assert.equal(await count("select count(*) n from direct_messages"), before + 1);
  assert.equal(await count("select count(*) n from area_sync_log where area='chat'"), 0);
});

test("the browser allows the copy only when nothing changed for a while", async () => {
  const listeners = {}, now = Date.now, add = (n, f) => { listeners[n] = f; };
  globalThis.window = { addEventListener: add }; globalThis.document = { addEventListener: add };
  let t = now(); Date.now = () => t;
  try {
    const browser = await bundle("export * from './src/lib/direct-chat/copia-cliente';");
    assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat");
    t += 3 * 60_000;
    assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat?copia=1");
    assert.equal(browser.rutaDeChat("/api/direct-chat?id=1"), "/api/direct-chat?id=1&copia=1");
    for (const event of ["directMessagesChanged", "notificationsChanged", "focus", "pageshow", "online", "contratacr:app-resume", "visibilitychange"]) {
      t += 3 * 60_000; listeners[event]();
      assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat", event);
    }
    t += 3 * 60_000; browser.marcarCambioDeChat();
    assert.equal(browser.rutaDeChat("/api/direct-chat"), "/api/direct-chat");
  } finally { Date.now = now; delete globalThis.window; delete globalThis.document; }
});

// ── A message sent twice is saved once (docs/infra/envio-una-vez.md) ──
const file840 = ["supabase/migrations", "docs/infra/por-aplicar"].map((d) => `${d}/840_message_sent_once.sql`).find((f) => existsSync(f));
/** Only the part of the direct messages: the conversations with a business are in contactos-d1.test.mjs. */
const m840 = read(file840).replace(/-- Conversations with a business: as in 581[\s\S]*?(?=notify pgrst)/, "");
const with840 = async () => { await pg.exec(`reset role;${m840};set role service_role`); sentBy.length = 0; Object.assign(globalThis, { __outside: [], __counted: [], __pushes: 0 }); };
const K = (n) => `00000000-0000-4000-a000-${String(n).padStart(12, "0")}`;
const effects = async (id = C1, who = BETO) => ({
  messages: await count(`select count(*) n from direct_messages where conversation_id='${id}'`),
  unread: await count(`select client_unread_count+professional_unread_count n from direct_conversations where id='${id}'`),
  queued: await count(`select count(*) n from notification_push_outbox where user_id='${who}'`),
  notices: await count(`select count(*) n from notifications where user_id='${who}'`), pushes: globalThis.__pushes,
});

test("sent twice with its key: one message, one notice, one push and one count; without a key, as always", async () => {
  await readAll(); await with840();
  const first = await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(1) }), once = await effects();
  assert.equal(first.status, 200);
  const again = await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(1).toUpperCase() });
  assert.equal(again.status, 200); assert.equal(again.message.id, first.message.id); assert.equal(again.message.body, "una vez");
  assert.deepEqual(await effects(), once);
  // The e-mail goes with the key of the message; WhatsApp only the first time.
  assert.deepEqual(globalThis.__outside, [[first.message.id, false], [first.message.id, true]]);
  // Read by the other person: a late retry does not tell them again, nor tells the sender that it was read.
  await thread(BETO, C1, false);
  const late = await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(1) });
  assert.equal(late.message.id, first.message.id); assert.ok(!("read_at" in late.message) && !("hidden_for" in late.message));
  assert.equal(globalThis.__outside.length, 2);
  // A page or an app from before, and the same words on purpose.
  for (const sendKey of [undefined, "x", 7, null]) assert.equal((await send(ANA, { conversationId: C1, message: "una vez", sendKey })).status, 200);
  assert.equal((await send(ANA, { conversationId: C1, message: "una vez", sendKey: K(2) })).status, 200);
  assert.equal(await count("select count(*) n from direct_messages where body='una vez'"), 6);
});

test("saved, but the answer was lost: the retry gets the message, and its quote", async () => {
  await readAll(); await with840();
  const quoted = (await many(`select id from direct_messages where conversation_id='${C1}' order by created_at limit 1`))[0].id;
  const plain = globalThis.__db;
  globalThis.__db = { ...plain, rpc: async (name, a) => { const r = await plain.rpc(name, a); return name === "send_direct_message_once" ? { data: null, error: { message: "fetch failed", code: "" } } : r; } };
  const lost = await send(ANA, { conversationId: C1, message: "se cortó", sendKey: K(3), replyToId: quoted });
  assert.equal(lost.status, 500);
  assert.deepEqual(sentBy.filter((n) => n.startsWith("send_")), ["send_direct_message_once"], "in doubt it is never sent by the other function");
  globalThis.__db = plain;
  const again = await send(ANA, { conversationId: C1, message: "se cortó", sendKey: K(3), replyToId: quoted });
  assert.equal(again.status, 200); assert.equal(again.message.reply_to_id, quoted);
  assert.equal(await count("select count(*) n from direct_messages where body='se cortó'"), 1);
  assert.deepEqual(globalThis.__outside, [[again.message.id, true]], "the e-mail that the cut call never reached");
});

test("the key of somebody else, or of another conversation, gives nothing of theirs", async () => {
  await readAll(); await with840();
  const mine = await send(ANA, { conversationId: C1, message: "de Ana", sendKey: K(4) });
  const other = await send(BETO, { conversationId: C1, message: "de Beto", sendKey: K(4) });
  const elsewhere = await send(ANA, { conversationId: C2, message: "de Ana", sendKey: K(4) });
  assert.equal(new Set([mine, other, elsewhere].map((r) => r.message.id)).size, 3);
  assert.equal(other.message.sender_id, BETO); assert.equal(elsewhere.message.conversation_id, C2);
  assert.equal((await send(CARLA, { conversationId: C1, message: "de Ana", sendKey: K(4) })).status, 403);
  for (const [who, code] of [[CARLA, "42501"], [null, "42501"]]) {
    const r = await client("admin").rpc("send_direct_message_once", { p_conversation_id: C1, p_sender_id: who, p_send_key: K(4), p_content: "x", p_body: "de Ana" });
    assert.equal(r.error.code, code); assert.equal(r.data, null);
  }
  await pg.exec("set role authenticated");
  await assert.rejects(pg.query("select * from direct_message_sends"), /permission denied/);
  await assert.rejects(pg.query(`select send_direct_message_once('${C1}','${ANA}','${K(4)}','x','x')`), /permission denied/);
  await pg.exec("set role service_role");
});

test("another text with the same key is not taken for sent; the same file uploaded again is", async () => {
  await readAll(); await with840();
  assert.equal((await send(ANA, { conversationId: C1, message: "uno", sendKey: K(5) })).status, 200);
  const other = await send(ANA, { conversationId: C1, message: "dos", sendKey: K(5) });
  assert.equal(other.status, 409); assert.equal(other.message, undefined);
  assert.equal(await count("select count(*) n from direct_messages where body in('uno','dos')"), 1);
  const photo = (name) => [{ path: `${C1}/${ANA}/${name}`, name: "foto.png", type: "image/png", size: 10 }];
  const a = await send(ANA, { conversationId: C1, attachmentUrls: photo("1.png"), sendKey: K(6) }), b = await send(ANA, { conversationId: C1, attachmentUrls: photo("2.png"), sendKey: K(6) });
  assert.equal(b.message.id, a.message.id); assert.match(b.message.attachment_urls[0].path, /1\.png$/);
  // Edited or deleted afterwards: the retry gives it as it is now, and does not bring it back.
  assert.equal((await call(ANA, "message", "DELETE", { body: { messageId: a.message.id, scope: "everyone" } })).status, 200);
  const gone = await send(ANA, { conversationId: C1, attachmentUrls: photo("3.png"), sendKey: K(6) });
  assert.ok(gone.message.deleted_at); assert.deepEqual(gone.message.attachment_urls, []);
});

test("blocked or closed, a key opens nothing: neither a new message nor the one that was saved", async () => {
  await readAll(); await with840();
  assert.equal((await send(ANA, { conversationId: C1, message: "antes", sendKey: K(7) })).status, 200);
  assert.equal((await call(BETO, "chat", "PATCH", { body: { conversationId: C1, action: "block_and_report", reason: "molesta" } })).status, 200);
  const before = await count("select count(*) n from direct_messages");
  for (const [message, sendKey] of [["antes", K(7)], ["después", K(8)]]) {
    assert.equal((await send(ANA, { conversationId: C1, message, sendKey })).status, 403);
    const r = await client("admin").rpc("send_direct_message_once", { p_conversation_id: C1, p_sender_id: ANA, p_send_key: sendKey, p_content: "x", p_body: message });
    assert.equal(r.error.code, "42501");
  }
  await pg.exec(`update direct_conversations set status='archived' where id='${C2}'`);
  assert.equal((await send(ANA, { conversationId: C2, message: "cerrada", sendKey: K(9) })).status, 500);
  assert.equal(await count("select count(*) n from direct_messages"), before);
});

test("a note of voice sent twice keeps the audio of the saved one and drops the second upload", async () => {
  await readAll(); await with840();
  const dropped = []; globalThis.__r2 = { delete: async (k) => { dropped.push(...[k].flat()); } };
  const note = (n) => ({ key: `${HOST}/mensajes-voz/${C1}/${uid(n)}.webm`, durationMs: 23000 });
  const a = await send(ANA, { conversationId: C1, voice: note(901), sendKey: K(10) }), b = await send(ANA, { conversationId: C1, voice: note(902), sendKey: K(10) });
  assert.equal(a.status, 200); assert.equal(b.message.id, a.message.id); assert.equal(b.message.voice_key, note(901).key);
  assert.deepEqual(dropped, [note(902).key]);
  // Without an answer from the database the audio stays; refused by it, the audio goes.
  const plain = globalThis.__db; dropped.length = 0;
  globalThis.__db = { ...plain, rpc: async (name, x) => { await plain.rpc(name, x); return { data: null, error: { message: "fetch failed", code: "" } }; } };
  assert.equal((await send(ANA, { conversationId: C1, voice: note(903), sendKey: K(11) })).status, 500); assert.deepEqual(dropped, []);
  globalThis.__db = { ...plain, rpc: async () => ({ data: null, error: { message: "canceling statement", code: "57014" } }) };
  assert.equal((await send(ANA, { conversationId: C1, voice: note(904), sendKey: K(12) })).status, 500); assert.deepEqual(dropped, [note(904).key]);
});

test("the application before the migration, the migration before the application, and the way back", async () => {
  await readAll(); sentBy.length = 0;
  const early = await send(ANA, { conversationId: C1, message: "sin la 840", sendKey: K(13) });
  assert.equal(early.status, 200); assert.deepEqual(sentBy, ["send_direct_message_once", "send_direct_message_atomic"]);
  await with840();
  // Whoever calls the functions of before keeps working.
  await rpc("send_direct_message_atomic", { p_conversation_id: C1, p_sender_id: ANA, p_body: "página vieja", p_attachment_urls: [] });
  assert.equal((await send(ANA, { conversationId: C1, message: "con la 840", sendKey: K(14) })).status, 200);
  // The keys are kept two days.
  await pg.exec("update direct_message_sends set created_at=now()-interval '3 days'");
  await send(ANA, { conversationId: C1, message: "limpia", sendKey: K(15) });
  assert.equal(await count("select count(*) n from direct_message_sends"), 1);
  const undo = read("docs/infra/rollback/840_message_sent_once.sql").replace(/-- The three functions of the conversations[\s\S]*?(?=notify pgrst)/, "");
  await pg.exec(`reset role;${undo};set role service_role`);
  assert.equal((await send(ANA, { conversationId: C1, message: "de vuelta", sendKey: K(16) })).status, 200);
  assert.equal(await count("select count(*) n from direct_messages where body in('sin la 840','página vieja','con la 840','limpia','de vuelta')"), 5);
});

test("the keys go with the conversation", async () => {
  await with840(); await send(ANA, { conversationId: C1, message: "llave", sendKey: K(17) });
  await pg.exec(`reset role;delete from auth.users where id='${ANA}';set role service_role`);
  assert.equal(await count("select count(*) n from direct_message_sends"), 0);
});

test("on the device: the same message keeps its key until it arrives, also after opening the page again", async () => {
  const { sendKeys } = await bundle("export * from './src/lib/direct-chat/llave-de-envio';");
  const kept = new Map(), store = { getItem: (k) => kept.get(k) ?? null, setItem: (k, v) => kept.set(k, v), removeItem: (k) => kept.delete(k) };
  let t = 1e12; const page = () => sendKeys("ana", store, () => t), one = page();
  const key = one.take("beto", ["hola", []]);
  assert.equal(one.take("beto", ["hola", []]), key); assert.equal(page().take("beto", ["hola", []]), key, "the page was opened again");
  assert.notEqual(one.take("carla", ["hola", []]), key); assert.equal(page().take("beto", ["hola", []]), key, "another conversation does not touch it");
  assert.ok(![...kept.values()].some((v) => v.includes("hola")), "the text is not kept here");
  assert.notEqual(sendKeys("otra", store, () => t).take("beto", ["hola", []]), key);
  const changed = one.take("beto", ["hola!", []]); assert.notEqual(changed, key);
  one.forget("beto"); assert.notEqual(page().take("beto", ["hola!", []]), changed, "it arrived: the same words are another message");
  const last = page().take("beto", ["hola!", []]); t += 86_400_001; assert.notEqual(page().take("beto", ["hola!", []]), last);
  // Without storage (private mode, blocked) its own retries still work.
  for (const none of [null, { getItem() { throw Error(); }, setItem() { throw Error(); }, removeItem() { throw Error(); } }]) { const k = sendKeys("ana", none); assert.equal(k.take("x", [1]), k.take("x", [1])); k.forget("x"); }
});
