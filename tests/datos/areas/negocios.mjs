// The place with its hours and history, who manages it (dir_place_manager_mutate), the photos of the businesses and the documents of the claims, as src/app/api/lugar/[slug]/fotos, src/app/api/fotos-lugar/[id], the panel of the team and the two reclamo/documentos routes ask for them.
import { createHash } from "node:crypto";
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
  dir_verticals: [["banking", true], ["fitness", true], ["tours", false]].map(([id, active]) => ({ id, active, requires_license: false, name_es: `Es ${id}`, name_en: `En ${id}`, attribute_keys: ["kind", "wifi", "parking", "sinpe", "accessible", "paymentMethods"] })),
  dir_places: [["foto-uno", "published", "claimed", "restaurant", "unverified"], ["foto-dos", "published", "unclaimed", "restaurant", "unverified"], ["foto-oculto", "hidden", "claimed", "restaurant", "unverified"], ["foto-farmacia", "published", "unclaimed", "pharmacy", "unverified"], ["foto-lleno", "closed_permanently", "unclaimed", "restaurant", "unverified"]]
    .map(([slug, status, claim_status, vertical_id, verification_level], i) => ({ id: P(i + 1), slug, status, claim_status, vertical_id, verification_level, name: `Foto ${i + 1}`, attributes: {} })),
  dir_place_managers: [[1, 1, ANA, "active"], [2, 3, ANA, "active"], [3, 1, JEFE, "revoked"], [4, 2, ANA, "active"]].map(([n, p, user_id, status]) => ({ id: uid(8200 + n), place_id: P(p), user_id, role: "owner", status, granted_by: ANA, claim_id: YA, ...(status === "revoked" ? { revoked_at: T, revoke_reason: "staff" } : {}) })),
  dir_data_sources: ["owner", "community", "openverse", "osm", "contratacr", "staff", "equipo"].map((id) => ({ id, allows_phone: ["owner", "osm", "contratacr", "staff", "equipo"].includes(id), active: true, name: id, kind: id === "contratacr" ? "staff" : id === "community" ? "user" : ["owner", "osm", "staff"].includes(id) ? id : "partner", license: "x", attribution: "x", public_attribution: false })),
  dir_reviews: [{ id: R, place_id: P(2), author_id: LUIS, author_name_snapshot: "Luis", rating: 5, comment: "Muy bueno, con foto.", moderation_status: "published", revision: 1, created_at: "2020-01-01T00:00:00+00:00", updated_at: "2020-01-01T00:00:00+00:00" }],
};
export const FUERA = ["dir_data_sources", "dir_claim_settings", "profiles"];
/** The places of the claims. 1: an e-mail, a website and a phone of an import. 2: what its owner typed lately. 3: claimed, JEFE owns it. 4: nothing. 5: a draft. 6: its e-mail was changed by who already owned it. */
const Z = (n) => uid(8600 + 100 + n), X = (n) => uid(8600 + 200 + n);
AJENAS.dir_places.push(...[
  ["reclamo-1", "published", "unclaimed", { email: "duena@negocio.cr", website: "https://www.negocio.cr/inicio", phone: "22223333" }],
  ["reclamo-2", "published", "unclaimed", { email: "nuevo@negocio.cr", website: "https://negocio.cr", phone: "22224444" }],
  ["reclamo-3", "published", "claimed", {}], ["reclamo-4", "published", "unclaimed", {}], ["reclamo-5", "draft", "unclaimed", {}],
  ["reclamo-6", "published", "unclaimed", { email: "jefa@negocio.cr" }], ["reclamo-7", "published", "unclaimed", {}], ["reclamo-8", "published", "unclaimed", { email: "ok@negocio.cr" }],
  ["reclamo-9", "published", "unclaimed", { website: "https://negocio.cr" }], ["reclamo-10", "published", "unclaimed", {}],
].map(([slug, status, claim_status, mas], i) => ({ id: Z(i + 1), slug, status, claim_status, vertical_id: "restaurant", verification_level: "unverified", name: `Reclamo ${i + 1}`, attributes: {}, ...mas })));
AJENAS.dir_place_managers.push(...[[1, 3, JEFE], [2, 6, OTRO]].map(([n, p, user_id]) => ({ id: uid(8250 + n), place_id: Z(p), user_id, role: "owner", status: "active", granted_by: ANA, claim_id: YA, granted_at: "2020-01-01T00:00:00+00:00" })));
AJENAS.dir_place_history = [{ id: 900_001, place_id: Z(6), action_id: X(9), actor_id: OTRO, action: "update", revision: 1, after: { slug: "reclamo-6" }, at: "2020-02-01T00:00:00+00:00" }];
const hace = (dias) => new Date(Date.now() - dias * 86_400_000).toISOString();
AJENAS.dir_field_provenance = [[1, 1, "email", "osm", 400], [2, 1, "website", "osm", 400], [3, 1, "phone", "osm", 400], [4, 2, "email", "owner", 3], [5, 2, "website", "owner", 3], [6, 2, "phone", "owner", 3], [7, 6, "email", "owner", 3, X(9)], [8, 8, "email", "osm", 400], [9, 9, "website", "osm", 400]]
  .map(([id, p, field, source_id, dias, action_id]) => ({ id: 900_100 + id, place_id: Z(p), field, source_id, source_ref: null, observed_at: source_id === "osm" ? hace(dias) : null, action_id: action_id ?? X(id), recorded_at: hace(dias) }));
AJENAS.dir_claim_settings = [{ id: true, sms_enabled: true }];
/** Imported and claimed since then, with nobody in the list of who manages it: the extras of a load leave it alone. */
AJENAS.dir_places.push({ id: uid(8790), slug: "carga-reclamada", status: "published", claim_status: "claimed", vertical_id: "restaurant", verification_level: "claimed", name: "Carga Reclamada", attributes: {} });
AJENAS.dir_field_provenance.push({ id: 900_120, place_id: uid(8790), field: "name", source_id: "osm", source_ref: "carga/30", observed_at: hace(400), action_id: uid(8791), recorded_at: hace(400) });
/** Drafts for the erasing of an account: uid(11)'s. 11: hers. 12: was published. 13: another manages it. 14: she managed it and who claimed it is gone. 15: who claimed it goes on. 16: not typed by her. 17: another is claiming it. */
const Y = (n) => uid(8400 + n);
AJENAS.dir_places.push(...[11, 12, 13, 14, 15, 16, 17].map((n) => ({ id: Y(n), slug: `borrador-${n}`, status: n === 13 ? "hidden" : "draft", claim_status: "unclaimed", vertical_id: "restaurant", verification_level: "unverified", name: `Borrador ${n}`, attributes: {} })));
AJENAS.dir_place_history.push({ id: 900_002, place_id: Y(12), action_id: X(10), actor_id: uid(11), action: "update", revision: 1, after: { status: "published" }, at: "2020-02-01T00:00:00+00:00" });
AJENAS.dir_place_managers.push(...[[3, 13, OTRO, "active"], [4, 14, uid(11), "revoked"], [5, 15, uid(11), "active"]].map(([n, p, user_id, status]) => ({ id: uid(8250 + n), place_id: Y(p), user_id, role: "owner", status, granted_by: ANA, claim_id: YA, granted_at: "2020-01-01T00:00:00+00:00" })));
AJENAS.profiles = [{ id: uid(13) }];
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
  t("un reclamo ya hecho", (d) => d.from("dir_place_claims").insert({ id: YA, place_id: P(2), claimant_id: ANA, method: "document_review", status: "approved", reviewed_by: JEFE, reviewed_at: T, resolved_at: T, expires_at: T }).select("status,evidence,contact_email")),
  t("el primer documento", (d) => registra(d, C(1), 1)), t("el mismo otra vez", (d) => registra(d, C(1), 1)), t("sin decir la huella", (d) => registra(d, C(1), 1, ANA, { sha256: undefined, kind: undefined })),
  t("ese documento con otra huella", (d) => registra(d, C(1), 1, ANA, { sha256: huella(7) })), t("ese documento de otra clase", (d) => registra(d, C(1), 1, ANA, { kind: "other" })), t("el documento de otro", (d) => registra(d, C(1), 1, LUIS)), t("agregar al reclamo de otro", (d) => registra(d, C(1), 2, LUIS)), t("a un reclamo ya hecho", (d) => registra(d, YA, 1)),
  t("cuatro más", async (d) => { const out = []; for (const n of [2, 3, 4, 5]) out.push((await registra(d, C(1), n)).status); return { data: out }; }), t("el sexto no", (d) => registra(d, C(1), 6)),
  t("quince más hoy", async (d) => { const out = []; for (let n = 0; n < 15; n++) out.push((await registra(d, C(10 + (n % 4)), 20 + n)).status); return { data: out }; }), t("el veintiuno del día no", (d) => registra(d, C(20), 50)), t("el de otra persona sí", (d) => registra(d, C(21), 51, LUIS)),
  ...Object.entries({ "ruta": { path: "dir-claims/x" }, "de otro reclamo": { claim_id: C(31) }, "clase": { kind: "x" }, "tipo": { mime: "x" }, "tamaño": { size: 0 }, "huella": { sha256: "1" }, "sin quién": { uploader_id: null } }).map(([x, m]) => t(`documento mal puesto: ${x}`, (d) => guarda(d, fichero(C(30), 60, m)))),
  t("uno puesto a mano", (d) => guarda(d, fichero(C(30), 61))), t("repetido", (d) => guarda(d, fichero(C(30), 61))), t("el sitio no lo cambia", (d) => d.from("dir_claim_uploads").update({ kind: "other" }).eq("claim_id", C(30))), t("el sitio no lo borra", (d) => d.from("dir_claim_uploads").delete().eq("claim_id", C(30))),
  t("sus documentos", (d) => d.from("dir_claim_uploads").select("path,kind,mime,size,sha256,uploader_id").eq("claim_id", C(1)).order("path")),
];

// Who manages a place. ANA owns 1, 2 and 3; JEFE did own 1; OTRO has nothing to do with it.
const maneja = (d, n, actor, action, userId, p = 1, mas = {}) => d.rpc("dir_place_manager_mutate", { p_actor: actor, p_input: { actionId: A(3000 + n), placeId: P(p), action, userId, ...mas } });
const G = (n) => uid(8200 + n), N = (n) => uid(8600 + n);
const lugar = (n, mas = {}) => ({ id: N(n), slug: `lugar-nuevo-${n}`, vertical_id: "restaurant", name: "Ñandú & Café İ", ...mas });
const pone = (d, rows) => d.from("dir_places").insert(rows).select("slug,name,name_normalized,search_haystack,country_code,currency,location_precision,attributes,status,verification_level,rating_avg,rating_count,revision,claim_status,lat,lng");
const hora = (d, rows) => d.from("dir_place_hours").insert(rows).select("weekday,seq,opens,closes");
const paso = (d, mas = {}) => d.from("dir_place_history").insert({ place_id: N(1), action_id: A(1), actor_id: ANA, action: "create", revision: 1, after: { slug: "x", lat: 9.5 }, ...mas }).select("action,revision,before,after");
const encargado = (d, mas) => d.from("dir_place_managers").insert({ id: G(50), place_id: P(4), user_id: OTRO, role: "manager", granted_by: ANA, ...mas }).select("role,status,revoked_at,revoke_reason");
const LUGAR_Y_ENCARGADOS = [
  ...["anon", "ana", "luis", "eva"].flatMap((who) => [t("cambiar encargados no", (d) => maneja(d, 1, ANA, "add", LUIS), who), ...["dir_places", "dir_place_hours", "dir_place_history", "dir_place_managers"].flatMap((x) => [t(`ver ${x} no`, (d) => d.from(x).select("*").limit(1), who), t(`borrar ${x} no`, (d) => d.from(x).delete().eq(x === "dir_places" ? "id" : "place_id", P(1)), who)]), t("meter un lugar no", (d) => pone(d, lugar(9)), who), t("meterse de encargado no", (d) => encargado(d), who)]),
  t("sin persona", (d) => maneja(d, 1, null, "add", LUIS)), t("cambio que no es pedido", (d) => d.rpc("dir_place_manager_mutate", { p_actor: ANA, p_input: [1] })),
  ...[{ actionId: "x" }, { placeId: null }, { userId: "x" }, { action: "borra" }, { action: undefined }, { otra: 1 }].map((m, i) => t(`cambio mal pedido ${i}`, (d) => maneja(d, 1, ANA, "add", LUIS, 1, m))),
  t("otra cuenta no agrega", (d) => maneja(d, 2, OTRO, "add", OTRO)), t("otra cuenta no quita", (d) => maneja(d, 3, OTRO, "revoke", ANA)), t("quien ya no administra no agrega", (d) => maneja(d, 4, JEFE, "add", JEFE)), t("en un lugar que no hay", (d) => maneja(d, 5, ANA, "add", LUIS, 999)),
  t("agrega", (d) => maneja(d, 6, ANA, "add", LUIS)), t("el mismo pedido", (d) => maneja(d, 6, ANA, "add", LUIS)), t("ese pedido cambiado", (d) => maneja(d, 6, ANA, "add", OTRO)), t("ya estaba", (d) => maneja(d, 7, ANA, "add", LUIS)),
  t("un encargado no agrega", (d) => maneja(d, 8, LUIS, "add", OTRO)), t("un encargado no quita al dueño", (d) => maneja(d, 9, LUIS, "revoke", ANA)), t("el dueño no se quita", (d) => maneja(d, 10, ANA, "revoke", ANA)), t("quitar a quien no es", (d) => maneja(d, 11, ANA, "revoke", OTRO)),
  t("agrega otro", (d) => maneja(d, 12, ANA, "add", OTRO)), t("un encargado no quita a otro", (d) => maneja(d, 13, LUIS, "revoke", OTRO)), t("se va", (d) => maneja(d, 14, LUIS, "revoke", LUIS)), t("después de irse no puede", (d) => maneja(d, 15, LUIS, "revoke", LUIS)), t("lo quita el dueño", (d) => maneja(d, 16, ANA, "revoke", OTRO)),
  t("vuelve a entrar", (d) => maneja(d, 17, ANA, "add", LUIS)), t("hasta diez", async (d) => { const out = []; for (let i = 0; i < 9; i++) out.push((await maneja(d, 100 + i, ANA, "add", uid(8400 + i))).data?.managers ?? "no"); return { data: out }; }), t("el once no", (d) => maneja(d, 18, ANA, "add", uid(8450))),
  t("cómo quedaron", (d) => d.from("dir_place_managers").select("user_id,role,status,revoke_reason,revoked_by,granted_by").eq("place_id", P(1)).order("user_id").order("status")),
  // The rows, and their rules.
  ...Object.entries({ "sin motivo": { status: "revoked" }, "con motivo estando": { revoked_at: T, revoke_reason: "left" }, "dueño sin reclamo": { role: "owner" }, "motivo": { status: "revoked", revoked_at: T, revoke_reason: "x" }, "papel": { role: "x" }, "estado": { status: "x", revoked_at: T, revoke_reason: "left" }, "lugar que no hay": { place_id: uid(999) }, "dos dueños": { place_id: P(1), role: "owner", claim_id: YA }, "repetido": { place_id: P(1), user_id: ANA } }).map(([x, m]) => t(`encargado mal puesto: ${x}`, (d) => encargado(d, m))),
  t("uno puesto a mano", (d) => encargado(d)), t("no cambia de papel", (d) => d.from("dir_place_managers").update({ role: "owner" }).eq("id", G(50))), t("no cambia de lugar", (d) => d.from("dir_place_managers").update({ place_id: P(3) }).eq("id", G(50))),
  t("se revoca", (d) => d.from("dir_place_managers").update({ status: "revoked", revoked_at: T, revoke_reason: "staff", revoked_by: JEFE }).eq("id", G(50)).select("status")), t("revocado no vuelve", (d) => d.from("dir_place_managers").update({ status: "active", revoked_at: null, revoke_reason: null }).eq("id", G(50))), t("el sitio no borra encargados", (d) => d.from("dir_place_managers").delete().eq("id", G(50))),
  t("lugar nuevo", (d) => pone(d, lugar(1, { locality: "Escazú", admin_area_2: "Santa Ana", address_line: "Del parque 100 m", attributes: { brand: "Pollo's", cuisines: ["Típica", "café"], chain: 7 }, lat: 9.9333333, lng: -84.0833333, location_precision: "exact" }))),
  ...Object.entries({ "slug": { slug: "Mal Slug" }, "nombre": { name: " a " }, "país": { country_code: "cr" }, "moneda": { currency: "colones" }, "provincia": { admin_area_1: "" }, "dirección": { address_line: "x".repeat(301) }, "latitud sin longitud": { lat: 9 }, "latitud": { lat: 91, lng: 0 }, "precisión sin punto": { location_precision: "exact" }, "teléfono": { phone: "abc" }, "sitio": { website: "ftp://x.test" }, "correo": { email: "A@X.COM" }, "atributos": { attributes: [1] }, "atributos enormes": { attributes: { x: "y".repeat(17000) } }, "estado": { status: "x" }, "verificación": { verification_level: "x" }, "promedio sin reseñas": { rating_avg: 4 }, "revisión": { revision: 0 }, "reclamo": { claim_status: "x" }, "sin nombre": { name: null }, "sección que no hay": { vertical_id: "nada" }, "slug repetido": { slug: "lugar-nuevo-1" }, "generada": { name_normalized: "x" } }).map(([x, m]) => t(`lugar mal puesto: ${x}`, (d) => pone(d, lugar(2, m)))),
  t("cambia el nombre", (d) => d.from("dir_places").update({ name: "La Única", revision: 2 }).eq("id", N(1)).select("name_normalized,search_haystack,revision")), t("por su nombre", (d) => d.from("dir_places").select("slug").eq("name_normalized", "la unica")), t("con sus horas", (d) => d.from("dir_places").select("slug,dir_verticals(name_es),dir_place_hours(weekday,opens),dir_place_managers(role)").eq("id", N(1))), t("el sitio no borra lugares", (d) => d.from("dir_places").delete().eq("id", N(1))),
  t("horas", (d) => hora(d, [{ place_id: N(1), weekday: 1, seq: 0, opens: "8:00", closes: "17:30:00" }, { place_id: N(1), weekday: 1, seq: 1, opens: "18:00", closes: "24:00" }])),
  ...Object.entries({ "iguales": { closes: "08:00" }, "día": { weekday: 7 }, "turno": { seq: 4 }, "hora que no es": { opens: "temprano" }, "hora fuera": { opens: "25:00" }, "minuto": { opens: "08:61" }, "lugar que no hay": { place_id: uid(999) }, "repetida": { weekday: 1, seq: 0 } }).map(([x, m]) => t(`hora mal puesta: ${x}`, (d) => hora(d, { place_id: N(1), weekday: 2, seq: 0, opens: "08:00", closes: "09:00", ...m }))),
  t("ordenadas", (d) => d.from("dir_place_hours").select("seq,opens,closes").eq("place_id", N(1)).order("opens", { ascending: false })), t("las horas no se cambian", (d) => d.from("dir_place_hours").update({ opens: "07:00" }).eq("place_id", N(1))), t("se quitan enteras", (d) => d.from("dir_place_hours").delete().eq("place_id", N(1)).eq("seq", 1).select("opens")),
  t("historia", (d) => paso(d)), t("historia de otra clase", (d) => paso(d, { action: "x" })), t("la historia no se cambia", (d) => d.from("dir_place_history").update({ revision: 9 }).eq("place_id", N(1))), t("la historia no se borra", (d) => d.from("dir_place_history").delete().eq("place_id", N(1))),
];

// What a claim leaves in a place (dir_claim_place_set). N(1) is the one made above, without anybody.
const reclama = (d, n, mas = {}) => d.rpc("dir_claim_place_set", { p_place: N(1), p_actor: ANA, p_action: A(4000 + n), p_claim_status: "claimed", p_level: "claimed", p_claim: C(70), ...mas });
const como = (d) => d.from("dir_places").select("claim_status,verification_level,revision").eq("id", N(1));
const RECLAMO_EN_EL_LUGAR = [
  ...["anon", "ana", "luis", "eva"].map((who) => t("dejar un reclamo en el lugar no", (d) => reclama(d, 1), who)),
  t("en un lugar que no hay, el reclamo", (d) => reclama(d, 1, { p_place: uid(999) })), t("sin decir el lugar", (d) => reclama(d, 1, { p_place: null })),
  ...Object.entries({ "estado": { p_claim_status: "x" }, "sin estado": { p_claim_status: null }, "sin quién": { p_actor: null }, "sin acción": { p_action: null } }).map(([x, m]) => t(`reclamo en el lugar mal: ${x}`, (d) => reclama(d, 2, m))),
  t("pendiente, sin nivel", (d) => reclama(d, 3, { p_claim_status: "claim_pending", p_level: null })), t("queda pendiente", como),
  t("reclamado, sube", (d) => reclama(d, 4)), t("quedó reclamado", como), t("verificado, sube", (d) => reclama(d, 5, { p_level: "verified" })),
  t("no baja", (d) => reclama(d, 6, { p_level: "imported", p_claim_status: "disputed" })), t("un nivel que no hay", (d) => reclama(d, 7, { p_level: "x", p_claim: null })), t("sigue verificado", como),
  t("lo que quedó en la historia", (d) => d.from("dir_place_history").select("actor_id,action,revision,before,after").eq("place_id", N(1)).eq("action", "verify").order("revision")),
];

// The claims of a place. Each call has its own action and claim.
const H = (c) => c.repeat(64), RC = (n) => uid(9100 + n), RA = (n) => uid(9300 + n);
const pide = (fn) => (d, n, actor, input) => d.rpc(fn, { p_actor: actor, p_input: input === undefined ? { actionId: RA(n) } : input });
/** A date to come, as the days that are left: each side writes its own moment. */
const enDias = (v) => (Array.isArray(v) ? v.map(enDias) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, /^expires/.test(k) && Math.abs(Date.parse(x) - Date.now()) > 60_000 && Date.parse(x) > Date.now() ? `en ${Math.round((Date.parse(x) - Date.now()) / 86_400_000)} días` : enDias(x)])) : v);
const dias = async (q) => { const r = await q; return { ...r, data: enDias(r.data) }; };
const abrir = (d, n, lugar, mas = {}, who = ANA) => dias(pide("dir_claim_open")(d, n, who, { actionId: RA(n), claimId: RC(n), slug: `reclamo-${lugar}`, method: "email_listed", ...mas }));
const revisado = (d, n, lugar, mas = {}, who = ANA) => dias(pide("dir_claim_open_reviewed")(d, n, who, { actionId: RA(n), claimId: RC(n), slug: `reclamo-${lugar}`, method: "document_review", evidence: { documents: [{ path: `dir-claims/${RC(n)}/utility_bill-1.pdf`, kind: "utility_bill" }] }, ...mas }));
const documento = (d, n, who = ANA) => registra(d, RC(n), 1, who);
const manda = (d, n, claim, who = ANA, huella = H("a")) => pide("dir_claim_send_code")(d, n, who, { actionId: RA(n), claimId: RC(claim), codeHash: huella });
const prueba = (d, n, claim, huella = H("a"), who = ANA) => pide("dir_claim_verify_code")(d, n, who, { actionId: RA(n), claimId: RC(claim), codeHash: huella });
const retirar = (d, n, claim, who = ANA) => pide("dir_claim_withdraw")(d, n, who, { actionId: RA(n), claimId: RC(claim) });
const revisar = (d, n, claim, who = JEFE, mas = {}) => pide("dir_claim_review")(d, n, who, { actionId: RA(n), claimId: RC(claim), decision: "approve", ...mas });
const equipo = (d, n, claim, who = JEFE, mas = {}) => pide("dir_admin_claim_decide")(d, n, who, { actionId: RA(n), claimId: RC(claim), decision: "approve", ...mas });
const vencen = (d, n, who = JEFE) => pide("dir_claim_expire_due")(d, n, who);
const leer = (d, claim, who = ANA) => dias(d.rpc("dir_claim_read", { p_actor: who, p_claim: RC(claim) }));
const opciones = (d, lugar) => d.rpc("dir_claim_options", { p_slug: `reclamo-${lugar}` });
const pendientes = (d, p_limit) => dias(d.rpc("dir_claim_queue", p_limit === undefined ? {} : { p_limit }));
const reclamo = (d, n) => d.from("dir_place_claims").select("place_id,claimant_id,method,status,is_dispute,self_signup,contact_email,evidence,note,otp_hash,otp_sends,otp_attempts,decision_reason,reviewed_by").eq("id", RC(n));
const sitio = (d, lugar) => d.from("dir_places").select("claim_status,verification_level,revision").eq("id", Z(lugar));
const quienes = (d, lugar) => d.from("dir_place_managers").select("user_id,role,status,revoke_reason").eq("place_id", Z(lugar)).order("user_id").order("status");
const PIDE = uid(7);
const RECLAMOS = [
  ...["anon", "ana", "luis", "eva"].flatMap((who) => [t("abrir no", (d) => abrir(d, 1, 1), who), t("abrir revisado no", (d) => revisado(d, 1, 4), who), t("mandar no", (d) => manda(d, 1, 1), who), t("probar no", (d) => prueba(d, 1, 1), who), t("retirar no", (d) => retirar(d, 1, 1), who), t("revisar no", (d) => revisar(d, 1, 1), who), t("decidir no", (d) => equipo(d, 1, 1), who), t("vencer no", (d) => vencen(d, 1), who),
    t("leer no", (d) => leer(d, 1), who), t("opciones no", (d) => opciones(d, 1), who), t("pendientes no", (d) => pendientes(d), who), t("ver reclamos no", (d) => d.from("dir_place_claims").select("id"), who), t("ver sucesos no", (d) => d.from("dir_place_claim_events").select("id"), who), t("meter reclamo no", (d) => d.from("dir_place_claims").insert({ id: RC(99), place_id: Z(4), claimant_id: ANA, method: "document_review", expires_at: T }), who), t("cambiar reclamo no", (d) => d.from("dir_place_claims").update({ status: "approved" }).eq("id", YA), who)]),
  t("el sitio no borra reclamos", (d) => d.from("dir_place_claims").delete().eq("id", YA)),
  ...[1, 2, 3, 6, 4, 5, 99].map((n) => t(`opciones ${n}`, (d) => opciones(d, n))),
  // Opening.
  t("abrir sin persona", (d) => abrir(d, 1, 1, {}, null)), t("abrir sin pedido", (d) => pide("dir_claim_open")(d, 1, ANA, [1])),
  ...[{ actionId: "x" }, { claimId: null }, { method: "x" }, { method: undefined }, { otra: 1 }, { dispute: "true" }, { note: 1 }, { note: "x".repeat(1001) }, { email: "a@negocio.cr" }, { method: "email_domain" }].map((m, i) => t(`abrir mal pedido ${i}`, (d) => abrir(d, 1, 1, m))),
  t("en un borrador", (d) => abrir(d, 2, 5)), t("en uno que no hay", (d) => abrir(d, 2, 99)), t("el que ya administra", (d) => abrir(d, 2, 3, {}, JEFE)), t("ya reclamado", (d) => abrir(d, 2, 3)), t("nada que disputar", (d) => abrir(d, 2, 1, { dispute: true })), t("disputa por código", (d) => abrir(d, 2, 3, { dispute: true })),
  t("sin teléfono independiente", (d) => abrir(d, 2, 2, { method: "phone_listed" })), t("sin teléfono", (d) => abrir(d, 2, 4, { method: "phone_listed" })), t("correo que escribió la dueña", (d) => abrir(d, 2, 2)), t("sin correo", (d) => abrir(d, 2, 4)),
  ...[["x@otro.cr", 1], ["x@gmail.com", 1], ["mal", 1], ["a@negocio.cr", 2], ["a@negocio.cr", 4]].map(([email, p], i) => t(`dominio que no ${i}`, (d) => abrir(d, 2, p, { method: "email_domain", email }))),
  t("evidencia de más", (d) => abrir(d, 2, 1, { evidence: { documents: [] } })), t("evidencia nula", (d) => abrir(d, 2, 1, { evidence: null })),
  t("abre", (d) => abrir(d, 10, 1, { note: "  Es mi negocio  " })), t("el mismo pedido de abrir", (d) => abrir(d, 10, 1, { note: "  Es mi negocio  " })), t("ese pedido cambiado", (d) => abrir(d, 10, 1)), t("otro en curso", (d) => abrir(d, 11, 1, {}, LUIS)), t("lo que quedó", (d) => reclamo(d, 10)), t("el lugar pendiente", (d) => sitio(d, 1)),
  t("la ve quien lo abrió", (d) => leer(d, 10)), t("otra cuenta no la ve", (d) => leer(d, 10, LUIS)), t("sin persona no la ve", (d) => leer(d, 10, null)), t("no está en la cola", (d) => pendientes(d)),
  // The code.
  t("probar sin código", (d) => prueba(d, 12, 10)), t("otra cuenta no pide el código", (d) => manda(d, 13, 10, LUIS)), t("código mal pedido", (d) => manda(d, 13, 10, ANA, "x")), t("código de uno que no hay", (d) => manda(d, 13, 98)), t("código de uno cerrado sin código", (d) => manda(d, 13, 98, ANA)),
  t("manda", (d) => manda(d, 14, 10)), t("el mismo envío", (d) => manda(d, 14, 10)), t("muy seguido", (d) => manda(d, 15, 10)), t("otra cuenta no prueba", (d) => prueba(d, 16, 10, H("a"), LUIS)), t("malo", (d) => prueba(d, 17, 10, H("b"))), t("el mismo malo", (d) => prueba(d, 17, 10, H("b"))), t("cuántos quedan", (d) => leer(d, 10)),
  t("bueno", (d) => prueba(d, 18, 10)), t("ya cerrado", (d) => prueba(d, 19, 10)), t("mandar ya cerrado", (d) => manda(d, 19, 10)), t("retirar ya cerrado", (d) => retirar(d, 19, 10)), t("aprobado", (d) => reclamo(d, 10)), t("lugar reclamado", (d) => sitio(d, 1)), t("quedó de dueña", (d) => quienes(d, 1)),
  t("abre por dominio", (d) => abrir(d, 20, 9, { method: "email_domain", email: " Yo@Negocio.cr " }, LUIS)), t("ese dominio no tiene web", (d) => reclamo(d, 20)),
  t("abre el de la jefa", (d) => abrir(d, 21, 6, { method: "email_listed" }, LUIS)),
  t("abre otro por código", (d) => abrir(d, 22, 8, {}, EVA)), t("manda otro", (d) => manda(d, 23, 22, EVA)), ...[0, 1, 2, 3, 4].map((i) => t(`cinco malos ${i}`, (d) => prueba(d, 24 + i, 22, H("b"), EVA))), t("rechazado", (d) => reclamo(d, 22)), t("lugar libre otra vez", (d) => sitio(d, 8)),
  // Withdrawing, and what the team reviews.
  t("sube el documento", (d) => documento(d, 30, PIDE)), t("documento de otro", (d) => revisado(d, 30, 4, {}, LUIS)), t("documento que no hay", (d) => revisado(d, 31, 4, {}, PIDE)), t("documentos que no son lista", (d) => revisado(d, 30, 4, { evidence: { documents: "x" } }, PIDE)), t("sin documentos, como en Postgres", (d) => revisado(d, 31, 10, { evidence: {} }, PIDE)), t("revisado por código no", (d) => revisado(d, 30, 4, { method: "email_listed" }, PIDE)),
  t("abre revisado", (d) => revisado(d, 30, 4, { note: "Aquí va" }, PIDE)), t("en la cola", (d) => pendientes(d)), t("con tope", (d) => pendientes(d, 1)), t("cómo se ve", (d) => leer(d, 30, PIDE)),
  t("quien reclama no se revisa", (d) => revisar(d, 32, 30, PIDE)), t("ni desde el equipo", (d) => equipo(d, 32, 30, PIDE)), t("revisar mal pedido", (d) => revisar(d, 32, 30, JEFE, { decision: "x" })), t("rechazar sin motivo", (d) => revisar(d, 32, 30, JEFE, { decision: "reject" })), t("decidir sin motivo", (d) => equipo(d, 32, 30, JEFE, { decision: "reject", reason: "no" })), t("revisar uno que no hay", (d) => revisar(d, 32, 97)),
  t("el equipo aprueba", (d) => equipo(d, 33, 30)), t("el mismo pedido del equipo", (d) => equipo(d, 33, 30)), t("aprobado por el equipo", (d) => reclamo(d, 30)), t("su lugar", (d) => sitio(d, 4)), t("su dueña", (d) => quienes(d, 4)), t("ya decidido", (d) => equipo(d, 34, 30)),
  t("sube otro", (d) => documento(d, 40, LUIS)), t("disputa", (d) => revisado(d, 40, 3, { dispute: true }, LUIS)), t("en disputa", (d) => sitio(d, 3)), t("quien administra no la revisa", (d) => revisar(d, 41, 40, JEFE)), t("rechaza", (d) => revisar(d, 42, 40, uid(6), { decision: "reject", reason: "No es suyo" })), t("sigue reclamado", (d) => sitio(d, 3)), t("sigue su dueño", (d) => quienes(d, 3)),
  t("sube para disputar", (d) => documento(d, 43, LUIS)), t("disputa otra vez", (d) => revisado(d, 43, 3, { dispute: true }, LUIS)), t("gana la disputa", (d) => revisar(d, 44, 43, uid(6))), t("cambió de dueño", (d) => quienes(d, 3)), t("quien fue quitado ya puede revisar", (d) => equipo(d, 45, 43, JEFE)),
  t("abre para retirar", (d) => abrir(d, 50, 8, {}, LUIS)), t("otra cuenta no retira", (d) => retirar(d, 51, 50, EVA)), t("retira", (d) => retirar(d, 52, 50, LUIS)), t("el mismo retiro", (d) => retirar(d, 52, 50, LUIS)), t("retirado", (d) => reclamo(d, 50)), t("lugar suelto", (d) => sitio(d, 8)),
  // Caps, what expires and the rules of the rows.
  t("tercero en el mismo", async (d) => { const out = []; for (const n of [53, 55, 57, 59]) { const a = await abrir(d, n, 8, {}, uid(9)), b = await retirar(d, n + 1, n, uid(9)); out.push(a.error?.hint ?? a.status, b.status); } return { data: out }; }),
  ...[{}, { hacienda: { cedula: "3101123456", officialName: "Negocio SA", score: 0.2 } }, { hacienda: { cedula: "3101123456", officialName: "Negocio SA", score: "1" } }, { hacienda: { cedula: "3101123456" } }, { hacienda: { cedula: "3101123456", officialName: "Negocio SA", matched: false } }, { hacienda: { cedula: "3101123456", officialName: "Negocio SA", provider: "otro" } }, { documents: [] }].map((evidence, i) => t(`hacienda que no ${i}`, (d) => pide("dir_claim_open")(d, 64, PIDE, { actionId: RA(64), claimId: RC(64), slug: "reclamo-7", method: "hacienda_juridica", evidence }))),
  t("hacienda a medias, como en Postgres", (d) => dias(pide("dir_claim_open")(d, 63, PIDE, { actionId: RA(63), claimId: RC(63), slug: "reclamo-7", method: "hacienda_juridica", evidence: { hacienda: { cedula: "3101123456", officialName: "Negocio SA" } } }))),
  t("lo de Hacienda, fuera", (d) => retirar(d, 65, 63, PIDE)),
  t("uno vencido", (d) => d.from("dir_place_claims").insert({ id: RC(60), place_id: Z(7), claimant_id: uid(6), method: "document_review", expires_at: T }).select("status")), t("vence", (d) => vencen(d, 61)), t("el mismo barrido", (d) => vencen(d, 61)), t("vencer mal pedido", (d) => pide("dir_claim_expire_due")(d, 62, JEFE, { actionId: RA(62), otra: 1 })), t("venció", (d) => reclamo(d, 60)),
  t("lo que pasó", (d) => d.from("dir_place_claim_events").select("actor_id,event,from_status,to_status").eq("claim_id", RC(10)).order("event").order("actor_id")),
  t("un cerrado es final", (d) => d.from("dir_place_claims").update({ status: "open", resolved_at: null }).eq("id", RC(10))), t("quien reclama no cambia", (d) => d.from("dir_place_claims").update({ claimant_id: LUIS }).eq("id", RC(10))), t("los sucesos no se cambian", (d) => d.from("dir_place_claim_events").update({ event: "opened" }).eq("claim_id", RC(10))),
  t("ya con tres códigos", (d) => d.from("dir_place_claims").insert({ id: RC(70), place_id: Z(8), claimant_id: uid(10), method: "email_listed", status: "open", otp_sends: 3, expires_at: hace(-5) }).select("status")), t("no hay cuarto código", (d) => manda(d, 71, 70, uid(10))),
  t("cuatro más del día", (d) => d.from("dir_place_claims").insert([1, 2, 3, 4].map((k) => ({ id: RC(71 + k), place_id: Z(k), claimant_id: uid(10), method: "document_review", status: "withdrawn", resolved_at: T, expires_at: T }))).select("status")),
  t("cinco en el día", (d) => pide("dir_claim_open")(d, 76, uid(10), { actionId: RA(76), claimId: RC(76), slug: "reclamo-7", method: "hacienda_juridica", evidence: { hacienda: { cedula: "3101123456", officialName: "Negocio SA" } } })),
  t("reclamos de borradores", (d) => d.from("dir_place_claims").insert([[11, uid(11)], [12, uid(11)], [13, uid(11)], [14, uid(12)], [15, uid(13)], [16, uid(11)], [17, uid(11)]].map(([p, claimant_id]) => ({ id: RC(80 + p), place_id: Y(p), claimant_id, method: p === 16 ? "document_review" : "owner_created", status: "approved", reviewed_by: JEFE, reviewed_at: T, resolved_at: T, expires_at: T }))).select("status")),
  t("otro lo está reclamando", (d) => d.from("dir_place_claims").insert({ id: RC(79), place_id: Y(17), claimant_id: uid(12), method: "document_review", status: "open", expires_at: hace(-5) }).select("status")),
  ...[uid(11), uid(12), uid(13), uid(14)].map((p, i) => t(`qué borradores son de ${i}`, (d) => d.rpc("dir_account_draft_places", { p_user: p }))),
  ...["anon", "ana"].map((who) => t("los borradores no", (d) => d.rpc("dir_account_draft_places", { p_user: ANA }), who)),
  t("cómo quedaron los reclamos", (d) => d.from("dir_place_claims").select("id,place_id,claimant_id,method,status,is_dispute,self_signup,contact_email,evidence,note,otp_hash,otp_sends,otp_attempts,decision_reason,reviewed_by").order("id")),
  t("lo que decidió el equipo", (d) => d.from("dir_place_managers").select("claim_id,granted_by").eq("place_id", Z(4))),
];

// The business itself (dir_place_mutate), as the panel of the team, the request of a new one and the importer call it.
const NP = (n) => uid(7600 + n), IMPORTADOR = "c0a7f0e5-0000-4000-8000-000000000536";
const cambia = (d, n, input, actor = JEFE) => d.rpc("dir_place_mutate", { p_actor: actor, p_input: { actionId: A(4000 + n), ...input } });
const alta = (lugar, place = {}, mas = {}) => ({ action: "create", placeId: NP(lugar), revision: 0, place: { slug: `nuevo-${lugar}`, vertical: "fitness", name: `Nuevo ${lugar}`, ...place }, ...mas });
const edita = (lugar, revision, place, mas = {}) => ({ action: "update", placeId: NP(lugar), revision, place, ...mas });
const estado = (lugar, revision, status) => ({ action: "status", placeId: NP(lugar), revision, status });
const horario = (lugar, revision, hours) => ({ action: "hours", placeId: NP(lugar), revision, hours });
const nivel = (lugar, revision, verificationLevel, id = "staff") => ({ action: "verify", placeId: NP(lugar), revision, verificationLevel, source: { id } });
const dia = (weekday, opens, closes) => ({ weekday, opens, closes });
const comoQuedo = (lugar) => [
  t(`el negocio ${lugar}`, (d) => d.from("dir_places").select("slug,vertical_id,name,name_normalized,search_haystack,country_code,currency,admin_area_1,admin_area_2,admin_area_3,locality,address_line,lat,lng,location_precision,phone,website,email,attributes,status,verification_level,revision,claim_status").eq("id", NP(lugar))),
  t(`su horario ${lugar}`, (d) => d.from("dir_place_hours").select("weekday,seq,opens,closes").eq("place_id", NP(lugar)).order("weekday").order("seq")),
  t(`su historia ${lugar}`, (d) => d.from("dir_place_history").select("action_id,actor_id,action,revision,before,after").eq("place_id", NP(lugar)).order("revision")),
];
const COMPLETO = { addressLine: "  Frente al parque ", locality: "Centro", adminArea1: "Heredia", adminArea2: "Barva", adminArea3: "San Pedro", lat: 10.01234567, lng: -84.1, phone: "2222 3333", website: "https://x.test/a", email: "Hola@X.test", attributes: { kind: "gym", wifi: true } };
const LUGAR_ENTERO = [
  ...["anon", "ana", "luis", "eva"].map((who) => t("crear un negocio no", (d) => cambia(d, 1, alta(1)), who)),
  t("cambio sin persona", (d) => cambia(d, 1, alta(1), null)), t("cambio que no es pedido", (d) => d.rpc("dir_place_mutate", { p_actor: JEFE, p_input: [1] })),
  ...[{ actionId: "x" }, { actionId: null }, { placeId: "x" }, { action: "borra" }, { action: null }, { revision: "0" }, { revision: -1 }, { revision: 1.5 }, { place: null }, { place: [1] }, { source: { id: "osm", observedAt: "ayer" } }, { source: { id: "nadie" } }].map((m, i) => t(`cambio mal pedido ${i}`, (d) => cambia(d, 1, alta(1, {}, m)))),
  ...[[{ vertical: "nada" }], [{ vertical: "tours" }], [{ vertical: undefined }], [{}, { verificationLevel: "verified" }], [{}, { verificationLevel: "imported", source: { id: "staff" } }], [{}, { revision: 1 }], [{ name: undefined }], [{ name: null }], [{ name: "x" }], [{ slug: "No Vale" }], [{ slug: undefined }], [{ slug: "foto-uno" }], [{ lat: "10" }], [{ lat: 10 }], [{ lat: 50 }], [{ lat: 10, lng: -90 }], [{ lng: -84 }], [{ locationPrecision: "exact" }], [{ lat: 10, lng: -84, locationPrecision: "cerca" }], [{ phone: "abc" }], [{ phone: "2222 3333" }, { source: { id: "community" } }], [{ website: "x.test" }], [{ email: "no es" }], [{ attributes: { otra: 1 } }], [{ attributes: [1] }], [{ addressLine: "x".repeat(301) }], [{}, { source: { ref: "x".repeat(121) } }]]
    .map(([place, mas], i) => t(`alta mal hecha ${i}`, (d) => cambia(d, 1, alta(1, place, mas)))),
  t("borrador con todo", (d) => cambia(d, 2, alta(1, COMPLETO, { source: { id: "owner", ref: "  r-1 ", observedAt: "2026-01-02T03:04:05Z" } }))), t("el mismo pedido", (d) => cambia(d, 2, alta(1, COMPLETO, { source: { id: "owner", ref: "  r-1 ", observedAt: "2026-01-02T03:04:05Z" } }))), t("ese pedido distinto", (d) => cambia(d, 2, alta(1))),
  t("ese negocio ya está", (d) => cambia(d, 3, alta(1))), ...comoQuedo(1),
  t("cambiar uno que no hay", (d) => cambia(d, 4, edita(99, 1, { name: "Otro" }))), t("revisión vieja", (d) => cambia(d, 4, edita(1, 7, { name: "Otro" }))), t("nada que cambiar", (d) => cambia(d, 4, edita(1, 1, {}))), t("otra categoría no", (d) => cambia(d, 4, edita(1, 1, { vertical: "banking" }))), t("la misma categoría no es nada", (d) => cambia(d, 4, edita(1, 1, { vertical: "fitness" }))),
  t("quitar el nombre no", (d) => cambia(d, 4, edita(1, 1, { name: null }))), t("atributos ajenos", (d) => cambia(d, 4, edita(1, 1, { attributes: { otra: 1 } }))), t("slug de otro", (d) => cambia(d, 4, edita(1, 1, { slug: "foto-uno" }))),
  t("cambiar todo", (d) => cambia(d, 5, edita(1, 1, { name: " Otro  nombre ", slug: "otro-nombre", phone: "8888 7777", email: null, website: "", addressLine: null, locality: 5, adminArea2: "Flores", lat: null, lng: null }))), ...comoQuedo(1),
  t("publicar sin estado", (d) => cambia(d, 6, estado(1, 2, null))), t("estado que no es", (d) => cambia(d, 6, estado(1, 2, "abierto"))), t("el que ya tiene", (d) => cambia(d, 6, estado(1, 2, "draft"))), t("publicar", (d) => cambia(d, 6, estado(1, 2, "published"))),
  ...[undefined, null, "x", {}, Array.from({ length: 29 }, () => dia(1, "08:00", "09:00"))].slice(1).map((h, i) => t(`horario mal pedido ${i}`, (d) => cambia(d, 7, horario(1, 3, h)))),
  ...[[dia(1, "08:00", "08:00")], [dia(7, "08:00", "09:00")], [dia(1, "25:00", "09:00")], [dia(1, "08:00")], [dia("x", "08:00", "09:00")], [1], [0, 1, 2, 3, 4].map((i) => dia(1, `0${i}:00`, `0${i}:30`))].map((h, i) => t(`horario que no va ${i}`, (d) => cambia(d, 7, horario(1, 3, h)))),
  t("el horario", (d) => cambia(d, 8, horario(1, 3, [dia(2, "13:00", "18:00"), dia(1, "08:00", "17:00"), dia(2, "08:00", "12:00")]))), ...comoQuedo(1),
  t("otro horario", (d) => cambia(d, 9, horario(1, 4, [dia(2, "09:00", "11:00"), dia(5, "20:00", "02:00")]))), t("cómo quedó el horario", (d) => d.from("dir_place_hours").select("weekday,seq,opens,closes").eq("place_id", NP(1)).order("weekday")),
  t("sin decir horas se quitan", (d) => cambia(d, 10, horario(1, 5))), t("ya sin horario", (d) => d.from("dir_place_hours").select("weekday").eq("place_id", NP(1))),
  t("verificar sin ser equipo", (d) => cambia(d, 11, nivel(1, 6, "verified", "osm"))), t("el nivel que ya tiene", (d) => cambia(d, 11, nivel(1, 6, "unverified"))), t("nivel que no es", (d) => cambia(d, 11, nivel(1, 6, "oro"))), t("verificar", (d) => cambia(d, 11, nivel(1, 6, "license_verified"))),
  t("quitarlo", (d) => cambia(d, 12, estado(1, 7, "removed"))), t("no se vuelve a publicar", (d) => cambia(d, 13, estado(1, 8, "published"))), t("esconderlo sí", (d) => cambia(d, 14, estado(1, 8, "hidden"))), ...comoQuedo(1),
  t("el importador sin archivo", (d) => cambia(d, 15, alta(2, { phone: "22225555" }, { lean: true, verificationLevel: "imported", source: { id: "osm", ref: "n/2" } }), IMPORTADOR)), t("otra vez ya está", (d) => cambia(d, 15, alta(2, { phone: "22225555" }, { lean: true, verificationLevel: "imported", source: { id: "osm", ref: "n/2" } }), IMPORTADOR)),
  t("el importador cambia", (d) => cambia(d, 16, edita(2, 1, { name: "Dos" }, { lean: true }), IMPORTADOR)), t("de otro no vale lean", (d) => cambia(d, 17, edita(2, 2, { name: "Dos B" }, { lean: true }))), ...comoQuedo(2),
  t("dos sin teléfono publicados", (d) => d.from("dir_places").select("slug,phone,email").not("phone", "is", null).in("id", [NP(1), NP(2)]).order("slug")),
];

// How a business is born and what its owner changes of it, as /api/negocio/crear, the request with documents, the panel of the team and "Mi negocio" call them. DOS is a new person.
const DOS = uid(21), TRES = uid(22), CUARTO = uid(23), lugarDe = (n) => uid(7500 + n);
const nuevo = (n, mas = {}) => ({ name: `Propio ${n}`, slug: `propio-${n}`, vertical: "fitness", adminArea1: "Heredia", adminArea2: "Belén", phone: "2222 1111", ...mas });
const propio = (d, n, place = {}, mas = {}, who = DOS) => dias(d.rpc("dir_place_owner_create", { p_actor: who, p_input: { actionId: A(5000 + n), claimId: A(5200 + n), placeId: lugarDe(n), place: nuevo(n, place), ...mas } }));
const pideAlta = (d, n, place = {}, mas = {}, who = TRES) => dias(d.rpc("dir_place_self_signup", { p_actor: who, p_input: { actionId: A(5400 + n), claimId: A(5600 + n), placeId: lugarDe(20 + n), method: "document_review", place: nuevo(20 + n, place), ...mas } }));
const delEquipo = (d, n, place = {}, mas = {}, who = JEFE) => d.rpc("dir_admin_place_create", { p_actor: who, p_input: { actionId: A(5800 + n), place: { name: `Del Equipo ${n}`, vertical: "fitness", adminArea2: "Barva", ...place }, ...mas } });
const corrige = (d, n, input, who = DOS, member = null) => d.rpc("dir_owner_place_update", { p_actor: who, p_member: member, p_input: { actionId: A(6000 + n), placeId: lugarDe(1), ...input } });
const contacto = (d, n, revision, place, who) => corrige(d, n, { revision, action: "contact", place }, who);
const atributos = (d, n, revision, attributes, who = DOS, place = lugarDe(1)) => d.rpc("dir_owner_place_attributes_write", { p_actor: who, p_member: null, p_input: { actionId: A(6200 + n), placeId: place, revision, attributes } });
const aTel = (d, n, huella = "a", who = DOS, mas = {}) => d.rpc("dir_owner_phone_send_code", { p_actor: who, p_input: { placeId: lugarDe(n), codeHash: huella.repeat(64), ...mas } });
const delTel = (d, n, huella = "a", who = DOS, mas = {}) => d.rpc("dir_owner_phone_verify", { p_actor: who, p_input: { placeId: lugarDe(n), codeHash: huella.repeat(64), ...mas } });
// The id of the place that the team creates with the action A(5807), as dir_derived_uuid makes it.
const FARMACIA = createHash("md5").update(`ccr-dir:${A(5807)}:place`).digest("hex").replace(/^(.{8})(.{4}).(.{3}).(.{3})(.{12}).*/, "$1-$2-4$3-8$4-$5");
const permiso = (d, n, mas = {}, who = JEFE) => d.rpc("dir_admin_pharmacy_verify", { p_actor: who, p_input: { actionId: A(6600 + n), placeId: FARMACIA, revision: 2, permitNumber: "PS-123", evidence: { kind: "document", reference: " Permiso 123 ", note: "  " }, ...mas } });
const todoDe = (id, nombre) => [
  t(`el lugar de ${nombre}`, (d) => d.from("dir_places").select("slug,name,phone,website,email,address_line,attributes,status,verification_level,revision,claim_status").eq("id", id)),
  t(`el horario de ${nombre}`, (d) => d.from("dir_place_hours").select("weekday,seq,opens,closes").eq("place_id", id).order("weekday").order("seq")),
  t(`la historia de ${nombre}`, (d) => d.from("dir_place_history").select("actor_id,action,revision,before,after").eq("place_id", id).order("revision")),
  t(`quién maneja ${nombre}`, (d) => d.from("dir_place_managers").select("id,user_id,role,status,claim_id,granted_by").eq("place_id", id)),
  t(`los reclamos de ${nombre}`, (d) => d.from("dir_place_claims").select("id,claimant_id,method,status,self_signup,note,evidence").eq("place_id", id)),
];
const ALTAS = [
  ...["anon", "ana", "luis", "eva"].flatMap((who) => [t("crear el propio no", (d) => propio(d, 1), who), t("pedir el alta no", (d) => pideAlta(d, 1), who), t("crear del equipo no", (d) => delEquipo(d, 1), who), t("corregir lo propio no", (d) => contacto(d, 1, 1, { phone: "1" }), who), t("atributos no", (d) => atributos(d, 1, 1, { sinpe: true }), who)]),
  t("propio sin persona", (d) => propio(d, 1, {}, {}, null)), ...[{ actionId: "x" }, { claimId: null }, { placeId: "x" }, { place: null }, { hours: {} }, { otra: 1 }].map((m, i) => t(`propio mal pedido ${i}`, (d) => propio(d, 1, {}, m))),
  t("propio con un teléfono malo", (d) => propio(d, 1, { phone: "abc" })), t("propio con el id de otro lugar", (d) => propio(d, 1, {}, { placeId: P(1) })),
  t("el propio", (d) => propio(d, 1, {}, { hours: [dia(1, "08:00", "17:00")] })), t("el propio otra vez", (d) => propio(d, 1, {}, { hours: [dia(1, "08:00", "17:00")] })), t("ese pedido cambiado", (d) => propio(d, 1)),
  ...todoDe(lugarDe(1), "el propio"),
  t("el mismo nombre suyo", (d) => propio(d, 2, { name: " propio  1 " })), 
  t("el segundo", (d) => propio(d, 2, {}, { hours: [] })), t("el tercero", (d) => propio(d, 3)), t("el cuarto del día no", (d) => propio(d, 4)),
  t("alta sin persona", (d) => pideAlta(d, 1, {}, {}, null)), ...[{ method: "email_listed" }, { note: 5 }, { note: "x".repeat(1001) }, { otra: 1 }, { place: [1] }].map((m, i) => t(`alta mal pedida ${i}`, (d) => pideAlta(d, 1, {}, m))),
  t("alta con prueba que no es", (d) => pideAlta(d, 1, {}, { evidence: { otra: 1 } })), t("alta parecida por cantón", (d) => pideAlta(d, 1, { name: "Propio 1" })),
  t("el alta", (d) => pideAlta(d, 1, { lat: 10, lng: -84.1 }, { note: "  Somos   nosotros " })), t("el alta otra vez", (d) => pideAlta(d, 1, { lat: 10, lng: -84.1 }, { note: "  Somos   nosotros " })), ...todoDe(lugarDe(21), "el alta"),
  t("alta parecida por cercanía", (d) => pideAlta(d, 2, { name: "Propio 21", adminArea2: "Otra", lat: 10.0001, lng: -84.1001 })), t("el alta segunda", (d) => pideAlta(d, 2)), t("el alta tercera", (d) => pideAlta(d, 3, {}, { method: "hacienda_juridica", evidence: { hacienda: { cedula: "3101000000", officialName: "Sociedad", score: 0.9 } } })), t("la cuarta alta no", (d) => pideAlta(d, 4)),
  t("equipo sin persona", (d) => delEquipo(d, 1, {}, {}, null)), ...[{ actionId: "x" }, { place: null }, { hours: null }, { otra: 1 }].map((m, i) => t(`del equipo mal pedido ${i}`, (d) => delEquipo(d, 1, {}, m))),
  t("del equipo con slug", (d) => delEquipo(d, 1, { slug: "x-y" })), t("del equipo con correo", (d) => delEquipo(d, 1, { email: "a@b.cr" })), t("del equipo sin nombre", (d) => delEquipo(d, 1, { name: undefined })), t("del equipo de categoría que no hay", (d) => delEquipo(d, 1, { vertical: "nada" })),
  t("del equipo", (d) => delEquipo(d, 1, { name: "  Gimnasio Ñandú  — El Único ", phone: "2222 0000" }, { hours: [dia(1, "05:00", "22:00")] })), t("del equipo otra vez", (d) => delEquipo(d, 1, { name: "  Gimnasio Ñandú  — El Único ", phone: "2222 0000" }, { hours: [dia(1, "05:00", "22:00")] })), t("ese del equipo cambiado", (d) => delEquipo(d, 1)),
  t("del equipo de nombre sin letras", (d) => delEquipo(d, 2, { name: "¿?" })), t("ya publicado en el cantón", (d) => propio(d, 8, { name: "gimnasio nandu - el unico", adminArea2: "barva" }, {}, TRES)), t("los del equipo", (d) => d.from("dir_places").select("slug,name,status,revision,phone").eq("slug", "gimnasio-nandu-el-unico-ac7c25")), t("el de sin letras", (d) => d.from("dir_places").select("slug,status,revision").in("slug", ["lugar-e9f510", "lugar-nuevo-1"])),
  // What the owner changes.
  t("corregir sin persona", (d) => contacto(d, 1, 2, { phone: "1" }, null)),
  ...[{ actionId: "x" }, { placeId: null }, { action: "otra" }, { revision: "2" }, { place: {} }, { place: [1] }, { place: { name: "x" } }, { place: { phone: 5 } }, { place: { website: "x".repeat(501) } }, { otra: 1 }, { hours: [] }].map((m, i) => t(`contacto mal pedido ${i}`, (d) => corrige(d, 1, { revision: 2, action: "contact", place: { phone: "2222 2222" }, ...m }))),
  ...[{ hours: null }, { hours: [1] }, { hours: [dia(7, "08:00", "09:00")] }, { hours: [dia(1, "24:00", "09:00")] }, { hours: [dia(1, "8:00", "09:00")] }, { hours: [{ ...dia(1, "08:00", "09:00"), x: 1 }] }, { place: {} }].map((m, i) => t(`horas mal pedidas ${i}`, (d) => corrige(d, 1, { revision: 2, action: "hours", hours: [], ...m }))),
  t("el que no administra", (d) => contacto(d, 1, 2, { phone: "2222 2222" }, LUIS)), t("lugar que no hay", (d) => corrige(d, 1, { revision: 1, action: "hours", hours: [], placeId: uid(999) })), t("revisión pasada", (d) => contacto(d, 1, 1, { phone: "2222 2222" })),
  t("sin permiso en el equipo", (d) => corrige(d, 1, { revision: 4, action: "hours", hours: [] }, DOS, EVA)),
  t("su contacto", (d) => contacto(d, 2, 4, { phone: " 2222 3333 ", website: "https://propio.test", email: "Yo@Propio.test", addressLine: "Calle 1" })), t("su contacto otra vez", (d) => contacto(d, 2, 4, { phone: " 2222 3333 ", website: "https://propio.test", email: "Yo@Propio.test", addressLine: "Calle 1" })), t("vaciar el sitio", (d) => contacto(d, 3, 5, { website: "  ", email: null })), t("teléfono que no vale", (d) => contacto(d, 4, 6, { phone: "abc" })),
  t("su horario", (d) => corrige(d, 5, { revision: 6, action: "hours", hours: [dia(2, "09:00", "12:00"), dia(0, "10:00", "11:00")] })),
  t("atributos sin persona", (d) => atributos(d, 1, 7, { sinpe: true }, null)), ...[{}, null, [1], { kind: true }, { wifi: true }, { parking: "sí" }].map((a, i) => t(`atributos que no van ${i}`, (d) => atributos(d, 1, 7, a))),
  t("atributos de otro", (d) => atributos(d, 1, 7, { sinpe: true }, LUIS)), t("con sinpe", (d) => atributos(d, 2, 7, { sinpe: true, parking: false })), t("cómo quedó el sinpe", (d) => d.from("dir_places").select("attributes,revision").eq("id", lugarDe(1))),
  t("ese pedido de atributos otra vez", (d) => atributos(d, 2, 7, { sinpe: true, parking: false })), t("sin sinpe", (d) => atributos(d, 3, 8, { sinpe: false, parking: null })), t("sin decir de sinpe", (d) => atributos(d, 4, 9, { sinpe: null, accessible: true })),
  ...todoDe(lugarDe(1), "el propio al final"),
  t("quitar el segundo", (d) => d.rpc("dir_place_mutate", { p_actor: DOS, p_input: { action: "status", actionId: A(6400), placeId: lugarDe(2), revision: 3, status: "removed" } })), t("uno quitado no se corrige", (d) => d.rpc("dir_owner_place_update", { p_actor: DOS, p_member: null, p_input: { actionId: A(6401), placeId: lugarDe(2), revision: 4, action: "hours", hours: [] } })),
  // The code to the phone of a draft of its owner (3 is one of DOS).
  ...["anon", "ana", "eva"].flatMap((who) => [t("pedir el código al teléfono no", (d) => aTel(d, 3), who), t("comprobar el teléfono no", (d) => delTel(d, 3), who), t("permiso de farmacia no", (d) => permiso(d, 1), who)]),
  t("código sin persona", (d) => aTel(d, 3, "a", null)), t("código mal pedido", (d) => aTel(d, 3, "a", DOS, { otra: 1 })), t("huella que no es", (d) => aTel(d, 3, "a", DOS, { codeHash: "x" })), t("código de un lugar que no es suyo", (d) => aTel(d, 3, "a", LUIS)), t("código de uno quitado", (d) => aTel(d, 2)),
  t("comprobar sin pedir", (d) => delTel(d, 3)), t("pedir el código", (d) => dias(aTel(d, 3))), t("otro antes del minuto", (d) => aTel(d, 3, "b")),
  t("código equivocado", (d) => delTel(d, 3, "c")), t("comprobar mal pedido", (d) => delTel(d, 3, "a", DOS, { otra: 1 })), t("comprobar el de otro", (d) => delTel(d, 3, "a", LUIS)),
  t("el código bueno", (d) => delTel(d, 3)), t("el código bueno otra vez", (d) => delTel(d, 3)), t("pedir después de publicado", (d) => aTel(d, 3, "b")), ...todoDe(lugarDe(3), "el del teléfono"),
  t("su código", (d) => d.from("dir_place_phone_checks").select("user_id,otp_hash,otp_attempts,sends").eq("place_id", lugarDe(3))),
  t("la comprobación de otra persona", (d) => d.from("dir_place_phone_checks").insert({ place_id: lugarDe(1), user_id: LUIS }).select("sends")), t("no se le manda código", (d) => aTel(d, 1)),
  t("con código de otra persona", (d) => d.from("dir_place_phone_checks").update({ otp_hash: "a".repeat(64), otp_expires_at: hace(-1) }).eq("place_id", lugarDe(1)).select("sends")), t("no se comprueba el de otra persona", (d) => delTel(d, 1)),
  t("tres códigos hoy", (d) => d.from("dir_place_phone_checks").update({ user_id: DOS, sends: 3 }).eq("place_id", lugarDe(1)).select("sends")), t("el cuarto no", (d) => aTel(d, 1)),
  t("se le quita el primero", (d) => d.from("dir_place_managers").update({ status: "revoked", revoked_at: T, revoke_reason: "staff" }).eq("place_id", lugarDe(1)).select("status")), t("ya sin él no pide código", (d) => aTel(d, 1)),
  t("una farmacia del equipo", (d) => delEquipo(d, 7, { name: "Farmacia Del Equipo", vertical: "pharmacy" })),
  ...[{ actionId: "x" }, { placeId: null }, { revision: "1" }, { evidence: null }, { permitNumber: "a" }, { authority: "x" }, { evidence: { kind: "otra", reference: "abc" } }, { evidence: { kind: "document", reference: "ab" } }, { evidence: { kind: "document", reference: "abc", otra: 1 } }, { otra: 1 }].map((m, i) => t(`permiso mal pedido ${i}`, (d) => permiso(d, 2, m))),
  t("permiso de un lugar que no hay", (d) => permiso(d, 3, { placeId: uid(999) })), t("permiso de lo que no es farmacia", (d) => permiso(d, 4, { placeId: lugarDe(3), revision: 9 })), t("permiso con revisión pasada", (d) => permiso(d, 5, { revision: 1 })),
  t("el permiso", (d) => permiso(d, 1)), t("el permiso otra vez", (d) => permiso(d, 1)), t("ese permiso cambiado", (d) => permiso(d, 1, { permitNumber: "OTRO-1" })),
  t("la farmacia", (d) => d.from("dir_places").select("attributes,status,verification_level,revision").eq("id", FARMACIA)), t("sus permisos", (d) => d.from("dir_place_permits").select("id,permit_number,authority,evidence,verified_by").eq("place_id", FARMACIA)),
  t("una farmacia sin publicar", (d) => propio(d, 9, { name: "Farmacia Propia", vertical: "pharmacy" }, {}, TRES)), t("su permiso la publica", (d) => permiso(d, 6, { placeId: lugarDe(9), revision: 3, authority: "Colegio", evidence: { kind: "inspection", reference: "visita", note: " vista " } })),
  t("la que se publicó", (d) => d.from("dir_places").select("attributes,status,verification_level,revision").eq("id", lugarDe(9))), t("la historia de la que se publicó", (d) => d.from("dir_place_history").select("action,revision,after").eq("place_id", lugarDe(9)).order("revision")), t("su permiso", (d) => d.from("dir_place_permits").select("permit_number,authority,evidence").eq("place_id", lugarDe(9))),
  t("cuatro borradores de antes", (d) => d.from("dir_place_claims").insert([11, 12, 14, 15].map((n) => ({ id: RC(200 + n), place_id: Y(n), claimant_id: CUARTO, method: "owner_created", status: "approved", reviewed_by: JEFE, reviewed_at: T, resolved_at: T, expires_at: T, created_at: "2020-01-01T00:00:00+00:00" }))).select("status")),
  t("el quinto borrador", (d) => propio(d, 30, {}, {}, CUARTO)), t("el sexto no", (d) => propio(d, 31, {}, {}, CUARTO)),
  t("los borradores de la nueva", (d) => d.rpc("dir_account_draft_places", { p_user: DOS })), t("los borradores de la que pidió", (d) => d.rpc("dir_account_draft_places", { p_user: TRES })),
];

// The reports of a place, as src/app/api/lugar/[slug]/reporte and the panel of the team send them.
const RP = (n) => uid(8850 + n), RI = (n) => uid(7_100_000 + n), DECIDE = (n) => uid(7_200_000 + n);
AJENAS.dir_places.push(...[1, 2, 3, 4, 5].map((n) => ({ id: RP(n), slug: `reporte-${n}`, status: n === 3 ? "draft" : "published", claim_status: "unclaimed", vertical_id: "restaurant", verification_level: "unverified", name: `Reporte ${n}`, admin_area_2: "Barva", attributes: { wifi: true, parking: false } })));
const reporta = (d, n, slug = "reporte-1", mas = {}, who = null) => d.rpc("dir_report_create", { p_actor: who, p_slug: slug, p_input: { reportId: RI(n), kind: "wrong_info", message: "  El teléfono no es ese  ", email: null, ...mas } });
const resuelve = (d, n, report, mas = {}, who = JEFE) => d.rpc("dir_report_resolve", { p_actor: who, p_input: { actionId: DECIDE(n), reportId: RI(report), decision: "accept", ...mas } });
const decide = (d, n, report, decision, mas = {}, who = JEFE) => d.rpc("dir_admin_report_resolve", { p_actor: who, p_input: { actionId: DECIDE(n), reportId: RI(report), decision, reason: "  Se comprobó con el lugar  ", ...mas } });
const reporteDe = (d, n) => d.from("dir_places").select("slug,name,phone,status,vertical_id,attributes,revision").eq("id", RP(n));
const REPORTES = [
  ...["anon", "ana", "luis", "eva"].flatMap((who) => [t("reportar no", (d) => reporta(d, 1), who), t("resolver no", (d) => resuelve(d, 1, 1), who), t("decidir no", (d) => decide(d, 2, 1, "reject"), who)]),
  ...[{ reportId: "x" }, { kind: "otra" }, { message: "no" }, { message: "x".repeat(2001) }, { email: "malo" }, { email: `${"a".repeat(250)}@x.cr` }].map((m, i) => t(`reporte mal pedido ${i}`, (d) => reporta(d, 1, "reporte-1", m))),
  t("reporte que no es objeto", (d) => d.rpc("dir_report_create", { p_actor: null, p_slug: "reporte-1", p_input: [1] })), t("reporte de un borrador", (d) => reporta(d, 1, "reporte-3")), t("reporte de lo que no hay", (d) => reporta(d, 1, "nada")),
  t("el reporte", (d) => reporta(d, 1, "reporte-1", { email: " Uno@Correo.test " })), t("el reporte otra vez", (d) => reporta(d, 1, "reporte-1", { email: " Uno@Correo.test " })), t("ese id de reporte cambiado", (d) => reporta(d, 1)),
  t("cuatro más con ese correo", async (d) => { const out = []; for (const n of [2, 3, 4, 5]) out.push((await reporta(d, n, n > 3 ? "reporte-2" : "reporte-1", { email: "uno@correo.test" })).status); return { data: out }; }), t("el sexto de ese correo no", (d) => reporta(d, 6, "reporte-2", { email: "UNO@correo.test" })),
  t("veinte en un lugar", async (d) => { const out = []; for (let n = 0; n < 20; n++) out.push((await reporta(d, 100 + n, "reporte-4")).status); return { data: out }; }), t("el veintiuno no", (d) => reporta(d, 121, "reporte-4")),
  t("con su cuenta, para quitarlo", (d) => reporta(d, 7, "reporte-5", { kind: "removal_request" }, LUIS)),
  // The simple resolution (270).
  t("resolver sin persona", (d) => resuelve(d, 1, 1, {}, null)), ...[{ actionId: "x" }, { decision: "otra" }, { note: "x".repeat(1001) }].map((m, i) => t(`resolver mal pedido ${i}`, (d) => resuelve(d, 1, 1, m))),
  t("resolver lo que no hay", (d) => resuelve(d, 1, 999)), t("rechazar", (d) => resuelve(d, 1, 2, { decision: "reject", note: "  No era  " })), t("rechazar otra vez", (d) => resuelve(d, 1, 2, { decision: "reject", note: "  No era  " })), t("ese pedido cambiado", (d) => resuelve(d, 1, 2)), t("lo ya resuelto", (d) => resuelve(d, 2, 2)),
  t("quitar sin revisión", (d) => resuelve(d, 3, 7)), t("quitar con revisión vieja", (d) => resuelve(d, 3, 7, { revision: 9 })), t("quitar", (d) => resuelve(d, 3, 7, { revision: 1 })), t("el quitado", (d) => reporteDe(d, 5)),
  // The decision of the team (277).
  t("decidir sin persona", (d) => decide(d, 10, 1, "reject", {}, null)), ...[{ actionId: "x" }, { reportId: "x" }, { decision: "otra" }, { reason: "no" }, { reason: undefined }, { otra: 1 }, { place: { name: "x" } }, { vertical: "fitness" }].map((m, i) => t(`decidir mal pedido ${i}`, (d) => decide(d, 10, 1, "reject", m))),
  t("corregir sin datos", (d) => decide(d, 10, 1, "fix", { revision: 1, place: {} })), t("corregir lo que no se puede", (d) => decide(d, 10, 1, "fix", { revision: 1, place: { slug: "x" } })), t("revisión que no es número", (d) => decide(d, 10, 1, "fix", { revision: "1", place: { phone: "2222 9999" } })), t("revisión vieja", (d) => decide(d, 10, 1, "fix", { revision: 9, place: { phone: "2222 9999" } })),
  t("corregir", (d) => decide(d, 10, 1, "fix", { revision: 1, place: { phone: "2222 9999", name: "Reporte Uno Corregido" } })), t("corregir otra vez", (d) => decide(d, 10, 1, "fix", { revision: 1, place: { phone: "2222 9999", name: "Reporte Uno Corregido" } })), t("el corregido", (d) => reporteDe(d, 1)), t("decidir lo resuelto", (d) => decide(d, 11, 1, "reject")),
  t("esconder", (d) => decide(d, 12, 3, "hide", { revision: 2 })), t("el segundo, escondido", (d) => decide(d, 13, 4, "hide", { revision: 1 })), t("esconder lo escondido", (d) => decide(d, 14, 5, "hide", { revision: 2 })), t("cerrar el escondido", (d) => decide(d, 15, 5, "close", { revision: 2 })),
  t("cerrar", (d) => decide(d, 16, 100, "close", { revision: 1 })), t("cerrar lo cerrado", (d) => decide(d, 17, 101, "close", { revision: 2 })),
  t("cambiar a la misma sección", (d) => decide(d, 18, 101, "recategorize", { revision: 2, vertical: "restaurant" })), t("sección apagada", (d) => decide(d, 19, 101, "recategorize", { revision: 2, vertical: "tours" })), t("cambiar de sección", (d) => decide(d, 20, 101, "recategorize", { revision: 2, vertical: "fitness" })), t("el de otra sección", (d) => reporteDe(d, 4)),
  t("quitar del todo", (d) => decide(d, 21, 102, "remove", { revision: 3 })), t("rechazar sin revisión", (d) => decide(d, 22, 103, "reject")), t("lo quitado no se cierra", (d) => decide(d, 23, 104, "close", { revision: 4 })), t("lo quitado", (d) => reporteDe(d, 4)),
  t("la historia del corregido", (d) => d.from("dir_place_history").select("actor_id,action,revision,before,after").eq("place_id", RP(1)).order("revision")),
];

// The reads and the writes that the site and the scripts make with .from(), as they are written there (docs/infra/puerta-de-datos.md). The engine has to answer each one as Supabase does.
/** One place with its province, canton, spot, phone, hours, photo and logo, so the reads by zone have something to answer. */
const ZONA = uid(8950);
AJENAS.dir_places.push({ id: ZONA, slug: "con-zona", status: "published", claim_status: "claimed", vertical_id: "restaurant", verification_level: "claimed", name: "Zona con Todo", admin_area_1: "San José", admin_area_2: "Escazú", lat: 9.92, lng: -84.14, location_precision: "exact", phone: "22221111", attributes: { kind: "soda" } });
(AJENAS.dir_place_hours ??= []).push({ place_id: ZONA, weekday: 1, seq: 0, opens: "08:00:00", closes: "17:00:00" });
(AJENAS.dir_place_media ??= []).push(...[["photo", 951], ["logo", 952]].map(([kind, n]) => ({ id: uid(8000 + n), place_id: ZONA, kind, url: `https://contratacr.com/api/fotos-lugar/${uid(8000 + n)}`, source_id: "osm", origin: "collected", status: "active", sort: 0, revision: 1, photo_store: "supabase", sha256: huella(n), attribution: { source: "website", sourceUrl: "https://zona.example.cr", importer: "collected", sha256: huella(n) }, created_at: T, updated_at: T })));
const q = (name, f) => t(`consulta ${name}`, f);
const IDS = [P(1), P(2), Z(3), RP(1), ZONA], SLUGS = ["foto-uno", "foto-dos", "reporte-1", "con-zona", "reclamo-3", "nada"], places = (d) => d.from("dir_places"), media = (d) => d.from("dir_place_media"), mgr = (d) => d.from("dir_place_managers");
const CONSULTAS = [
  q("yo: fotos con su lugar", (d) => media(d).select("id,status,dir_places(name,slug)").eq("uploader_id", ANA).eq("kind", "photo").neq("status", "removed").order("created_at", { ascending: false }).order("id").limit(12)),
  q("panel: fotos", (d) => media(d).select("id,url,origin,category,caption,created_at,sort").eq("place_id", P(1)).eq("kind", "photo").eq("status", "active").in("origin", ["owner", "user"]).order("created_at", { ascending: false }).order("id").limit(200)),
  q("panel: atributos", (d) => places(d).select("attributes").eq("id", P(1)).maybeSingle()),
  q("panel: logo", (d) => media(d).select("id,url,origin").eq("place_id", P(1)).eq("kind", "logo").eq("status", "active").order("sort", { ascending: true }).order("created_at", { ascending: false }).limit(3)),
  q("ficha: fotos", (d) => media(d).select("url,category,origin,uploader_id").eq("place_id", P(1)).eq("kind", "photo").eq("status", "active").neq("origin", "seed").order("url").limit(200)),
  q("ficha: id", (d) => places(d).select("id,claim_status").eq("slug", "foto-uno").maybeSingle()),
  q("ficha: ninguno", (d) => places(d).select("claim_status").eq("slug", "nada").maybeSingle()),
  q("mapa del sitio", (d) => places(d).select("slug, updated_at").eq("status", "published").eq("vertical_id", "restaurant").order("slug")),
  q("mapa con horario", (d) => places(d).select("slug, updated_at, dir_place_hours!inner(place_id)").eq("status", "published").eq("vertical_id", "restaurant").order("slug")),
  q("mensajes: lugares", (d) => places(d).select("id,slug,vertical_id").in("slug", SLUGS).order("slug")),
  q("mensajes: logos", (d) => media(d).select("place_id,url").in("place_id", IDS).eq("kind", "logo").eq("status", "active").order("sort", { ascending: true }).order("created_at", { ascending: false }).order("url")),
  q("quien administra", (d) => mgr(d).select("place_id,role").eq("user_id", ANA).eq("status", "active").order("place_id")),
  q("lugares de concesionario", (d) => places(d).select("id,name,slug,status").in("id", IDS).eq("vertical_id", "vehicle_dealer").neq("status", "removed")),
  q("cuenta de borradores", (d) => places(d).select("id", { count: "exact", head: true }).in("id", IDS).eq("status", "draft")),
  q("crear: del cantón", (d) => places(d).select("slug,name,vertical_id,locality,admin_area_1,admin_area_2,kind:attributes->>kind").eq("status", "published").ilike("admin_area_2", "escazú").order("slug").limit(400)),
  q("crear: por nombre", (d) => places(d).select("slug,name,vertical_id,locality,admin_area_1,admin_area_2,kind:attributes->>kind").eq("status", "published").or("name_normalized.like.%foto%,name_normalized.like.%reporte%").order("slug").limit(60)),
  q("buscar negocio", (d) => places(d).select("id,slug,name,vertical_id,locality,admin_area_1,admin_area_2,address_line,claim_status").eq("status", "published").ilike("name_normalized", "%foto%").order("name").order("id").limit(8)),
  q("buscar: fotos", (d) => media(d).select("place_id,kind,url,origin,sort").in("place_id", IDS).eq("status", "active").or("kind.eq.logo,origin.in.(owner,user)").order("sort", { ascending: true }).order("url")),
  q("respuestas: administra", (d) => mgr(d).select("id").eq("place_id", P(1)).eq("user_id", ANA).eq("status", "active").maybeSingle()),
  q("equipo: buscar", (d) => places(d).select("id,slug,name,vertical_id,status,claim_status,verification_level,locality,admin_area_1,admin_area_2,rating_avg,rating_count,updated_at").ilike("name_normalized", "%foto%").order("name").order("id").limit(25)),
  q("equipo: encargados", (d) => mgr(d).select("place_id,user_id,role").in("place_id", IDS).eq("status", "active").order("place_id").order("user_id")),
  q("equipo: documento", (d) => d.from("dir_claim_uploads").select("mime").eq("path", "nada").maybeSingle()),
  q("salud: reclamos", (d) => d.from("dir_place_claims").select("id", { count: "exact", head: true }).eq("status", "open").in("method", ["document_review", "hacienda_juridica"]).lt("created_at", cuando(100_000))),
  q("salud: fotos", (d) => media(d).select("id", { count: "exact", head: true }).eq("status", "pending").neq("origin", "seed")),
  q("aviso: encargados", (d) => mgr(d).select("user_id").eq("place_id", P(1)).eq("status", "active").order("user_id").limit(5)),
  q("aviso: nombre", (d) => places(d).select("name").eq("id", P(1)).maybeSingle()),
  q("documentos: publicado", (d) => places(d).select("id").eq("slug", "foto-uno").eq("status", "published").maybeSingle()),
  q("pregunta: su lugar", (d) => d.from("dir_questions").select("dir_places!inner(slug)").eq("id", uid(1)).maybeSingle()),
  q("respuesta: su lugar", (d) => d.from("dir_answers").select("dir_questions!inner(dir_places!inner(slug))").eq("id", uid(1)).maybeSingle()),
  q("preguntas: lugar de su encargado", (d) => places(d).select("id,name,dir_place_managers!inner(user_id,status)").eq("slug", "foto-uno").eq("dir_place_managers.user_id", ANA).eq("dir_place_managers.status", "active").maybeSingle()),
  q("reseña: su lugar", (d) => d.from("dir_reviews").select("dir_places!inner(slug)").eq("id", R).maybeSingle()),
  q("yo: reseñas con su lugar", (d) => d.from("dir_reviews").select("id,rating,comment,created_at,revision,owner_reply,owner_reply_status,dir_places(name,slug)").eq("author_id", LUIS).eq("moderation_status", "published").order("created_at", { ascending: false }).limit(50)),
  q("fotos: estado", (d) => media(d).select("status,photo_store,path_1600,path_800,path_320").eq("id", M(1)).maybeSingle()),
  q("fotos: portada", (d) => media(d).select("id,category").eq("id", M(1)).eq("place_id", P(1)).eq("kind", "photo").eq("origin", "owner").eq("status", "active").maybeSingle()),
  q("fotos: quitar portada", (d) => media(d).update({ sort: 0 }).eq("place_id", P(1)).eq("kind", "photo").eq("origin", "owner").lt("sort", 0)),
  q("fotos: poner portada", (d) => media(d).update({ sort: -1, updated_at: cuando(200_000) }).eq("id", M(1)).eq("place_id", P(1))),
  q("fotos: hacer logo", (d) => media(d).update({ kind: "logo", sort: 0, updated_at: cuando(200_001) }).eq("id", M(1)).eq("place_id", P(1)).eq("origin", "owner").eq("status", "active").select("id")),
  q("fotos: otros logos", (d) => media(d).select("id").eq("place_id", P(1)).eq("kind", "logo").eq("origin", "owner").eq("status", "active").neq("id", M(1)).order("id").limit(10)),
  q("reseñas: el lugar", (d) => places(d).select("id,name,vertical_id,attributes").eq("slug", "foto-uno").maybeSingle()),
  q("teléfonos por comprobar", (d) => places(d).select("slug,name,vertical_id,phone,verification_level,claim_status").eq("status", "published").not("phone", "is", null).order("slug").range(0, 999)),
  q("bloque de búsqueda", (d) => places(d).select("id,vertical_id,name_normalized", { count: "exact" }).eq("status", "published").order("id").limit(50)),
  q("cifras: negocios", (d) => places(d).select("id", { count: "exact", head: true })),
  q("cifras: reclamos", (d) => d.from("dir_place_claims").select("id", { count: "exact", head: true }).gte("created_at", cuando(-100_000))),
  q("cifras: nombres", (d) => places(d).select("id, slug, name, vertical_id").in("id", IDS).order("id").range(0, 2)),
  q("tarjetas: lugares", (d) => places(d).select("id,slug,vertical_id,website").in("slug", SLUGS).in("status", ["published", "closed_permanently"]).order("slug")),
  q("tarjetas: fotos", (d) => media(d).select("place_id,url,sort,created_at,category").in("place_id", IDS).eq("kind", "photo").eq("status", "active").neq("origin", "seed").order("sort", { ascending: true }).order("created_at", { ascending: false }).order("url").limit(60)),
  q("tarjetas: horario", (d) => d.from("dir_place_hours").select("place_id,weekday,opens,closes").in("place_id", IDS).order("place_id").order("weekday").order("opens").limit(105)),
  q("reclamos abiertos", (d) => d.from("dir_place_claims").select("place_id,status,method").eq("claimant_id", ANA).in("status", ["open", "code_sent"]).order("created_at", { ascending: false }).limit(5)),
  q("reclamo de un lugar", (d) => d.from("dir_place_claims").select("id,method").eq("place_id", Z(1)).eq("claimant_id", ANA).in("status", ["open", "code_sent"]).in("method", ["email_domain", "phone_sms"]).limit(1).maybeSingle()),
  q("cerca: caja", (d) => places(d).select("slug,lat,lng").eq("vertical_id", "restaurant").eq("status", "published").gte("lat", 9).lte("lat", 11).gte("lng", -85).lte("lng", -83).order("slug").limit(500)),
  q("cerca: con foto", (d) => places(d).select("slug,name,phone,dir_place_media!inner(id)").eq("dir_place_media.status", "active").limit(1, { referencedTable: "dir_place_media" }).eq("vertical_id", "restaurant").eq("status", "published").not("phone", "is", null).eq("admin_area_1", "San José").order("slug")),
  q("enlace viejo", (d) => places(d).select("slug,status").eq("id", P(1)).maybeSingle()),
  q("preguntar: reclamados", (d) => places(d).select("id,slug,name,admin_area_2,attributes").eq("vertical_id", "restaurant").eq("status", "published").eq("claim_status", "claimed").order("id").range(0, 999)),
  q("preguntar: del cantón", (d) => places(d).select("id,slug,name").eq("vertical_id", "restaurant").eq("status", "published").ilike("admin_area_2", "Escazú").order("id").limit(500)),
  q("borradores del equipo", (d) => places(d).select("id,slug,name,vertical_id,admin_area_1,admin_area_2,admin_area_3,address_line,phone,website,attributes,revision,created_at,claim_status").in("id", [Y(11), Y(12), Y(15)]).eq("status", "draft").order("slug").limit(100)),
  q("foto repetida", (d) => media(d).select("id").eq("place_id", P(1)).eq("sha256", VE).in("status", ["pending", "active"]).limit(1)),
  q("instagram: ya traídas", (d) => media(d).select("id").eq("place_id", P(1)).in("status", ["pending", "active"]).in("id", [M(1), M(2)]).order("id")),
  q("avisos en vivo", (d) => mgr(d).select("user_id").in("place_id", IDS).eq("status", "active").order("user_id")),
  // The scripts of the team.
  q("carga: ids", (d) => places(d).select("id,slug").in("id", IDS).order("id")),
  q("carga: estado", (d) => places(d).select("id,slug,name,vertical_id,status,claim_status,verification_level,phone,website,revision").in("slug", SLUGS).order("slug")),
  q("carga: horarios", (d) => d.from("dir_place_hours").select("place_id").in("place_id", IDS).order("place_id")),
  q("carga: fotos", (d) => media(d).select("id,place_id,kind,status,sha256").in("place_id", IDS).order("id")),
  q("guiones: por atribución", (d) => media(d).select("id,place_id,kind,status,path_1600,path_800,path_320,url,attribution").eq("attribution->>importer", "collected").gt("id", M(0)).order("id").limit(200)),
  q("guiones: un logo por huella", (d) => media(d).select("id").eq("kind", "logo").eq("status", "active").eq("attribution->>sha256", VE).limit(1)),
  q("guiones: upsert de logo", (d) => media(d).upsert([{ id: M(900), place_id: P(1), kind: "logo", url: "https://example.cr/logo.png", source_id: "osm", sort: 100, status: "active", origin: "collected", attribution: { source: "website", sourceUrl: "https://zona.example.cr", sha256: VE } }], { onConflict: "id", ignoreDuplicates: true }).select("id")),
  q("guiones: upsert otra vez", (d) => media(d).upsert([{ id: M(900), place_id: P(1), kind: "logo", url: "https://example.cr/logo.png", source_id: "osm", sort: 100, status: "active", origin: "collected", attribution: { source: "website", sourceUrl: "https://zona.example.cr", sha256: VE } }], { onConflict: "id", ignoreDuplicates: true }).select("id")),
  q("guiones: foto", (d) => media(d).insert({ id: M(901), place_id: P(1), kind: "photo", url: "https://example.cr/f.webp", source_id: "osm", origin: "commons", sha256: huella(901), width: 800, height: 600, path_1600: `dir-places/${M(901)}/1600.webp`, path_800: `dir-places/${M(901)}/800.webp`, path_320: `dir-places/${M(901)}/320.webp`, attribution: { source: "wikimedia-commons", license: "CC0", sourceUrl: "https://commons.wikimedia.org/wiki/x", author: "Persona" } })),
  q("guiones: quitar varios", (d) => media(d).update({ status: "removed" }).in("id", [M(900), M(901)])),
  q("guiones: copiada a R2", (d) => media(d).update({ photo_store: "r2" }).eq("id", M(901)).eq("status", "removed").select("id")),
  q("guiones: publicados", (d) => places(d).select("id,slug,name,vertical_id,website,email,verification_level").eq("status", "published").order("id").range(0, 999)),
  q("guiones: con ubicación", (d) => places(d).select("id,slug,vertical_id,lat,lng,location_precision").eq("status", "published").not("lat", "is", null).order("id").range(0, 999)),
];

// The moves between sections (dir_import_reclassify), as osm-reclassify-cleanup and taxonomy-reclassify call it. 1 and 7 move. 2: claimed. 3: somebody manages it. 4: removed. 5: already there. 6: of another section.
const MV = (n) => uid(6300 + n);
AJENAS.dir_places.push(...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: MV(n), slug: `mover-${n}`, status: n === 4 ? "removed" : "published", claim_status: n === 2 ? "claimed" : "unclaimed", vertical_id: n === 5 ? "banking" : n === 6 ? "restaurant" : "fitness", verification_level: "imported", name: `Mover ${n}`, attributes: n === 1 ? { kind: "gym", wifi: true, pool: true } : {} })));
AJENAS.dir_place_managers.push({ id: uid(6350), place_id: MV(3), user_id: ANA, role: "owner", status: "active", granted_by: ANA, claim_id: YA, granted_at: "2020-01-01T00:00:00+00:00" });
AJENAS.dir_place_hours.push({ place_id: MV(1), weekday: 2, seq: 0, opens: "09:00:00", closes: "18:00:00" });
AJENAS.dir_field_provenance.push(...[1, 2, 3, 4, 5, 6, 7].map((n) => ({ id: 900_500 + n, place_id: MV(n), field: "name", source_id: "osm", source_ref: `mv/${n}`, observed_at: T, action_id: uid(6360 + n), recorded_at: T })));
const mueve = (d, n, rows, mas = {}, actor = JEFE) => d.rpc("dir_import_reclassify", { p_actor: actor, p_input: { actionId: uid(6400 + n), sourceId: "osm", from: "fitness", to: "banking", rows, ...mas } });
const refs = (...n) => n.map((x) => ({ ref: `mv/${x}` }));
const movidos = (cols, de = [1, 2, 3, 4, 5, 6, 7]) => (d) => d.from("dir_places").select(cols).in("id", de.map(MV)).order("slug");
const MOVIMIENTOS = [
  ...["anon", "ana", "luis", "eva"].map((who) => t("mover de sección no", (d) => mueve(d, 1, refs(1)), who)),
  t("mover sin persona", (d) => mueve(d, 1, refs(1), {}, null)), t("mover que no es pedido", (d) => d.rpc("dir_import_reclassify", { p_actor: JEFE, p_input: [1] })),
  ...[{ actionId: "x" }, { actionId: null }, { rows: [] }, { rows: "x" }, { rows: null }, { otra: 1 }, { sourceId: "nadie" }, { sourceId: "contratacr" }, { sourceId: undefined }, { from: "nada" }, { to: "tours" }, { to: "fitness" }, { to: undefined }].map((m, i) => t(`mover mal pedido ${i}`, (d) => mueve(d, 1, m.rows === undefined ? refs(1) : m.rows, m))),
  ...[[1], [{ ref: "con espacio" }], [{}], [{ ref: "mv/1", attributes: { otra: 1 } }], [{ ref: "mv/1" }, { ref: "" }]].map((rows, i) => t(`fila que no va ${i}`, (d) => mueve(d, 1, rows))),
  t("nada quedó movido", movidos("slug,vertical_id,revision")),
  t("mover", (d) => mueve(d, 2, [{ ref: "mv/1", attributes: { kind: "atm" } }, ...refs(2, 3, 4, 5, 6), { ref: "mv/99" }, ...refs(1), { ref: "mv/7", attributes: "x" }])), t("el mismo pedido de mover", (d) => mueve(d, 2, [{ ref: "mv/1", attributes: { kind: "atm" } }, ...refs(2, 3, 4, 5, 6), { ref: "mv/99" }, ...refs(1), { ref: "mv/7", attributes: "x" }])),
  t("ese pedido de mover, cambiado", (d) => mueve(d, 2, refs(1))),
  t("cómo quedaron los movidos", movidos("slug,vertical_id,attributes,status,claim_status,revision")),
  t("su historia al moverse", (d) => d.from("dir_place_history").select("action_id,actor_id,action,revision,before,after").in("place_id", [MV(1), MV(7)]).order("revision").order("action_id")),
  t("ya movidos", (d) => mueve(d, 3, refs(1, 7))),
  t("el importador los devuelve sin archivo", (d) => mueve(d, 4, refs(1, 7, 2), { from: "banking", to: "fitness", lean: true }, IMPORTADOR)), t("de otro no vale lean al mover", (d) => mueve(d, 5, refs(1), { lean: true })),
  t("al final de moverse", movidos("slug,vertical_id,attributes,revision")),
];

/** The bulk loads of the importer: stage and commit of places and of their extras, only lean (the one way the scripts call them). */
const L = (n) => uid(9400 + n), CA = (n) => uid(9500 + n);
const carga = (d, fn, n, input, who = IMPORTADOR) => d.rpc(fn, { p_actor: who, p_input: input === undefined ? { actionId: CA(n), lean: true } : input });
const prepara = (d, n, lote, rows, mas = {}, who = IMPORTADOR) => carga(d, "dir_import_stage", n, { actionId: CA(n), batchId: L(lote), sourceId: "osm", fileName: "a.geojson", fileSha256: huella(lote), rows, lean: true, ...mas }, who);
const carga1 = (d, n, lote, mas = {}, who = IMPORTADOR) => carga(d, "dir_import_commit", n, { actionId: CA(n), batchId: L(lote), publish: true, lean: true, ...mas }, who);
const extras = (d, n, lote, rows, mas = {}) => carga(d, "dir_import_extras_stage", n, { actionId: CA(n), batchId: L(lote), sourceId: "osm", fileName: "e.json", fileSha256: huella(lote), rows, lean: true, ...mas });
const cargaExtras = (d, n, lote) => carga(d, "dir_import_extras_commit", n, { actionId: CA(n), batchId: L(lote), lean: true });
const punto = (ref, name, lat, lng, mas = {}) => ({ ref, vertical: "banking", name, lat, lng, ...mas });
const CAJEROS = [
  punto("carga/1", "Cajero Uno", 9.91, -84.01, { adminArea1: " San José ", adminArea2: "Escazú", locality: "Centro", addressLine: "x".repeat(320), phone: " 2222-0001 ", attributes: { kind: "atm" } }),
  punto("carga/2", "Cajero Dos", 9.92, -84.02, { locationPrecision: "street", attributes: { otra: 1 }, phone: "no es" }), punto("carga/3", "Cajero Tres", 9.9300004, -84.03),
  punto("carga/1", "Otro Nombre", 9.94, -84.04), punto("carga/4", "Cajero Uno", 9.9101, -84.0101), punto("carga/5", "Cajero Uno", 9.99, -84.01),
  punto("carga/6", "X", 9.9, -84), punto("carga/7", "Sección cerrada", 9.9, -84, { vertical: "tours" }), punto("carga/8", "Sin número", "9.9", -84), punto("carga/9", "Lejísimos", 99, -84), punto("carga/10", "En otro país", 19.4, -99.1),
  { ref: "carga/11", vertical: "banking", name: "Nulo", lat: null, lng: -84 }, punto("carga/12", "Ñandú & Café İ", 9.95, -84.05), punto("carga/13", "¡¡!!", 9.96, -84.06),
];
/** The places of the loads by their slug, as the commit makes it: by name would walk the whole table (tamano.test.mjs). */
const slugDeCarga = (name, ref) => `${name}-${createHash("md5").update(`osm:${ref}:0`).digest("hex").slice(0, 6)}`;
const DE_LAS_CARGAS = [["cajero-uno", "carga/1"], ["cajero-dos", "carga/2"], ["cajero-tres", "carga/3"], ["nandu-cafe-i", "carga/12"], ["cajero-nuevo", "carga/22"]].map(([n, r]) => slugDeCarga(n, r));
const cargados = (cols) => async (d) => d.from("dir_places").select(cols).in("slug", DE_LAS_CARGAS).order("slug");
const idDe = async (d, slug) => (await d.from("dir_places").select("id,revision").eq("slug", slugDeCarga(slug, slug === "cajero-uno" ? "carga/1" : "carga/2")).single()).data;
const filasExtra = [
  { ref: "carga/1", hoursRaw: "Mo-Fr 08:00-17:00", hours: [1, 2].map((weekday) => ({ weekday, opens: "08:00", closes: "17:00" })), websiteRaw: "https://uno.test", website: "https://uno.test", emailRaw: "Hola@Uno.test", email: "hola@uno.test", emailEditedAt: "2024-03-02T10:00:00Z" },
  { ref: "carga/2", hoursRaw: "raro", websiteRaw: "no es", emailRaw: "tampoco" }, { ref: "carga/3", hoursRaw: "24h", hours: [{ weekday: 0, opens: "00:00", closes: "24:00" }, { weekday: 9, opens: "08:00", closes: "09:00" }], websiteRaw: "x", website: "https://tres.test" },
  { ref: "carga/99", websiteRaw: "https://nadie.test", website: "https://nadie.test" }, { ref: "carga/12", emailRaw: "a@b.cr", email: "a@b.cr" },
];
const tc = (name, ...rest) => t(`carga: ${name}`, ...rest);
const CARGAS = [
  ...["anon", "ana", "luis", "eva"].flatMap((who) => ["dir_import_stage", "dir_import_commit", "dir_import_extras_stage", "dir_import_extras_commit"].map((fn) => tc(`cargar no ${fn}`, (d) => carga(d, fn, 1), who))),
  ...["anon", "ana", "luis", "eva"].flatMap((who) => ["dir_import_batches", "dir_import_rows", "dir_import_extra_batches", "dir_import_extra_rows"].map((x) => tc(`ver ${x} no`, (d) => d.from(x).selectc("*").limit(1), who))),
  ...[{ actionId: "x" }, { batchId: null }, { rows: [] }, { rows: "x" }, { sourceId: "nadie" }, { sourceId: "contratacr" }].map((m, i) => tc(`carga mal pedida ${i}`, (d) => prepara(d, 2, 1, CAJEROS, m))),
  ...[[1], [{ ref: "con espacio" }], [{}], [{ ref: "ok/1", locationPrecision: "cerca" }]].map((rows, i) => tc(`fila de carga que no va ${i}`, (d) => prepara(d, 3, 1, rows))),
  tc("preparar", (d) => prepara(d, 4, 1, CAJEROS)), tc("las filas preparadas", (d) => d.from("dir_import_rows").selectc("row_no,source_ref,vertical_id,name,name_normalized,admin_area_1,address_line,lat,lng,location_precision,phone,attributes,status,reason,duplicate_of_row").eq("batch_id", L(1)).order("row_no")),
  tc("el mismo archivo y parte otra vez", (d) => prepara(d, 5, 2, CAJEROS, { fileSha256: huella(1) })),
  tc("cargar un lote que no hay", (d) => carga1(d, 6, 99)), tc("publicar que no es sí ni no", (d) => carga1(d, 6, 1, { publish: "quizá" })),
  tc("cargar", (d) => carga1(d, 7, 1)), tc("ya decidido", (d) => carga1(d, 8, 1)), tc("las filas salen", (d) => d.from("dir_import_rows").selectc("row_no").eq("batch_id", L(1))),
  tc("el lote queda", (d) => d.from("dir_import_batches").selectc("source_id,file_name,part,status,row_count,created_by,action_id,committed_by").eq("id", L(1))),
  tc("lo cargado", cargados("slug,name,vertical_id,status,verification_level,revision,admin_area_1,admin_area_2,locality,address_line,lat,lng,location_precision,phone,attributes")),
  tc("quitan uno", async (d) => { const p = await idDe(d, "cajero-dos"); return d.rpc("dir_place_mutate", { p_actor: JEFE, p_input: { actionId: CA(9), placeId: p.id, revision: p.revision, action: "status", status: "removed" } }).then((r) => ({ ...r, data: r.data?.status })); }),
  tc("otra carga del mismo lugar", (d) => prepara(d, 10, 3, [punto("carga/1", "Cajero Uno", 9.91, -84.01), punto("carga/2", "Cajero Dos", 9.92, -84.02), punto("carga/20", "Cajero Uno", 9.9101, -84.0101), punto("carga/21", "Cajero Dos", 9.9201, -84.0201), punto("carga/22", "Cajero Nuevo", 9.97, -84.07), punto("carga/23", "Cajero Tres", 9.93, -84.03, { vertical: "fitness" })])),
  tc("sin publicar", (d) => carga1(d, 11, 3, { publish: false })), tc("quedó en borrador", cargados("slug,status,revision")),
  ...[{ sourceId: "contratacr" }, { rows: [1] }, { rows: [{ ref: "a b" }] }, { rows: [{ ref: "r/1" }] }, { rows: [{ ref: "r/1", websiteRaw: "x" }, { ref: "r/1", websiteRaw: "y" }] }, { rows: [{ ref: "r/1", emailRaw: "a@b.cr", emailEditedAt: "ayer" }] }].map((m, i) => tc(`extras mal pedidos ${i}`, (d) => extras(d, 12, 4, filasExtra, m))),
  tc("preparar extras", (d) => extras(d, 13, 4, filasExtra)), tc("las filas de extras", (d) => d.from("dir_import_extra_rows").selectc("row_no,source_ref,hours_raw,hours,website,email,email_edited_at,hours_status,website_status,email_status").eq("batch_id", L(4)).order("row_no")),
  tc("cargar extras", (d) => cargaExtras(d, 14, 4)), tc("extras ya decididos", (d) => cargaExtras(d, 15, 4)), tc("los extras salen", (d) => d.from("dir_import_extra_rows").selectc("row_no").eq("batch_id", L(4))),
  tc("con sus extras", cargados("slug,website,email,revision")),
  tc("sus horas", async (d) => d.from("dir_place_hours").selectc("weekday,seq,opens,closes").eq("place_id", (await idDe(d, "cajero-uno")).id).order("weekday").order("seq")),
  tc("extras otra vez", (d) => extras(d, 16, 5, filasExtra)), tc("no cambian nada", (d) => cargaExtras(d, 17, 5)),
  tc("extras del que ya se editó", async (d) => { const p = await idDe(d, "cajero-uno"); await d.rpc("dir_place_mutate", { p_actor: JEFE, p_input: { actionId: CA(18), placeId: p.id, revision: p.revision, action: "update", place: { website: "https://mio.test" }, source: { id: "owner" } } }); await extras(d, 19, 6, [{ ...filasExtra[0], website: "https://otro.test" }]); return cargaExtras(d, 20, 6); }),
  tc("extras de uno quitado y uno reclamado", async (d) => { await extras(d, 21, 7, [{ ref: "carga/2", websiteRaw: "x", website: "https://quitado.test" }, { ref: "carga/30", websiteRaw: "x", website: "https://reclamado.test" }]); return cargaExtras(d, 22, 7); }),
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
  ...LUGAR_Y_ENCARGADOS,
  ...RECLAMO_EN_EL_LUGAR,
  ...RECLAMOS,
  ...LUGAR_ENTERO,
  ...MOVIMIENTOS,
  ...CARGAS,
  ...ALTAS,
  ...REPORTES,
  ...CONSULTAS,
];
export const TABLAS = [["dir_place_media", "id"], ["dir_place_media_flags", "id"], ["dir_claim_uploads", "path"], ["dir_place_managers", "id"]];
const I = "negocios/index.ts", TB = "negocios/tablas.ts";
export const CAMBIOS = [["negocios/encargados.ts", "if(!mio)throw", "if(false)throw"], ["negocios/encargados.ts", "if(mio.role!=='owner')throw", "if(false)throw"], ["negocios/encargados.ts", "if(suyo.role==='owner')throw", "if(false)throw"], ["negocios/encargados.ts", "if(mio.role!=='owner'&&otra!==p_actor)", "if(false)"], ["negocios/encargados.ts", ">=TOPE)", ">=99)"],
  ["negocios/encargados.ts", ">NIVELES.indexOf(String(p.verification_level))?", ">-2?"], ["negocios/encargados.ts", "revision:Number(p.revision)+1,updated_at:c.ahora});\n if(nivel", "revision:Number(p.revision),updated_at:c.ahora});\n if(nivel"], [TB, "||v.status==='revoked')throw", ")throw"], [TB, "permisos:{service_role:{select:true,insert:true,delete:true}}", "permisos:{service_role:{select:true,insert:true,delete:true},authenticated:{select:true}}"], [TB, "!unoDe(['create','update','status','hours','verify','report'],f.action)?", "false?"],
  ["filtros.ts", "throw new Falla('42501',`permission denied for table ${t.alla??t.nombre}`);", ""], ["motor.ts", "if(!f.pueden.includes(quien.rol))", "if(false)"], [I, "if(!p||!await publico(c.fuera,p))throw new Falla('P0002','Place not found');", ""], [I, "v.requires_license!==true||", "true||"],
  [I, "else propia=p.claim_status==='claimed'&&", "else propia="], [I, "if(propia)throw", "if(false)throw"], [I, "&author_id=eq.${humano}", ""], [I, ">=TOPES.resena", ">=99"], [I, ">=TOPES.dia", ">=999"], [I, ">=TOPES.lugar", ">=999"], [I, "if(!puede)", "if(false)"], [I, "||m.origin==='seed'||!['pending'", "||!['pending'"],
  [I, "if(actor!==null&&m.uploader_id===actor)", "if(false)"], [I, ">=TOPES.denuncias", ">=99"], [I, "if(m.uploader_id===actor||await maneja(c.fuera,m.place_id,actor))", "if(false)"], [I, "!==exp)throw", "===99)throw"], [I, "and m.origin<>'seed' and ${filtro}", "and ${filtro}"],
  [TB, "||f.uploader_id!==null)))return false;", "||true)))return false;"], ["directorio.ts", "if(canonica(r.input)!==canonica(input))", "if(false)"],
  ...[["if(!r||r.claimant_id!==actor)", "if(!r)"], ["if(r.claimant_id===p_actor)throw", "if(false)throw"], ["user_id:p_actor,status:'active'})).length)throw", "user_id:p_actor,status:'x'})).length)throw"], ["user_id:actor,status:'active'})).length)throw", "user_id:actor,status:'x'})).length)throw"],
    ["and t.claimant_id=?2`).bind(p_claim,p_actor)", "and ?2 is not null`).bind(p_claim,p_actor)"], ["van>=5", "van>=99"], ["otp_sends)>=3", "otp_sends)>=9"], ["c.ms-60_000", "c.ms-0"], [")>=5||await", ")>=99||await"], [">=3)\n  throw", ">=99)\n  throw"], ["u.uploader_id===p_actor&&", ""]].map(([a, b]) => ["negocios/reclamos.ts", a, b]),
  ...[["(c.method='owner_created' or c.self_signup=1)", "1"], ["and o.status in('open','code_sent')) order", "and 0) order"], ["!siguen.has(f.claimant_id)", "true"]].map(([a, b]) => ["negocios/aqui.ts", a, b]),
  ...[["'owner_created' and t.created_at>?2\",p_actor,c.hace(DIA))>=3", "'owner_created' and t.created_at>?2\",p_actor,c.hace(DIA))>=9"], ["x.status==='published'&&", ""], ["x.estado==='draft'&&", "false&&"], ["<0.0007&&", "<0&&"], ["canonico(a.input)!==canonico(i)", "false"], ["||'slug' in pl", ""]].map(([a, b]) => ["negocios/altas.ts", a, b]),
  ...[["!['published','draft','hidden'].includes(String(p.status))", "false"], ["await editable(c,p_actor,p_member,pid);\n const r=", "const r="], ["x!=='sinpe'", "true"], ["!llaves.includes(k)||", ""], ["letras(v)>500", "false"]].map(([a, b]) => ["negocios/duenno.ts", a, b]),
  ...[["if(p.status!=='draft')throw pendiente();\n if(!await", "if(!await"], ["if(van>=3)", "if(van>=9)"], ["c.ms-60_000", "c.ms-0"], ["if(k&&k.user_id!==actor)", "if(false)"], ["if(k.otp_hash!==huella)", "if(false)"], ["!k||k.user_id!==actor||", "!k||"], ["p.vertical_id!=='pharmacy'", "false"], ["if(suyas.some(m=>m.claim_id===r.id))", "if(true)"]].map(([a, b]) => ["negocios/comprobaciones.ts", a, b]),
  ["negocios/altas.ts", "x.estado==='draft').length>=5", "x.estado==='draft').length>=99"],
  ...[["if(p.revision!==rev)throw", "if(false)throw"], ["if(p||rev!==0)throw", "if(false)throw"], ["ds.allows_phone!==true&&", "false&&"], ["ds.kind!=='staff')", "false)"], ["if(p!.status==='removed'&&", "if(false&&"], ["!llaves.includes(k)", "false"], ["&&p_actor===IMPORTADOR", ""], ["throw invalido('The vertical of a place cannot change')", "void 0"]].map(([a, b]) => ["negocios/lugar.ts", a, b]),
  ...[["p.claim_status!=='unclaimed'||", ""], ["||conDuenno.has(String(p.id))", ""], ["p.status==='removed'?'removed':", ""], ["llaves.includes(k)))", "true))"], ["||Object.keys(dados).some(x=>!llaves.includes(x))", ""], ["&&p_actor===IMPORTADOR", ""], ["!ds||!['osm','official','partner'].includes(String(ds.kind))", "!ds"]].map(([a, b]) => ["negocios/importar.ts", a, b]),
  ...[["ya.status==='removed'?'removed_by_request'", "false?'removed_by_request'"], ["x.d<0.075", "x.d<0"], ["else if(misma)", "else if(false)"], ["const pone=/^(true|t|yes|on|1)$/i.test(publica??'')", "const pone=true"], ["prior.status==='removed'?'removed':", "false?'removed':"], ["prior.claim_status!=='unclaimed'||", ""], ["if(!nuestro('website'", "if(false&&!nuestro('website'"], ["b.status!=='staged'", "false"]].map(([a, b]) => ["negocios/importar.ts", a, b]),
  [I, "if(u.uploader_id!==actor||u.claim_id!==cid||", "if("], [I, "if(await c.una(reclamos,{id:cid})||", "if("], [I, "||await c.cuenta(documentos,'t.claim_id=?1 and t.uploader_id<>?2',cid,actor)", ""], [I, ">=TOPES.documentos||", ">=99||"], [I, ">=TOPES.documentosDia", ">=999"], [TB, "clave:['path'],permisos:{service_role:{select:true,insert:true}}", "clave:['path'],permisos:{service_role:{select:true,insert:true,update:true}}"]];
