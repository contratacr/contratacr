// Conversations with a business, as the routes of messages ask for them. The places are the ones of vitrina.mjs: ANA manages cafe-uno and cafe-dos; cafe-sin is not claimed. The message to whoever wrote a
// review, and a request sent to several businesses, are tried in buzon.test.mjs: they need rows that other areas would see here.
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";
import { AJENAS as LOCALES } from "./vitrina.mjs";
const local = (slug) => LOCALES.dir_places.find((p) => p.slug === slug).id, UNO = local("cafe-uno");

const id = (n) => uid(800_000 + n), H = (n) => uid(810_000 + n), hora = (n) => `2026-03-0${1 + (n % 9)}T10:00:00+00:00`;
// The ids that each side makes up are not the same: only the ones that the call said.
const sinId = (x) => JSON.parse(JSON.stringify(x ?? null, (k, v) => (["threadId", "messageId", "id", "requestGroup"].includes(k) && typeof v === "string" && !v.startsWith("00000000-") ? "<id>" : v)));
const t = (name, f, who = "sitio") => [`buzón: ${name}`, who, async (d) => { const r = await f(d); return { ...r, data: sinId(r.data) }; }];
const manda = (d, n, mas = {}, actor = LUIS) => d.rpc("dir_place_message_send", { p_actor: actor, p_input: { actionId: id(n), slug: "cafe-uno", kind: "message", body: "  Buenas, ¿abren hoy?  ", ...mas } });
const responde = (d, n, threadId, body = "Sí, hasta las seis.", actor = ANA, mas = {}) => d.rpc("dir_place_message_reply", { p_actor: actor, p_input: { actionId: id(n), threadId, body, ...mas } });
const opina = (d, n, reviewId, actor = ANA) => d.rpc("dir_place_message_to_reviewer", { p_actor: actor, p_input: { actionId: id(n), reviewId, body: "Gracias por contarnos." } });
const lista = (d, p_side = "customer", p_actor = LUIS, p_place = null) => d.rpc("dir_place_threads_list", { p_actor, p_side, p_place }), abre = (d, p_thread, p_actor = LUIS) => d.rpc("dir_place_thread_read", { p_actor, p_thread });
const hilo = (n, o = {}) => ({ id: H(n), place_id: UNO, customer_id: LUIS, kind: "quote", subject: `Asunto ${n}`, request_group: id(900), created_by: "customer", created_at: hora(n), last_message_at: hora(n), customer_read_at: hora(n), ...o });
const dicho = (n, thread, o = {}) => ({ id: uid(820_000 + n), thread_id: H(thread), action_id: id(950 + n), sender: "customer", author_id: LUIS, body: `Mensaje ${n}`, created_at: hora(n), ...o });

export const LLAMADAS = [
  t("sin conversaciones", (d) => lista(d)), t("sin conversaciones, el negocio", (d) => lista(d, "business", ANA, UNO)), t("otra cuenta no ve las del negocio", (d) => lista(d, "business", LUIS, UNO)), t("sin quién", (d) => lista(d, "customer", null)), t("otro lado", (d) => lista(d, "otro")),
  ...[{ body: "" }, { body: "x".repeat(2001) }, { body: "vea www.algo.com" }, { body: "algo.cr/ya" }, { kind: "otra" }, { kind: "quote" }, { subject: "x".repeat(121) }, { subject: "http://x" }, { actionId: "x" }, { alsoSlugs: ["cafe-dos"] }, { otra: 1 }].map((m, i) => t(`mal pedido ${i}`, (d) => manda(d, 10 + i, m))),
  t("sin quién no manda", (d) => manda(d, 30, {}, null)), t("a uno sin reclamar", (d) => manda(d, 31, { slug: "cafe-sin" })), t("a uno que no existe", (d) => manda(d, 32, { slug: "nada" })), t("a uno oculto", (d) => manda(d, 33, { slug: "cafe-oculto" })), t("a su propio negocio", (d) => manda(d, 34, {}, ANA)),
  t("a uno que no es candidato", (d) => manda(d, 35, { kind: "quote", subject: "Torta", alsoSlugs: ["cafe-dos"] })), t("demasiados", (d) => manda(d, 36, { kind: "quote", subject: "Torta", alsoSlugs: ["a", "b", "c", "d", "e"] })),
  t("manda", (d) => manda(d, 1)), t("el mismo pedido", (d) => manda(d, 1)), t("el mismo pedido con otro texto", (d) => manda(d, 1, { body: "Otra cosa" })), t("otro, en la misma conversación", (d) => manda(d, 2, { body: "¿Y mañana?" })), t("una cotización", (d) => manda(d, 3, { kind: "quote", subject: " Torta de cumpleaños ", body: "Para veinte personas." })), t("la misma cotización", (d) => manda(d, 3, { kind: "quote", subject: "Torta de cumpleaños", body: "Para veinte personas." })),
  t("las suyas", (d) => lista(d)), t("las del negocio", (d) => lista(d, "business", ANA, UNO)), t("otra cuenta no ve las mías", (d) => lista(d, "customer", EVA)),
  // Known ids from here on.
  t("entran conversaciones", (d) => d.from("dir_place_threads").insert([hilo(1), hilo(2, { customer_id: EVA, kind: "message", request_group: null, subject: null })]).select("id,kind,subject")), t("y sus mensajes", (d) => d.from("dir_place_thread_messages").insert([dicho(1, 1), dicho(2, 2, { author_id: EVA })]).select("id,body")),
  t("otra cuenta no la abre", (d) => abre(d, H(1), EVA)), t("sin quién no la abre", (d) => abre(d, H(1), null)), t("una que no existe", (d) => abre(d, H(99))), t("la abre el negocio", (d) => abre(d, H(1), ANA)), t("la abre la persona", (d) => abre(d, H(1))),
  t("otra cuenta no contesta", (d) => responde(d, 40, H(1), "Hola", EVA)), t("sin quién no contesta", (d) => responde(d, 41, H(1), "Hola", null)), t("contesta lo que no existe", (d) => responde(d, 42, H(99))), t("contesta con enlace", (d) => responde(d, 43, H(1), "www.x.co")), t("contesta mal pedido", (d) => responde(d, 44, H(1), "Hola", ANA, { otra: 1 })),
  t("contesta el negocio", (d) => responde(d, 50, H(1))), t("la misma respuesta", (d) => responde(d, 50, H(1))), t("la misma con otro texto", (d) => responde(d, 50, H(1), "No.")), t("la clave de otra persona", (d) => responde(d, 50, H(1), "Gracias", LUIS)),
  t("sin leer para la persona", (d) => lista(d)), t("contesta la persona", (d) => responde(d, 51, H(1), "Gracias", LUIS)), t("después", (d) => abre(d, H(1))), t("el negocio después", (d) => lista(d, "business", ANA, UNO)),
  t("opinar sobre lo que no existe", (d) => opina(d, 60, uid(999))), t("opinar sin quién", (d) => opina(d, 61, uid(999), null)),
  t("se lee como la pide la página", (d) => d.from("dir_place_threads").select("place_id").eq("id", H(1)).maybeSingle()), t("como la piden las respuestas", (d) => d.from("dir_place_threads").select("customer_id").eq("id", H(2)).maybeSingle()), t("como la pide el aviso", (d) => d.from("dir_place_threads").select("customer_id, place_id").in("id", [H(1), H(2)]).order("id")),
  ...["ana", "luis", "anon", "eva"].flatMap((who) => [t(`${who} no manda`, (d) => manda(d, 70), who), t(`${who} no contesta`, (d) => responde(d, 71, H(1)), who), t(`${who} no abre`, (d) => abre(d, H(1)), who), t(`${who} no lista`, (d) => lista(d), who), t(`${who} no lee las conversaciones`, (d) => d.from("dir_place_threads").select("id"), who), t(`${who} no lee los mensajes`, (d) => d.from("dir_place_thread_messages").select("body"), who), t(`${who} no escribe`, (d) => d.from("dir_place_thread_messages").update({ body: "x" }).eq("id", uid(820_001)), who)]),
  // The caps of a day: 60 messages of a person, 20 new conversations, 300 answers of the business.
  t("muchos de una persona", (d) => d.from("dir_place_thread_messages").insert(Array.from({ length: 60 }, (_, i) => dicho(100 + i, 2, { author_id: uid(5), created_at: new Date().toISOString() }))).select("sender").limit(1)), t("pasa el tope de mensajes", (d) => manda(d, 80, {}, uid(5))), t("ni contesta donde no es parte", (d) => responde(d, 81, H(2), "Hola", uid(5))),
  t("muchas conversaciones de una persona", (d) => d.from("dir_place_threads").insert(Array.from({ length: 20 }, (_, i) => hilo(200 + i, { customer_id: uid(4), created_at: new Date().toISOString() }))).select("kind").limit(1)), t("pasa el tope de conversaciones", (d) => manda(d, 82, {}, uid(4))),
  t("muchas respuestas", (d) => d.from("dir_place_thread_messages").insert(Array.from({ length: 300 }, (_, i) => dicho(300 + i, 2, { sender: "business", author_id: ANA, created_at: new Date().toISOString() }))).select("sender").limit(1)), t("pasa el tope del negocio", (d) => responde(d, 83, H(1))),
  t("al final", (d) => d.from("dir_place_threads").select("kind,subject,created_by,customer_id").in("id", [H(1), H(2)]).order("id")),
];
export const FUNCIONES = { dir_place_quote_candidates: () => [] };
export const TABLAS = [];
const I = "buzon/index.ts";
export const CAMBIOS = [[I, "if(await maneja(c.fuera,h.place_id,actor))return", "if(actor!==null)return"], [I, "const negocio=p_side==='business';if(negocio)await autoriza(x.fuera,p_actor,null,p_place,'read');", "const negocio=p_side==='business';"], [I, ">=20||await enElDia(c,p_actor)>=60)throw limite();", ">=200||await enElDia(c,p_actor)>=600)throw limite();"], [I, "(quien==='business'?300:60)", "3000"], [I, "if(await maneja(c.fuera,origen!.id,p_actor))", "if(false)"], [I, "if(antes.some(m=>m.body!==body))throw usada();", ""]];
