// What each person saves, as src/app/[locale]/layout.tsx, src/app/api/saved, src/lib/saved/escritura.ts and the assistant ask for it. F(0) is the profile of Luis, F(3) the one that moderation holds.
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const t = (name, f, who = "sitio") => [`guardado: ${name}`, who, f], F = (n) => uid(300 + n), I = (n) => uid(7000 + n);
const items = (d) => d.from("saved_items"), pros = (d) => d.from("saved_professionals"), cuando = (n) => `2026-03-${String(10 + n).padStart(2, "0")}T10:00:00+00:00`;
const item = (n, user_id, mas = {}) => ({ id: I(n), user_id, item_type: "job", item_id: I(100 + n), snapshot: { id: I(100 + n), titulo: `Empleo ${n} "ñ"`, l: [1, { b: null }] }, created_at: cuando(n), ...mas });
const pro = (n, client_id, ficha = 0, mas = {}) => ({ id: I(200 + n), client_id, professional_id: F(ficha), snapshot: { id: F(ficha), name: `Ficha ${ficha}` }, created_at: cuando(n), ...mas });
const guarda = (d, fila) => items(d).upsert(fila, { onConflict: "user_id,item_type,item_id" }), sigue = (d, fila) => pros(d).upsert(fila, { onConflict: "client_id,professional_id", ignoreDuplicates: true });
const todo = (d) => items(d).select("*").order("created_at"), todoPro = (d) => pros(d).select("*").order("created_at");

export const LLAMADAS = [
  t("nada todavía", (d) => items(d).select("item_type, item_id").eq("user_id", ANA).limit(500), "ana"), t("ni profesionales", (d) => pros(d).select("professional_id").eq("client_id", ANA).limit(500), "ana"),
  t("guarda un empleo", (d) => guarda(d, item(1, ANA)), "ana"), t("guarda una promoción y una solicitud", (d) => guarda(d, [item(2, ANA, { item_type: "offer" }), item(3, ANA, { item_type: "project" })]), "ana"), t("Luis guarda lo suyo", (d) => guarda(d, item(4, LUIS, { item_id: I(101) })), "luis"),
  t("otra vez: la tarjeta de hoy", (d) => guarda(d, { user_id: ANA, item_type: "job", item_id: I(101), snapshot: { titulo: "otro" } }).select("item_type,item_id,snapshot"), "ana"), t("sin tarjeta ni fecha", (d) => guarda(d, { id: I(50), user_id: ANA, item_type: "job", item_id: I(150) }).select("snapshot").single(), "ana"),
  t("lo de Ana", (d) => items(d).select("id,item_type,item_id,snapshot").eq("user_id", ANA).eq("item_type", "offer"), "ana"), t("cuáles de estas", (d) => items(d).select("item_type,item_id").eq("user_id", ANA).in("item_id", [I(101), I(102), I(999)]).order("item_id"), "ana"),
  t("el asistente pregunta", (d) => items(d).select("id").eq("user_id", ANA).eq("item_type", "job").eq("item_id", I(101)).maybeSingle(), "ana"),
  t("Ana no ve lo de Luis", (d) => items(d).select("*").eq("user_id", LUIS), "ana"), t("sin decir de quién, solo lo suyo", todo, "ana"), t("Ana no guarda por Luis", (d) => guarda(d, item(5, LUIS)), "ana"), t("Ana no cambia lo de Luis", (d) => items(d).update({ snapshot: {} }).eq("id", I(4)).select("id"), "ana"),
  t("Ana no quita lo de Luis", (d) => items(d).delete().eq("user_id", LUIS).select("id"), "ana"), t("Ana no se lo pasa a Luis", (d) => items(d).update({ user_id: LUIS }).eq("id", I(1)), "ana"), t("Ana no pisa la fila de Luis", (d) => items(d).upsert(item(4, ANA)), "ana"),
  t("otra igual, sin juntar", (d) => items(d).insert(item(9, ANA, { item_id: I(101) })), "ana"), t("otra clase", (d) => items(d).insert(item(10, ANA, { item_type: "video" })), "ana"),
  t("quita uno", (d) => items(d).delete().eq("user_id", ANA).eq("item_type", "offer").eq("item_id", I(102)), "ana"), t("el sitio quita las solicitudes cerradas", (d) => items(d).delete().eq("item_type", "project").in("item_id", [I(103)])),

  t("sigue a Luis", (d) => sigue(d, [pro(1, ANA)]), "ana"), t("y a otros dos", (d) => sigue(d, [pro(2, ANA, 2), pro(3, ANA, 3, { snapshot: null })]), "ana"), t("otra vez, sin cambiar la tarjeta", (d) => sigue(d, [pro(4, ANA, 0, { snapshot: { name: "otra" } })]), "ana"), t("Luis sigue a Eva", (d) => sigue(d, [pro(5, LUIS, 2)]), "luis"),
  t("lo de Ana, en profesionales", (d) => pros(d).select("professional_id,snapshot").eq("client_id", ANA).order("created_at", { ascending: false }), "ana"), t("sin decir de quién", todoPro, "ana"), t("el asistente pregunta si lo tiene", (d) => pros(d).select("professional_id").eq("client_id", ANA).eq("professional_id", F(0)).maybeSingle(), "ana"),
  t("el asistente lo junta, sin ignorar", (d) => pros(d).upsert({ client_id: ANA, professional_id: F(0), snapshot: {} }, { onConflict: "client_id,professional_id" }), "ana"), t("el asistente guarda uno nuevo", (d) => pros(d).upsert({ id: I(206), client_id: ANA, professional_id: F(1), snapshot: {}, created_at: cuando(6) }, { onConflict: "client_id,professional_id" }), "ana"),
  t("Ana no ve lo de Luis, en profesionales", (d) => pros(d).select("*").eq("client_id", LUIS), "ana"), t("Ana no sigue por Luis", (d) => sigue(d, [pro(7, LUIS, 3)]), "ana"), t("Ana no quita lo de Luis, en profesionales", (d) => pros(d).delete().eq("client_id", LUIS).select("id"), "ana"),
  t("una tarjeta no se cambia", (d) => pros(d).update({ snapshot: { name: "otra" } }).eq("client_id", ANA).select("id"), "ana"), t("ficha que no existe", (d) => pros(d).insert(pro(8, ANA, 0, { professional_id: uid(888) })), "ana"), t("la misma ficha dos veces", (d) => pros(d).insert(pro(9, ANA)), "ana"),
  t("deja de seguir", (d) => pros(d).delete().eq("client_id", ANA).eq("professional_id", F(2)), "ana"), t("y ya no está", todoPro, "ana"),

  ...["anon", "eva"].flatMap((who) => [t(`${who} no lee`, todo, who), t(`${who} no lee profesionales`, todoPro, who), t(`${who} no guarda`, (d) => guarda(d, item(20, EVA)), who), t(`${who} no sigue`, (d) => sigue(d, [pro(20, EVA)]), who), t(`${who} no quita`, (d) => items(d).delete().eq("user_id", ANA).select("id"), who), t(`${who} no quita profesionales`, (d) => pros(d).delete().eq("client_id", ANA).select("id"), who)]),
  t("al final", todo), t("al final, profesionales", todoPro),
];
export const TABLAS = [];
const T = "favoritos/tablas.ts";
export const CAMBIOS = [[T, "const deUsuario=(q:Quien)=>q.rol==='authenticated'&&{user_id:q.persona};", "const deUsuario=(q:Quien)=>q.rol==='authenticated';"], [T, "const deCliente=(q:Quien)=>q.rol==='authenticated'&&{client_id:q.persona};", "const deCliente=(q:Quien)=>q.rol==='authenticated';"], [T, "que!=='update'&&deCliente(q)", "deCliente(q)"], [T, "if(n&&v?.professional_id", "if(n&&!n&&v?.professional_id"], [T, "['offer','job','project']", "['offer','job','project','video']"]];
