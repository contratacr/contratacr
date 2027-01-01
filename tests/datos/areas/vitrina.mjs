// Offers, "about" and events of a business, as src/lib/directory/place-write.ts, the public profile and the panel of the team ask for them.
import { ANA, EVA, LUIS } from "../_llamadas.mjs";
import { uid } from "../_motor.mjs";

const P = (n) => uid(7000 + n), O = (n) => uid(7200 + n), E = (n) => uid(7300 + n), A = (n) => uid(7500 + n), JEFE = uid(4);
/** ANA manages all of these; JEFE did manage the first. `cafe-sin` is not claimed. */
export const AJENAS = {
  dir_verticals: [{ id: "banking", active: true, requires_license: false, name_es: "Es banking", name_en: "En banking" }],
  dir_places: [["cafe-uno", "restaurant", "published", "claimed", "Café Uno", "Escazú", "San José"], ["cafe-dos", "restaurant", "published", "claimed", "Café Dos", null, "Limón"], ["banco-uno", "banking", "published", "claimed", "Banco", null, null],
    ["cafe-sin", "restaurant", "published", "unclaimed", "Sin dueño", null, null], ["cafe-oculto", "restaurant", "hidden", "claimed", "Escondido", null, "Heredia"], ["cafe-cerrado", "restaurant", "closed_permanently", "claimed", "Cerrado", "Nicoya", null]]
    .map(([slug, vertical_id, status, claim_status, name, locality, admin_area_1], i) => ({ id: P(i + 1), slug, vertical_id, status, claim_status, name, locality, admin_area_1, attributes: {} })),
  dir_place_managers: [...[1, 2, 3, 4, 5, 6].map((n) => [n, n, ANA, "active"]), [7, 1, JEFE, "revoked"]].map(([n, p, user_id, status]) => ({ id: uid(7100 + n), place_id: P(p), user_id, role: "owner", status, granted_by: ANA })),
};
const CAN = { admin: ["read", "work.write", "listing.publish"], manager: ["read", "work.write", "listing.publish"], member: ["read", "work.write"] };
// The seeds have no drafts of anybody; the real rule is tried in vitrina.test.mjs.
export const FUNCIONES = { dir_business_allows: (a) => !!CAN[a.p_role]?.includes(a.p_capability), dir_account_draft_places: () => [] };

// The days of Costa Rica, counted from today: what is kept in grabado/ says "D+n", so that it is the same another day.
const HOY = Date.parse(new Date(Date.now() - 6 * 3_600_000).toISOString().slice(0, 10)), DIA = 86_400_000;
const dia = (n) => new Date(HOY + n * DIA).toISOString().slice(0, 10), hora = (n, h = "18:00:00") => `${dia(n)}T${h}+00:00`;
const sinFecha = (x) => JSON.parse(JSON.stringify(x ?? null, (_, v) => {
  const m = typeof v === "string" && /^(\d{4}-\d\d-\d\d)(T.*)?$/.exec(v); if (!m || (m[2] && Math.abs(Date.parse(v) - Date.now()) < DIA)) return v;
  return `D${Math.round((Date.parse(m[1]) - HOY) / DIA)}${m[2] ?? ""}`;
}));
const t = (name, f, who = "sitio") => [`vitrina: ${name}`, who, async (d) => { const r = await f(d); return Array.isArray(r) ? r.map((y) => ({ ...y, data: sinFecha(y.data) })) : { ...r, data: sinFecha(r.data) }; }];
const rpc = (d, f, a) => d.rpc(f, a);
const actor = (who = ANA, member = null) => ({ p_actor: who, p_member: member });

const oferta = (d, n, mas = {}, who, member) => rpc(d, "dir_owner_offer_write", { ...actor(who, member), p_input: { op: "create", offerId: O(n), placeId: P(1), title: `  Dos por uno ${n} `, terms: "Un día por persona.", startsOn: dia(0), endsOn: dia(10), onCheckin: false, ...mas } });
const termina = (d, n, mas = {}, who) => rpc(d, "dir_owner_offer_write", { ...actor(who), p_input: { op: "end", offerId: O(n), placeId: P(1), ...mas } });
const misOfertas = (d, p = P(1), who, member) => rpc(d, "dir_owner_offers_read", { ...actor(who, member), p_place: p });
const acerca = (d, about, revision, mas = {}, who, member) => rpc(d, "dir_owner_place_about_write", { ...actor(who, member), p_input: { actionId: A(1), placeId: P(1), revision, about, ...mas } });
const miAcerca = (d, p = P(1), who, member) => rpc(d, "dir_owner_place_about_read", { ...actor(who, member), p_place: p });
const cuerpo = (mas = {}) => ({ title: "  Noche   de trova ", startsAt: hora(5), endsAt: hora(5, "21:00:00"), priceText: " Gratis ", description: "Con música.", ...mas });
const evento = (d, n, mas = {}, who, member, ev = {}) => rpc(d, "dir_event_mutate", { ...actor(who, member), p_input: { actionId: A(100 + n), action: "create", eventId: E(n), placeId: P(1), event: cuerpo(ev), ...mas } });
const cambia = (d, n, id, revision, mas = {}, who, ev = {}) => rpc(d, "dir_event_mutate", { ...actor(who), p_input: { actionId: A(200 + n), action: "update", eventId: E(id), revision, event: cuerpo(ev), ...mas } });
const cancela = (d, n, id, revision, who) => rpc(d, "dir_event_mutate", { ...actor(who), p_input: { actionId: A(300 + n), action: "cancel", eventId: E(id), revision } });
const modera = (d, n, mas = {}, who = JEFE) => rpc(d, "dir_admin_event_moderate", { p_actor: who, p_input: { actionId: A(400 + n), eventId: E(1), decision: "hide", reason: "Publicidad", expectedRevision: 1, ...mas } });
const cola = (d, p_filter, p_limit) => rpc(d, "dir_admin_event_queue", { p_filter, ...(p_limit === undefined ? {} : { p_limit }) });
const misEventos = (d, p = P(1), who, member) => rpc(d, "dir_events_owner_list", { ...actor(who, member), p_place: p });
const cartelera = (d, a = {}) => rpc(d, "dir_events_public", { p_from: null, p_province: null, p_vertical: null, p_limit: 30, p_offset: 0, ...a });
const ve = (d, f, slug = "cafe-uno") => rpc(d, f, { p_slug: slug });
/** Only what this area made: with many rows of others, a call that asks for all of them walks the table. */
const DE_AQUI = [1, 2, 3, 4, 5, 6].map((n) => P(n)), EVENTOS = Array.from({ length: 40 }, (_, i) => E(i + 1));
const SLUGS = ["cafe-dos", "banco-uno", "cafe-oculto", "cafe-cerrado", "nada", "Mal Slug", null];
const enOrden = (d, table, cols, ...orden) => orden.reduce((q, c) => q.order(c), d.from(table).select(cols));

export const LLAMADAS = [
  // Who may.
  t("oferta sin sesión", (d) => oferta(d, 1, {}, null)), t("oferta de quien no administra", (d) => oferta(d, 1, {}, EVA)), t("oferta de quien ya no", (d) => oferta(d, 1, {}, JEFE)), t("oferta sin reclamar", (d) => oferta(d, 1, { placeId: P(4) })), t("oferta donde no hay", (d) => oferta(d, 1, { placeId: uid(999) })),
  t("el equipo sin permiso", (d) => oferta(d, 1, {}, ANA, EVA)), t("el equipo de otro", (d) => oferta(d, 1, {}, ANA, JEFE)), t("el equipo de quien no administra", (d) => oferta(d, 1, {}, EVA, LUIS)),
  t("oferta", (d) => oferta(d, 1)), t("la misma oferta", (d) => oferta(d, 1)), t("oferta de una persona del equipo", (d) => oferta(d, 2, { onCheckin: true }, ANA, LUIS)), t("ese id en otro negocio", (d) => oferta(d, 1, { placeId: P(2) })),
  t("con fin antes del inicio", (d) => oferta(d, 3, { startsOn: dia(5), endsOn: dia(4) })), t("ya vencida", (d) => oferta(d, 3, { startsOn: dia(-9), endsOn: dia(-1) })), t("demasiado larga", (d) => oferta(d, 3, { endsOn: dia(367) })), t("demasiado lejos", (d) => oferta(d, 3, { startsOn: dia(181), endsOn: dia(182) })), t("un día que no hay", (d) => oferta(d, 3, { endsOn: "2099-02-30" })),
  ...[{ title: "ab" }, { title: "x".repeat(81) }, { title: "vea www.x.co" }, { title: "visite soda.com hoy" }, { title: 5 }, { terms: "" }, { terms: "x".repeat(501) }, { terms: "https://x" }, { onCheckin: "sí" }, { startsOn: "1/2/2027" }, { endsOn: null }, { otra: 1 }, { op: "borra" }, { offerId: "x" }, { placeId: null }].map((m, i) => t(`oferta mal pedida ${i}`, (d) => oferta(d, 3, m))),
  t("oferta que no es un pedido", (d) => rpc(d, "dir_owner_offer_write", { ...actor(), p_input: [1] })), t("vencida puesta a mano", (d) => d.from("dir_place_offers").insert({ id: O(8), place_id: P(1), title: "Vieja", terms: "x", starts_on: dia(-20), ends_on: dia(-10), created_by: ANA })), t("programada", (d) => oferta(d, 3, { startsOn: dia(30), endsOn: dia(40) })),
  t("cuarta", (d) => oferta(d, 4)), t("quinta", (d) => oferta(d, 5)), t("la sexta no", (d) => oferta(d, 6)), t("termina", (d) => termina(d, 4)), t("termina otra vez", (d) => termina(d, 4)), t("termina la que no hay", (d) => termina(d, 40)), t("termina la de otro negocio", (d) => termina(d, 1, { placeId: P(2) })), t("termina sin permiso", (d) => termina(d, 1, {}, EVA)), t("ya cabe otra", (d) => oferta(d, 6)),
  t("mis ofertas", (d) => misOfertas(d)), t("las lee el equipo", (d) => misOfertas(d, P(1), ANA, EVA)), t("no las lee otro", (d) => misOfertas(d, P(1), EVA)), t("ni sin sesión", (d) => misOfertas(d, P(1), null)), t("ni de donde no hay", (d) => misOfertas(d, uid(999))),
  t("en el escondido hay oferta", (d) => oferta(d, 30, { placeId: P(5) })), t("y no se ve", (d) => ve(d, "dir_place_offers_public", "cafe-oculto")),
  t("las ve cualquiera", (d) => ve(d, "dir_place_offers_public")), ...SLUGS.map((s) => t(`ofertas de ${s}`, (d) => ve(d, "dir_place_offers_public", s))),
  // About.
  t("sin texto todavía", (d) => miAcerca(d)), t("sin permiso no escribe", (d) => acerca(d, "Hola", 0, {}, EVA)), t("el equipo sin permiso no escribe", (d) => acerca(d, "Hola", 0, {}, ANA, EVA)),
  ...[["x".repeat(1501), 0], ["vea www.x.co", 0], [5, 0], ["Hola", "0"], ["Hola", 1.5], ["Hola", 0, { actionId: "x" }], ["Hola", 0, { placeId: "x" }], ["Hola", 0, { otra: 1 }]].map(([a, r, m], i) => t(`acerca mal pedido ${i}`, (d) => acerca(d, a, r, m))),
  t("escribe", (d) => acerca(d, "  Café de la casa.  ", 0)), t("el mismo texto otra vez", (d) => acerca(d, "Café de la casa.", 0)), t("con una versión vieja", (d) => acerca(d, "Otro", 0)), t("corrige el equipo", (d) => acerca(d, "Café y pan.", 1, {}, ANA, LUIS)), t("lo lee", (d) => miAcerca(d)), t("lo lee otro no", (d) => miAcerca(d, P(1), EVA)),
  t("lo ve cualquiera", (d) => ve(d, "dir_place_about_public")), t("en el cerrado", (d) => acerca(d, "Cerramos.", 0, { placeId: P(6) })), t("en el escondido", (d) => acerca(d, "Oculto.", 0, { placeId: P(5) })), ...SLUGS.map((s) => t(`acerca de ${s}`, (d) => ve(d, "dir_place_about_public", s))),
  t("lo quita", (d) => acerca(d, "   ", 2)), t("ya no está", (d) => miAcerca(d)), t("ni se ve", (d) => ve(d, "dir_place_about_public")), t("quitar lo que no hay", (d) => acerca(d, "", 0)), t("vuelve a escribir", (d) => acerca(d, "De nuevo.", 0)),
  // Events.
  t("evento sin sesión", (d) => evento(d, 1, {}, null)), t("evento de quien no administra", (d) => evento(d, 1, {}, EVA)), t("evento del equipo sin permiso", (d) => evento(d, 1, {}, ANA, EVA)), t("evento en un banco", (d) => evento(d, 1, { placeId: P(3) })), t("evento sin reclamar", (d) => evento(d, 1, { placeId: P(4) })),
  ...[{ title: "ab" }, { title: "x".repeat(121) }, { title: "vea www.x.co" }, { startsAt: "mañana" }, { startsAt: null }, { endsAt: hora(4) }, { endsAt: hora(20) }, { priceText: "x".repeat(61) }, { description: "x".repeat(1001) }, { description: "https://x.co" }, { startsAt: hora(-3), endsAt: null }, { startsAt: hora(400), endsAt: null }, { otra: 1 }].map((m, i) => t(`evento mal pedido ${i}`, (d) => evento(d, 1, {}, ANA, null, m))),
  ...[{ actionId: "x" }, { eventId: null }, { action: "borra" }, { placeId: "x" }, { revision: 1 }, { otra: 1 }, { event: "x" }].map((m, i) => t(`pedido de evento malo ${i}`, (d) => evento(d, 1, m))),
  t("evento", (d) => evento(d, 1)), t("el mismo pedido", (d) => evento(d, 1)), t("otro con ese pedido", (d) => evento(d, 1, {}, ANA, null, { title: "Otro título" })), t("ese id otra vez", (d) => evento(d, 2, { eventId: E(1) })), t("evento del equipo", (d) => evento(d, 2, {}, ANA, LUIS, { startsAt: hora(3), endsAt: null, priceText: "", description: null })),
  t("evento en el dos", (d) => evento(d, 3, { placeId: P(2) }, ANA, null, { startsAt: hora(8), endsAt: null })), t("evento en el cerrado", (d) => evento(d, 4, { placeId: P(6) })), t("evento en el escondido", (d) => evento(d, 5, { placeId: P(5) })),
  t("mis eventos", (d) => misEventos(d)), t("los lee el equipo", (d) => misEventos(d, P(1), ANA, EVA)), t("los del banco", (d) => misEventos(d, P(3))), t("no los lee otro", (d) => misEventos(d, P(1), EVA)),
  t("los del negocio", (d) => ve(d, "dir_place_events_public")), ...SLUGS.map((s) => t(`eventos de ${s}`, (d) => ve(d, "dir_place_events_public", s))),
  t("la cartelera", (d) => cartelera(d)), t("de Limón", (d) => cartelera(d, { p_province: "Limón" })), t("de restaurantes", (d) => cartelera(d, { p_vertical: "restaurant", p_limit: 1, p_offset: 1 })), t("desde después", (d) => cartelera(d, { p_from: dia(6) })), t("con topes raros", (d) => cartelera(d, { p_limit: 0, p_offset: -5 })), t("sin decir nada", (d) => rpc(d, "dir_events_public", {})),
  t("la cola de nuevos", (d) => cola(d, "new")), t("la cola sin decir", (d) => rpc(d, "dir_admin_event_queue", {})),
  t("corrige", (d) => cambia(d, 1, 1, 1, {}, ANA, { title: "Noche de boleros" })), t("la misma corrección", (d) => cambia(d, 1, 1, 1, {}, ANA, { title: "Noche de boleros" })), t("con versión vieja", (d) => cambia(d, 2, 1, 1)), t("corrige el que no hay", (d) => cambia(d, 3, 40, 1)), t("corrige sin permiso", (d) => cambia(d, 4, 1, 2, {}, EVA)), t("corrige con versión mal", (d) => cambia(d, 5, 1, "x")),
  t("la esconde", (d) => modera(d, 1, { expectedRevision: 2 })), t("la misma decisión", (d) => modera(d, 1, { expectedRevision: 2 })), t("ya escondido", (d) => modera(d, 2, { expectedRevision: 2 })), t("no lo ve nadie", (d) => ve(d, "dir_place_events_public")), t("ni en la cartelera", (d) => cartelera(d)), t("la cola de escondidos", (d) => cola(d, "hidden")), t("escondido no se aprueba", (d) => modera(d, 3, { decision: "approve", expectedRevision: 2 })),
  t("lo corrige escondido", (d) => cambia(d, 6, 1, 2)), t("lo devuelve", (d) => modera(d, 4, { decision: "restore", expectedRevision: 3 })), t("aprueba sin motivo", (d) => modera(d, 5, { eventId: E(2), decision: "approve", reason: "" })), t("ya revisado", (d) => modera(d, 6, { eventId: E(2), decision: "approve" })),
  t("modera el propio", (d) => modera(d, 7, {}, ANA)), t("modera el que puso su equipo", (d) => modera(d, 7, { eventId: E(2) }, LUIS)), t("modera el que no hay", (d) => modera(d, 7, { eventId: E(40) })), t("con versión vieja modera", (d) => modera(d, 7)), t("modera sin sesión", (d) => modera(d, 7, {}, null)),
  ...[{ reason: "x" }, { reason: null }, { decision: "borra" }, { expectedRevision: "1" }, { actionId: "x" }, { nada: 1 }].map((m, i) => t(`decisión mal pedida ${i}`, (d) => modera(d, 7, m))),
  t("cancela", (d) => cancela(d, 1, 2, 1)), t("cancelado es final", (d) => cambia(d, 7, 2, 2)), t("ni se cancela otra vez", (d) => cancela(d, 2, 2, 2)), t("la cola reciente", (d) => cola(d, "recent", 3)), t("la cola con un tope raro", (d) => cola(d, "new", 0)),
  t("diez al día", async (d) => { const out = []; for (let i = 10; i < 20; i++) out.push(await evento(d, i)); return out; }),
  t("sesenta por delante", async (d) => { await d.from("dir_events").insert(Array.from({ length: 59 }, (_, i) => ({ id: E(100 + i), place_id: P(2), title: `Feria ${i}`, starts_at: hora(10 + i), created_by: ANA, created_at: "2026-01-01T00:00:00+00:00" }))); return [await evento(d, 30, { placeId: P(2) }), await evento(d, 31, { placeId: P(2) })]; }),
  // What only a function does.
  t("no se esconde a mano", (d) => d.from("dir_events").update({ moderation_status: "hidden", moderation_reason: "Porque sí" }).eq("id", E(3))), t("no cambia de negocio", (d) => d.from("dir_events").update({ place_id: P(1) }).eq("id", E(3))), t("no se borra", (d) => d.from("dir_events").delete().eq("id", E(3))), t("no entra revisado", (d) => d.from("dir_events").insert({ id: E(60), place_id: P(1), title: "Así no", starts_at: hora(3), created_by: ANA, reviewed: true })),
  t("la historia no cambia", (d) => d.from("dir_event_history").update({ action: "hide" }).eq("event_id", E(1))), t("una oferta no se borra", (d) => d.from("dir_place_offers").delete().eq("id", O(1))), t("oferta con nombre corto", (d) => d.from("dir_place_offers").insert({ id: O(60), place_id: P(1), title: "ab", terms: "x", starts_on: dia(0), ends_on: dia(1), created_by: ANA })), t("un evento de más de 14 días", (d) => d.from("dir_events").insert({ id: E(61), place_id: P(1), title: "Muy largo", starts_at: hora(3), ends_at: hora(30), created_by: ANA })),
  t("de qué negocio es", (d) => d.from("dir_events").select("place_id").eq("id", E(1)).maybeSingle()),
  t("filas de ofertas", (d) => enOrden(d, "dir_place_offers", "id,place_id,title,terms,starts_on,ends_on,on_checkin,status,created_by", "id").in("place_id", DE_AQUI)), t("filas de eventos", (d) => enOrden(d, "dir_events", "*", "id").in("id", EVENTOS)), t("filas de la historia", (d) => enOrden(d, "dir_event_history", "event_id,revision,action,actor_id,member_id,action_id,snapshot", "event_id", "revision", "action").in("event_id", EVENTOS)),
  ...["ana", "anon"].flatMap((who) => [t(`${who} no llama`, (d) => oferta(d, 90), who), t(`${who} no escribe acerca`, (d) => acerca(d, "x", 0), who), t(`${who} no crea eventos`, (d) => evento(d, 90), who), t(`${who} no modera`, (d) => modera(d, 90), who), t(`${who} no ve por la función`, (d) => ve(d, "dir_place_offers_public"), who), t(`${who} no ve la cartelera`, (d) => cartelera(d), who), t(`${who} no lee`, (d) => d.from("dir_events").select("id"), who), t(`${who} no lee ofertas`, (d) => d.from("dir_place_offers").select("id"), who), t(`${who} no lee acerca`, (d) => d.from("dir_place_about").select("about"), who), t(`${who} no escribe`, (d) => d.from("dir_place_about").insert({ place_id: P(2), about: "x", updated_by: ANA }), who)]),
];
export const TABLAS = [["dir_place_about", "place_id"]];
const I = "vitrina/index.ts", T = "vitrina/tablas.ts";
export const CAMBIOS = [["filtros.ts", "throw new Falla('42501',`permission denied for table ${t.alla??t.nombre}`);", ""], ["motor.ts", "if(!f.pueden.includes(quien.rol))", "if(false)"], ["directorio.ts", "p.claim_status!=='claimed'||", ""], ["negocios/aqui.ts", "m.status='active'", "1"], ["directorio.ts", "&&!await permite(x,miembro,actor,que)", "&&false"], [I, ">=TOPES.ofertas", ">=99"], [I, ">=TOPES.eventosDia", ">=99"], [I, ">=TOPES.eventosVivos", ">=999"],
  [I, "if(p.vertical_id==='banking')", "if(false)"], [I, "if(rev!==null&&e!.revision!==rev)", "if(false)"], [I, "if(e!.status==='cancelled')", "if(false)"], [I, "if(e.created_by===actor||e.member_id===actor)", "if(false)"], [I, "throw new Falla('PT409','Stale about');", ""], [I, "and e.moderation_status='published' and e.starts_at>=?2", "and e.starts_at>=?2"], [I, "p.status='published') and o.status='active'", "p.status<>'x') and o.status='active'"], [T, "if(!c.marcas.has('modera')&&", "if(false&&"], ["directorio.ts", "if(canonica(r.input)!==canonica(input))", "if(false)"]];
