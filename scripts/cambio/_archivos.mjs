// The files in the rehearsal (ensayo.mjs): the storage of this run is the same program that Supabase uses, with a copy of the files of the local stack, and R2 is the local one of
// Miniflare. The copier and the comparator are the ones of that night (scripts/storage/copy-files-to-r2.mjs) and the routes are the real ones. It prints quantities, never a name.
import assert from "node:assert/strict";
import { createHash, randomUUID } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import sharp from "sharp";
import { supabaseSource, syncBucket } from "../storage/copy-files-to-r2.mjs";
import { tryPro } from "./_archivos_pro.mjs";

const sha = (b) => createHash("sha256").update(b).digest("hex");
/** The photos of places have their own way to R2, and the demonstration is not of the site. */
const NOT = ["dir-place-photos", "pro-demo-seed", "local-uploads"], CHAT = "direct-message-attachments", SUPPORT = "support-attachments", CV = "professional-cvs", CLAIMS = "dir-claim-documents", LOGOS = "dir-logos", PHOTOS = "dir-listing-photos";
const PDF = (text) => Buffer.from(`%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 9 9]>>endobj\n% ${text}\ntrailer<</Root 1 0 R>>\n%%EOF\n`);
/** A photo different from the ones before, for the routes that make it again. */
const JPG = (n) => sharp({ create: { width: 48, height: 36, channels: 3, background: { r: 40 * n, g: 90, b: 160 } } }).jpeg().toBuffer();
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

/** The binding of R2, with a switch to make it fail. */
export function breakable(r2) {
  const state = { down: false, gets: 0 }, go = (k) => async (...a) => { if (state.down) throw new Error("R2 does not answer"); if (k === "get") state.gets++; return r2[k](...a); };
  return { state, r2: { put: go("put"), get: go("get"), head: go("head"), delete: go("delete") } };
}
/** The side of R2 for the copier, through the local binding instead of its S3 address. Same keys as r2FileKey. */
const target = (r2, bucket) => {
  const prefix = `127.0.0.1/${bucket}/`;
  return {
    async list() { const files = new Map(); for (let cursor; ;) { const p = await r2.list({ prefix, cursor }); for (const o of p.objects) files.set(o.key.slice(prefix.length), { size: o.size, md5: o.etag }); if (!p.truncated) return files; cursor = p.cursor; } },
    async read(name) { const o = await r2.get(prefix + name); return o && { bytes: Buffer.from(await o.arrayBuffer()) }; },
    write: (name, bytes, type) => r2.put(prefix + name, bytes, { httpMetadata: { contentType: type, cacheControl: "private, no-store" } }), remove: (name) => r2.delete(prefix + name),
  };
};

export function openFiles({ site, rows, sql, r2, local, voices }) {
  const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } });
  let buckets = []; const set = (write, read) => { process.env.FILES_R2_WRITE = write ? "todos" : ""; process.env.FILES_R2_READ = read ? "todos" : ""; };
  const all = async (o = {}) => { const sum = {}; for (const b of buckets) { const r = await syncBucket(supabaseSource(db, b), target(r2, b), o); for (const [k, v] of Object.entries(r)) if (typeof v === "number") sum[k] = (sum[k] ?? 0) + v; } return sum; };
  const equal = async (what) => { const r = await all({ full: true }); assert.deepEqual([r.missing, r.different, r.extra, r.errors], [0, 0, 0, 0], `${what}: missing, different, extra, errors`); assert.equal(r.same, r.files); return r; };
  const supabaseHas = async (b, path) => { const { data } = await db.storage.from(b).download(path); return data && Buffer.from(await data.arrayBuffer()); }, r2Has = async (b, path) => (await target(r2, b).read(path))?.bytes ?? null;

  const onePhoto = () => rows("select m.id,m.path_800 path from public.dir_listing_media m join public.dir_listings l on l.id=m.listing_id where m.status='active' and l.status='published' and l.moderation_status in('clear','approved') and coalesce(l.expires_at>now(),true) order by m.id limit 1")[0];
  async function prepare() {
    // One that the restored database lists and whose file was not in the local store is not a file: it is taken out before counting.
    const listed = new Set(rows("select id from storage.buckets").map((r) => r.id)); if (!listed.has(LOGOS)) { const { error } = await db.storage.createBucket(LOGOS, { public: true }); assert.equal(error, null); }
    buckets = rows("select id from storage.buckets order by id").map((r) => r.id).filter((b) => !NOT.includes(b)); let gone = 0;
    for (const b of buckets) { const s = supabaseSource(db, b); for (const name of (await s.list()).keys()) if (!(await s.read(name).catch(() => null))) { sql(`set storage.allow_delete_query='true';delete from storage.objects where bucket_id='${b}' and name='${name.replaceAll("'", "''")}'`); gone++; } }
    // The local stack has no logos, cases nor CVs: made up, enough for more than one page of the listing.
    const made = [...Array(1_050).keys()].map((i) => Buffer.concat([PNG, Buffer.from(`logo ${i}`)])); while (made.length) await Promise.all(made.splice(0, 25).map(async (x) => { const { error } = await db.storage.from(LOGOS).upload(`collected/${sha(x)}.png`, x, { contentType: "image/png" }); assert.equal(error, null); }));
    for (const b of [SUPPORT, CV]) for (let i = 0; i < 12; i++) { const { error } = await db.storage.from(b).upload(`${randomUUID()}/${randomUUID()}/${i}.pdf`, PDF(`${b} ${i}`), { contentType: "application/pdf" }); assert.equal(error, null); }
    // The listings of the local stack name photos that are not there.
    const photo = onePhoto(); if (photo) { const { error } = await db.storage.from(PHOTOS).upload(photo.path, PNG, { contentType: "image/webp", upsert: true }); assert.equal(error, null); }
    return gone;
  }
  async function copy() {
    const gone = await prepare(); set(true, false); const first = await all({ apply: true, limit: 40 }), next = await all({ apply: true, deleteExtra: true }); assert.equal(first.errors + next.errors, 0);
    const r = await equal("after the copy"); assert.equal(first.copied + next.copied, r.files); return `${buckets.length} depósitos, ${r.files} archivos, ${(r.bytes / 2 ** 20).toFixed(1)} MB; cortada y seguida; mismas huellas SHA-256${gone ? `; ${gone} filas locales sin archivo, fuera` : ""}`;
  }
  /** What was put wrong on purpose is found, and the same command corrects it. */
  async function wrong() {
    const t = target(r2, LOGOS), [a, b] = [...(await t.list()).keys()]; await t.write(a, Buffer.from((await t.read(a)).bytes).reverse(), "image/png"); await t.remove(b); await t.write("collected/de-mas.png", PNG, "image/png");
    const r = await all(); assert.deepEqual([r.missing, r.different, r.extra], [1, 1, 1]); await all({ apply: true, deleteExtra: true }); await equal("after correcting"); return "1 cambiado, 1 perdido y 1 de más";
  }

  const person = (where) => rows(`select p.id,p.role,p.is_disabled closed,u.email,u.created_at since from public.profiles p join auth.users u on u.id=p.id where p.role<>'admin' and ${where} order by p.id limit 1`)[0], open = "p.is_disabled is not true";
  const form = (file, name, more) => { const f = new FormData(); f.set("file", new File([file], name, { type: name.endsWith("pdf") ? "application/pdf" : "image/png" })); for (const [k, v] of Object.entries(more)) f.set(k, v); return f; };
  /** Everything a person does with files, by its route. `own`: the addresses are the ones of the site, and what is opened comes from R2. */
  async function tryAll({ own }) {
    let away = false; const says = { subidos: 0, vistos: 0, negados: 0, borrados: 0 }, was = async (who, method, path, status, body, what) => { const r = await site.call(who, method, path, body); assert.ok([status].flat().includes(r.status), `${what}: ${r.status} ${JSON.stringify(r.body).slice(0, 120)}`); if (r.status >= 400) says.negados++; return r; };
    const see = async (who, path, bytes, what) => { const before = site.state.files, r = await was(who, "GET", path, 200, undefined, what); assert.equal(sha(r.bytes), sha(bytes), `${what}: other bytes`); if (own && !local.state.down && !away) assert.equal(site.state.files, before, `${what}: Supabase was asked for the file`); says.vistos++; };
    const kept = async (b, path, what) => { const [x, y] = [await supabaseHas(b, path), await r2Has(b, path)]; assert.ok(x && y, `${what}: not in both`); assert.equal(sha(x), sha(y), what); says.subidos++; return x; }, neither = async (b, path, what) => { assert.deepEqual([await supabaseHas(b, path), await r2Has(b, path)], [null, null], `${what}: still kept`); says.borrados++; };
    const chat = rows(`select c.id,c.client_id a,c.professional_profile_id b from public.direct_conversations c join public.profiles p on p.id=c.client_id join public.profiles q on q.id=c.professional_profile_id where c.status='open' and c.client_deleted_at is null and c.professional_deleted_at is null and ${open} and q.is_disabled is not true and p.role<>'admin' and q.role<>'admin' order by (p.role='client') desc,c.id limit 1`)[0]; assert.ok(chat, "no conversation to try with");
    const [a, b] = [person(`p.id='${chat.a}'`), person(`p.id='${chat.b}'`)], third = person(`${open} and p.id not in('${a.id}','${b.id}')`), closed = person("p.is_disabled"), route = (p) => `/api/archivos/chat?ruta=${encodeURIComponent(p)}`;
    for (const [who, other, file, name] of [[a, b, PDF(randomUUID()), "recibo.pdf"], [b, a, PNG, "foto.png"]]) {
      const by = who === a ? "quien contrata" : "el profesional"; for (const [x, status] of [[third, 404], [closed, 401], [null, 401]]) await was(x, "POST", "/api/direct-chat/attachments", status, form(file, name, { conversationId: chat.id }), "subir a un chat ajeno");
      const { attachment } = (await was(who, "POST", "/api/direct-chat/attachments", 200, form(file, name, { conversationId: chat.id }), `${by}, subir al chat`)).body, bytes = await kept(CHAT, attachment.path, `${by}, chat`);
      if (own) assert.equal(attachment.url, route(attachment.path)); else { assert.match(attachment.url, /\/storage\/v1\/object\/sign\//); assert.equal(sha(Buffer.from(await (await fetch(attachment.url)).arrayBuffer())), sha(bytes), "signed address"); }
      await see(who, route(attachment.path), bytes, `${by}, antes de enviar`); await was(other, "GET", route(attachment.path), 404, undefined, "ver lo que no se ha enviado");
      const sent = (await was(who, "POST", "/api/direct-chat", 200, { conversationId: chat.id, message: "Archivo del ensayo", attachmentUrls: [attachment], sendKey: randomUUID() }, `${by}, enviar`)).body, id = sent.message?.id ?? rows(`select id from public.direct_messages where conversation_id='${chat.id}' and attachment_urls @> '${JSON.stringify([{ path: attachment.path }])}'`)[0].id;
      for (const x of [who, other]) await see(x, route(attachment.path), bytes, "los dos del chat"); for (const [x, status] of [[third, 404], [closed, 401], [null, 401]]) await was(x, "GET", route(attachment.path), status, undefined, "ver el archivo de otro");
      sql(`update public.profiles set is_disabled=true where id='${other.id}'`); await was(other, "GET", route(attachment.path), 401, undefined, "una de las dos, con la cuenta cerrada"); sql(`update public.profiles set is_disabled=false where id='${other.id}'`);
      if (own) { // Without its copy, and with R2 down, it comes from Supabase.
        const key = `127.0.0.1/${CHAT}/${attachment.path}`; await r2.delete(key); let before = site.state.files; const r = await site.call(who, "GET", route(attachment.path)); assert.equal(sha(r.bytes), sha(bytes), "without its copy"); assert.ok(site.state.files > before);
        const { error } = console; console.error = () => {}; local.state.down = true; before = site.state.files; await see(other, route(attachment.path), bytes, "con R2 caído"); assert.ok(site.state.files > before); local.state.down = false; console.error = error; await target(r2, CHAT).write(attachment.path, bytes, attachment.type);
      }
      for (const [x, status] of [[other, 403], [third, [403, 404]], [null, 401]]) await was(x, "DELETE", "/api/direct-chat/mensaje", status, { messageId: id, scope: "everyone" }, "borrar el de otro"); assert.ok(await r2Has(CHAT, attachment.path));
      await was(who, "DELETE", "/api/direct-chat/mensaje", 200, { messageId: id, scope: "everyone" }, `${by}, borrar`); await neither(CHAT, attachment.path, `${by}, chat`); for (const x of [who, other]) await was(x, "GET", route(attachment.path), 404, undefined, "lo borrado");
    }
    // A voice note was always in R2 alone, in its own bucket: the switches of the files change nothing for it.
    for (const [who, other] of [[a, b], [b, a]]) {
      const audio = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.from(randomUUID())]), note = () => { const f = new FormData(); f.set("file", new File([audio], "nota.webm", { type: "audio/webm" })); f.set("conversationId", chat.id); f.set("durationMs", "2000"); return f; }, stored = async () => (await voices.list()).objects.length, before = await stored();
      for (const [x, status] of [[third, 404], [closed, 401], [null, 401]]) await was(x, "POST", "/api/direct-chat/voz", status, note(), "una nota de voz en un chat ajeno"); assert.equal(await stored(), before, "a refused note was kept");
      const { voice } = (await was(who, "POST", "/api/direct-chat/voz", 200, note(), "subir una nota de voz")).body; says.subidos++; await was(who, "POST", "/api/direct-chat", 200, { conversationId: chat.id, voice, sendKey: randomUUID() }, "enviar la nota de voz");
      const { id } = rows(`select id from public.direct_messages where voice_key='${voice.key}'`)[0], at = `/api/direct-chat/voz/${id}`; for (const x of [who, other]) assert.equal(sha((await was(x, "GET", at, 200, undefined, "oír la nota de voz")).bytes), sha(audio)); says.vistos += 2;
      for (const [x, status] of [[third, 404], [closed, 401], [null, 401]]) await was(x, "GET", at, status, undefined, "oír la nota de voz de otros"); await was(third, "DELETE", "/api/direct-chat/mensaje", [403, 404], { messageId: id, scope: "everyone" }, "borrar la nota de voz de otro"); assert.equal(await stored(), before + 1);
      await was(who, "DELETE", "/api/direct-chat/mensaje", 200, { messageId: id, scope: "everyone" }, "borrar la nota de voz"); assert.equal(await stored(), before, "the audio is still kept"); says.borrados++; for (const x of [who, other]) await was(x, "GET", at, 404, undefined, "una nota de voz borrada");
    }
    const client = person(`${open} and p.role='client'`), pro = person(`${open} and p.role='professional' and exists(select 1 from public.professionals r where r.profile_id=p.id and r.is_banned is not true and r.oculto_del_buscador is not true)`), out = async (b, path) => { await db.storage.from(b).remove([path]); await target(r2, b).remove(path); };
    for (const who of [client, pro]) {
      const other = who === client ? pro : client, ticket = randomUUID(), at = (p) => `/api/archivos/soporte?ruta=${encodeURIComponent(p)}`; sql(`insert into public.support_tickets(id,type,status,user_id,topic) values('${ticket}','support','open','${who.id}','other')`);
      for (const [x, status] of [[other, 404], [null, 401]]) await was(x, "POST", "/api/support/adjuntos", status, form(PNG, "caso.png", { ticketId: ticket }), "subir a un caso ajeno");
      const { attachment } = (await was(who, "POST", "/api/support/adjuntos", 200, form(PNG, "caso.png", { ticketId: ticket }), "subir a su caso")).body, bytes = await kept(SUPPORT, attachment.path, "soporte"); await see(who, at(attachment.path), bytes, "su caso"); for (const [x, status] of [[other, 404], [closed, 404], [null, 401]]) await was(x, "GET", at(attachment.path), status, undefined, "un caso ajeno");
      await out(SUPPORT, attachment.path); sql(`delete from public.support_tickets where id='${ticket}'`);
    }
    const place = rows("select p.slug from public.dir_places p where p.status='published' and p.claim_status='unclaimed' and not exists(select 1 from public.dir_place_managers m where m.place_id=p.id) order by p.slug limit 1")[0].slug;
    for (const who of [client, pro]) { // The document of a claim: whoever sends it uploads it, and only the team opens it.
      const claim = randomUUID(), papers = (x, status) => was(x, "POST", `/api/lugar/${place}/reclamo/documentos`, status, form(PDF(randomUUID()), "patente.pdf", { claimId: claim, kind: "other" }), "subir un documento de reclamo"); await papers(null, 401); const { path } = (await papers(who, 200)).body; await kept(CLAIMS, path, "documento de reclamo"); await papers(who === client ? pro : client, 403);
      for (const x of [client, pro, closed, null]) await was(x, "GET", `/api/admin/directorio/documento?path=${encodeURIComponent(path)}`, 403, undefined, "abrir un documento de reclamo"); await out(CLAIMS, path);
    }
    const { id } = rows(`select id from public.professionals where profile_id='${pro.id}'`)[0], cv = `/api/professional-cv?professionalId=${id}`, had = rows(`select version from public.professional_cv_files where professional_id='${id}'`)[0]?.version, one = PDF(randomUUID()), two = PDF(randomUUID()), path = () => rows(`select path from public.professional_cv_files where professional_id='${id}'`)[0]?.path;
    assert.equal(had, undefined, "this professional already has a CV"); for (const [x, status] of [[client, 403], [null, 401]]) await was(x, "POST", cv, status, form(one, "cv.pdf", { share: "true" }), "poner un CV en otra cuenta");
    let v = (await was(pro, "POST", cv, 200, form(one, "cv.pdf", { share: "true" }), "subir el CV")).body.file.version; const old = path(); await kept(CV, old, "CV"); for (const x of [pro, client, null]) await see(x, cv, one, "un CV que se muestra");
    v = (await was(pro, "POST", cv, 200, form(two, "cv.pdf", { share: "true", version: v }), "cambiar el CV")).body.file.version; await neither(CV, old, "el CV anterior"); await kept(CV, path(), "CV nuevo"); await see(client, cv, two, "el CV nuevo");
    v = (await was(pro, "PATCH", cv, 200, { version: v, visible: false }, "ocultar el CV")).body.file.version; for (const x of [client, null]) await was(x, "GET", cv, 404, undefined, "un CV oculto"); await see(pro, cv, two, "su CV oculto");
    for (const [x, status] of [[client, 403], [null, 401]]) await was(x, "DELETE", cv, status, { version: v }, "borrar el CV de otro"); const last = path(); await was(pro, "DELETE", cv, 200, { version: v }, "borrar el CV"); await neither(CV, last, "CV borrado"); await was(pro, "GET", cv, 404, undefined, "el CV borrado");
    const [logo] = (await target(r2, LOGOS).list()).keys(); await see(null, `/logos-negocio/${logo}`, await r2Has(LOGOS, logo), "un logo"); const photo = onePhoto(); assert.ok(photo, "no public photo of a listing to try with");
    for (const x of [client, null]) await see(x, `/api/anuncios/foto/${photo.id}`, await r2Has(PHOTOS, photo.path), "la foto de un anuncio"); sql(`set session_replication_role=replica;update public.dir_listings set status='draft' where id=(select listing_id from public.dir_listing_media where id='${photo.id}')`); const listings = process.env.LISTINGS_D1_READ; process.env.LISTINGS_D1_READ = "0"; for (const x of [third, null]) await was(x, "GET", `/api/anuncios/foto/${photo.id}`, 404, undefined, "la foto de un borrador"); sql(`set session_replication_role=replica;update public.dir_listings set status='published' where id=(select listing_id from public.dir_listing_media where id='${photo.id}')`); process.env.LISTINGS_D1_READ = listings;
    // Without its copy, and with R2 down, it comes from Supabase.
    const failing = async (b, path, bytes, look) => {
      if (!own) return; const asked = async () => { const before = site.state.files; await look(); assert.ok(site.state.files > before, "Supabase was not asked"); }, { error } = console; console.error = () => {};
      try { away = true; await r2.delete(`127.0.0.1/${b}/${path}`); await asked(); await target(r2, b).write(path, bytes, path.endsWith("jpg") ? "image/jpeg" : "application/pdf"); local.state.down = true; await asked(); } finally { away = local.state.down = false; console.error = error; }
    }, count = async (b) => [Number(sql(`select count(*) from storage.objects where bucket_id='${b}'`)), (await target(r2, b).list()).size];
    await tryPro({ site, rows, sql, PDF, JPG, was, see, kept, neither, failing, count });
    await site.settle(); await equal("after using them"); return Object.entries(says).map(([k, n]) => `${n} ${k}`).join(", ");
  }
  const on = async () => { set(true, true); return `${buckets.length} depósitos`; };
  /** Back to Supabase, and then everything off. */
  async function back() {
    set(true, false); const says = await tryAll({ own: false }); set(false, false); const path = `${randomUUID()}/${randomUUID()}/apagado.pdf`; const { error } = await db.storage.from(SUPPORT).upload(path, PDF("apagado"), { contentType: "application/pdf" }); assert.equal(error, null);
    const r = await all(); assert.equal(r.missing, 1, "what is uploaded with everything off is not copied"); await db.storage.from(SUPPORT).remove([path]); await equal("after returning"); return `sale de Supabase: ${says}`;
  }
  return { copy, wrong, on, use: () => tryAll({ own: true }), back, breakOne: async () => { const t = target(r2, LOGOS), [a] = (await t.list()).keys(); await t.write(a, PNG, "image/png"); }, check: () => equal("the comparison"), last: async () => { await all({ apply: true, deleteExtra: true }); const r = await equal("the last copy"); return `${r.files} archivos, 0 diferencias`; } };
}
