// Run: node --test tests/pro-core/versiones-de-archivo.test.mjs
// The versions of a file of a job and what is said about it (src/lib/pro/core/fileversions.ts): the same as the functions of the database, by command and by its route with
// the switch off and on, by the business and by whoever was given the file; who may; and nothing when the object is silent. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions as before, ROUTES, states as beforeStates } from "./_carpetas.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const there = (sql) => `select prueba_there(${sql}) v`, again = "(select case when exists(select 1 from pro_work_file_version_actions where actor_id=$1 and action_id=($2::jsonb->>'actionId')::uuid) then '{\"replayed\":true}'::jsonb else '{}'::jsonb end)";
const READ = "pro_work_file_versions_read($1,$2,$3,$4,$5,$6,$7)";
const change = (action) => ({ owner, id, args }) => [`select pro_work_file_versions_mutate($1,$2::jsonb)||${again} v`, [owner, { action, actionId: id, ...args }]], theirs = (action) => ({ person, id, args }) => [`select pro_work_file_client_comments_mutate($1,$2::jsonb)||${again} v`, [person, { action, actionId: id, ...args }]];
const functions = {
  ...before,
  "file_versions.read": ({ owner, args }) => [there(READ), [owner, args.workId, args.fileId, null, false, null, null]], "file_versions.comments": ({ owner, args }) => [there(READ), [owner, args.workId, args.fileId, args.thread, args.archived, args.after ?? null, null]],
  "file_versions.comment": ({ owner, args }) => [there(READ), [owner, args.workId, args.fileId, null, false, null, args.commentId]], "file_versions.index": ({ owner, args }) => [there("pro_work_file_versions_index($1,$2,$3)"), [owner, args.workId, args.files]],
  "file_versions.add": change("add_version"), "file_versions.restore": change("restore"), "file_comments.create": change("comment_create"), "file_comments.edit": change("comment_edit"), "file_comments.archive": change("comment_archive"), "file_comments.restore": change("comment_restore"),
  "bookings.file_talk": ({ person, args }) => [there("pro_work_file_client_discussion_read($1,$2,$3,$4)"), [person, args.requestId, args.fileId, args.after ?? null]],
  "bookings.file_comment": theirs("create"), "bookings.file_comment_edit": theirs("edit"), "bookings.file_comment_archive": theirs("archive"),
};
const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)), families: await rows("select id::text,work_id job_id,current_version current,version_count versions,revision from pro_work_file_families where owner_id=$1"),
      familyMembers: await rows("select file_id::text,family_id::text from pro_work_file_family_members where owner_id=$1"), versions: await rows("select family_id::text,version_no n,file_id::text,kind,restored_from,note,created_by::text person from pro_work_file_versions where owner_id=$1"),
      said: await rows("select id::text,work_id job_id,family_id::text,thread,version_no,author_kind,author_id::text author,author_name,body,revision,(edited_at is not null)::int edited,(archived_at is not null)::int archived from pro_work_file_comments where owner_id=$1"),
      saidBefore: await rows("select comment_id::text,action_id::text id,actor_id::text person,action,before_value before,after_value after from pro_work_file_comment_history where owner_id=$1"),
    };
  },
  async object(tables, owner) {
    const t = await tables({
      families: ["select id, job_id, current, versions, revision from file_families"], familyMembers: ["select file_id, family_id from file_family_members"], versions: ["select family_id, n, file_id, kind, restored_from, note, person from file_versions"],
      said: ["select id, job_id, family_id, thread, version_no, author_kind, author, author_name, body, revision, edited_at is not null edited, archived_at is not null archived from file_comments"], saidBefore: ["select comment_id, id, person, action, before, after from file_comment_events"],
    });
    return { ...(await beforeStates.object(tables, owner)), ...t, saidBefore: t.saidBefore.map((r) => ({ ...r, before: JSON.parse(r.before), after: JSON.parse(r.after) })) };
  },
};
const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
/** With the index, for the routes: what was already told to it is no longer waiting in the object. */
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
const A = "a".repeat(64), VIEW = { showUpdates: true, showDailyLogs: true, welcomeText: null };

async function start(k) {
  const s = await open(k), { go, done } = s, asked = await s.asked("Clienta Uno"), workId = asked.job;
  const file = async (name, job = workId, ready = true) => { const fileId = uid(); done(await go("jobfiles.reserve", { fileId, workId: job, sourceName: name, name, mimeType: "application/pdf", rawSha256: A, sha256: A, sizeBytes: 100 })); if (ready) done(await go("jobfiles.ready", { fileId, sha256: A })); return fileId; };
  const share = async (fileId, person = asked.person) => done(await go("jobfiles.share", { workId, fileId, recipientId: person, revision: 1 })), add = async (fileId, newFileId, revision, note = null) => done(await go("file_versions.add", { workId, fileId, newFileId, revision, note })).family;
  const say = async (fileId, body, thread = "team", versionNo = null, who = go) => done(await who("file_comments.create", { workId, fileId, commentId: uid(), thread, versionNo, body })).comment;
  return { ...s, asked, another: s.asked, workId, file, share, add, say, see: (fileId, who = go) => who("file_versions.read", { workId, fileId }), page: (fileId, thread = "team", archived = false, after = null) => go("file_versions.comments", { workId, fileId, thread, archived, after }), index: (...files) => go("file_versions.index", { workId, files }) };
}
async function versions(k) {
  const s = await start(k), { go, no, workId, file, add, see, index, owner } = s, a = await file("a.pdf"), b = await file("b.pdf"), d = await file("d.pdf"), wait = await file("e.pdf", workId, false), far = await file("f.pdf", await s.job("otro")), member = await s.member("member");
  const alone = await see(a); assert.deepEqual([alone.revision, alone.versionCount, alone.versions[0].kind, alone.canShare], [0, 1, "original", true]); assert.deepEqual((await index(a, b)).items, []); assert.equal((await go("file_versions.restore", { workId, fileId: a, revision: 0, versionNo: 1, note: null })), "22023");
  await no("file_versions.add", { workId, fileId: a, newFileId: b, revision: 0, note: null }, [[{ revision: 1 }, "40001"], [{ newFileId: a }, "22023"], [{ newFileId: wait }, "22023"], [{ newFileId: far }, "42501"], [{ newFileId: uid() }, "42501"], [{ fileId: wait }, "42501"], [{ fileId: far }, "42501"], [{ workId: "nada" }, "42501"], [{ note: "x".repeat(501) }, "22023"], [{ note: "a\u0001" }, "22023"], [{ revision: -1 }, "22023"], [{ otra: 1 }, "22023"]]);
  const f = (await k.twice(owner, owner, "file_versions.add", { workId, fileId: a, newFileId: b, revision: 0, note: "  Con la puerta  " })).family; assert.deepEqual([f.familyId, f.revision, f.currentFileId, f.versions.map((v) => [v.versionNo, v.kind, v.note])], [a, 1, b, [[2, "upload", "Con la puerta"], [1, "original", null]]]);
  // By any of its files, the same family; and one is in only one.
  assert.deepEqual((await see(b)).familyId, a); await no("file_versions.add", { workId, fileId: b, newFileId: d, revision: 1, note: null }, [[{ newFileId: a }, "22023"], [{ revision: 0 }, "40001"], [{ fileId: d, newFileId: b, revision: 0 }, "22023"]]);
  await s.say(d, "De este se habla"); assert.equal(await go("file_versions.add", { workId, fileId: a, newFileId: d, revision: 1, note: null }), "22023"); const g = await file("g.pdf"); await add(b, g, 1); assert.equal((await member.go("file_versions.read", { workId, fileId: g })).versionCount, 3);
  await no("file_versions.restore", { workId, fileId: g, revision: 2, versionNo: 1, note: null }, [[{ versionNo: 3 }, "22023"], [{ versionNo: 4 }, "22023"], [{ versionNo: 0 }, "22023"], [{ versionNo: 101 }, "22023"], [{ revision: 1 }, "40001"], [{ fileId: uid() }, "42501"]]);
  const back = (await k.twice(owner, owner, "file_versions.restore", { workId, fileId: g, revision: 2, versionNo: 1, note: "La primera" })).family; assert.deepEqual([back.currentVersionNo, back.currentFileId, back.versions[0].kind, back.versions[0].restoredFrom, back.versionCount], [4, a, "restore", 1, 4]);
  assert.deepEqual((await index(a, b, d, g, wait, far)).items.map((i) => [i.fileId, i.versionNo, i.current, i.teamComments]), [[a, 4, true, 0], [b, 2, false, 0], [d, 1, true, 1], [g, 3, false, 0]]);
  for (const [bad, error] of [[{ fileId: uid() }, "P0002"], [{ fileId: wait }, "P0002"], [{ fileId: far }, "P0002"], [{ workId: "nada" }, "P0002"]]) assert.equal(await go("file_versions.read", { workId, fileId: a, ...bad }), error); assert.equal(await go("file_versions.index", { workId: "nada", files: [a] }), "P0002");
  // What is part of a family, or has something said about it, is not deleted for good.
  for (const x of [b, d]) { const at = { workId, subjectId: x }; s.done(await go("jobfiles.trash", { ...at, revision: 0 })); assert.equal(await go("jobfiles.purge", { ...at, revision: 1 }), "22023"); }
}
async function limits(k) {
  const s = await start(k), { go, workId, file, owner } = s, of = k.w.of(owner), a = await file("a.pdf"), b = await file("b.pdf"), d = await file("d.pdf"); await s.add(a, b, 0);
  await k.q("alter table pro_work_file_families disable trigger user"); await k.q("update pro_work_file_families set version_count=100 where owner_id=$1", [owner]); await k.q("alter table pro_work_file_families enable trigger user"); await of.sqlOf("update file_families set versions = 100");
  assert.equal(await go("file_versions.add", { workId, fileId: a, newFileId: d, revision: 1, note: null }), "54000"); assert.equal(await go("file_versions.restore", { workId, fileId: a, revision: 1, versionNo: 1, note: null }), "54000");
  for (let n = 0; n < 500; n++) { const id = uid(); await k.q("insert into pro_work_file_comments(owner_id,work_id,family_id,id,thread,author_kind,author_id,author_name,body) values($1,$2,$3,$4,'team','owner',$1,'',$5)", [owner, workId, d, id, `n${n}`]); await of.sqlOf("insert into file_comments(id, job_id, family_id, thread, author_kind, author, author_name, body, created_at, updated_at) values(?, ?, ?, 'team', 'owner', ?, '', ?, 1, 1)", id, workId, d, owner, `n${n}`); }
  assert.equal(await go("file_comments.create", { workId, fileId: d, commentId: uid(), thread: "team", versionNo: null, body: "x" }), "54000");
}
async function talk(k) {
  const s = await start(k), { go, no, workId, file, say, page, share, owner, done } = s, a = await file("a.pdf"), b = await file("b.pdf"), member = await s.member("member"), put = { workId, fileId: a, commentId: uid(), thread: "team", versionNo: null, body: " Falta la medida " };
  const { comment } = await k.twice(owner, owner, "file_comments.create", put); assert.deepEqual([comment.body, comment.authorName, comment.revision, comment.edited], ["Falta la medida", "Persona Propietaria", 1, false]); assert.equal((await say(a, "De la colaboradora", "team", 1, member.go)).authorName, "Persona Propietaria");
  await no("file_comments.create", { ...put, commentId: uid() }, [[{ commentId: put.commentId }, "22023"], [{ body: "  " }, "22023"], [{ body: "x".repeat(2001) }, "22023"], [{ body: "a\u007f" }, "22023"], [{ versionNo: 2 }, "22023"], [{ thread: "otro" }, "22023"], [{ thread: "client" }, "22023"], [{ thread: "client", versionNo: 1 }, "22023"], [{ fileId: uid() }, "42501"], [{ workId: "nada" }, "42501"], [{ otra: 1 }, "22023"]]);
  const at = { workId, commentId: comment.id, revision: 1 }; assert.equal((await k.twice(owner, owner, "file_comments.edit", { ...at, body: "Falta el alto" })).comment.revision, 2);
  await no("file_comments.edit", { ...at, revision: 2, body: "x" }, [[{ revision: 1 }, "40001"], [{ body: "Falta el alto" }, "22023"], [{ commentId: uid() }, "42501"], [{ workId: "nada" }, "42501"], [{ body: "" }, "22023"]]); assert.equal(await go("file_comments.restore", { ...at, revision: 2 }), "22023");
  await k.twice(owner, owner, "file_comments.archive", { ...at, revision: 2 }); assert.equal(await go("file_comments.edit", { ...at, revision: 3, body: "Tarde" }), "22023"); assert.equal(await go("file_comments.archive", { ...at, revision: 3 }), "22023"); assert.deepEqual([(await page(a)).items.length, (await page(a, "team", true)).items.length, (await s.see(a)).counts], [1, 1, { team: 1, client: 0, teamArchived: 1, clientArchived: 0 }]);
  done(await go("file_comments.restore", { ...at, revision: 3 })); const one = await go("file_versions.comment", { workId, fileId: a, commentId: comment.id }); assert.deepEqual(one.history.map((h) => h.action), ["restore", "archive", "edit", "create"]); assert.equal(await go("file_versions.comment", { workId, fileId: b, commentId: comment.id }), "P0002");
  for (let n = 0; n < 40; n++) await say(a, `Nota ${n}`); const first = await page(a), second = await page(a, "team", false, first.nextCursor), third = await page(a, "team", false, second.nextCursor); assert.deepEqual([first.items.length, second.items.length, third.items.length, third.nextCursor], [20, 20, 2, null]); assert.equal(await page(a, "team", false, uid()), "22023"); assert.equal(await page(a, "client", false, first.nextCursor), "22023");
  await share(a); assert.equal((await say(a, "Para usted", "client", 1)).thread, "client"); await s.add(a, b, 0); assert.equal(await go("file_comments.create", { ...put, commentId: uid(), thread: "client", versionNo: 2, body: "x" }), "22023"); await page(b, "client");
}
/** Whoever was given the file: only what they were given, and only what is theirs. */
async function client(k) {
  const s = await start(k), { go, workId, file, share, say, add, asked, done } = s, a = await file("a.pdf"), b = await file("b.pdf"), d = await file("d.pdf"), loose = await file("x.pdf"), me = asked.look, requestId = asked.id, see = (fileId = a, who = me, after = null) => who("bookings.file_talk", { requestId, fileId, after });
  assert.equal(await see(), "P0002"); await share(a); await add(a, b, 0); await add(a, d, 1); await say(a, "Es del equipo"); await say(a, "Revise la entrada", "client", 1); const v = await see(); assert.deepEqual([v.items.map((x) => [x.body, x.mine, x.fromTeam, x.authorName]), v.sharedVersions.map((x) => x.versionNo), v.canComment], [[["Revise la entrada", false, true, "Negocio de Prueba"]], [1], true]);
  for (const x of [b, loose, uid()]) assert.equal(await see(x), "P0002"); await share(d); assert.deepEqual((await see()).sharedVersions.map((x) => x.versionNo), [3, 1]);
  const put = { requestId, fileId: a, commentId: uid(), body: " Está bien " }, { comment } = await k.twice(asked.person, s.owner, "bookings.file_comment", put); assert.deepEqual([comment.body, comment.versionNo, comment.mine], ["Está bien", 1, true]);
  await s.no("bookings.file_comment", { ...put, commentId: uid() }, [[{ commentId: put.commentId }, "22023"], [{ fileId: b }, "42501"], [{ fileId: loose }, "42501"], [{ requestId: uid() }, "42501"], [{ body: " " }, "22023"], [{ body: "x".repeat(2001) }, "22023"], [{ otra: 1 }, "22023"]], me);
  const at = { requestId, commentId: comment.id, revision: 1 }, mine = (await see()).items.find((x) => x.mine), other = await s.another("Otra Persona"), team = (await go("file_versions.comments", { workId, fileId: a, thread: "client", archived: false, after: null })).items.find((x) => x.authorKind === "owner"); assert.equal(mine.id, comment.id);
  // The business does not change the words of its client, nor the client those of the business; another client sees and touches nothing.
  assert.equal(await go("file_comments.edit", { workId, commentId: comment.id, revision: 1, body: "x" }), "42501"); assert.equal(await me("bookings.file_comment_edit", { ...at, commentId: team.id, body: "x" }), "42501"); assert.equal(await see(a, other.look), "P0002"); for (const who of [other.look, s.as(await k.account())]) { assert.equal(await who("bookings.file_comment", { ...put, commentId: uid() }), "42501"); assert.equal(await who("bookings.file_comment_edit", { ...at, body: "x" }), "42501"); assert.equal(await who("bookings.file_comment_archive", at), "42501"); }
  await k.twice(asked.person, s.owner, "bookings.file_comment_edit", { ...at, body: "Mejor no" }); await s.no("bookings.file_comment_edit", { ...at, revision: 2, body: "x" }, [[{ revision: 1 }, "40001"], [{ body: "Mejor no" }, "22023"], [{ commentId: uid() }, "42501"], [{ revision: 0 }, "22023"]], me);
  // With the files hidden, nothing is seen and nothing is said.
  done(await go("views.save", { workId, ...VIEW, revision: 0, showFiles: false })); assert.equal(await see(), "P0002"); assert.equal(await me("bookings.file_comment", { ...put, commentId: uid() }), "42501"); assert.equal(await me("bookings.file_comment_edit", { ...at, revision: 2, body: "x" }), "42501"); done(await go("views.save", { workId, ...VIEW, revision: 1, showFiles: true }));
  await k.twice(asked.person, s.owner, "bookings.file_comment_archive", { ...at, revision: 2 }); assert.equal(await me("bookings.file_comment_archive", { ...at, revision: 3 }), "42501"); assert.equal((await see()).items.length, 1);
  for (let n = 0; n < 21; n++) await say(a, `Aviso ${n}`, "client", 1); const p = await see(); assert.equal(p.items.length, 20); assert.equal((await see(a, me, p.nextCursor)).items.length, 2); assert.equal(await see(a, me, comment.id), "22023");
}
async function roles(k) {
  const s = await start(k), { workId } = s, a = await s.file("a.pdf"), b = await s.file("b.pdf"), id = (await s.say(a, "Hola")).id, at = { workId, fileId: a }, one = { workId, commentId: id, revision: 1 };
  await whoMay(k, s.owner, [["file_versions.read", at, "read_only"], ["file_versions.index", { workId, files: [a] }, "read_only"], ["file_versions.comments", { ...at, thread: "team", archived: false, after: null }, "read_only"], ["file_versions.comment", { ...at, commentId: id }, "read_only"], ["file_versions.add", { ...at, newFileId: b, revision: 0, note: null }, "member"],
    ["file_versions.restore", { ...at, versionNo: 1, revision: 0, note: null }, "member"], ["file_comments.create", { ...at, commentId: uid(), thread: "team", versionNo: null, body: "x" }, "member"], ["file_comments.edit", { ...one, body: "x" }, "member"], ["file_comments.archive", one, "member"], ["file_comments.restore", one, "member"]], ["file_families", "file_versions", "file_comments", "file_comment_events"]);
}
async function byRoute() {
  const V = "file-versions", s = await all.load(`export * as file_versions from "./src/app/api/pro/${V}/route";`), o = await start(web), { workId, owner, asked } = o, stranger = await web.business(), not = { person: stranger, owner: stranger }, m = await o.member("read_only"), looks = { person: m.person, owner, role: "read_only" }, me = { person: asked.person, owner: asked.person }, requestId = asked.id;
  const sets = { off: null, on: null }; for (const side of ["off", "on"]) { const a = await o.file("a.pdf"), b = await o.file("b.pdf"); await o.share(a); sets[side] = { a, b }; }
  await offAndOn({ all, s, owner, least: 14, w: web.w, plain: (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at")), day: async (h, side) => {
    const { a, b } = sets[side], ok = async (r) => { const v = await r; assert.equal(v.status, 200, JSON.stringify(v.body)); return v.body; }, at = { workId, fileId: a };
    const put = { action: "add_version", actionId: uid(), ...at, newFileId: b, revision: 0, note: "Nueva" }; await ok(h.get(V, at)); await ok(h.post(V, put)); await ok(h.post(V, put)); await ok(h.post(V, { action: "restore", actionId: uid(), ...at, versionNo: 1, revision: 1, note: null }));
    const say = { action: "comment_create", actionId: uid(), ...at, commentId: uid(), thread: "client", versionNo: 1, body: "Revise" }; await ok(h.post(V, say)); await ok(h.post(V, { action: "comment_edit", actionId: uid(), workId, commentId: say.commentId, revision: 1, body: "Revise bien" })); await ok(h.get(V, { ...at, commentId: say.commentId })); await ok(h.get(V, { ...at, thread: "client" }, looks)); await ok(h.get(V, { workId, index: `${a},${b}` }));
    const mine = { action: "create", actionId: uid(), requestId, fileId: a, commentId: uid(), body: "De acuerdo" }, talk = { requestId, fileId: a }; await ok(h.post(V, mine, me)); await ok(h.post(V, mine, me)); await ok(h.post(V, { action: "edit", actionId: uid(), requestId, commentId: mine.commentId, revision: 1, body: "Muy bien" }, me)); await ok(h.get(V, talk, me)); await ok(h.post(V, { action: "archive", actionId: uid(), requestId, commentId: mine.commentId, revision: 2 }, me)); await ok(h.get(V, talk, me));
    for (const r of [await h.get(V, at, not), await h.get(V, talk, not), await h.post(V, { ...say, actionId: uid(), commentId: uid() }, not), await h.post(V, { ...mine, actionId: uid(), commentId: uid() }, not), await h.get(V, { ...at, otra: 1 }), await h.get(V, { workId, fileId: uid() })]) assert.notEqual(r.status, 200, JSON.stringify(r.body));
    return [["get", V, at], ["post", V, { ...say, actionId: uid(), commentId: uid() }], ["get", V, talk, me], ["post", V, { ...mine, actionId: uid(), commentId: uid() }, me]];
  } });
}
part("scenes", () => { for (const [what, scene] of [["the versions", versions], ["as many as there may be", limits], ["what is said", talk], ["whoever was given it", client], ["who may", roles]]) test(what, () => scene(c)); test("by its route, off and on", byRoute); });
part("mistakes", () => {
  for (const [what, scene, from, to] of [
    ["over what somebody else did", versions, 'if ((f?.revision ?? 0) !== revision) refuse("40001", "Versions changed"); if (fresh', "if (fresh"], ["in two families", versions, 'if (store.one("select 1 x from file_family_members where file_id = ?", fresh))', "if (false)"], ["the file of another job", versions, "f.entity = 'job' and f.entity_id = ?`, id, job)", "f.entity = 'job' and ? <> ''`, id, job)"],
    ["the words of the client", client, 'if (action === "edit" && c.author_kind !== "owner")', "if (false)"], ["one that they were not given", client, "f.shared_at !== null && f.client === ctx.session.person.id ? f", "f ? f"], ["what is of the team", client, "\"thread = 'client' and archived_at is null and", '"archived_at is null and'], ["with the files hidden", client, 'return mayShow(ctx, r.job, "showFiles") ? r', "return true ? r"],
    ["one that is not shared", talk, 'if (thread === "client" && fileIn', "if (false && fileIn"], ["without what it said before", talk, "before === null ? null : JSON.stringify(before)", "null"], ["without a limit", limits, ">= COMMENTS)", ">= 999)"],
  ]) test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [["fileversions.ts", from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
  test("noticed: deleted with its versions", async () => { const k = await comparator({ functions, states, changes: [["jobfolders.ts", " union all select 1 from file_family_members where file_id = ?1", ""]], db: c.db }); try { await assert.rejects(versions(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
