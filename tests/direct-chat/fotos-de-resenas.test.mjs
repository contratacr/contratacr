// Run: node --test tests/direct-chat/fotos-de-resenas.test.mjs
// Photos in the reviews of professionals (migration 940): the real routes over the real SQL on an in-memory Postgres (PGlite), real images, and a store in memory. Never a hosted database.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test, { after, beforeEach } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { bundler, client, migration, uid } from "./_d1-primero.mjs";

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://demo.supabase.co";
// ANA (a client) and PABLO (a professional too) wrote a review of the shop of LUIS. EVA wrote none. OTRO is another professional.
const [ANA, PABLO, LUIS, EVA, OTRO, JEFA] = [1, 2, 3, 4, 5, 9].map(uid), [SHOP, OF_PABLO, OF_OTRO] = [31, 32, 35].map(uid), [BY_ANA, BY_PABLO, GUEST] = [41, 42, 43].map(uid);
const SQL = migration("940"), UNDO = readFileSync("docs/infra/rollback/940_review_photos.sql", "utf8");
const pg = new PGlite(); after(() => pg.close());
await pg.exec(`create role anon;create role authenticated;create role service_role bypassrls;create schema auth;
 create function auth.uid() returns uuid language sql as $$select nullif(current_setting('app.who',true),'')::uuid$$;
 create table profiles(id uuid primary key,full_name text,is_disabled boolean default false);
 create table professionals(id uuid primary key,profile_id uuid references profiles on delete cascade,slug text,is_banned boolean default false);
 create table reviews(id uuid primary key,client_id uuid references profiles on delete cascade,professional_id uuid references professionals on delete cascade,moderation_status text not null default 'published');
 create table moderation_restrictions(user_id uuid,expires_at timestamptz);create table moderation_holds(target_id uuid);
 create table moderation_actions(actor_id uuid not null,target_type text,target_id uuid,action text,reason text check(char_length(reason) between 5 and 1000),before_data jsonb,after_data jsonb);
 create table account_deletion_requests(id uuid,user_id uuid,status text);
 create function content_is_held(text,uuid) returns boolean language sql stable as 'select exists(select 1 from moderation_holds where target_id=$2)';
 create function admin_can_moderate() returns boolean language sql stable as $$select auth.uid()='${JEFA}'$$;`);
await pg.exec(SQL); await pg.exec(SQL); await pg.exec(UNDO); await pg.exec(SQL);

/** The files, by their path. */
const files = new Map(); let broken = 0;
const bucket = { upload: async (path, bytes) => { if (broken && !--broken) return { error: { statusCode: "500" } }; if (files.has(path)) return { error: { statusCode: "409" } }; files.set(path, bytes); return { error: null }; },
  download: async (path) => (files.has(path) ? { data: new Blob([files.get(path)]), error: null } : { data: null, error: {} }), remove: async (paths) => { paths.forEach((p) => files.delete(p)); return { error: null }; } };
const state = { pg, asked: [] };
globalThis.__db = { ...client(state, "server"), storage: { from: () => bucket } };
const refreshed = []; globalThis.__refreshed = refreshed; globalThis.__staff = false;
const PEOPLE = "export const knownPerson=async()=>globalThis.__person?{id:globalThis.__person}:null,safeGetUser=knownPerson;";
const app = await bundler({
  "@/lib/supabase/get-user": PEOPLE, "@/lib/supabase/server": "export const createClient=async()=>({});", "@/lib/auth/admin": "export const getApiAdmin=async()=>globalThis.__staff?{id:'x'}:null;",
  "@/lib/reviews/contar-resena": "export const refrescarFicha=async(s)=>{globalThis.__refreshed.push(s);};", "@/lib/moderation/admin": "export const moderationAccess=async()=>globalThis.__staff?{db:globalThis.__db}:null;",
  // The door of the data is off: accountsFetch never loads it (tests/datos).
  "../datos/puerta": "export const responde=async()=>{throw new Error('off');};",
  "@/lib/data-d1": "export const areaWasFirst=()=>false,settleArea=async()=>true;", "@/lib/cache/professional-revision": "export const professionalRevision=async()=>null;", "@/lib/edge-cache/public-rpc": "export const publicValue=async(_,f)=>f();",
  "@/lib/pro/workspace-user": "export const safeGetUser=async()=>null,proWorkspaceMember=async()=>null;", "next/headers": "export const cookies=async()=>({get:()=>undefined});export const headers=async()=>new Headers();", "@opennextjs/cloudflare": "export const getCloudflareContext=()=>({env:{}});",
  "./photo-codec-sharp": "", "@/lib/directory/photo-codec-sharp": "",
})("export {POST} from './src/app/api/reviews/fotos/route';export {GET,DELETE} from './src/app/api/reviews/fotos/[id]/route';export {PATCH} from './src/app/api/admin/reviews/fotos/route';export {fotosDeResenas} from './src/lib/reviews/fotos-servidor';export {fotosPropias} from './src/lib/reviews/fotos-propias';");

let n = 0;
/** A photo with its three sizes, as the browser sends it; `exif` puts a place in it. */
const image = async (exif) => { const base = sharp({ create: { width: 1600, height: 1200, channels: 3, background: { r: ++n % 256, g: (n * 37) % 256, b: 90 } } });
  return Object.fromEntries(await Promise.all([["file", 1600], ["v800", 800], ["v320", 320]].map(async ([k, w]) => { let s = base.clone().resize(w).jpeg(); if (exif) s = s.withExif({ IFD0: { Copyright: "secreto" }, IFD3: { GPSLatitudeRef: "N" } }); return [k, new Blob([await s.toBuffer()], { type: "image/jpeg" })]; }))); };
const headers = { origin: "https://site.test", host: "site.test" }, as = (who) => { globalThis.__person = who; };
const upload = async ({ pro = SHOP, uploadId = uid(1000 + ++n), parts, origin } = {}) => { const form = new FormData(); for (const [k, v] of Object.entries(parts ?? await image())) form.set(k, v); form.set("uploadId", uploadId); form.set("professionalId", pro);
  const r = await app.POST(new Request("https://site.test/api/reviews/fotos", { method: "POST", body: form, headers: { ...headers, ...(origin ? { origin } : {}) } })); return { status: r.status, ...(await r.json()) }; };
const params = (id) => ({ params: Promise.resolve({ id }) });
const see = async (id, size = 800) => app.GET(new Request(`https://site.test/api/reviews/fotos/${id}?s=${size}`, { headers: { host: "site.test" } }), params(id));
const remove = async (id) => (await app.DELETE(new Request(`https://site.test/api/reviews/fotos/${id}`, { method: "DELETE", headers }), params(id))).status;
const decide = async (id, decision, expected, reason = "Un motivo claro") => { globalThis.__staff = true; await pg.query("select set_config('app.who',$1,false)", [JEFA]); const r = await app.PATCH(new Request("https://site.test/api/admin/reviews/fotos", { method: "PATCH", headers, body: JSON.stringify({ id, decision, expected, reason }) })); globalThis.__staff = false; return r.status; };
const rows = async (q, a) => (await pg.query(q, a)).rows, count = async () => (await rows("select count(*)::int n from review_photos"))[0].n;

beforeEach(async () => {
  files.clear(); refreshed.length = 0; broken = 0; as(null); globalThis.__staff = false;
  await pg.exec(`truncate profiles,professionals,reviews,review_photos,moderation_restrictions,moderation_holds,moderation_actions,account_deletion_requests cascade;
   insert into profiles(id,full_name) values ${[ANA, PABLO, LUIS, EVA, OTRO, JEFA].map((id) => `('${id}','x')`)};
   insert into professionals(id,profile_id,slug) values('${SHOP}','${LUIS}','taller-luis'),('${OF_PABLO}','${PABLO}','pablo'),('${OF_OTRO}','${OTRO}','otro');
   insert into reviews(id,client_id,professional_id) values('${BY_ANA}','${ANA}','${SHOP}'),('${BY_PABLO}','${PABLO}','${SHOP}'),('${GUEST}',null,'${SHOP}')`);
});

test("whoever wrote the review, a client or a professional, adds photos; they wait, and only they and the team see them until they are approved", async () => {
  for (const [who, review] of [[ANA, BY_ANA], [PABLO, BY_PABLO]]) {
    files.clear(); as(who);
    const up = await upload(), id = up.photo.id;
    assert.equal(up.status, 200); assert.equal(up.photo.status, "pending"); assert.equal(files.size, 3);
    assert.deepEqual(await app.fotosDeResenas(SHOP), {}, "nothing is public");
    assert.equal((await see(id)).status, 200); assert.match((await see(id)).headers.get("cache-control"), /no-store/);
    for (const other of [null, EVA, LUIS, OTRO]) { as(other); assert.equal((await see(id)).status, 404, String(other)); }
    as(JEFA); globalThis.__staff = true; assert.equal((await see(id)).status, 200); globalThis.__staff = false;
    assert.equal(await decide(id, "approve", "pending", undefined), 200); assert.equal(refreshed.at(-1), "taller-luis");
    as(null); assert.deepEqual(await app.fotosDeResenas(SHOP), { [review]: [id] });
    for (const size of [320, 800, 1600]) { const r = await see(id, size); assert.equal(r.status, 200); assert.equal((await sharp(Buffer.from(await r.arrayBuffer())).metadata()).width, size); }
    as(who); assert.deepEqual(await app.fotosPropias(who, SHOP), [{ id, status: "approved" }]);
    await pg.exec("delete from review_photos");
  }
});

test("nobody else uploads or takes away, and a refused attempt leaves no row and no file", async () => {
  as(ANA); const mine = (await upload()).photo.id, before = [...files.keys()];
  const tries = [["without a session", null, 401], ["a client without a review", EVA, 403], ["another professional", OTRO, 403], ["the professional of the review", LUIS, 403]];
  for (const [what, who, status] of tries) { as(who); assert.equal((await upload()).status, status, what); assert.equal(await remove(mine), status, what); }
  // The author of another review of the same professional.
  as(PABLO); assert.equal(await remove(mine), 403);
  // Closed, a client and a professional: neither add nor take away.
  await pg.exec("update profiles set is_disabled=true"); for (const who of [ANA, PABLO]) { as(who); assert.equal((await upload()).status, 403); assert.equal(await remove(mine), 403); }
  await pg.exec(`update profiles set is_disabled=false;insert into moderation_restrictions values('${ANA}',now()+interval '1 day')`); as(ANA); assert.equal((await upload()).reason, "restricted");
  await pg.exec("delete from moderation_restrictions"); assert.equal((await upload({ origin: "https://otro.test" })).status, 403);
  assert.deepEqual([...files.keys()], before); assert.equal(await count(), 1);
  // Asked to the database itself, without the route in the middle.
  const add = (who, pro = SHOP) => pg.query("select review_photo_add($1,$2)", [who, { id: uid(77), professionalId: pro, sha256: "a".repeat(64), width: 800, height: 600, path1600: `resenas/${uid(77)}/1600.jpg`, path800: `resenas/${uid(77)}/800.jpg`, path320: `resenas/${uid(77)}/320.jpg` }]);
  for (const who of [null, EVA, LUIS, OTRO]) await assert.rejects(add(who), undefined, String(who));
  await pg.exec("update profiles set is_disabled=true"); await assert.rejects(add(ANA)); assert.equal(await count(), 1);
});

test("a professional who reviewed itself before the profile was its own cannot add photos", async () => {
  await pg.exec(`insert into reviews(id,client_id,professional_id) values('${uid(44)}','${LUIS}','${SHOP}')`); as(LUIS);
  assert.equal((await upload()).status, 403); assert.equal(files.size, 0); assert.equal(await count(), 0);
});

test("five in a review, also when they arrive together and also in the database; one that is rejected or taken away leaves its place", async () => {
  as(ANA); const parts = await Promise.all(Array.from({ length: 7 }, () => image()));
  const all = await Promise.all(parts.map((p) => upload({ parts: p }))), good = all.filter((r) => r.status === 200);
  assert.equal(good.length, 5); assert.deepEqual([...new Set(all.filter((r) => r.status !== 200).map((r) => r.reason))], ["review_cap"]); assert.equal(files.size, 15);
  await assert.rejects(pg.exec(`insert into review_photos select '${uid(78)}',review_id,uploader_id,'pending',1,repeat('b',64),width,height,'resenas/${uid(78)}/1600.jpg','resenas/${uid(78)}/800.jpg','resenas/${uid(78)}/320.jpg' from review_photos limit 1`), /review_photos_slot/);
  assert.equal(await decide(good[0].photo.id, "reject", "pending"), 200); assert.equal((await rows("select moderation_status s from reviews where id=$1", [BY_ANA]))[0].s, "published");
  as(ANA); assert.equal((await see(good[0].photo.id)).status, 404); assert.equal((await upload()).status, 200); assert.equal((await upload()).reason, "review_cap");
  // The rejected one cannot come back while there is no place for it.
  assert.equal(await decide(good[0].photo.id, "restore", "rejected"), 409);
  as(ANA); assert.equal(await remove(good[1].photo.id), 200); assert.ok(![...files.keys()].some((k) => k.includes(good[1].photo.id))); assert.equal(await remove(good[1].photo.id), 200);
  assert.equal(await decide(good[0].photo.id, "restore", "rejected"), 200);
});

test("the image: the place where it was taken is not kept, what is not a photo is refused, and the same one is not repeated", async () => {
  as(ANA); const parts = await image(true), up = await upload({ parts }); assert.equal(up.status, 200);
  for (const bytes of files.values()) { const m = await sharp(Buffer.from(bytes)).metadata(); assert.equal(m.exif, undefined); assert.ok(!Buffer.from(bytes).includes("secreto")); }
  assert.equal((await upload({ parts })).reason, "duplicate"); assert.equal(files.size, 3);
  const text = new Blob(["<svg/>"], { type: "image/jpeg" }), bad = await upload({ parts: { file: text, v800: text, v320: text } }); assert.equal(bad.status, 400); assert.match(bad.reason, /^photo_/);
  // The same upload sent again after a cut answers the same, and a store that fails halfway leaves nothing.
  const uploadId = uid(555), again = await image(); assert.equal((await upload({ parts: again, uploadId })).photo.id, (await upload({ parts: again, uploadId })).photo.id); assert.equal(files.size, 6);
  broken = 2; assert.equal((await upload()).status, 503); assert.equal(files.size, 6); assert.equal(await count(), 2);
});

test("twenty a day for each person", async () => {
  await pg.exec(`insert into review_photos(id,review_id,uploader_id,status,sha256,width,height,path_1600,path_800,path_320) select i,'${BY_ANA}','${ANA}','removed',repeat('c',64),800,600,'resenas/'||i||'/1600.jpg','resenas/'||i||'/800.jpg','resenas/'||i||'/320.jpg' from(select gen_random_uuid() i from generate_series(1,20)) x`);
  as(ANA); assert.equal((await upload()).reason, "cap"); assert.equal(files.size, 0); as(PABLO); assert.equal((await upload()).status, 200);
});

test("a review that is hidden, held, or of a suspended professional takes its photos with it, also by their address; one that is deleted, for good", async () => {
  as(ANA); const id = (await upload()).photo.id; await decide(id, "approve", "pending", undefined); as(null); assert.equal((await see(id)).status, 200);
  for (const [hide, back] of [["update reviews set moderation_status='hidden'", "update reviews set moderation_status='published'"], [`insert into moderation_holds values('${BY_ANA}')`, "delete from moderation_holds"], ["update professionals set is_banned=true", "update professionals set is_banned=false"]]) {
    await pg.exec(hide); assert.equal((await see(id)).status, 404, hide); as(ANA); assert.equal((await see(id)).status, 404); as(null); assert.deepEqual(await app.fotosDeResenas(SHOP), {}); await pg.exec(back); assert.equal((await see(id)).status, 200);
  }
  // Withdrawn by the team, the photo alone, and back.
  assert.equal(await decide(id, "hide", "approved"), 200); assert.equal((await see(id)).status, 404); assert.equal(await decide(id, "hide", "approved"), 409); assert.equal(await decide(id, "restore", "hidden"), 200); assert.equal((await see(id)).status, 200);
  await pg.query("delete from reviews where id=$1", [BY_ANA]); assert.equal((await see(id)).status, 404);
});

test("only the team decides, with a reason, never about its own photo, and it is written down", async () => {
  as(ANA); const id = (await upload()).photo.id; const patch = (body) => app.PATCH(new Request("https://site.test/api/admin/reviews/fotos", { method: "PATCH", headers, body: JSON.stringify(body) }));
  assert.equal((await patch({ id, decision: "approve", expected: "pending" })).status, 403);
  assert.equal(await decide(id, "reject", "pending", "no"), 400);
  await pg.query("select set_config('app.who',$1,false)", [ANA]); await assert.rejects(pg.query("select review_photo_moderate($1,'approve','pending')", [id]), { code: "42501" });
  await pg.query("select set_config('app.who',$1,false)", [JEFA]); await pg.exec(`update review_photos set uploader_id='${JEFA}'`); assert.equal(await decide(id, "approve", "pending", undefined), 403); await pg.exec(`update review_photos set uploader_id='${ANA}'`);
  assert.equal(await decide(id, "approve", "pending", undefined), 200);
  assert.deepEqual(await rows("select target_type t,target_id i,action a,after_data d from moderation_actions"), [{ t: "review", i: BY_ANA, a: "photo_approve", d: { photo: id, status: "approved" } }]);
});

test("an account that is deleted: its photos and those left on its profile are listed, and nobody but the server asks", async () => {
  as(ANA); const a = (await upload()).photo.id; as(PABLO); const b = (await upload()).photo.id;
  await pg.exec(`insert into account_deletion_requests values('${uid(61)}','${ANA}','processing'),('${uid(62)}','${LUIS}','processing'),('${uid(63)}','${EVA}','processing')`);
  const of = async (r) => [...new Set((await rows("select path,store from account_deletion_review_photos($1)", [r])).map((x) => x.path.split("/")[1]))].sort();
  assert.deepEqual(await of(uid(61)), [a]); assert.deepEqual(await of(uid(62)), [a, b].sort()); assert.deepEqual(await of(uid(63)), []);
  const open = await rows("select p.proname f,r.rolname r from pg_proc p cross join pg_roles r where r.rolname in('anon','authenticated') and p.proname like '%review_photo%' and has_function_privilege(r.oid,p.oid,'execute')");
  assert.deepEqual(open, [{ f: "review_photo_moderate", r: "authenticated" }]);
  assert.deepEqual(await rows("select r.rolname from pg_roles r where r.rolname in('anon','authenticated') and has_table_privilege(r.oid,'review_photos','select,insert,update,delete')"), []);
});

test("before the migration nothing is offered, and going back leaves the reviews as they were", async () => {
  await pg.exec(UNDO);
  try { assert.equal(await app.fotosDeResenas(SHOP), null); assert.equal(await app.fotosPropias(ANA, SHOP), null); as(ANA); assert.equal((await see(uid(5))).status, 404); assert.equal((await upload()).status, 503); assert.equal(files.size, 0); assert.equal((await rows("select count(*)::int n from reviews"))[0].n, 3); }
  finally { await pg.exec(SQL); }
});
