// The reactions on reviews, as src/app/api/review-reactions, src/lib/directory/review-reactions.ts and review-votes-write.ts ask for them.
// F(0) is the profile of Luis; moderation holds F(3).
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const t = (name, f, who = "sitio") => [`reacciones: ${name}`, who, f], N = (n) => uid(8500 + n), P = (n) => uid(8100 + n);
const hoy = (h) => new Date(Date.now() - h * 3_600_000).toISOString().replace("Z", "+00:00");
const reac = (d, p_actor, p_kind, p_review_id, p_reaction = "gracias", p_on = true) => d.rpc("review_react", { p_actor, p_kind, p_review_id, p_reaction, p_on });
const cuenta = (d, p_kind, p_ids, p_actor = null) => d.rpc("review_reaction_counts", { p_kind, p_ids, p_actor });
const tabla = (d) => d.from("review_reactions"), filas = (d) => tabla(d).select("review_kind,review_id,user_id,reaction").order("review_id").order("user_id").order("reaction");
const LUGAR = [N(1), N(3), N(4)], PERFIL = [P(1), P(2), P(3)];

// The reviews and what was already reacted are put by the site as the first calls. N(4) is of the business that JEFE (uid(4)) manages (104); the others, of one that nobody manages now (102).
// uid(6002) wrote N(3); uid(4) has all but one of the reactions of a day, and one of two days ago that no longer counts.
const resena = (n, place, author) => ({ id: N(n), place_id: uid(place), author_id: author, author_name_snapshot: "Persona", rating: 4, revision: 1, owner_reply_revision: 1,  comment: `Reseña ${n}`, created_at: `2019-03-0${n}T07:07:07+00:00`, updated_at: `2019-03-0${n}T07:07:07+00:00` });
const previas = () => [...Array.from({ length: 119 }, (_, i) => ({ review_kind: "place", review_id: uid(9500 + i), user_id: uid(4), reaction: "gracias", created_at: hoy(1) })), { review_kind: "pro", review_id: uid(9700), user_id: uid(4), reaction: "uy", created_at: "2026-01-01T00:00:00+00:00" }];

export const LLAMADAS = [
  t("las reseñas de negocios", (d) => d.from("dir_reviews").insert([resena(1, 102, uid(6001)), resena(3, 102, uid(6002)), resena(4, 104, uid(6005))]).select("id")),
  t("lo que ya había", (d) => tabla(d).insert(previas())),
  ...["sitio", "anon", "ana", "luis"].map((who) => t(`${who} las ve`, filas, who)),
  t("Ana no escribe la tabla", (d) => tabla(d).insert({ review_kind: "place", review_id: N(1), user_id: ANA, reaction: "uy" }), "ana"), t("ni borra", (d) => tabla(d).delete().eq("user_id", ANA), "ana"),
  ...["ana", "anon"].flatMap((who) => [t(`${who} no reacciona por la función`, (d) => reac(d, EVA, "place", N(1)), who), t(`${who} no cuenta`, (d) => cuenta(d, "place", LUGAR, EVA), who)]),
  t("sin sesión", (d) => reac(d, null, "place", N(1))), t("tipo raro", (d) => reac(d, ANA, "otro", N(1))), t("reacción rara", (d) => reac(d, ANA, "place", N(1), "odio")), t("sin decir si", (d) => reac(d, ANA, "place", N(1), "uy", null)),
  t("la propia de un negocio", (d) => reac(d, uid(6002), "place", N(3))), t("la de su negocio", (d) => reac(d, uid(4), "place", N(4))), t("de negocio que no está", (d) => reac(d, LUIS, "place", N(99))),
  t("la propia de un perfil", (d) => reac(d, ANA, "pro", P(1))), t("del propio perfil", (d) => reac(d, LUIS, "pro", P(1))), t("una oculta de perfil", (d) => reac(d, LUIS, "pro", P(2))), t("que no está", (d) => reac(d, LUIS, "pro", P(99))),
  t("Eva a un negocio", (d) => reac(d, EVA, "place", N(1))), t("otra vez", (d) => reac(d, EVA, "place", N(1))), t("otra reacción", (d) => reac(d, EVA, "place", N(1), "uy")), t("Luis también", (d) => reac(d, LUIS, "place", N(1))),
  t("Eva a un perfil", (d) => reac(d, EVA, "pro", P(1), "me_encanta")), t("la quita", (d) => reac(d, EVA, "place", N(1), "uy", false)), t("la quita sin tenerla", (d) => reac(d, ANA, "pro", P(3), "uy", false)),
  ...[null, ANA, EVA, LUIS].flatMap((p, i) => [t(`cuentas de negocio ${i}`, (d) => cuenta(d, "place", [...LUGAR, N(99)], p)), t(`cuentas de perfil ${i}`, (d) => cuenta(d, "pro", PERFIL, p))]),
  t("la 120 del día", (d) => reac(d, uid(4), "place", N(1))), t("la 121", (d) => reac(d, uid(4), "place", N(1), "uy")), t("repetir una no cuenta", (d) => reac(d, uid(4), "place", N(1))),
  t("ninguna", (d) => cuenta(d, "place", [])), t("tipo raro al contar", (d) => cuenta(d, "x", LUGAR)), t("demasiadas", (d) => cuenta(d, "place", Array.from({ length: 201 }, (_, i) => uid(9000 + i)))),
];
export const TABLAS = [["review_reactions", "review_id,user_id,reaction"]];
const T = "reacciones/tablas.ts", X = "reacciones/index.ts";
export const CAMBIOS = [
  [X, "if(autor===p_actor)", "if(false)"], [X, "if(p.profile_id===p_actor)", "if(false)"], [X, ".has(String(r.place_id)))throw", ".has('x'))throw"], [X, "const TOPE=120;", "const TOPE=121;"],
  [X, "if(p_actor!==null&&f.mia===1)", "if(f.mia===1||p_actor===null)"], [T, "lee:q=>({user_id:q.persona}),", "lee:()=>true,"], [T, "authenticated:{select:true}", "authenticated:{select:true,insert:true}"],
];
