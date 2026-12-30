// Run: node --test tests/pro-core/carpetas.test.mjs
// How the files of a job are put in order (src/lib/pro/core/jobfolders.ts): folders, names, favorites, the trash, and the folders that its client sees. The same as the
// functions of the database, and the same by their routes with the switch off and on. No network, no accounts.
import assert from "node:assert/strict";
import test, { after } from "node:test";
import { offAndOn, open, whoMay } from "./_abrir.mjs";
import { functions, ROUTES, states } from "./_carpetas.mjs";
import { comparator, uid } from "./_comparador.mjs";
import { make } from "./_indice.mjs";
import { part } from "./_partes.mjs";
import { on, site } from "./_sitio.mjs";

const c = await comparator({ functions, states }); await c.db.exec(ROUTES);
/** With the index, for the routes: what was already told to it is no longer waiting in the object. */
const without = (side) => async (first, owner) => ({ ...(await states[side](first, owner)), notices: [] }), web = await comparator({ functions, states: { postgres: without("postgres"), object: without("object") }, db: c.db, index: true }); await make(web.w.datos);
const all = site(web); globalThis[Symbol.for("__cloudflare-context__")].env.DATOS_D1 = web.w.datos; after(async () => { on(false); await c.stop(); await web.stop(); await c.db.close(); });
const load = (changes = [], of = all) => of.load(["work-file-organizer", "work-files", "work-file-bulk", "file-purge", "quotes"].map((n) => `export * as ${n.replaceAll("-", "_")} from "./src/app/api/pro/${n}/route";`).join(""), { changes });
const PDF = Buffer.from("%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n"), names = (list) => list.map((x) => x.name), A = "a".repeat(64);

/** A job with its folders and files, all by the two sides. */
async function start(k) {
  const s = await open(k), { go, done } = s, job = await s.job("trabajo-a");
  const folder = async (name, parentId = null, workId = job) => { const folderId = uid(); done(await go("folders.create", { workId, folderId, parentId, name })); return folderId; };
  const file = async (name, folderId = null, workId = job, ready = true) => { const fileId = uid(); done(await go("jobfiles.reserve", { fileId, workId, sourceName: name, name, mimeType: "application/pdf", rawSha256: A, sha256: A, sizeBytes: 100 })); if (ready) done(await go("jobfiles.ready", { fileId, sha256: A })); if (folderId) done(await go("jobfiles.move", { workId, subjectId: fileId, revision: 0, targetId: folderId })); return fileId; };
  const see = async (view = "folder", more = {}, workId = job) => go("folders.read", { workId, view, ...more });
  return { ...s, more: s.job, job, folder, file, see };
}
async function order(k) {
  const s = await start(k), { go, no, job, folder, file, see, owner } = s, planos = await folder(" planos "), sala = await folder("sala", planos), fotos = await folder("fotos"), a = await file("a.pdf"), b = await file("b.pdf", planos); await file("sin subir.pdf", null, job, false);
  const root = await see(); assert.deepEqual([names(root.folders), names(root.files), root.folders.map((f) => f.items), names(root.allFolders)], [["fotos", "planos"], ["a.pdf"], [0, 2], ["fotos", "planos", "sala"]]);
  const inside = await see("folder", { folderId: sala }); assert.deepEqual(names(inside.breadcrumb), ["planos", "sala"]); assert.deepEqual(names((await see("folder", { folderId: planos })).files), ["b.pdf"]);
  for (const [view, more] of [["folder", { folderId: uid() }], ["trash", { folderId: uid() }]]) assert.equal(await see(view, more), "P0002"); assert.equal(await see("folder", {}, "nada"), "P0002"); assert.equal(await see("otra"), "22023"); assert.equal(await see("search", { q: "x".repeat(81) }), "22023");
  await k.twice(owner, owner, "folders.rename", { workId: job, subjectId: fotos, revision: 1, name: "fotos de antes" }); await k.twice(owner, owner, "jobfiles.rename", { workId: job, subjectId: a, revision: 0, name: "plano final.PDF" });
  assert.deepEqual((await see()).files.map((f) => [f.name, f.originalName, f.metaRevision]), [["plano final.pdf", "a.pdf", 1]]); await go("jobfiles.favorite", { workId: job, subjectId: b, revision: 1, on: true }); assert.deepEqual(names((await see("favorites")).files), ["b.pdf"]);
  // By the name that it has or the one that it came with.
  assert.deepEqual(names((await see("search", { q: "A.PDF" })).files), ["plano final.pdf"]); assert.deepEqual(names((await see("search", { q: " final " })).files), ["plano final.pdf"]); assert.deepEqual(names((await see("search", { q: "sal" })).folders), ["sala"]); assert.equal((await see("search")).files.length, 2);
  await go("jobfiles.rename", { workId: job, subjectId: a, revision: 1, name: "a.pdf" }); assert.equal((await go("folders.quota")).usedBytes, 300);
  const f = { workId: job, subjectId: planos, revision: 1 }, at = { workId: job, subjectId: a, revision: 2 };
  await no("folders.create", { workId: job, folderId: uid(), parentId: null, name: "x" }, [[{ name: " " }, "22023"], [{ name: "x".repeat(81) }, "22023"], [{ name: "a/b" }, "22023"], [{ name: "a\\b" }, "22023"], [{ name: 3 }, "22023"], [{ parentId: uid() }, "40001"], [{ workId: "nada" }, "42501"], [{ folderId: "x" }, "22023"], [{ otra: 1 }, "22023"]]);
  await no("folders.rename", { ...f, name: "x" }, [[{ revision: 9 }, "40001"], [{ subjectId: uid() }, "42501"], [{ name: "" }, "22023"]]); await no("folders.move", { ...f, targetId: null }, [[{ targetId: sala }, "22023"], [{ targetId: planos }, "22023"], [{ targetId: uid() }, "40001"], [{ revision: 9 }, "40001"]]); await no("folders.share", { ...f, on: true }, [[{ on: "si" }, "22023"]]); await no("folders.restore", f, [[{}, "40001"]]); await no("folders.purge", f, [[{}, "40001"]]);
  await no("jobfiles.rename", { ...at, name: "x.pdf" }, [[{ name: ".pdf" }, "22023"], [{ name: "x.jpg" }, "22023"], [{ name: "a/b.pdf" }, "22023"], [{ revision: 0 }, "40001"], [{ subjectId: uid() }, "42501"]]); await no("jobfiles.move", { ...at, targetId: null }, [[{ targetId: uid() }, "40001"]]); await no("jobfiles.favorite", { ...at, on: true }, [[{ on: 1 }, "22023"]]); await no("jobfiles.restore", at, [[{}, "40001"]]); await no("jobfiles.purge", at, [[{}, "40001"]]);
  // The folder of another job is not a place for these.
  const other = await s.more("trabajo-b"), far = await folder("lejos", null, other); assert.equal(await go("jobfiles.move", { ...at, targetId: far }), "40001"); assert.equal(await go("folders.rename", { workId: job, subjectId: far, revision: 1, name: "x" }), "42501");
}
async function deep(k) {
  const { go, folder, job } = await start(k), way = [await folder("n1")]; for (let n = 2; n <= 5; n++) way.push(await folder(`n${n}`, way.at(-1))); assert.equal(await go("folders.create", { workId: job, folderId: uid(), parentId: way[4], name: "n6" }), "22023");
  const one = await folder("uno"); await folder("dos", one); assert.equal(await go("folders.move", { workId: job, subjectId: one, revision: 1, targetId: way[3] }), "22023"); assert.equal((await go("folders.move", { workId: job, subjectId: one, revision: 1, targetId: way[2] })).folder.parentId, way[2]);
  // As many as a job may have: put there at once, on both sides.
  const { owner } = await (async () => { const s = await start(k); for (let n = 0; n < 200; n++) { const id = uid(), row = [id, s.job, `c${n}`]; await k.q("insert into pro_work_file_folders(owner_id,id,work_id,name) values($1,$2,$3,$4)", [s.owner, ...row]); await k.w.of(s.owner).sqlOf("insert into job_folders(id, job_id, name, created_at) values(?, ?, ?, 1)", ...row); } assert.equal(await s.go("folders.create", { workId: s.job, folderId: uid(), parentId: null, name: "otra" }), "54000"); return s; })(); assert.ok(owner);
}
async function trash(k) {
  const s = await start(k), { go, no, job, folder, file, see, owner } = s, box = await folder("caja"), sub = await folder("sub", box), a = await file("a.pdf", sub), b = await file("b.pdf"), f = (subjectId, revision) => ({ workId: job, subjectId, revision });
  await k.twice(owner, owner, "jobfiles.trash", f(b, 0)); assert.equal(await go("jobfiles.trash", f(b, 1)), "40001"); assert.equal(await go("jobfiles.move", { ...f(b, 1), targetId: null }), "22023"); await go("folders.trash", f(box, 1)); assert.equal(await go("folders.trash", f(box, 2)), "40001");
  for (const command of ["folders.move", "folders.share"]) assert.equal(await go(command, { ...f(box, 2), ...(command === "folders.move" ? { targetId: null } : { on: true }) }), "22023");
  // What is inside goes and comes with its folder.
  const v = await see("trash"); assert.deepEqual([names(v.folders), names(v.files), v.trashCount], [["caja"], ["b.pdf"], 2]); assert.deepEqual([(await see()).allFolders, (await see("search", { q: "a" })).files, (await see("search", { q: "sub" })).folders], [[], [], []]); assert.equal(await see("folder", { folderId: sub }), "P0002"); assert.equal(await go("jobfiles.move", { ...f(b, 1), targetId: sub }), "40001");
  // What was thrown away before its folder comes back to the root.
  await go("jobfiles.trash", f(a, 1)); assert.equal((await go("jobfiles.restore", f(a, 2))).file.folderId, null); await go("folders.trash", f(sub, 1)); assert.equal((await go("folders.restore", f(sub, 2))).folder.parentId, null); await go("folders.restore", f(box, 2)); assert.equal((await see("trash")).folders.length, 0);
  // For good: with the places of the bytes, for whoever deletes them.
  assert.deepEqual((await k.twice(owner, owner, "jobfiles.purge", f(b, 1))).objectPaths, [`${owner}/${b}.pdf`]); assert.equal(await go("jobfiles.purge", f(b, 1)), "42501");
  await go("jobfiles.move", { ...f(a, 3), targetId: sub }); await go("folders.move", { ...f(sub, 3), targetId: box }); const c2 = await file("c.pdf", box); await go("folders.trash", f(box, 3)); const gone = await go("folders.purge", f(box, 4)); assert.deepEqual([gone.objectPaths, gone.folder.files], [[a, c2].map((x) => `${owner}/${x}.pdf`), 2]); assert.deepEqual([(await see()).folders, (await see("trash")).trashCount, (await go("folders.quota")).usedBytes], [[], 0, 0]);
  await no("folders.purge", f(box, 4), [[{}, "42501"]]);
}
/** What was thrown away more than thirty days ago goes for good, all at once; what somebody was given stays, with its folder. */
async function expired(k) {
  const s = await open(k), { go, owner, no, done } = s, { job, person } = await s.asked(), of = k.w.of(owner), work = { workId: job }; assert.equal(await go("folders.expired", { workId: "nada" }), "P0002");
  const folder = async (name, parentId = null) => { const folderId = uid(); done(await go("folders.create", { ...work, folderId, parentId, name })); return folderId; }, file = async (name, folderId = null, share = false) => { const fileId = uid(); done(await go("jobfiles.reserve", { fileId, ...work, sourceName: name, name, mimeType: "application/pdf", rawSha256: A, sha256: A, sizeBytes: 100 })); done(await go("jobfiles.ready", { fileId, sha256: A })); if (share) done(await go("jobfiles.share", { ...work, fileId, recipientId: person, revision: 1 })); if (folderId) done(await go("jobfiles.move", { ...work, subjectId: fileId, revision: 0, targetId: folderId })); return fileId; };
  const box = await folder("vieja"), sub = await folder("adentro", box), full = await folder("con algo dado"), fresh = await folder("de ayer"), empty = await folder("vacía"), inside = await file("a.pdf", sub), old = await file("b.pdf"), new_ = await file("c.pdf"), given = await file("d.pdf", full, true); void inside; void given;
  const ago = async (what, id, days) => { const at = Date.now() - days * 86_400_000, [theirs, ours, a, b] = what === "file" ? ["pro_work_file_meta", "job_file_places", "file_id", "file_id"] : ["pro_work_file_folders", "job_folders", "id", "id"]; done(await go(what === "file" ? "jobfiles.trash" : "folders.trash", { ...work, subjectId: id, revision: what === "file" ? 0 : 1 })); await k.q(`update ${theirs} set trashed_at=$2 where ${a}=$1`, [id, new Date(at).toISOString()]); await of.sqlOf(`update ${ours} set trashed_at = ? where ${b} = ?`, at, id); };
  await ago("folder", box, 40); await ago("folder", full, 32); await ago("folder", fresh, 30); await ago("folder", empty, 35); await ago("file", old, 31); await ago("file", new_, 29);
  const v = await go("folders.expired", work); assert.deepEqual([v.preview.expiredFiles, v.preview.deletableFiles, v.preview.keptFiles, v.preview.bytes, v.preview.expiredFolders, v.items.length], [3, 2, 1, 200, 3, 0]);
  await no("folders.purge_expired", { ...work, confirm: true }, [[{ confirm: false }, "22023"], [{ workId: "nada" }, "42501"], [{ otra: 1 }, "22023"]]);
  // The one that has another inside, which nobody threw away by itself, stays in the trash.
  const gone = await k.twice(owner, owner, "folders.purge_expired", { ...work, confirm: true }); assert.deepEqual([gone.receipt.purgedFiles, gone.receipt.purgedFolders, gone.receipt.keptFiles, gone.objectPaths.length], [2, 1, 1, 2]); const then = await go("folders.expired", work); assert.deepEqual([then.preview.expiredFiles, then.items.length], [1, 1]); await go("folders.read", { ...work, view: "trash" });
}
async function seen(k) {
  const s = await open(k), { go, owner } = s, { id, job, look, person } = await s.asked(), other = await s.asked("Otra"), ask = { requestId: id }; const folder = async (name, parentId = null) => { const folderId = uid(); s.done(await go("folders.create", { workId: job, folderId, parentId, name })); return folderId; };
  const file = async (name) => { const fileId = uid(); await go("jobfiles.reserve", { fileId, workId: job, sourceName: name, name, mimeType: "application/pdf", rawSha256: A, sha256: A, sizeBytes: 100 }); await go("jobfiles.ready", { fileId, sha256: A }); return fileId; }, put = (subjectId, revision, targetId) => go("jobfiles.move", { workId: job, subjectId, revision, targetId });
  const box = await folder("para usted"), sub = await folder("interna", box), a = await file("a.pdf"), b = await file("b.pdf"), loose = await file("suelto.pdf"), of = (fileId, who = look) => who("bookings.folder_file", { ...ask, fileId }); await put(a, 0, box); await put(b, 0, sub);
  assert.deepEqual(await look("bookings.folders", ask), { folders: [] }); assert.equal(await of(a), "P0002"); await go("folders.share", { workId: job, subjectId: box, revision: 1, on: true }); await go("jobfiles.rename", { workId: job, subjectId: a, revision: 1, name: "Su plano.pdf" });
  const v = await look("bookings.folders", ask); assert.deepEqual(v.folders.map((f) => [f.name, names(f.files)]), [["para usted", ["Su plano.pdf"]]]); assert.equal((await of(a)).displayName, "Su plano.pdf"); for (const x of [b, loose, uid()]) assert.equal(await of(x), "P0002");
  for (const who of [other.look, s.as(await k.account())]) { assert.equal(await who("bookings.folders", ask), "P0002"); assert.equal(await of(a, who), "P0002"); }
  // Thrown away, not shown any more, or with the files of the job hidden.
  await go("jobfiles.trash", { workId: job, subjectId: a, revision: 2 }); assert.equal(await of(a), "P0002"); assert.deepEqual((await look("bookings.folders", ask)).folders[0].files, []); await go("jobfiles.restore", { workId: job, subjectId: a, revision: 3 }); await go("folders.trash", { workId: job, subjectId: box, revision: 2 }); assert.equal(await of(a), "P0002"); assert.deepEqual(await look("bookings.folders", ask), { folders: [] }); await go("folders.restore", { workId: job, subjectId: box, revision: 3 }); await of(a);
  const views = { workId: job, showUpdates: true, showDailyLogs: true, welcomeText: null }; await go("views.save", { ...views, revision: 0, showFiles: false }); assert.equal(await of(a), "P0002"); assert.deepEqual(await look("bookings.folders", ask), { folders: [] }); await go("views.save", { ...views, revision: 1, showFiles: true });
  // One that was given to its client is not deleted.
  await go("jobfiles.share", { workId: job, fileId: a, recipientId: person, revision: 1 }); await go("jobfiles.trash", { workId: job, subjectId: a, revision: 4 }); assert.equal(await go("jobfiles.purge", { workId: job, subjectId: a, revision: 5 }), "22023"); await go("folders.trash", { workId: job, subjectId: box, revision: 4 }); assert.equal(await go("folders.purge", { workId: job, subjectId: box, revision: 5 }), "22023"); assert.ok(owner);
}
async function roles(k) {
  const s = await start(k), { job } = s, box = await s.folder("caja"), a = await s.file("a.pdf"), f = { workId: job, subjectId: box, revision: 1 }, g = { workId: job, subjectId: a, revision: 0 };
  await whoMay(k, s.owner, [["folders.read", { workId: job, view: "folder" }, "read_only"], ["folders.quota", {}, "read_only"], ["folders.create", { workId: job, folderId: uid(), parentId: null, name: "x" }, "member"], ["folders.rename", { ...f, name: "x" }, "member"], ["folders.share", { ...f, on: true }, "member"], ["folders.trash", f, "member"], ["folders.purge", f, "member"], ["jobfiles.rename", { ...g, name: "x.pdf" }, "member"], ["jobfiles.trash", g, "member"], ["jobfiles.purge", g, "member"], ["folders.expired", { workId: job }, "read_only"], ["folders.purge_expired", { workId: job, confirm: true }, "member"]], ["job_folders", "job_file_places", "files"]);
}
/** Several at once, the trash that expired and the accepted quotes of the public tool, by their routes. */
async function manyByRoute() {
  // Without the index: nothing of this is of somebody who asked for the job.
  const all = site(c), s = await load([], all), o = await open(c), { owner } = o, job = await o.job("varios"), stranger = await c.business(), not = { person: stranger, owner: stranger }, helper = await o.member("read_only"), looks = { person: helper.person, owner, role: "read_only" }, B = "work-file-bulk", P = "file-purge";
  await offAndOn({ all, s, owner, least: 9, account: ["pro_company_purge", "pro_file_purge_preview", "pro_file_purge_receipts_read", "pro_quotes_page"], plain: (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at")), w: c.w, day: async (h, side) => {
    const up = async (name) => { const fileId = uid(), r = await h.post("work-files", { action: "upload", workId: job, fileId, name, data: PDF.toString("base64") }); assert.equal(r.status, 200, JSON.stringify(r.body)); return fileId; }, a = await up("a.pdf"), b = await up("b.pdf"), items = (revision, ...ids) => ids.map((fileId) => ({ fileId, revision })), bulk = (action, list, more = {}, who) => h.post(B, { action, batchId: uid(), workId: job, items: list, ...more }, who);
    const key = { action: "favorite", batchId: uid(), workId: job, on: true, items: [...items(0, a, b), ...items(0, uid())] }, first = await h.post(B, key); assert.deepEqual([first.body.ok, first.body.failed, first.body.items[2].error], [2, 1, "forbidden"]); assert.ok((await h.post(B, key)).body.items.slice(0, 2).every((i) => i.replayed));
    await bulk("trash", items(0, a)); await bulk("trash", items(1, a, b)); assert.equal((await bulk("trash", items(1, a), {}, not)).status, 403); await bulk("restore", items(2, a)); await bulk("move", items(3, a), { folderId: null }); assert.equal((await h.post(B, { action: "trash", batchId: uid(), workId: "nada", items: items(1, a) })).status, 403);
    // For good, only the owner. That whoever only looks changes nothing is judged by the door of the site today, and by the object with the switch on.
    if (side === "on") { const r = await bulk("trash", items(4, a), {}, looks); h.said.pop(); assert.deepEqual([r.body.ok, r.body.items[0].error], [0, "forbidden"]); }
    assert.equal((await bulk("purge", items(2, b), {}, looks)).status, 403); assert.equal((await h.get(P, { scope: "work", workId: job }, looks)).status, 403); await bulk("purge", items(2, b)); assert.equal(all.files.size, 1);
    const state = await h.get(P, { scope: "work", workId: job }); assert.equal(state.status, 200, JSON.stringify(state.body)); assert.equal((await h.get(P, { scope: "work", workId: job }, not)).status, 404); await h.post(P, { action: "purge_expired", scope: "work", actionId: uid(), workId: job, confirm: true }); await h.get(P, { scope: "company" }); await h.get(P, { scope: "work", workId: job });
    const none = await h.get("quotes", { clientId: o.one.id, status: "accepted" }); assert.deepEqual(none.body.items, [], JSON.stringify(none));
    return [["post", B, { action: "trash", batchId: uid(), workId: job, items: items(4, a) }], ["get", P, { scope: "work", workId: job }], ["post", P, { action: "purge_expired", scope: "work", actionId: uid(), workId: job, confirm: true }]];
  } });
}
async function byRoute(s) {
  const o = await open(web), { owner } = o, { id, job, person } = await o.asked(), stranger = await web.account({ name: "Ajena", email: `s${uid()}@example.test` }), as = { person, owner: person }, not = { person: stranger, owner: stranger }, O = "work-file-organizer", F = "work-files";
  await offAndOn({ all, s, owner, least: 19, plain: (v) => JSON.parse(JSON.stringify(v).replace(/[0-9a-f]{8}-[0-9a-f-]{27}/g, "#").replace(/\d{4}-\d\d-\d\dT[^"]+/g, "at")), w: web.w, day: async (h) => {
    const act = async (action, more, who) => { const r = await h.post(O, { action, actionId: uid(), workId: job, ...more }, who); return r.body.folder ?? r.body.file ?? r; }, up = async (name) => { const fileId = uid(), r = await h.post(F, { action: "upload", workId: job, fileId, name, data: PDF.toString("base64") }); assert.equal(r.status, 200, JSON.stringify(r.body)); return fileId; };
    const box = uid(), one = { folderId: box, parentId: null, name: "Para usted" }, key = { action: "create_folder", actionId: uid(), workId: job, ...one }; await h.post(O, key); await h.post(O, key); await h.post(O, { ...key, name: "Otra" }); const a = await up("a.pdf"), b = await up("b.pdf"); assert.equal(all.files.size, 2);
    await act("move_file", { subjectId: a, revision: 0, targetId: box }); await act("rename_file", { subjectId: a, revision: 1, name: "Su plano.pdf" }); await act("share_folder", { subjectId: box, revision: 1, on: true }); await act("favorite_file", { subjectId: b, revision: 0, on: true });
    for (const q of [{}, { folderId: box }, { view: "favorites" }, { view: "search", q: "plano" }, { folderId: uid() }, { view: "otra" }]) await h.get(O, { workId: job, ...q });
    const v = await h.get(F, { requestId: id, view: "folders" }, as); assert.equal(v.body.folders[0].files[0].name, "Su plano.pdf"); const got = await h.get(F, { requestId: id, sharedFileId: a }, as); assert.equal(got.status, 200); await h.get(F, { requestId: id, sharedFileId: b }, as);
    for (const r of [await h.get(F, { requestId: id, view: "folders" }, not), await h.get(F, { requestId: id, sharedFileId: a }, not), await h.get(O, { workId: job }, not), await h.post(O, { action: "trash_file", actionId: uid(), workId: job, subjectId: a, revision: 2 }, not)]) assert.ok([403, 404].includes(r.status), JSON.stringify(r)); 
    // Deleted for good, its bytes go too; one that was given stays.
    await act("trash_file", { subjectId: b, revision: 1 }); await h.get(O, { workId: job, view: "trash" }); await act("purge_file", { subjectId: b, revision: 2 }); assert.equal(all.files.size, 1); await h.post(F, { action: "publish", workId: job, fileId: a, recipientId: person, revision: 1, actionId: uid() }); await act("trash_file", { subjectId: a, revision: 2 }); const kept = await h.post(O, { action: "purge_file", actionId: uid(), workId: job, subjectId: a, revision: 3 }); assert.equal(kept.status, 409); assert.equal(kept.body.reason, "in_use"); assert.equal(all.files.size, 1);
    return [["get", O, { workId: job }], ["post", O, { action: "create_folder", actionId: uid(), workId: job, folderId: uid(), parentId: null, name: "x" }], ["get", F, { requestId: id, view: "folders" }, as], ["get", F, { requestId: id, sharedFileId: a }, as]];
  } });
}
part("scenes", () => {
  for (const [what, scene] of [["folders and files", order], ["how deep and how many", deep], ["the trash", trash], ["what expired", expired], ["what the client sees", seen], ["who may", roles]]) test(what, () => scene(c));
  test("by their routes, off and on", async () => byRoute(await load())); test("several at once and the trash that expired, by their routes", async () => manyByRoute());
});
part("mistakes", () => { const m = "jobfolders.ts";
  for (const [what, scene, from, to] of [["a folder inside itself", order, "to !== null && inside.some((x) => x.id === to)", "false"], ["as deep as one wants", deep, "tr.up(to).length + Math.max(...inside.map((x) => x.h)) > DEEP", "false"], ["without a limit", deep, "tr.list.length >= MOST", "false"], ["the trash of a folder is searched", trash, "f.trashed_at === null && !tr.gone(f.folder_id) && (view", "f.trashed_at === null && (view"], ["back to a folder of the trash", trash, "values: [tr.gone(f.folder_id) ? null : f.folder_id]", "values: [f.folder_id]"],
    ["not shown, and seen", seen, "f.client_visible === 1 && !tr.gone(f.id)", "!tr.gone(f.id)"], ["of a folder of the trash", seen, "?.client_visible === 1 && !tr.gone(f.folder_id)", "?.client_visible === 1"], ["hidden, and given", seen, 'f && mayShow(ctx, job, "showFiles") && ', "f && "], ["one that was given is deleted", seen, "f.shared_at !== null ||", "false ||"], ["what was given expires", expired, "files.filter((f) => !inUse(ctx, f))", "files"], ["a day before", expired, "until(f.trashed_at)! < today", "until(f.trashed_at)! <= today"], ["the folder of another job", order, 'tr.all.get(id) ?? refuse("42501", "Folder unavailable")', 'tr.all.get(id) ?? ctx.store.one<Folder>("select * from job_folders where id = ?", id)!']])
    test(`noticed: ${what}`, async () => { const k = await comparator({ functions, states, changes: [[m, from, to]], db: c.db }); try { await assert.rejects(scene(k), { code: "ERR_ASSERTION" }); } finally { await k.stop(); } });
});
