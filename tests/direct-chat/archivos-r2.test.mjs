// Run: node --test tests/direct-chat/archivos-r2.test.mjs
// Files in two places (docs/infra/archivos-r2.md): what goes where, what happens when R2 fails, and who may read each file.
import assert from "node:assert/strict";
import { execFileSync as run } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { beforeEach } from "node:test";
import { build } from "esbuild";
import { BUCKETS, difference, keyFromToken, syncBucket } from "../../scripts/storage/copy-files-to-r2.mjs";

const HOST = "demo.supabase.co";
process.env.NEXT_PUBLIC_SUPABASE_URL = `https://${HOST}`;
process.env.NEXT_PUBLIC_APP_URL = "https://site.test";
Object.assign(process.env, { DIR_ENABLED: "true", DIRECTORY_LISTINGS_ENABLED: "true", SUPPORT_GUEST_SECRET: "test-only" });
console.error = () => {};

const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CLIENT = id(1), PRO = id(2), OTHER = id(3), CONV = id(10), TICKET = id(20), GUEST_TICKET = id(21), VERIFY = id(22);

// ── A database, a Storage and an R2 in memory ──
let tables, storage, r2, user, staff, rpc;
const matches = (row, filters) => filters.every(([op, k, v]) => op === "in" ? v.includes(row[k]) : op === "contains" ? JSON.parse(v).every((x) => (row[k] ?? []).some((y) => y.path === x.path)) : row[k] === v);
const database = (visible = () => true) => ({
  from(table) {
    const filters = [], q = {};
    const rows = () => (tables[table] ?? []).filter((r) => matches(r, filters) && visible(table, r));
    for (const op of ["eq", "in", "contains"]) q[op] = (k, v) => (filters.push([op, k, v]), q);
    for (const op of ["select", "order", "limit"]) q[op] = () => q;
    q.maybeSingle = q.single = async () => ({ data: rows()[0] ?? null, error: null });
    q.update = () => q;
    q.then = (ok, no) => Promise.resolve({ data: rows(), error: null }).then(ok, no);
    return q;
  },
  rpc: async (name, args) => rpc(name, args),
  storage: {
    from: (bucket) => ({
      async upload(path, body, options = {}) {
        if (storage.fail) return { error: { message: "down" } };
        if (storage.files.has(`${bucket}/${path}`) && !options.upsert) return { error: { message: "exists", statusCode: "409" } };
        storage.files.set(`${bucket}/${path}`, new Blob([body], { type: options.contentType }));
        return { error: null };
      },
      async download(path) { storage.reads += 1; const data = storage.files.get(`${bucket}/${path}`) ?? null; return { data, error: data ? null : { message: "Object not found" } }; },
      async remove(paths) { for (const p of paths) storage.files.delete(`${bucket}/${p}`); storage.removed.push(...paths); return { error: null }; },
      createSignedUrl: async (path) => ({ data: { signedUrl: `https://${HOST}/signed/${path}` }, error: null }),
      createSignedUrls: async (paths) => ({ data: paths.map((path) => ({ path, signedUrl: `https://${HOST}/signed/${path}` })), error: null }),
    }),
  },
});
function memoryR2() {
  const files = new Map(), down = () => { if (r2.fail) throw new Error("R2 down"); };
  const object = (f, range) => { const bytes = range ? f.bytes.slice(range.offset, range.offset + range.length) : f.bytes; return { size: f.bytes.length, httpMetadata: { contentType: f.type }, body: new Blob([bytes]).stream(), arrayBuffer: async () => new Uint8Array(bytes).buffer }; };
  return {
    files, fail: false,
    async put(key, bytes, o) { down(); files.set(key, { bytes: new Uint8Array(bytes), type: o.httpMetadata.contentType }); },
    async get(key, o) { down(); const f = files.get(key); return f ? object(f, o?.range) : null; },
    async head(key) { down(); const f = files.get(key); return f ? object(f) : null; },
    async delete(keys) { down(); for (const k of [keys].flat()) files.delete(k); },
  };
}
globalThis.__files = {
  createAdminClient: () => database(),
  // What RLS lets this person see of the applications: their own and those of their jobs.
  createClient: async () => database((table, row) => table !== "job_applications" || [row.applicant_id, row.employer].includes(user)),
  safeGetUser: async () => (user ? { id: user } : null), knownPerson: async () => (user ? { id: user } : null),
  getSupportAdmin: async () => (staff === "support" ? { id: user } : null),
  getIdentityAdmin: async () => (staff === "identity" ? { id: user } : null),
  getApiAdmin: async () => (staff ? { id: user } : null),
  enforceRateLimit: async () => null,
  getCloudflareContext: () => ({ env: { ARCHIVOS: r2.unbound ? undefined : r2 }, ctx: { waitUntil() {} } }),
  noop: async () => undefined,
};
const mocked = { name: "mocks", setup(b) {
  b.onResolve({ filter: /^(@\/lib\/(supabase\/(admin|server|get-user)|moderation\/admin|auth\/admin|rate-limit|cache\/professional-revision|account-deletion\/counterparties)|@opennextjs\/cloudflare|cloudinary|server-only|next\/headers)$/ }, () => ({ path: "mocks", namespace: "mock" }));
  b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ contents: "export const {createAdminClient,createClient,safeGetUser,knownPerson,getSupportAdmin,getIdentityAdmin,getApiAdmin,enforceRateLimit,getCloudflareContext}=globalThis.__files;export const invalidateProfessionalCache=globalThis.__files.noop,collectCounterparties=async()=>({name:'',parties:[]}),notifyCounterparties=globalThis.__files.noop,v2={},cookies=async()=>({get(){}}),headers=async()=>new Headers();" }));
} };
const load = async (contents) => {
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", plugins: [mocked], external: ["next", "next/*", "jspdf"], banner: { js: "import {createRequire as __r} from 'node:module';const require=__r(process.cwd()+'/x.js');" } });
  return import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text.replace(/from "next\/server"/g, `from "${import.meta.resolve("next/server.js")}"`)).toString("base64")}`);
};
const files = await load("export * from './src/lib/files';export * from './src/lib/files/mirror';export * from './src/lib/files/access';export * from './src/lib/files/logos';export * from './src/lib/support/firmar-adjuntos';export * from './src/lib/support/guest-access';export {processAccountDeletion} from './src/lib/account-deletion/process';");
const route = (path) => load(`export * from './src/app/${path}/route'`);

const on = (...buckets) => { process.env.FILES_R2_WRITE = process.env.FILES_R2_READ = buckets.join(","); };
const text = (s) => new TextEncoder().encode(s);
const inR2 = (bucket, path) => r2.files.has(`${HOST}/${bucket}/${path}`);
/** The file is ONLY in R2, so a 200 proves it was served from there. */
const keep = (bucket, path, body = "secreto", type = "application/pdf") => r2.files.set(`${HOST}/${bucket}/${path}`, { bytes: text(body), type });
const ask = async (api, url, params, headers = {}) => { const r = await api.GET(Object.assign(new Request(`https://site.test${url}`, { headers }), { cookies: { get: (n) => { const v = headers.cookie?.split(`${n}=`)[1]; return v ? { value: v } : undefined; } } }), { params: Promise.resolve(params ?? {}) }); return { status: r.status, headers: r.headers, body: await r.text() }; };

beforeEach(() => {
  tables = {}; storage = { files: new Map(), removed: [], reads: 0, fail: false }; r2 = memoryR2(); user = null; staff = null; rpc = async () => ({ data: null, error: null });
  delete process.env.FILES_R2_WRITE; delete process.env.FILES_R2_READ;
});

test("off by default and per bucket: nothing reaches R2", async () => {
  const b = files.fileBucket(database(), "professional-cvs");
  await b.upload("a/b", text("x"), { contentType: "application/pdf" });
  await b.remove(["a/b"]);
  assert.equal(r2.files.size, 0);
  on("support-attachments");
  await files.fileBucket(database(), "professional-cvs").upload("a/c", text("x"));
  assert.equal(r2.files.size, 0);
  assert.deepEqual(files.switchesOf({ FILES_R2_WRITE: "a, b" }, "b"), { read: false, copy: true });
  assert.deepEqual(files.switchesOf({ FILES_R2_READ: "a" }, "a"), { read: true, copy: true });
  assert.deepEqual(files.switchesOf({ FILES_R2_READ: "professional-cvs-old" }, "professional-cvs"), { read: false, copy: false });
  // All at once, and one of them back.
  for (const b of BUCKETS) assert.deepEqual(files.switchesOf({ FILES_R2_WRITE: "todos", FILES_R2_READ: "todos,-pro-lead-files" }, b), { read: b !== "pro-lead-files", copy: true });
  assert.deepEqual(files.switchesOf({ FILES_R2_READ: "-a, a" }, "a"), { read: false, copy: false }); assert.deepEqual(files.switchesOf({ FILES_R2_READ: "todos-a" }, "a"), { read: false, copy: false });
});

test("an upload is in both; only copying still reads from Supabase", async () => {
  process.env.FILES_R2_WRITE = "professional-cvs";
  const b = files.fileBucket(database(), "professional-cvs");
  assert.equal((await b.upload("a/b.pdf", text("hola"), { contentType: "application/pdf" })).error, null);
  assert.ok(storage.files.has("professional-cvs/a/b.pdf") && inR2("professional-cvs", "a/b.pdf"));
  assert.equal(await (await b.download("a/b.pdf")).data.text(), "hola");
  assert.equal(storage.reads, 1);
});

test("a failure of R2 never breaks an upload, and a refused upload leaves nothing in R2", async () => {
  on("professional-cvs");
  const b = files.fileBucket(database(), "professional-cvs");
  r2.fail = true;
  assert.equal((await b.upload("a/1", text("uno"))).error, null);
  r2.fail = false; r2.unbound = true;
  assert.equal((await files.fileBucket(database(), "professional-cvs").upload("a/2", text("dos"))).error, null);
  r2.unbound = false;
  storage.fail = true;
  assert.ok((await b.upload("a/3", text("tres"))).error);
  assert.equal(r2.files.size, 0);
});

test("a file missing in R2, or R2 down, comes from Supabase", async () => {
  on("professional-cvs");
  storage.files.set("professional-cvs/a/b", new Blob(["viejo"], { type: "application/pdf" }));
  const b = files.fileBucket(database(), "professional-cvs");
  assert.equal(await (await b.download("a/b")).data.text(), "viejo");
  r2.fail = true;
  assert.equal(await (await b.download("a/b")).data.text(), "viejo");
  assert.equal((await b.download("a/nada")).data, null);
  await assert.rejects(files.within(new Promise(() => {}), 5), /timeout/);
});

test("overwriting while R2 refuses the new version removes the old one from R2", async () => {
  on("pro-document-logos");
  const b = files.fileBucket(database(), "pro-document-logos");
  await b.upload("x", text("antes"), { upsert: true });
  r2.put = async () => { throw new Error("no"); };
  await b.upload("x", text("nuevo"), { upsert: true });
  assert.equal(await (await b.download("x")).data.text(), "nuevo");
});

test("a deletion is in both, and says so when R2 fails", async () => {
  on("professional-cvs");
  const b = files.fileBucket(database(), "professional-cvs");
  await b.upload("a/b", text("x"));
  assert.equal((await b.remove(["a/b"])).error, null);
  assert.equal(storage.files.size + r2.files.size, 0);
  await b.upload("a/c", text("x"));
  r2.fail = true;
  assert.ok((await b.remove(["a/c"])).error);
  assert.equal(storage.files.size, 0, "the message or CV still goes from Supabase");
  await b.upload("a/d", text("x"));
  assert.ok((await b.remove(["a/d"], { strict: true })).error);
  assert.equal(storage.files.size, 1, "strict: the list that drives the retry stays");
});

test("closing an account deletes both copies, and is retried whole if R2 fails", async () => {
  on("professional-cvs");
  tables.account_deletion_requests = [{ id: id(90), user_id: null, status: "processing" }];
  const finalized = [];
  rpc = async (name) => name === "account_deletion_storage_objects" ? { data: [...storage.files.keys()].map((k) => ({ bucket_id: "professional-cvs", object_name: k.slice("professional-cvs/".length) })), error: null } : ["account_deletion_place_photos", "account_deletion_review_photos"].includes(name) ? { data: [], error: null } : (finalized.push(name), { data: true, error: null });
  await files.fileBucket(database(), "professional-cvs").upload(`${CLIENT}/cv.pdf`, text("x"));
  r2.fail = true;
  await assert.rejects(files.processAccountDeletion(id(90)));
  assert.equal(storage.files.size, 1); assert.deepEqual(finalized, []);
  r2.fail = false;
  await files.processAccountDeletion(id(90));
  assert.equal(storage.files.size + r2.files.size, 0); assert.deepEqual(finalized, ["finalize_account_deletion", "dir_account_erase_leftovers"]);
});

const chatFile = `${CONV}/${PRO}/1700000000000-${id(77)}-foto.png`;
function chat(message = {}) {
  tables.direct_conversations = [{ id: CONV, client_id: CLIENT, professional_profile_id: PRO, client_deleted_at: null, professional_deleted_at: null }];
  tables.direct_messages = message ? [{ conversation_id: CONV, sender_id: PRO, attachment_urls: [{ path: chatFile }], deleted_at: null, hidden_for: [], ...message }] : [];
}
const chatRoute = await route("api/archivos/chat"), chatUrl = `/api/archivos/chat?ruta=${encodeURIComponent(chatFile)}`;

test("chat: the two people of the conversation, nobody else", async () => {
  on("direct-message-attachments"); chat(); keep("direct-message-attachments", chatFile, "0123456789", "image/png");
  for (const [who, status] of [[null, 401], [OTHER, 404], [CLIENT, 200], [PRO, 200]]) { user = who; const r = await ask(chatRoute, chatUrl); assert.equal(r.status, status, String(who)); assert.equal(r.body.includes("0123"), status === 200); }
  const ok = await ask(chatRoute, chatUrl);
  assert.equal(ok.headers.get("cache-control"), "private, no-cache");
  assert.equal(ok.headers.get("x-content-type-options"), "nosniff");
  assert.equal(ok.headers.get("content-disposition"), 'inline; filename="foto.png"');
  assert.equal((await ask(chatRoute, chatUrl, {}, { "if-none-match": ok.headers.get("etag") })).status, 304);
  user = OTHER;
  assert.equal((await ask(chatRoute, chatUrl, {}, { "if-none-match": ok.headers.get("etag") })).status, 404, "the permission goes before the 304");
});

test("chat: deleted, hidden, quarantined, unsent and foreign paths", async () => {
  on("direct-message-attachments"); keep("direct-message-attachments", chatFile);
  const status = async (who, message, more) => { chat(message); more?.(); user = who; const r = await ask(chatRoute, chatUrl); delete tables.moderation_files; return r.status; };
  assert.equal(await status(CLIENT, { deleted_at: "2026-01-01" }), 404);
  assert.equal(await status(CLIENT, { hidden_for: [CLIENT] }), 404);
  assert.equal(await status(PRO, { hidden_for: [CLIENT] }), 200);
  assert.equal(await status(CLIENT, {}, () => { tables.direct_conversations[0].client_deleted_at = "2026-01-01"; }), 404);
  assert.equal(await status(CLIENT, {}, () => { tables.moderation_files = [{ bucket: "direct-message-attachments", path: chatFile, status: "quarantined" }]; }), 404);
  assert.equal(await status(CLIENT, null), 404, "not sent yet: the other person cannot see it");
  assert.equal(await status(PRO, null), 200, "not sent yet: whoever uploaded it can");
  for (const bad of ["", "x", `../${chatFile}`, `${CONV}/${PRO}/..`, `${CONV}/${PRO}/a/b`, `${CONV}/${PRO}/a\\b`]) assert.equal((await ask(chatRoute, `/api/archivos/chat?ruta=${encodeURIComponent(bad)}`)).status, 404, bad);
});

test("a database failure is never a yes", async () => {
  const db = { from: () => { const q = { select: () => q, eq: () => q, limit: async () => ({ data: null, error: { message: "down" } }) }; return q; } };
  await assert.rejects(files.mayReadChatFile(db, CLIENT, chatFile));
});

test("audio by parts, unknown types only as a download, and the same from Supabase", async () => {
  chat(); user = CLIENT;
  for (const from of ["R2", "Supabase"]) {
    if (from === "R2") { on("direct-message-attachments"); keep("direct-message-attachments", chatFile, "0123456789", "audio/mp4"); }
    else { delete process.env.FILES_R2_READ; storage.files.set(`direct-message-attachments/${chatFile}`, new Blob(["0123456789"], { type: "audio/mp4" })); }
    const part = await ask(chatRoute, chatUrl, {}, { range: "bytes=2-4" });
    assert.deepEqual([part.status, part.body, part.headers.get("content-range"), part.headers.get("content-length")], [206, "234", "bytes 2-4/10", "3"], from);
    assert.equal((await ask(chatRoute, chatUrl, {}, { range: "bytes=-3" })).body, "789");
    const out = await ask(chatRoute, chatUrl, {}, { range: "bytes=50-" });
    assert.deepEqual([out.status, out.headers.get("content-range")], [416, "bytes */10"]);
  }
  // Every kind that Mensajes and Soporte take opens in place, as with the signed link.
  const { MIME_FOR } = await load("export { MIME_FOR } from './src/lib/upload-validation';");
  for (const type of Object.values(MIME_FOR)) { on("direct-message-attachments"); keep("direct-message-attachments", chatFile, "x", type); const r = await ask(chatRoute, chatUrl); assert.deepEqual([r.headers.get("content-type"), r.headers.get("content-disposition").split(";")[0]], [type, "inline"]); }
  on("direct-message-attachments"); keep("direct-message-attachments", chatFile, "<script>", "text/html");
  const html = await ask(chatRoute, chatUrl);
  assert.equal(html.headers.get("content-type"), "application/octet-stream");
  assert.match(html.headers.get("content-disposition"), /^attachment/);
});

const supportRoute = await route("api/archivos/soporte"), guestRoute = await route("api/support/guest/[id]/archivo");
test("support: the person of the case, support, identity only for verification documents", async () => {
  on("support-attachments");
  const normal = `${TICKET}/${CLIENT}/a.png`, identity = `${VERIFY}/${CLIENT}/identity-abc`, unsent = `${TICKET}/${OTHER}/borrador.png`;
  tables.support_tickets = [{ id: TICKET, user_id: CLIENT, topic: "subject2" }, { id: VERIFY, user_id: CLIENT, topic: "verification_documents" }];
  tables.support_ticket_messages = [normal, identity].map((path) => ({ ticket_id: path.slice(0, 36), sender_role: "user", attachments: [{ path }] }));
  for (const p of [normal, identity, unsent]) keep("support-attachments", p);
  const get = async (who, role, path) => { user = who; staff = role; return (await ask(supportRoute, `/api/archivos/soporte?ruta=${encodeURIComponent(path)}`)).status; };
  assert.equal(await get(null, null, normal), 401);
  assert.equal(await get(OTHER, null, normal), 404);
  assert.equal(await get(OTHER, null, identity), 404);
  assert.equal(await get(CLIENT, null, normal), 200);
  assert.equal(await get(CLIENT, null, identity), 200);
  assert.equal(await get(CLIENT, null, unsent), 404, "what the team has not sent yet");
  assert.equal(await get(OTHER, "support", normal), 200);
  assert.equal(await get(OTHER, "identity", identity), 200);
  assert.equal(await get(OTHER, "identity", normal), 404);
  assert.equal(await get(OTHER, "moderation", identity), 404);
});

test("support: what a person attached to a case that still waits in D1 opens for that person alone, as with the signed link", async () => {
  on("support-attachments"); const path = `${id(29)}/${CLIENT}/a.png`; keep("support-attachments", path);
  const get = async (who, role = null) => { user = who; staff = role; return (await ask(supportRoute, `/api/archivos/soporte?ruta=${encodeURIComponent(path)}`)).status; };
  try {
    assert.equal(await get(CLIENT), 404, "nothing waits: a case that does not exist is nobody's");
    for (const v of ["1", "0"]) { process.env.SUPPORT_D1_WRITE = v; assert.equal(await get(CLIENT), 200, v); for (const [who, role] of [[null], [OTHER], [OTHER, "support"], [OTHER, "identity"]]) assert.notEqual(await get(who, role), 200, `${v} ${role}`); }
    tables.moderation_files = [{ bucket: "support-attachments", path, status: "quarantined" }]; assert.equal(await get(CLIENT), 404, "held back"); tables.moderation_files = [];
    tables.support_tickets = [{ id: id(29), user_id: OTHER, topic: "subject2" }]; assert.equal(await get(CLIENT), 404, "once it arrived, the case decides");
  } finally { delete process.env.SUPPORT_D1_WRITE; }
});

test("support without an account: only the files of the case of that cookie", async () => {
  on("support-attachments");
  const own = `${GUEST_TICKET}/${OTHER}/respuesta.pdf`, foreign = `${TICKET}/${CLIENT}/a.png`;
  tables.support_tickets = [{ id: GUEST_TICKET, user_id: null, topic: "subject1", email: "a@example.com" }, { id: TICKET, user_id: CLIENT, topic: "subject2", email: "b@example.com" }];
  tables.support_ticket_messages = [own, foreign].map((path) => ({ ticket_id: path.slice(0, 36), sender_role: "admin", attachments: [{ path }] }));
  keep("support-attachments", own); keep("support-attachments", foreign);
  const get = async (path, token) => (await ask(guestRoute, `/api/support/guest/${GUEST_TICKET}/archivo?ruta=${encodeURIComponent(path)}`, { id: GUEST_TICKET }, token ? { cookie: `support_guest_${GUEST_TICKET}=${token}` } : {})).status;
  const token = files.guestAccessToken(GUEST_TICKET, "a@example.com");
  assert.equal(await get(own, null), 403);
  assert.equal(await get(own, files.guestAccessToken(TICKET, "b@example.com")), 403);
  assert.equal(await get(own, token), 200);
  assert.equal(await get(foreign, token), 404);
});

test("the links of the attachments follow the switch, never for what is held", async () => {
  const path = `${TICKET}/${CLIENT}/a.png`, old = "antiguo.png", rows = [{ attachments: [{ path }, { path: old }] }];
  const urls = async (guest) => (await files.firmarAdjuntos(database(), rows, guest))[0].attachments.map((a) => a.url);
  assert.deepEqual(await urls(), [`https://${HOST}/signed/${path}`, `https://${HOST}/signed/${old}`]);
  on("support-attachments");
  assert.deepEqual(await urls(), [`/api/archivos/soporte?ruta=${encodeURIComponent(path)}`, `https://${HOST}/signed/${old}`]);
  assert.equal((await urls(TICKET))[0], `/api/support/guest/${TICKET}/archivo?ruta=${encodeURIComponent(path)}`);
  tables.moderation_files = [{ bucket: "support-attachments", path, status: "quarantined" }];
  assert.equal((await urls())[0], null);
});

test("CV of a profile: hidden or withdrawn is only for its owner", async () => {
  on("professional-cvs");
  const api = await route("api/professional-cv"), path = `${PRO}/${id(5)}/v.pdf`, url = `/api/professional-cv?professionalId=${id(5)}`;
  tables.professionals = [{ id: id(5), profile_id: PRO, profiles: { is_disabled: false } }];
  tables.professional_cv_files = [{ professional_id: id(5), path, mime: "application/pdf", size: 7, visible: false, version: "1" }];
  keep("professional-cvs", path);
  for (const [who, status] of [[null, 404], [OTHER, 404], [PRO, 200]]) { user = who; assert.equal((await ask(api, url)).status, status); }
  tables.professional_cv_files[0].visible = true; user = null;
  assert.equal((await ask(api, url)).status, 200);
});

test("CV of an application: the applicant and the employer", async () => {
  on("professional-cvs");
  const api = await route("api/jobs/applications/[id]/documento"), path = `${CLIENT}/postulaciones/${id(6)}/cv.pdf`;
  tables.job_applications = [{ id: id(6), applicant_id: CLIENT, employer: PRO, status: "submitted", cv_source: "upload", cv_file_path: path, cv_file_mime: "application/pdf" }];
  keep("professional-cvs", path);
  for (const [who, status] of [[null, 401], [OTHER, 404], [CLIENT, 200], [PRO, 200]]) { user = who; assert.equal((await ask(api, `/api/jobs/applications/${id(6)}/documento`, { id: id(6) })).status, status, String(who)); }
});

test("claim documents: only the team; drafts of listings: only the seller", async () => {
  on("dir-claim-documents", "dir-listing-photos");
  const claims = await route("api/admin/directorio/documento"), claim = `dir-claims/${id(7)}/lease-0123456789abcdef.pdf`;
  tables.dir_claim_uploads = [{ path: claim, mime: "application/pdf" }]; keep("dir-claim-documents", claim);
  user = CLIENT;
  assert.equal((await ask(claims, `/api/admin/directorio/documento?path=${claim}`)).status, 403);
  staff = "admin";
  assert.equal((await ask(claims, `/api/admin/directorio/documento?path=${claim}`)).status, 200);
  staff = null;
  const photos = await route("api/anuncios/foto/[id]"), photo = `dir-listings/${id(8)}/800.webp`;
  tables.dir_listing_media = [{ id: id(8), listing_id: id(9), status: "active", path_800: photo }];
  tables.dir_listings = [{ id: id(9), status: "draft", moderation_status: "clear", seller_profile_id: PRO }];
  keep("dir-listing-photos", photo);
  for (const [who, status] of [[null, 404], [OTHER, 404], [PRO, 200]]) { user = who; assert.equal((await ask(photos, `/api/anuncios/foto/${id(8)}`, { id: id(8) })).status, status, String(who)); }
});

test("logos: public, only that bucket and only names that are a hash", async () => {
  const api = await route("logos-negocio/[...ruta]"), name = `collected/${"a".repeat(64)}.webp`, saved = `https://${HOST}/storage/v1/object/public/dir-logos/${name}`;
  assert.equal(files.logoUrl(saved), saved);
  on("dir-logos");
  assert.equal(files.logoUrl(saved), `/logos-negocio/${name}`);
  for (const other of ["https://otro.supabase.co/storage/v1/object/public/dir-logos/x.webp", `https://${HOST}/storage/v1/object/public/dir-logos/../x.webp`, "/api/fotos-lugar/x"]) assert.equal(files.logoUrl(other), other);
  keep("dir-logos", name, "logo", "image/webp");
  const ok = await ask(api, `/logos-negocio/${name}`, { ruta: name.split("/") });
  assert.deepEqual([ok.status, ok.body, ok.headers.get("content-type")], [200, "logo", "image/webp"]);
  assert.match(ok.headers.get("cache-control"), /^public/);
  for (const bad of [["..", "support-attachments", "x.webp"], ["x.webp"], [CONV, PRO, "a.png"]]) assert.equal((await ask(api, "/logos-negocio/x", { ruta: bad })).status, 404);
});

test("no code goes around the layer", async () => {
  const { execFileSync } = await import("node:child_process");
  const left = execFileSync("git", ["grep", "-lE", "\\.storage\\.from\\(", "--", "src"], { encoding: "utf8" }).trim().split("\n").filter((f) => !f.startsWith("src/lib/files/"));
  // Place photos have their own store in R2 (photo_store).
  assert.deepEqual(left.sort(), ["src/app/api/fotos-lugar/[id]/route.ts", "src/app/api/lugar/[slug]/fotos/route.ts", "src/lib/directory/foto-de-tarjeta.ts", "src/lib/directory/photo-keep.ts", "src/lib/directory/place-photo-store.ts", "src/lib/reviews/fotos-servidor.ts"]);
  // By another name, or by its address: only the local stand-in of R2, and what tells the addresses apart.
  const other = execFileSync("git", ["grep", "-lE", "\\.storage([^.[:alnum:]_]|$)|storage/v1/", "--", "src"], { encoding: "utf8" }).trim().split("\n").filter((f) => !f.startsWith("src/lib/files/"));
  assert.deepEqual(other.sort(), ["src/lib/media/local-upload-store.ts", "src/lib/supabase/bounded-fetch.ts"]);
  // A bucket that is born later has to be in the list of what is moved.
  const born = new Set(execFileSync("git", ["grep", "-hA6", "insert into storage.buckets", "--", "supabase/migrations"], { encoding: "utf8" }).match(/'[a-z]+(?:-[a-z]+)+'/g).map((x) => x.slice(1, -1))), guide = readFileSync("docs/infra/archivos-r2.md", "utf8");
  assert.ok(born.size >= 19); for (const name of born) assert.ok(guide.includes(`\`${name}\``), name);
  // The ones that the copy takes with `todos` are the same, plus the logos (made by hand) and without the two that do not move.
  assert.deepEqual([...BUCKETS].sort(), [...born, "dir-logos"].filter((b, i, a) => a.indexOf(b) === i && !["dir-place-photos", "pro-demo-seed"].includes(b)).sort());
  assert.doesNotMatch(readFileSync("src/lib/support/adjuntos.ts", "utf8"), /@\/lib\/files/, "read by the browser: no server code");
});

test("the copy: compares, goes on where it stopped, verifies, and does not bring back what was deleted", async () => {
  const at = (body, md5 = body) => ({ size: body.length, md5, body });
  const side = (entries) => { const m = new Map(entries); return { m, list: async () => new Map(m), read: async (n) => (m.has(n) ? { bytes: Buffer.from(m.get(n).body), type: "x" } : null), exists: async (n) => m.has(n), write: async (n, b) => { m.set(n, at(String(b))); }, remove: async (n) => { m.delete(n); } }; };
  const source = side([["1", at("uno")], ["2", at("dos")], ["3", at("tres")], ["4", at("cuatro", null)]]);
  const target = side([["2", at("DOS")], ["4", at("cuatro")], ["9", at("sobra")]]);
  assert.deepEqual(difference(source.m, target.m), { same: [], missing: ["1", "3"], different: ["2"], unsure: ["4"], extra: ["9"] });
  let r = await syncBucket(source, target);
  assert.deepEqual([r.missing, r.different, r.same, r.copied, target.m.size], [2, 1, 1, 0, 3]);
  r = await syncBucket(source, target, { apply: true, limit: 1 });
  assert.equal(r.copied, 1);
  r = await syncBucket(source, target, { apply: true, deleteExtra: true });
  assert.deepEqual([r.copied, r.deleted, r.errors], [2, 1, 0]);
  r = await syncBucket(source, target, { full: true });
  assert.deepEqual([r.same, r.missing, r.different, r.extra], [4, 0, 0, 0]);
  source.m.set("5", at("cinco")); const read = source.read;
  source.read = async (n) => { const f = await read(n); if (n === "5") source.m.delete("5"); return f; };
  r = await syncBucket(source, target, { apply: true });
  assert.deepEqual([r.gone, target.m.has("5")], [1, false]);
  const bad = side([]); bad.write = async (n) => { bad.m.set(n, at("roto")); };
  assert.equal((await syncBucket(side([["1", at("uno")]]), bad, { apply: true })).errors, 1);
});

test("with reading on, a file that is only in Supabase is answered, and the logs say it without its path", async () => {
  const said = [], before = console.error; console.error = (...a) => said.push(a.join(" "));
  try {
    on("todos"); const b = files.fileBucket(database(), "professional-cvs"), serve = (range) => files.serveFile(database(), "professional-cvs", { path: "a/b.pdf", request: new Request("https://site.test/x", range ? { headers: { range } } : {}), cacheControl: "private" });
    await b.upload("a/b.pdf", text("hoja"), { contentType: "application/pdf" }); assert.equal(await (await b.download("a/b.pdf")).data.text(), "hoja"); assert.equal(await (await serve()).text(), "hoja"); assert.deepEqual([said, storage.reads], [[], 0]);
    r2.files.clear(); assert.equal(await (await b.download("a/b.pdf")).data.text(), "hoja"); assert.equal(await (await serve()).text(), "hoja"); assert.equal(await (await serve("bytes=0-1")).text(), "ho"); assert.deepEqual(said, Array(3).fill("[files] professional-cvs read only in Supabase"));
    // One that does not exist says nothing, and a Worker without its bucket says so.
    said.length = 0; assert.equal((await b.download("a/no.pdf")).data, null); assert.deepEqual(said, []); r2.unbound = true; assert.equal(await (await serve()).text(), "hoja"); assert.deepEqual(said, ["[files] professional-cvs read R2 binding missing"]);
  } finally { console.error = before; }
});

test("the bucket is bound with FILES_R2=1 in D1_SWITCHES, the one of each environment, in the three Workers", () => {
  const dir = mkdtempSync(join(tmpdir(), "archivos-")), bind = (from, env) => { const f = join(dir, "w.jsonc"); writeFileSync(f, readFileSync(from)); run(process.execPath, ["scripts/cloudflare/files-r2-binding.mjs", f], { env: { PATH: process.env.PATH, ...env }, stdio: "pipe" }); return readFileSync(f, "utf8"); };
  try {
    for (const w of ["wrangler.jsonc", "wrangler.pro.jsonc", "wrangler.aux.jsonc"]) {
      const as = readFileSync(w, "utf8"), test = { EFFECTIVE_TARGET_ENVIRONMENT: "test" }, name = (t) => /"ARCHIVOS","bucket_name":"([^"]+)"/.exec(t)?.[1];
      for (const env of [{}, { D1_SWITCHES: "" }, { D1_SWITCHES: "FILES_R2=0" }, { D1_SWITCHES: "X_FILES_R2=1 FILES_R2=10" }]) assert.equal(bind(w, { ...test, ...env }), as);
      assert.equal(name(bind(w, { ...test, D1_SWITCHES: "COMPARE_D1_SYNC=1 FILES_R2=1" })), "contratacr-archivos-test"); assert.equal(name(bind(w, { EFFECTIVE_TARGET_ENVIRONMENT: "production", D1_SWITCHES: "FILES_R2=1" })), "contratacr-archivos");
      assert.equal(name(bind(w, { ...test, FILES_R2_BUCKET: "contratacr-archivos-test" })), "contratacr-archivos-test"); assert.throws(() => bind(w, { ...test, FILES_R2_BUCKET: "contratacr-archivos" }));
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

test("in test, the key of the copy comes from the API token, and never without it being active", async () => {
  const asked = [], account = "a".repeat(32), api = (ok) => async (url, o) => { asked.push([url.replace("https://api.cloudflare.com/client/v4/", ""), o.headers.authorization]); return Response.json({ result: ok(url) ? { id: "llave", status: "active" } : null }, { status: ok(url) ? 200 : 401 }); };
  const k = await keyFromToken({ token: "abc", account }, api((u) => u.includes("/accounts/"))); assert.deepEqual(k, { R2_ENDPOINT: `https://${account}.r2.cloudflarestorage.com`, R2_ACCESS_KEY_ID: "llave", R2_SECRET_ACCESS_KEY: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad", R2_FILES_BUCKET: "contratacr-archivos-test" });
  assert.deepEqual(asked, [["user/tokens/verify", "Bearer abc"], [`accounts/${account}/tokens/verify`, "Bearer abc"]]); await assert.rejects(keyFromToken({ token: "abc", account }, api(() => false)), /not active/); await assert.rejects(keyFromToken({ token: "abc", account: "../x" }, api(() => true)), /not valid/);
});
