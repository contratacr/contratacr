// The marks of moderation (docs/infra/moderacion-en-d1.md): who may look at them, and that nobody writes them by hand. What its two functions do is not the same as in Supabase, where they only say
// that the area is there: that is in moderacion.test.mjs.
import { ANA, PERSONAS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

export const OFERTA_RETIRADA = uid(1930), RESTRINGIDA = uid(1931), FICHA_RESTRINGIDA = uid(1932);
const M = "moderation_marks", cuando = "2026-02-03T04:05:06+00:00", lejos = "2999-01-01T00:00:00+00:00", t = (name, f, who = "sitio") => [`marcas: ${name}`, who, f], una = { kind: "offer", id: uid(1939), retenida: true };
export const LLAMADAS = [
  ...["sitio", "anon", "ana"].flatMap((who) => [t("todas", (d) => d.from(M).select("*").order("id"), who), t("la mía", (d) => d.from(M).select("hasta").eq("kind", "account").eq("id", ANA).maybeSingle(), who), t("la mete a mano", (d) => d.from(M).insert(una), who), t("la cambia a mano", (d) => d.from(M).update({ retenida: false }).eq("id", OFERTA_RETIRADA), who), t("la quita a mano", (d) => d.from(M).delete().eq("id", OFERTA_RETIRADA), who)]),
  t("a medias", (d) => d.from(M).select("kind,id,que,at").not("accion", "is", null).order("at").limit(50)),
  ...["anon", "ana", "luis"].flatMap((who) => [t("la empieza", (d) => d.rpc("moderation_begin", { p_kind: "account", p_id: ANA, p_que: "unrestrict", p_action_id: uid(1) }), who), t("la termina", (d) => d.rpc("moderation_finish", { p_kind: "account", p_id: ANA, p_action_id: uid(1), p_ok: true }), who)]),
];
const marca = (kind, id, mas) => ({ kind, id, retenida: false, hasta: null, accion: null, que: null, estado: null, at: cuando, ...mas });
export const FUERA = ["moderation_restrictions"];
export const AJENAS = {
  profiles: [{ ...PERSONAS.profiles[1], id: RESTRINGIDA, email: "restringida@correo.test", full_name: "Restringida" }], professionals: [{ ...PERSONAS.professionals[1], id: FICHA_RESTRINGIDA, profile_id: RESTRINGIDA, slug: "restringida" }],
  moderation_marks: [marca("account", RESTRINGIDA, { hasta: lejos }), marca("professional", uid(303), { retenida: true }), marca("offer", OFERTA_RETIRADA, { retenida: true }), marca("account", uid(77), { accion: uid(78), que: "restrict:7" })],
  moderation_restrictions: [{ user_id: RESTRINGIDA, reason: "x", expires_at: lejos, created_at: cuando, created_by: ANA }],
  moderation_holds: [{ target_type: "offer", target_id: OFERTA_RETIRADA, previous_state: { status: "published" }, reason: "x", active: true, created_at: cuando }],
};
export const TABLAS = [[M, "id"]];
export const CAMBIOS = [["moderacion/index.ts", "service_role:{select:true}", "service_role:{select:true},authenticated:{select:true}"], ["moderacion/index.ts", "service_role:{select:true}", "service_role:{select:true,insert:true}"], ["moderacion/index.ts", "service_role:{select:true}", "service_role:{select:true,update:true}"], ["moderacion/index.ts", "service_role:{select:true}", "service_role:{select:true,delete:true}"], ["moderacion/index.ts", "'p_kind:texto p_id:uuid p_que:texto p_action_id:uuid'),pueden:['service_role']", "'p_kind:texto p_id:uuid p_que:texto p_action_id:uuid'),pueden:['service_role','authenticated']"], ["moderacion/index.ts", "p_actor:uuid?'),pueden:['service_role']", "p_actor:uuid?'),pueden:['service_role','anon']"]];
