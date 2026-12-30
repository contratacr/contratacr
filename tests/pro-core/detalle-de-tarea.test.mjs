// Run: node --test tests/pro-core/detalle-de-tarea.test.mjs
// What is said about a task and the files that go with it (src/lib/pro/core/taskdetail.ts): the same as the functions of the database, by command and by its route with the
// switch off and on; who may; and nothing when the object is silent. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions as before, ROUTES, states as beforeStates } from "./_carpetas.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const again = "(select case when exists(select 1 from pro_ops_actions where owner_id=$1 and person_id=$2 and action_id=($3::jsonb->>'actionId')::uuid) then '{\"replayed\":true}'::jsonb else '{}'::jsonb end)";
const sends = (name, more = {}) => ({ owner, person, id, args }) => [`select ${name}($1,$2,$3::jsonb)||${again} v`, [owner, person, { ...more, actionId: id, ...args }]];
const functions = {
  ...before, "task_detail.read": ({ owner, person, args }) => ["select pro_task_center_detail_read($1,$2,$3,$4) v", [owner, person, args.workId, args.taskId]], "task_detail.comment": sends("pro_task_center_comment_add"),
  "task_detail.edit": sends("pro_task_center_comment_change", { action: "edit" }), "task_detail.delete": sends("pro_task_center_comment_change", { action: "delete" }), "task_detail.link": sends("pro_task_center_file_link", { action: "link" }), "task_detail.unlink": sends("pro_task_center_file_link", { action: "unlink" }),
};
const states = {
  async postgres(q, owner) {
    const rows = (text) => q(text, [owner]);
    return {
      ...(await beforeStates.postgres(q, owner)), taskComments: await rows("select id::text,work_id job_id,task_id::text,author_id::text author,author_name,body,mentions,(edited_at is not null)::int edited,deleted_by::text from pro_task_center_comments where owner_id=$1"),
      taskVersions: await rows("select comment_id::text,rev,kind,previous_body body,changed_by::text person from pro_task_center_comment_revisions where owner_id=$1"), taskFiles: await rows("select task_id::text,file_id::text,work_id job_id,linked_by::text,linked_by_name,unlinked_by::text from pro_task_center_file_links where owner_id=$1"),
      mentioned: await rows("select person_id::text person,event,source_key,title,body,link from pro_notifications where owner_id=$1 and source_key like 'mention:%'"),
    };
  },
  async object(tables, owner) {
    const t = await tables({ taskComments: ["select id, job_id, task_id, author, author_name, body, mentions, edited_at is not null edited, deleted_by from task_comments"], taskVersions: ["select comment_id, rev, kind, body, person from task_comment_versions"], taskFiles: ["select task_id, file_id, job_id, linked_by, linked_by_name, unlinked_by from task_files"], mentioned: ["select person, event, source_key, title, body, link from notices where source_key like 'mention:%'"] });
    return { ...(await beforeStates.object(tables, owner)), ...t, taskComments: t.taskComments.map((r) => ({ ...r, mentions: JSON.parse(r.mentions) })), mentioned: t.mentioned.map((r) => ({ ...r, link: JSON.parse(r.link) })) };
  },
};
const c = await comparator({ functions, states }); await c.db.exec(ROUTES); after(async () => { on(false); await c.stop(); await c.db.close(); });
const A = "a".repeat(64), PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n");

async function start(k) {
  const s = await open(k), { go, done } = s, workId = await s.job("a"), taskId = await s.task(workId, "Medir"), at = { workId, taskId };
  const file = async (name, job = workId, ready = true) => { const fileId = uid(); done(await go("jobfiles.reserve", { fileId, workId: job, sourceName: name, name, mimeType: "application/pdf", rawSha256: A, sha256: A, sizeBytes: 100 })); if (ready) done(await go("jobfiles.ready", { fileId, sha256: A })); return fileId; };
  return { ...s, at, file, see: (who = go) => who("task_detail.read", at) };
}
async function talk(k) {
  const s = await start(k), { go, no, done, at, see, owner } = s, one = await s.member("member", "Beto"), two = await s.member("manager", "Ana"), say = async (text, mentions = [], who = go) => done(await who("task_detail.comment", { ...at, text, mentions })).comment.id; assert.deepEqual((await see()).comments, []);
  const a = await say("  Falta la pared norte  ", [one.person, two.person, owner]), b = await say("Voy mañana", [owner], one.go); await k.twice(owner, owner, "task_detail.comment", { ...at, text: "Listo", mentions: [] });
  assert.deepEqual((await see(one.go)).comments.map((x) => x.canManage), [false, true, false]); assert.deepEqual((await see()).comments.map((x) => x.canManage), [true, true, true]); assert.deepEqual((await see()).people.map((p) => p.name).slice(1), ["Ana", "Beto"]);
  await no("task_detail.comment", { ...at, text: "x", mentions: [] }, [[{ text: " " }, "22023"], [{ text: "x".repeat(1001) }, "22023"], [{ text: "a\u0001" }, "22023"], [{ mentions: [uid()] }, "22023"], [{ mentions: [owner, owner] }, "22023"], [{ mentions: "x" }, "22023"], [{ taskId: uid() }, "22023"], [{ workId: "nada" }, "22023"], [{ otra: 1 }, "22023"]]);
  await k.twice(one.person, owner, "task_detail.edit", { ...at, commentId: b, text: "Voy el lunes" }); assert.equal(await two.go("task_detail.edit", { ...at, commentId: b, text: "Otra" }), "42501"); assert.equal(await one.go("task_detail.delete", { ...at, commentId: a }), "42501");
  await no("task_detail.edit", { ...at, commentId: b, text: "Voy el lunes" }, [[{}, "22023"], [{ commentId: uid() }, "22023"], [{ text: "" }, "22023"], [{ workId: "nada" }, "22023"]]); done(await go("task_detail.delete", { ...at, commentId: b })); assert.equal(await one.go("task_detail.edit", { ...at, commentId: b, text: "Tarde" }), "40001"); assert.equal(await go("task_detail.delete", { ...at, commentId: b }), "40001");
  const v = (await see()).comments.find((x) => x.id === b); assert.deepEqual([v.body, v.mentions, v.deleted, v.edited, v.canManage], ["", [], true, true, false]);
  for (let n = 0; n < 30; n++) await say(`Nota ${n}`); assert.equal((await see()).comments.length, 30);
  done(await go("jobtasks.archive", { ...at, revision: 1 })); assert.equal(await see(), "22023"); assert.equal(await go("task_detail.comment", { ...at, text: "x", mentions: [] }), "22023"); done(await go("task_detail.edit", { ...at, commentId: a, text: "Corregido" }));
}
async function files(k) {
  const s = await start(k), { go, no, done, at, file, see, owner } = s, a = await file("a.pdf"), b = await file("b.pdf"), wait = await file("c.pdf", at.workId, false), far = await file("d.pdf", await s.job("b"));
  assert.deepEqual((await see()).available.map((f) => f.name), ["b.pdf", "a.pdf"]); await k.twice(owner, owner, "task_detail.link", { ...at, fileId: a }); await go("task_detail.link", { ...at, fileId: a }); const v = await see(); assert.deepEqual([v.files.map((f) => f.name), v.available.map((f) => f.name)], [["a.pdf"], ["b.pdf"]]);
  await no("task_detail.link", { ...at, fileId: b }, [[{ fileId: wait }, "22023"], [{ fileId: far }, "22023"], [{ fileId: uid() }, "22023"], [{ taskId: uid() }, "22023"]]); await no("task_detail.unlink", { ...at, fileId: b }, [[{}, "40001"]]);
  done(await go("task_detail.unlink", { ...at, fileId: a })); assert.equal(await go("task_detail.unlink", { ...at, fileId: a }), "40001"); assert.deepEqual((await see()).files, []); done(await go("task_detail.link", { ...at, fileId: a })); assert.equal((await see()).files.length, 1);
  // One that goes with a task is not deleted for good.
  const put = { workId: at.workId, subjectId: a }; done(await go("jobfiles.trash", { ...put, revision: 0 })); assert.equal(await go("jobfiles.purge", { ...put, revision: 1 }), "22023");
  for (let n = 0; n < 19; n++) done(await go("task_detail.link", { ...at, fileId: await file(`mas-${n}.pdf`) })); assert.equal(await go("task_detail.link", { ...at, fileId: b }), "54000"); await see();
}
async function roles(k) {
  const s = await start(k), { at } = s, fileId = await s.file("a.pdf"), id = (await s.go("task_detail.comment", { ...at, text: "Hola", mentions: [] })).comment.id;
  await whoMay(k, s.owner, [["task_detail.read", at, "read_only"], ["task_detail.comment", { ...at, text: "x", mentions: [] }, "member"], ["task_detail.edit", { ...at, commentId: id, text: "x" }, "member"], ["task_detail.delete", { ...at, commentId: id }, "member"], ["task_detail.link", { ...at, fileId }, "member"], ["task_detail.unlink", { ...at, fileId }, "member"]], ["task_comments", "task_comment_versions", "task_files", "notices"]);
}
async function byRoute(changes = []) {
  const all = site(c), D = "task-center-detail", s = await all.load(`export * as task_center_detail from "./src/app/api/pro/${D}/route";export * as work_files from "./src/app/api/pro/work-files/route";`, { changes }), o = await start(c), { at, owner } = o, stranger = await c.business(), not = { person: stranger, owner: stranger }, m = await o.member("read_only"), looks = { person: m.person, owner, role: "read_only" };
  await offAndOn({ all, s, owner, least: 9, w: c.w, plain: (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at")), day: async (h) => {
    const fileId = uid(), ok = async (r) => { const v = await r; assert.equal(v.status, 200, JSON.stringify(v.body)); return v.body; }; await ok(h.post("work-files", { action: "upload", workId: at.workId, fileId, name: `plano-${fileId}.pdf`.slice(0, 5) + ".pdf", data: PDF.toString("base64") }));
    const key = { kind: "comment", actionId: uid(), ...at, text: "Revisar", mentions: [m.person] }, { comment } = await ok(h.post(D, key)); await ok(h.post(D, key)); assert.equal((await h.post(D, { ...key, text: "Otra" })).status === 200, false);
    await ok(h.get(D, at)); await ok(h.post(D, { kind: "comment-change", commentId: comment.id, action: "edit", actionId: uid(), ...at, text: "Revisado" })); await ok(h.post(D, { kind: "file", action: "link", actionId: uid(), ...at, fileId })); await ok(h.get(D, at, looks)); await ok(h.post(D, { kind: "file", action: "unlink", actionId: uid(), ...at, fileId })); await ok(h.post(D, { kind: "comment-change", commentId: comment.id, action: "delete", actionId: uid(), ...at })); await ok(h.get(D, at));
    for (const r of [await h.get(D, at, not), await h.post(D, { ...key, actionId: uid(), mentions: [] }, not), await h.post(D, { ...key, actionId: uid() }, looks), await h.get(D, { ...at, otra: 1 })]) assert.notEqual(r.status, 200, JSON.stringify(r.body));
    return [["get", D, at], ["post", D, { ...key, actionId: uid() }]];
  } });
}
part("scenes", () => { for (const [what, scene] of [["what is said", talk], ["the files", files], ["who may", roles]]) test(what, () => scene(c)); test("by its route, off and on", () => byRoute()); });
part("mistakes", () => {
  for (const [what, scene, from, to] of [["anybody changes it", talk, "c.author !== me(ctx) && !ctx.who!.owner", "false"], ["one that was taken back is read", talk, 'body: gone ? "" : c.body', "body: c.body"], ["whoever mentions is told", talk, "if (personId !== me(ctx)) ctx", "ctx"], ["the file of another job", files, "f.entity = 'job' and f.entity_id = ? and j.ready = 1\", fileId, job", "f.entity = 'job' and ? <> '' and j.ready = 1\", fileId, job"], ["without a limit", files, ">= FILES_OF_ONE) refuse", ">= 99) refuse"]])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [["taskdetail.ts", from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
