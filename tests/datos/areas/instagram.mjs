// The Instagram connection and what was brought from it, as src/lib/integrations/instagram/server.ts asks for them: only the site does. Everybody is invented.
import { ANA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const t = (name, f, who = "sitio") => [`instagram: ${name}`, who, f], I = (n) => uid(7600 + n), LUGAR = I(90);
const con = (d) => d.from("instagram_connections"), imp = (d) => d.from("instagram_media_imports"), cuando = (n) => `2026-03-${String(10 + n).padStart(2, "0")}T10:00:00+00:00`;
const fila = (user_id, mas = {}) => ({ user_id, provider: "meta", ig_user_id: "178400000001", username: "soda.uno", access_token: "token-secreto-uno", token_expires_at: "2099-01-01T00:00:00+00:00", updated_at: cuando(1), ...mas });
const guarda = (d, f) => con(d).upsert(f, { onConflict: "user_id" }), una = (d, u) => con(d).select("provider,ig_user_id,username,access_token,token_expires_at").eq("user_id", u).maybeSingle();
const traida = (user_id, mas = {}) => ({ user_id, target_kind: "place", target_id: LUGAR, media_id: "18000_a-1", permalink: "https://instagram.test/p/enlace-secreto", result_ref: I(1), created_at: cuando(2), ...mas });
const anota = (d, f) => imp(d).upsert(f, { onConflict: "user_id,target_kind,target_id,media_id" }), lista = (d, u) => imp(d).select("media_id,result_ref").eq("user_id", u).eq("target_kind", "place").eq("target_id", LUGAR).order("media_id");
const todo = (d) => con(d).select("user_id,provider,ig_user_id,username,access_token,token_expires_at,updated_at").order("user_id"), todoImp = (d) => imp(d).select("user_id,target_kind,target_id,media_id,permalink,result_ref,created_at").order("user_id").order("target_kind").order("media_id");

export const LLAMADAS = [
  t("sin conexión", (d) => una(d, ANA)), t("conecta", (d) => guarda(d, fila(ANA))), t("Luis conecta", (d) => guarda(d, fila(LUIS, { provider: "sandbox", username: null, token_expires_at: null, access_token: "token-secreto-dos" }))), t("la de Ana", (d) => una(d, ANA)),
  t("conecta otra vez", (d) => guarda(d, fila(ANA, { access_token: "token-secreto-tres", username: "soda.dos", updated_at: cuando(3) }))), t("quedó la nueva", (d) => una(d, ANA)),
  ...Object.entries({ "otro proveedor": { provider: "otro" }, "sin número de cuenta": { ig_user_id: "" }, "número largo": { ig_user_id: "1".repeat(65) }, "nombre largo": { username: "n".repeat(65) }, "sin llave": { access_token: "" }, "llave larga": { access_token: "x".repeat(4097) } }).map(([n, mas]) => t(n, (d) => guarda(d, fila(ANA, mas)))),
  t("nada traído", (d) => lista(d, ANA)), t("anota una", (d) => anota(d, traida(ANA))), t("anota otra, sin enlace, en el portafolio", (d) => anota(d, traida(ANA, { target_kind: "portfolio", media_id: "18000_b", permalink: null, result_ref: "https://fotos.test/1.jpg" }))), t("Luis anota la misma", (d) => anota(d, traida(LUIS))),
  t("la misma otra vez: lo nuevo", (d) => anota(d, traida(ANA, { result_ref: I(2), created_at: cuando(4) }))), t("la misma sin juntar", (d) => imp(d).insert(traida(ANA))), t("lo traído al lugar", (d) => lista(d, ANA)),
  ...Object.entries({ "otra clase": { target_kind: "video" }, "sin destino": { target_id: "" }, "destino largo": { target_id: "d".repeat(81) }, "número de foto malo": { media_id: "a b" }, "enlace sin https": { permalink: "http://instagram.test/p/1" }, "enlace largo": { permalink: `https://${"a".repeat(400)}` }, "sin resultado": { result_ref: "" }, "resultado largo": { result_ref: "r".repeat(601) } }).map(([n, mas]) => t(n, (d) => anota(d, traida(ANA, { media_id: "18000_z", ...mas })))),
  ...["ana", "luis", "anon", "eva"].flatMap((who) => [t(`${who} no lee conexiones`, todo, who), t(`${who} no lee lo traído`, todoImp, who), t(`${who} no conecta`, (d) => guarda(d, fila(ANA, { access_token: "ajena" })), who), t(`${who} no anota`, (d) => anota(d, traida(ANA, { media_id: "18000_x" })), who),
    t(`${who} no cambia`, (d) => con(d).update({ username: "otra" }).eq("user_id", ANA), who), t(`${who} no desconecta`, (d) => con(d).delete().eq("user_id", ANA), who), t(`${who} no borra lo traído`, (d) => imp(d).delete().eq("user_id", ANA), who)]),
  t("desconecta", (d) => con(d).delete().eq("user_id", LUIS)), t("ya no está", (d) => una(d, LUIS)), t("al final", todo), t("al final, lo traído", todoImp),
];
export const TABLAS = [];
const T = "instagram/tablas.ts";
export const CAMBIOS = [
  [T, " nombre:'instagram_connections',", " permisos:{authenticated:{select:true,delete:true}},lee:()=>true,escribe:()=>true,nombre:'instagram_connections',"], [T, " nombre:'instagram_media_imports',", " permisos:{anon:{select:true,insert:true,update:true}},lee:()=>true,escribe:()=>true,nombre:'instagram_media_imports',"],
  [T, "['meta','sandbox']", "['meta','sandbox','otro']"], [T, "largo(f.access_token,4096)", "largo(f.access_token,9999)"], [T, "!largo(f.ig_user_id,64)", "false"], [T, ".length>64?", ".length>99?"], [T, "['place','portfolio']", "['place','portfolio','video']"], [T, "largo(f.target_id,80)", "largo(f.target_id,99)"], [T, "{1,64}$/", "{1,64}/"], [T, "startsWith('https://')", "startsWith('http')"], [T, "<=400&&", "<=999&&"], [T, "largo(f.result_ref,600)", "largo(f.result_ref,999)"],
];
