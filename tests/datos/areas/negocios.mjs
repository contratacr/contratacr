// The photos of the businesses and the documents of the claims, as src/app/api/lugar/[slug]/fotos, src/app/api/fotos-lugar/[id], the panel of the team and the two reclamo/documentos routes ask for them.
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const P = (n) => uid(8000 + n), M = (n) => uid(8100 + n), A = (n) => uid(8500 + n), F = (n) => uid(8700 + n), R = uid(8300), JEFE = uid(4), OTRO = uid(5), VE = "a".repeat(64);
const T = "2026-01-02T03:04:05.123456+00:00";
/** A claim already made, and ones that are not yet. */
const YA = uid(8900), C = (n) => uid(8900 + n);
/** Each row its own moment: the queue of Postgres does not say which of two goes first. */
const cuando = (n) => new Date(Date.parse(T) + n * 1000).toISOString();
/** ANA manages the first three, the second one not claimed; JEFE did manage the first. LUIS reviewed it. */
export const AJENAS = {
  dir_verticals: [{ id: "banking", active: true, requires_license: false, name_es: "Es banking", name_en: "En banking" }],
  dir_places: [["foto-uno", "published", "claimed", "restaurant", "directory"], ["foto-dos", "published", "unclaimed", "restaurant", "directory"], ["foto-oculto", "hidden", "claimed", "restaurant", "directory"], ["foto-farmacia", "published", "unclaimed", "pharmacy", "directory"], ["foto-lleno", "closed_permanently", "unclaimed", "restaurant", "directory"]]
    .map(([slug, status, claim_status, vertical_id, verification_level], i) => ({ id: P(i + 1), slug, status, claim_status, vertical_id, verification_level, name: `Foto ${i + 1}`, attributes: {} })),
  dir_place_managers: [[1, 1, ANA, "active"], [2, 3, ANA, "active"], [3, 1, JEFE, "revoked"], [4, 2, ANA, "active"]].map(([n, p, user_id, status]) => ({ id: uid(8200 + n), place_id: P(p), user_id, role: "owner", status, granted_by: ANA })),
  dir_place_claims: [{ id: YA, place_id: P(2), claimant_id: ANA, method: "document_review", status: "approved", expires_at: T }],
  dir_data_sources: ["owner", "community", "openverse", "osm"].map((id) => ({ id, name: id, license: "x", attribution: "x", public_attribution: false })),
  dir_reviews: [{ id: R, place_id: P(2), author_id: LUIS, author_name_snapshot: "Luis", rating: 5, comment: "Muy bueno, con foto.", moderation_status: "published", revision: 1, created_at: "2020-01-01T00:00:00+00:00", updated_at: "2020-01-01T00:00:00+00:00" }],
};
export const FUERA = ["dir_data_sources", "dir_place_claims"];
export const FUNCIONES = { dir_business_allows: (a) => !!({ admin: ["read", "listing.publish"], manager: ["read", "listing.publish"], member: ["read"] })[a.p_role]?.includes(a.p_capability) };

const t = (name, f, who = "sitio") => [`negocios: ${name}`, who, f];
const huella = (n) => n.toString(16).padStart(64, "0");
const pedido = (n, mas = {}) => ({ actionId: A(n), mediaId: M(n), slug: "foto-uno", sha256: huella(n), width: 1600, height: 1200, path1600: `dir-places/${M(n)}/1600.webp`, path800: `dir-places/${M(n)}/800.jpg`, path320: `dir-places/${M(n)}/320.webp`, url: `https://contratacr.com/api/fotos-lugar/${M(n)}`, ...mas });
const sube = (d, n, mas = {}, who = ANA, member = null) => d.rpc("dir_place_photo_add", { p_actor: who, p_member: member, p_input: pedido(n, mas) });
const quita = (d, n, id, who = ANA, member = null, mas = {}) => d.rpc("dir_place_photo_remove", { p_actor: who, p_member: member, p_input: { actionId: A(1000 + n), mediaId: M(id), ...mas } });
const denuncia = (d, n, id, mas = {}, who = null) => d.rpc("dir_place_photo_flag_create", { p_actor: who, p_input: { flagId: F(n), mediaId: M(id), reason: "spam", ...(who ? {} : { visitorHash: VE }), ...mas } });
const modera = (d, n, id, decision, expectedStatus, mas = {}, who = JEFE) => d.rpc("dir_admin_photo_moderate", { p_actor: who, p_input: { actionId: A(2000 + n), mediaId: M(id), decision, expectedStatus, reason: "No es del lugar", ...mas } });
/** As the scripts and the route write them. */
const fila = (n, mas = {}) => ({ id: M(n), place_id: P(1), kind: "photo", url: `https://contratacr.com/api/fotos-lugar/${M(n)}`, source_id: "community", status: "active", origin: "user", uploader_id: OTRO, sha256: huella(n), width: 400, height: 400, path_1600: `dir-places/${M(n)}/1600.webp`, path_800: `dir-places/${M(n)}/800.webp`, path_320: `dir-places/${M(n)}/320.webp`, created_at: cuando(n), updated_at: T, ...mas });
const mete = (d, rows) => d.from("dir_place_media").insert(rows).select("id,status,sort,revision,origin");
const foto = (d, id, cols = "*") => d.from("dir_place_media").select(cols).eq("id", M(id));
const publicas = (d, slug = "foto-uno") => d.rpc("dir_place_photos_public", { p_slug: slug });
const objeto = (d, id, staff) => d.rpc("dir_place_photo_object", { p_id: M(id), ...(staff === undefined ? {} : { p_staff: staff }) });
const cola = (d, p_filter, p_limit) => d.rpc("dir_admin_photo_queue", { p_filter, ...(p_limit === undefined ? {} : { p_limit }) });
const openverse = { origin: "openverse", uploader_id: null, status: "pending", source_id: "openverse", attribution: { source: "openverse", license: "cc-by", sourceUrl: "https://x.test/1", provider: "flickr", note: "Del parque." } };

const papel = (claim, n, mas = {}) => ({ claimId: claim, path: `dir-claims/${claim}/utility_bill-${n}.pdf`, kind: "utility_bill", mime: "application/pdf", size: 1000, sha256: huella(n), ...mas });
const registra = (d, claim, n, who = ANA, mas = {}) => d.rpc("dir_claim_upload_record", { p_actor: who, p_input: papel(claim, n, mas) });
const fichero = (claim, n, mas = {}) => { const p = papel(claim, n); return { path: p.path, claim_id: claim, uploader_id: OTRO, kind: p.kind, mime: p.mime, size: p.size, sha256: p.sha256, created_at: T, ...mas }; };
const guarda = (d, rows) => d.from("dir_claim_uploads").insert(rows).select("kind,size");
const DOCUMENTOS = [
  ...["anon", "ana", "luis", "eva"].flatMap((who) => [t("registrar un documento no", (d) => registra(d, C(1), 1), who), t("ver documentos no", (d) => d.from("dir_claim_uploads").select("path"), who), t("meter un documento no", (d) => guarda(d, fichero(C(9), 1)), who), t("cambiar un documento no", (d) => d.from("dir_claim_uploads").update({ kind: "other" }).eq("claim_id", C(1)), who), t("borrar un documento no", (d) => d.from("dir_claim_uploads").delete().eq("claim_id", C(1)), who)]),
  t("documento sin persona", (d) => registra(d, C(1), 1, null)), t("documento que no es pedido", (d) => d.rpc("dir_claim_upload_record", { p_actor: ANA, p_input: [1] })),
  ...[{ claimId: "x" }, { path: "otra/x.pdf" }, { path: `dir-claims/${C(2)}/x.pdf` }, { path: null }, { size: "1000" }, { size: null }, { size: 0 }, { size: 4_194_305 }, { size: 1.5 }, { size: 3_000_000_000 }, { size: undefined }, { kind: "foto" }, { kind: undefined }, { mime: "text/html" }, { mime: undefined }, { sha256: "xyz" }, { sha256: undefined }, { otra: 1 }].map((m, i) => t(`documento mal pedido ${i}`, (d) => registra(d, C(1), 1, ANA, m))),
  t("el primer documento", (d) => registra(d, C(1), 1)), t("el mismo otra vez", (d) => registra(d, C(1), 1)), t("sin decir la huella", (d) => registra(d, C(1), 1, ANA, { sha256: undefined, kind: undefined })),
  t("ese documento con otra huella", (d) => registra(d, C(1), 1, ANA, { sha256: huella(7) })), t("ese documento de otra clase", (d) => registra(d, C(1), 1, ANA, { kind: "other" })), t("el documento de otro", (d) => registra(d, C(1), 1, LUIS)), t("agregar al reclamo de otro", (d) => registra(d, C(1), 2, LUIS)), t("a un reclamo ya hecho", (d) => registra(d, YA, 1)),
  t("cuatro más", async (d) => { const out = []; for (const n of [2, 3, 4, 5]) out.push((await registra(d, C(1), n)).status); return { data: out }; }), t("el sexto no", (d) => registra(d, C(1), 6)),
  t("quince más hoy", async (d) => { const out = []; for (let n = 0; n < 15; n++) out.push((await registra(d, C(10 + (n % 4)), 20 + n)).status); return { data: out }; }), t("el veintiuno del día no", (d) => registra(d, C(20), 50)), t("el de otra persona sí", (d) => registra(d, C(21), 51, LUIS)),
  ...Object.entries({ "ruta": { path: "dir-claims/x" }, "de otro reclamo": { claim_id: C(31) }, "clase": { kind: "x" }, "tipo": { mime: "x" }, "tamaño": { size: 0 }, "huella": { sha256: "1" }, "sin quién": { uploader_id: null } }).map(([x, m]) => t(`documento mal puesto: ${x}`, (d) => guarda(d, fichero(C(30), 60, m)))),
  t("uno puesto a mano", (d) => guarda(d, fichero(C(30), 61))), t("repetido", (d) => guarda(d, fichero(C(30), 61))), t("el sitio no lo cambia", (d) => d.from("dir_claim_uploads").update({ kind: "other" }).eq("claim_id", C(30))), t("el sitio no lo borra", (d) => d.from("dir_claim_uploads").delete().eq("claim_id", C(30))),
  t("sus documentos", (d) => d.from("dir_claim_uploads").select("path,kind,mime,size,sha256,uploader_id").eq("claim_id", C(1)).order("path")),
];

export const LLAMADAS = [
  // Who may call each thing.
  ...["anon", "ana", "luis", "eva"].flatMap((who) => [t("subir no", (d) => sube(d, 90), who), t("quitar no", (d) => quita(d, 90, 1), who), t("denunciar no", (d) => denuncia(d, 90, 1), who), t("moderar no", (d) => modera(d, 90, 1, "approve", "pending"), who), t("cola no", (d) => cola(d, "pending"), who), t("públicas no", (d) => publicas(d), who), t("objeto no", (d) => objeto(d, 1, true), who),
    t("ver las filas no", (d) => d.from("dir_place_media").select("id"), who), t("meter no", (d) => mete(d, fila(91)), who), t("cambiar no", (d) => d.from("dir_place_media").update({ sort: 1 }).eq("id", M(1)), who), t("borrar no", (d) => d.from("dir_place_media").delete().eq("id", M(1)), who), t("ver denuncias no", (d) => d.from("dir_place_media_flags").select("id"), who)]),
  t("el sitio no borra", (d) => d.from("dir_place_media").delete().eq("id", M(1))),
  // Uploading.
  t("sin persona", (d) => sube(d, 1, {}, null)), t("no es un pedido", (d) => d.rpc("dir_place_photo_add", { p_actor: ANA, p_member: null, p_input: [1] })),
  ...[{ actionId: "x" }, { mediaId: null }, { width: "800" }, { height: "800" }, { sha256: "xyz" }, { review: "sí" }, { caption: "x".repeat(201) }, { caption: "vea www.x.co" }, { path1600: "otra/1600.webp" }, { path800: null }, { path320: "x" }, { store: "s3" }, { category: "otra" }, { category: null }, { url: "http://x.test/y" }, { url: "https://contratacr.com/api/fotos-lugar/otra" }, { otra: 1 }].map((m, i) => t(`foto mal pedida ${i}`, (d) => sube(d, 1, m))),
  t("muy angosta", (d) => sube(d, 1, { width: 199 })), t("muy alta", (d) => sube(d, 1, { height: 1601 })), t("ancho con decimales", (d) => sube(d, 1, { width: 300.5 })),
  t("lugar que no hay", (d) => sube(d, 1, { slug: "nada" })), t("slug raro", (d) => sube(d, 1, { slug: "No Es" })), t("lugar escondido", (d) => sube(d, 1, { slug: "foto-oculto" })), t("farmacia sin permiso", (d) => sube(d, 1, { slug: "foto-farmacia" })),
  t("la del dueño", (d) => sube(d, 1, { caption: "  El   salón ", category: "interior" })), t("la misma otra vez", (d) => sube(d, 1, { caption: "  El   salón ", category: "interior" })), t("ese pedido cambiado", (d) => sube(d, 1)),
  t("ese id de foto", (d) => sube(d, 2, { mediaId: M(1), path1600: `dir-places/${M(1)}/1600.webp`, path800: `dir-places/${M(1)}/800.webp`, path320: `dir-places/${M(1)}/320.webp`, url: `https://contratacr.com/api/fotos-lugar/${M(1)}` })), t("la misma imagen", (d) => sube(d, 2, { sha256: huella(1) })),
  t("administra sin reclamo", (d) => sube(d, 21, { slug: "foto-dos" })),
  t("de una visita", (d) => sube(d, 3, { store: "r2" }, LUIS)), t("de quien ya no administra", (d) => sube(d, 4, {}, JEFE)), t("del equipo", (d) => sube(d, 5, {}, ANA, LUIS)), t("el equipo sin permiso", (d) => sube(d, 6, {}, ANA, EVA)), t("el equipo de quien no administra", (d) => sube(d, 6, {}, EVA, LUIS)),
  t("reseña en lo suyo", (d) => sube(d, 7, { review: true })), t("reseña sin reseña", (d) => sube(d, 7, { slug: "foto-dos", review: true }, OTRO)), t("con su reseña", (d) => sube(d, 8, { slug: "foto-dos", review: true }, LUIS)),
  t("cuatro más de la reseña", (d) => mete(d, [1, 2, 3, 4].map((n) => fila(10 + n, { place_id: P(2), uploader_id: LUIS, review_id: R, status: "pending" })))), t("la sexta de la reseña no", (d) => sube(d, 9, { slug: "foto-dos", review: true }, LUIS)),
  t("veinte al día", (d) => mete(d, Array.from({ length: 20 }, (_, i) => fila(30 + i, { uploader_id: EVA, status: "pending", created_at: new Date(Date.now() - 3_600_000 - i * 1000).toISOString() }))).then((r) => ({ ...r, data: r.data?.length }))), t("la veintiuna no", (d) => sube(d, 9, {}, EVA)),
  t("ochenta en el lugar", (d) => mete(d, Array.from({ length: 80 }, (_, i) => fila(100 + i, { place_id: P(5) }))).then((r) => ({ ...r, data: r.data?.length }))), t("el lugar lleno", (d) => sube(d, 9, { slug: "foto-lleno" }, LUIS)),
  // Rows written by hand, and their rules.
  ...Object.entries({ "origen": { origin: "otro" }, "estado": { status: "x" }, "clase": { kind: "video" }, "sin huella buena": { sha256: "1" }, "sin quién": { uploader_id: null }, "dirección": { url: "http://x.test/aaaaaaaaaa" }, "leyenda con enlace": { caption: "https://x.co" }, "del dueño con reseña": { origin: "owner", review_id: R }, "pendiente del dueño": { origin: "owner", status: "pending" }, "abierta sin fuente": { ...openverse, attribution: { source: "openverse" } }, "comunes sin página": { origin: "commons", uploader_id: null, attribution: { source: "wikimedia-commons", license: "x", sourceUrl: "https://x.test" } }, "recogida de donde no": { origin: "collected", uploader_id: null, attribution: { source: "tiktok", sourceUrl: "https://x.test" } }, "categoría": { category: "x" }, "almacén": { photo_store: "x" }, "revisión": { revision: 0 }, "motivo corto": { moderation_reason: "no" }, "crédito que no es objeto": { attribution: [1] }, "lugar que no hay": { place_id: uid(999) } }).map(([x, m]) => t(`mal puesta: ${x}`, (d) => mete(d, fila(60, m)))),
  t("abierta pendiente", (d) => mete(d, fila(61, openverse))), t("de comunes", (d) => mete(d, fila(62, { origin: "commons", uploader_id: null, source_id: "openverse", attribution: { source: "wikimedia-commons", license: "cc0", sourceUrl: "https://commons.wikimedia.org/wiki/x" } }))), t("sembrada", (d) => mete(d, fila(63, { origin: "seed", uploader_id: null, sha256: null, width: null, height: null, path_1600: null, path_800: null, path_320: null, source_id: "osm" }))),
  // The cover and the logo, as the route writes them.
  t("portada: limpia", (d) => d.from("dir_place_media").update({ sort: 0 }).eq("place_id", P(1)).eq("kind", "photo").eq("origin", "owner").lt("sort", 0)), t("portada", (d) => d.from("dir_place_media").update({ sort: -1, updated_at: T }).eq("id", M(1)).eq("place_id", P(1)).select("sort")),
  t("sube el logo", (d) => sube(d, 20)), t("pasa a logo", (d) => d.from("dir_place_media").update({ kind: "logo", sort: 0, updated_at: T }).eq("id", M(20)).eq("place_id", P(1)).eq("origin", "owner").eq("status", "active").select("id,kind")),
  t("los logos anteriores", (d) => d.from("dir_place_media").select("id").eq("place_id", P(1)).eq("kind", "logo").eq("origin", "owner").eq("status", "active").neq("id", M(20)).limit(10)),
  t("las tarjetas", (d) => d.from("dir_place_media").select("place_id,url,sort,category").in("place_id", [P(1), P(2)]).eq("kind", "photo").eq("status", "active").neq("origin", "seed").order("sort", { ascending: true }).order("created_at", { ascending: false }).order("id").limit(6)),
  t("las mías con su lugar", (d) => d.from("dir_place_media").select("id,status,dir_places(name,slug)").eq("uploader_id", LUIS).eq("kind", "photo").neq("status", "removed").order("id")),
  t("cuántas pendientes", (d) => d.from("dir_place_media").select("id", { count: "exact", head: true }).eq("status", "pending").neq("origin", "seed")),
  // What is shown.
  t("públicas", (d) => publicas(d)), t("públicas de la cerrada", (d) => publicas(d, "foto-lleno").then((r) => ({ ...r, data: r.data?.length }))), ...["foto-oculto", "foto-farmacia", "nada", "Mal Slug", null].map((s) => t(`públicas de ${s}`, (d) => publicas(d, s))),
  t("objeto aprobado", (d) => objeto(d, 1)), t("objeto pendiente", (d) => objeto(d, 3)), t("objeto pendiente del equipo", (d) => objeto(d, 3, true)), t("objeto con crédito", (d) => objeto(d, 62, false)), t("objeto sembrado", (d) => objeto(d, 63, true)), t("objeto que no hay", (d) => objeto(d, 999, true)),
  // Reports.
  t("denuncia sin nada", (d) => d.rpc("dir_place_photo_flag_create", { p_actor: null, p_input: [] })),
  ...[{ flagId: "x" }, { mediaId: null }, { reason: "no sé" }, { reason: "other" }, { reason: "other", message: "no" }, { message: "x".repeat(501) }, { visitorHash: "1" }, { visitorHash: null }, { otra: 1 }].map((m, i) => t(`denuncia mal pedida ${i}`, (d) => denuncia(d, 1, 1, m))),
  t("con persona y con huella", (d) => denuncia(d, 1, 1, { visitorHash: VE }, LUIS)), t("denuncia de una pendiente", (d) => denuncia(d, 1, 3)), t("denuncia de una que no hay", (d) => denuncia(d, 1, 999)), t("denuncia en lugar escondido", (d) => mete(d, fila(64, { place_id: P(3) })).then(() => denuncia(d, 1, 64))), t("la propia", (d) => denuncia(d, 1, 1, {}, ANA)),
  t("denuncia", (d) => denuncia(d, 1, 1, { message: "  No es   de aquí " })), t("la misma denuncia", (d) => denuncia(d, 1, 1, { message: "  No es   de aquí " })), t("ese id cambiado", (d) => denuncia(d, 1, 1)), t("otra del mismo aparato", (d) => denuncia(d, 2, 1)),
  t("denuncia de una persona", (d) => denuncia(d, 3, 1, { reason: "other", message: "Otra cosa distinta" }, LUIS)), t("veinte denuncias", async (d) => { const out = []; for (let i = 0; i < 20; i++) out.push((await denuncia(d, 100 + i, 100 + i, {}, JEFE)).status); return { data: out }; }), t("la veintiuna denuncia no", (d) => denuncia(d, 130, 130, {}, JEFE)),
  // What the team does.
  t("cola de denunciadas", (d) => cola(d, "flagged", 3)), t("cola de pendientes", (d) => cola(d, "pending", 4)), t("cola sin filtro", (d) => cola(d, null, 2)), t("cola de todas", (d) => cola(d, "all", 30)),
  t("moderar sin persona", (d) => modera(d, 1, 3, "approve", "pending", {}, null)), ...[{ actionId: "x" }, { decision: "borra" }, { expectedStatus: "active" }, { reason: "no" }, { otra: 1 }].map((m, i) => t(`moderación mal pedida ${i}`, (d) => modera(d, 1, 3, "approve", "pending", m))), t("rechazar sin motivo", (d) => modera(d, 1, 3, "reject", "pending", { reason: "" })),
  t("no modera la de su lugar", (d) => modera(d, 2, 3, "approve", "pending", {}, ANA)), t("no modera la suya", (d) => modera(d, 2, 3, "approve", "pending", {}, LUIS)), t("la que no hay", (d) => modera(d, 2, 999, "approve", "pending")), t("la sembrada no", (d) => modera(d, 2, 63, "remove", "approved")), t("ya cambió", (d) => modera(d, 2, 3, "approve", "approved")), t("esa decisión no va", (d) => modera(d, 2, 3, "remove", "pending")),
  t("aprobar", (d) => modera(d, 3, 3, "approve", "pending", { reason: "" })), t("aprobar otra vez", (d) => modera(d, 3, 3, "approve", "pending", { reason: "" })), t("rechazar", (d) => modera(d, 4, 61, "reject", "pending")),
  t("ocultar la denunciada", (d) => modera(d, 5, 1, "remove", "approved")), t("sus denuncias", (d) => d.from("dir_place_media_flags").select("id,status,message,resolved_by").eq("media_id", M(1)).order("id")), t("ya no se ve", (d) => objeto(d, 1)), t("volverla", (d) => modera(d, 6, 1, "restore", "hidden", { reason: "Sí era" })), t("descartar", (d) => modera(d, 7, 100, "dismiss", "approved", { reason: "" })), t("descartada", (d) => d.from("dir_place_media_flags").select("status,resolved_by").eq("media_id", M(100))),
  t("la bitácora no se cambia", (d) => foto(d, 3, "status,revision,moderated_by,moderation_reason")),
  // Removing.
  t("quitar sin persona", (d) => quita(d, 1, 1, null)), t("quitar mal pedida", (d) => quita(d, 1, 1, ANA, null, { otra: 1 })), t("quitar la ajena de una visita", (d) => quita(d, 1, 3)), t("quitar la de la dueña otro", (d) => quita(d, 2, 1, LUIS)), t("el equipo sin permiso de quitar", (d) => quita(d, 2, 1, ANA, EVA)), t("quitar la sembrada", (d) => quita(d, 2, 63)), t("quitar la rechazada", (d) => quita(d, 2, 61)), t("quitar la que no hay", (d) => quita(d, 2, 999)),
  t("la quita quien la subió", (d) => quita(d, 3, 3, LUIS)), t("otra vez el mismo pedido", (d) => quita(d, 3, 3, LUIS)), t("ya quitada", (d) => quita(d, 4, 3, LUIS)), t("la quita el equipo", (d) => quita(d, 5, 5, ANA, LUIS)), t("la quita la dueña", (d) => quita(d, 6, 20)), t("cola de todas al final", (d) => cola(d, "all", 200).then((r) => ({ ...r, data: r.data?.length }))),
  ...DOCUMENTOS,
];
export const TABLAS = [["dir_place_media", "id"], ["dir_place_media_flags", "id"], ["dir_claim_uploads", "path"]];
const I = "negocios/index.ts", TB = "negocios/tablas.ts";
export const CAMBIOS = [["filtros.ts", "throw new Falla('42501',`permission denied for table ${t.alla??t.nombre}`);", ""], ["motor.ts", "if(!f.pueden.includes(quien.rol))", "if(false)"], [I, "if(!p||!await publico(c.fuera,p))throw new Falla('P0002','Place not found');", ""], [I, "v.requires_license!==true||", "true||"],
  [I, "else propia=p.claim_status==='claimed'&&", "else propia="], [I, "if(propia)throw", "if(false)throw"], [I, "&author_id=eq.${humano}", ""], [I, ">=TOPES.resena", ">=99"], [I, ">=TOPES.dia", ">=999"], [I, ">=TOPES.lugar", ">=999"], [I, "if(!puede)", "if(false)"], [I, "||m.origin==='seed'||!['pending'", "||!['pending'"],
  [I, "if(actor!==null&&m.uploader_id===actor)", "if(false)"], [I, ">=TOPES.denuncias", ">=99"], [I, "if(m.uploader_id===actor||await maneja(c.fuera,m.place_id,actor))", "if(false)"], [I, "!==exp)throw", "===99)throw"], [I, "and m.origin<>'seed' and ${filtro}", "and ${filtro}"],
  [TB, "||f.uploader_id!==null)))return false;", "||true)))return false;"], ["directorio.ts", "if(canonica(r.input)!==canonica(input))", "if(false)"],
  [I, "if(u.uploader_id!==actor||u.claim_id!==cid||", "if("], [I, "if((await c.fuera.lee(`dir_place_claims", "if(false&&(await c.fuera.lee(`dir_place_claims"], [I, "||await c.cuenta(documentos,'t.claim_id=?1 and t.uploader_id<>?2',cid,actor)", ""], [I, ">=TOPES.documentos||", ">=99||"], [I, ">=TOPES.documentosDia", ">=999"], [TB, "clave:['path'],permisos:{service_role:{select:true,insert:true}}", "clave:['path'],permisos:{service_role:{select:true,insert:true,update:true}}"]];
