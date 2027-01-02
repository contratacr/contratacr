// The reviews of professionals, their photos and «Útil» votes, as src/app/api/reviews*, src/lib/reviews and the public profile ask for them. F(0) is the profile of Luis, F(3) the one that moderation holds.
// (review_photo_decide and review_photo_note are not here: in Postgres the first only says that the reviews are in Supabase; tests/datos/moderacion-resenas.test.mjs tries them.)
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const t = (name, f, who = "sitio") => [`reseñas pro: ${name}`, who, f], F = (n) => uid(300 + n), R = (n) => uid(8100 + n), I = (n) => uid(8200 + n), PEDIDO = uid(8300);
const cuando = (n) => `2026-03-${String(10 + (n % 20)).padStart(2, "0")}T10:00:00+00:00`;
const res = (d) => d.from("reviews"), fot = (d) => d.from("review_photos"), vot = (d) => d.from("review_helpful_votes");
const VE = "id,professional_id,client_id,rating,comment,created_at,edited_at,job_title,project_id,whatsapp_contact_id,moderation_status";
const todas = (d) => res(d).select(VE).order("id");
const foto = (n, professionalId, mas = {}) => ({ id: I(n), professionalId, sha256: String(n).repeat(64).slice(0, 64), width: 800, height: 600, path1600: `resenas/${I(n)}/1600.webp`, path800: `resenas/${I(n)}/800.webp`, path320: `resenas/${I(n)}/320.webp`, store: "r2", ...mas });
const pone = (d, p_actor, p_input) => d.rpc("review_photo_add", { p_actor, p_input }), quita = (d, p_actor, n) => d.rpc("review_photo_remove", { p_actor, p_id: I(n) });
const objeto = (d, n, mas = {}) => d.rpc("review_photo_object", { p_id: I(n), ...mas }), vota = (d, p_actor, n, p_helpful = true) => d.rpc("review_helpful_vote", { p_actor, p_review_id: R(n), p_helpful });
const estado = (d, n, p_actor) => d.rpc("review_helpful_state", { p_professional_id: F(n), p_actor }), publicas = (d, n) => d.rpc("review_photos_public", { p_professional: F(n) }), mias = (d, p_actor, n) => d.rpc("review_photos_own", { p_actor, p_professional: F(n) });
const nueva = (n, professional_id, client_id, mas = {}) => ({ id: R(n), professional_id, client_id, rating: 4, comment: `Reseña ${n} "ñ"`, created_at: cuando(n), ...mas });
// Its order is nobody's: compared in one.
const borra = async (d) => { const r = await d.rpc("account_deletion_review_photos", { p_request_id: PEDIDO }); return { ...r, data: r.data?.sort((a, b) => a.path.localeCompare(b.path)) }; };

export const LLAMADAS = [
  // Reading, as the public profile, the panel and whoever wrote.
  ...["sitio", "anon", "ana", "luis"].flatMap((who) => [t(`${who} las ve`, todas, who), t(`${who} las de un perfil`, (d) => res(d).select("id,job_title,project_id,whatsapp_contact_id,moderation_status").eq("professional_id", F(0)).order("id"), who)]),
  t("las mías", (d) => res(d).select("id,rating,comment,edited_at,professional_id,project_id").eq("client_id", ANA).order("id"), "ana"), t("la mía de un perfil", (d) => res(d).select("id").eq("client_id", ANA).eq("professional_id", F(0)).eq("moderation_status", "published").maybeSingle(), "ana"),
  t("el equipo lista, por páginas", (d) => res(d).select(`${VE},client_name_snapshot,client_email_snapshot,moderation_reason,moderated_at`).order("created_at", { ascending: false }).order("id").range(0, 2)), t("por sus números", (d) => res(d).select("id,rating,comment,moderation_status,professional_id").in("id", [R(1), R(2)]).order("id")),
  t("cuántas escribió", (d) => res(d).select("id", { count: "exact", head: true }).eq("client_id", ANA)), t("las de varios perfiles", (d) => res(d).select("id,professional_id,client_id,whatsapp_contact_id").in("professional_id", [F(0), F(3)]).order("id")),
  t("el correo no se lee desde el navegador", (d) => res(d).select("client_email_snapshot"), "ana"), t("ni las fotos", (d) => fot(d).select("id"), "ana"), t("ni los votos", (d) => vot(d).select("review_id"), "ana"), t("sin sesión tampoco", (d) => fot(d).select("id"), "anon"),
  t("las fotos que esperan", (d) => fot(d).select("id,review_id").eq("status", "pending").order("created_at").order("id")), t("cuántas esperan", (d) => fot(d).select("id", { count: "exact", head: true }).eq("status", "pending")), t("las de unas reseñas", (d) => fot(d).select("id,review_id,status,moderation_reason").in("review_id", [R(1), R(2)]).order("id")),

  // Writing: the site writes, and the browser only what is its own.
  t("Ana no escribe por Luis", (d) => res(d).insert({ professional_id: F(1), client_id: LUIS, rating: 5, comment: "x" }), "ana"), t("sin sesión no escribe", (d) => res(d).insert({ professional_id: F(1), client_id: ANA, rating: 5, comment: "x" }), "anon"),
  t("Ana no elige el número", (d) => res(d).insert(nueva(20, F(1), ANA)), "ana"), t("Ana no cambia la de Luis", (d) => res(d).update({ comment: "de otra" }).eq("id", R(3)).select("id"), "ana"), t("Ana no la oculta", (d) => res(d).update({ moderation_status: "hidden" }).eq("id", R(1)), "ana"), t("Ana no la borra", (d) => res(d).delete().eq("id", R(1)), "ana"),
  t("Ana corrige la suya", (d) => res(d).update({ comment: "Corregida", rating: 3.5, edited_at: cuando(9) }).eq("id", R(1)).select("id,comment,rating,edited_at"), "ana"),
  t("el sitio guarda una nueva", (d) => res(d).insert(nueva(4, F(1), ANA, { client_email_snapshot: "ana@correo.test", client_name_snapshot: "Ana", job_title: "Pintura" })).select("id").single()), t("otra de la misma persona al mismo perfil", (d) => res(d).insert(nueva(21, F(1), ANA))),
  t("perfil que no existe", (d) => res(d).insert(nueva(22, uid(888), ANA))), t("calificación de más", (d) => res(d).insert(nueva(23, F(2), LUIS, { rating: 6 }))), t("calificación de un cuarto", (d) => res(d).insert(nueva(24, F(2), LUIS, { rating: 4.25 }))),
  t("el sitio corrige", (d) => res(d).update({ rating: 2, comment: "Cambiada", edited_at: cuando(8) }).eq("id", R(4)).eq("client_id", ANA)), t("quedó", (d) => res(d).select(`${VE},client_name_snapshot,client_email_snapshot`).eq("id", R(4)).single()),

  // Votes.
  t("la propia", (d) => vota(d, ANA, 1)), t("del propio perfil", (d) => vota(d, LUIS, 1)), t("una oculta", (d) => vota(d, LUIS, 2)), t("que no está", (d) => vota(d, LUIS, 99)), t("sin sesión, la función", (d) => vota(d, null, 1)), t("sin decir qué", (d) => vota(d, LUIS, 1, null)),
  t("Ana vota la de Luis", (d) => vota(d, ANA, 3)), t("otra vez", (d) => vota(d, ANA, 3)), t("Eva vota", (d) => vota(d, EVA, 1)), t("la quita", (d) => vota(d, EVA, 1, false)), t("la quita sin haberla puesto", (d) => vota(d, LUIS, 3, false)), t("y la pone de vuelta", (d) => vota(d, EVA, 1)),
  ...[null, ANA, LUIS, EVA].map((p, i) => t(`estado ${i}`, (d) => estado(d, 0, p))), t("estado de un perfil retenido", (d) => estado(d, 3, ANA)), t("estado de nadie", (d) => d.rpc("review_helpful_state", { p_professional_id: uid(888), p_actor: ANA })),
  ...["ana", "anon"].flatMap((who) => [t(`${who} no llama votar`, (d) => vota(d, LUIS, 1), who), t(`${who} no llama el estado`, (d) => estado(d, 0, ANA), who), t(`${who} no pone fotos`, (d) => pone(d, ANA, foto(1, F(0))), who), t(`${who} no quita fotos`, (d) => quita(d, ANA, 9), who), t(`${who} no ve el archivo`, (d) => objeto(d, 9, { p_staff: true }), who), t(`${who} no lista`, (d) => publicas(d, 0), who)]),

  // Photos.
  t("pone una", (d) => pone(d, ANA, foto(1, F(0)))), t("el mismo pedido", (d) => pone(d, ANA, foto(1, F(0)))), t("el mismo número, otra persona", (d) => pone(d, EVA, foto(1, F(0)))), t("la misma foto", (d) => pone(d, ANA, foto(2, F(0), { sha256: "1".repeat(64) }))),
  t("sin reseña", (d) => pone(d, ANA, foto(3, F(2)))), t("del propio perfil, foto", (d) => pone(d, LUIS, foto(3, F(0)))), t("falta un dato", (d) => pone(d, ANA, { id: I(3), professionalId: F(0) })), t("ruta de otra", (d) => pone(d, ANA, foto(3, F(0), { path800: `resenas/${I(4)}/800.webp` }))), t("muy pequeña", (d) => pone(d, ANA, foto(3, F(0), { width: 100 }))),
  ...[3, 4, 5, 6].map((n) => t(`pone otra ${n}`, (d) => pone(d, ANA, foto(n, F(0))))), t("la sexta", (d) => pone(d, ANA, foto(7, F(0)))),
  t("las mías, fotos", (d) => mias(d, ANA, 0)), t("las de otra cuenta", (d) => mias(d, LUIS, 0)), t("las públicas", (d) => publicas(d, 0)),
  ...[null, ANA, LUIS].map((p_viewer, i) => t(`el archivo de una que espera ${i}`, (d) => objeto(d, 1, { p_viewer }))), t("el equipo la ve", (d) => objeto(d, 1, { p_staff: true })), t("el archivo de una aprobada", (d) => objeto(d, 9)), t("de un perfil retenido", (d) => objeto(d, 8)),
  t("quita la de otra", (d) => quita(d, LUIS, 1)), t("quita la suya", (d) => quita(d, ANA, 1)), t("otra vez la quita", (d) => quita(d, ANA, 1)), t("quita una que no está", (d) => quita(d, ANA, 77)), t("el archivo de la quitada", (d) => objeto(d, 1, { p_staff: true })),
  t("de un perfil retenido, públicas", (d) => publicas(d, 3)),
  t("los archivos de quien se va", borra),
];
export const TABLAS = [["reviews", "id"], ["review_photos", "id"], ["review_helpful_votes", "review_id"]];
const guardada = (n, professional_id, client_id, moderation_status = "published") => ({ id: R(n), professional_id, client_id, rating: 5, comment: `Vieja ${n}`, created_at: cuando(n), moderation_status });
const vieja = (n, review_id, uploader_id) => ({ id: I(n), review_id, uploader_id, status: "approved", slot: 5, sha256: String(n).repeat(64), width: 800, height: 600, path_1600: `resenas/${I(n)}/1600.webp`, path_800: `resenas/${I(n)}/800.webp`, path_320: `resenas/${I(n)}/320.webp`, photo_store: "r2", created_at: cuando(1), updated_at: cuando(1) });
export const AJENAS = {
  reviews: [guardada(1, F(0), ANA), guardada(2, F(0), EVA, "hidden"), guardada(3, F(3), LUIS)],
  review_photos: [vieja(8, R(3), LUIS), vieja(9, R(2), EVA)],
  account_deletion_requests: [{ id: PEDIDO, user_id: ANA, status: "processing" }],
};
export const FUERA = ["account_deletion_requests"];
const T = "resenas_pro/tablas.ts", X = "resenas_pro/index.ts";
export const CAMBIOS = [
  [X, "if(r.client_id===p_actor)", "if(false)"], [X, "profile_id===p_actor)throw new Falla('42501','Own profile'", "profile_id==='x')throw new Falla('42501','Own profile'"], [X, "const slot=[1,2,3,4,5]", "const slot=[1,2,3,4,5,6]"],
  [X, "if(p_actor===null||f.uploader_id!==p_actor)", "if(false)"], [T, "lee:(q,s)=>({$y:[{$o:[{moderation_status:'published'},{client_id:q.persona}]}", "lee:(q,s)=>({$y:[{$o:[{moderation_status:'published'},{moderation_status:'hidden'}]}"], [T, "const VE=['id',", "const VE=['client_email_snapshot','id',"],
];
