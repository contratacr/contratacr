// Run: node --test tests/direct-chat/respuestas-en-analitica.test.mjs
// What Analítica says about the answers in Solicitudes, Empleos and Promociones: the real reader over tables in memory. Never a hosted database.
import assert from "node:assert/strict";
import test, { beforeEach } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load, memory } from "./_tablas.mjs";

if (!process.env.DEPURAR) console.error = console.warn = () => {};
const stubs = {
  "@/lib/supabase/admin": "export const createAdminClient=()=>globalThis.__db;", "@/i18n/navigation": "import{createElement}from'react';export const useRouter=()=>({refresh(){}}),Link=({href,prefetch,children,...r})=>createElement('a',{href,...r},children);",
};
const app = await load(`export * from './src/lib/admin/publication-answers';export * from './src/lib/admin/publication-answers-tally';`, stubs);
const HORA = 3_600_000, DIA = 24 * HORA, AHORA = Date.parse("2026-12-28T18:00:00Z"), hace = (d) => new Date(AHORA - d * DIA).toISOString(), uid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CARLA = uid(1), PABLO = uid(2), PAULA = uid(3), ADMIN = uid(4), PRUEBA = uid(5), EVA = uid(6), PRO = uid(12), PRO2 = uid(13), PROE = uid(16), SOL = uid(20), SOL2 = uid(21), EMP = uid(30), PROMO = uid(40);
let t;
const ver = (fails = {}) => app.getPublicationAnswers(globalThis.__db = memory(t, { fails }), AHORA);
beforeEach(() => {
  const cuenta = { is_disabled: false }, solicitud = (id, client_id, d) => ({ id, client_id, title: `Solicitud ${id.slice(-2)}`, status: "open", contact_mode: "proposals", target_professional_id: null, created_at: hace(d), profiles: cuenta });
  const eva = { profile_id: EVA, is_banned: false, profiles: cuenta };
  t = {
    profiles: [[CARLA, "client", "c@correo.cr"], [PABLO, "professional", "p@correo.cr"], [PAULA, "professional", "u@correo.cr"], [ADMIN, "admin", "a@correo.cr"], [PRUEBA, "client", "x@algo.test"], [EVA, "professional", "e@correo.cr"]].map(([id, role, email]) => ({ id, role, email })),
    professionals: [[PRO, PABLO], [PRO2, PAULA], [PROE, EVA]].map(([id, profile_id]) => ({ id, profile_id })),
    projects: [solicitud(SOL, CARLA, 10), solicitud(SOL2, PRUEBA, 10), solicitud(uid(22), CARLA, 3), solicitud(uid(23), CARLA, 60)],
    job_posts: [{ id: EMP, title: "Cajera", status: "published", created_at: hace(12), updated_at: hace(12), application_deadline: null, professionals: eva }],
    professional_offers: [{ id: PROMO, professional_id: PROE, title: "Dos por uno", status: "published", created_at: hace(9), updated_at: hace(9), valid_until: null, professionals: eva }],
    direct_conversations: [], direct_messages: [], user_push_tokens: [], publication_round_log: [], publication_rules: [{ rule: "jobs", state: "on", since: hace(5) }, { rule: "stale", state: "off", since: null }],
    interaction_events: [
      { id: 1, event_type: "project_lead_whatsapp", viewer_user_id: PABLO, metadata: { project_id: SOL }, created_at: hace(4) }, { id: 2, event_type: "whatsapp_click", viewer_user_id: null, metadata: { offerId: PROMO }, created_at: hace(4) },
      { id: 3, event_type: "whatsapp_click", viewer_user_id: ADMIN, metadata: { offerId: PROMO }, created_at: hace(4) }, { id: 4, event_type: "whatsapp_click", viewer_user_id: null, metadata: {}, created_at: hace(4) }, { id: 5, event_type: "whatsapp_click", viewer_user_id: null, metadata: { offerId: PROMO }, created_at: hace(40) },
    ],
    job_applications: [
      { id: uid(60), job_id: EMP, applicant_id: CARLA, status: "submitted", created_at: hace(8), updated_at: hace(8), conversation_id: null, job_posts: { status: "published" } }, { id: uid(61), job_id: EMP, applicant_id: PABLO, status: "reviewing", created_at: hace(8), updated_at: hace(7), conversation_id: null, job_posts: { status: "published" } },
      { id: uid(62), job_id: EMP, applicant_id: PRUEBA, status: "submitted", created_at: hace(8), updated_at: hace(8), conversation_id: null, job_posts: { status: "published" } },
    ],
  };
  const propuesta = (id, s, professional_id, profile_id, d, mas = {}) => ({ id, project_id: s.id, professional_id, status: "pending", withdrawn_at: null, created_at: hace(d), updated_at: hace(d), projects: s, professionals: { profile_id }, ...mas });
  t.proposals = [propuesta(uid(50), t.projects[0], PRO, PABLO, 9), propuesta(uid(51), t.projects[0], PRO2, PAULA, 9), propuesta(uid(52), t.projects[1], PRO, PABLO, 9), propuesta(uid(53), t.projects[2], PRO, PABLO, 1), propuesta(uid(54), t.projects[0], PROE, EVA, 9, { withdrawn_at: hace(8) })];
});
const hilo = (id, client_id, professional_id, professional_profile_id, mas, ...mensajes) => {
  t.direct_conversations.push({ id, client_id, professional_id, professional_profile_id, project_id: null, proposal_id: null, subject: null, client_unread_count: 0, professional_unread_count: 0, client_deleted_at: null, professional_deleted_at: null, status: "open", created_at: hace(mensajes[0][1]), last_message_at: hace(mensajes.at(-1)[1]), ...mas });
  for (const [sender_id, d, type] of mensajes) t.direct_messages.push({ id: `m${t.direct_messages.length}`, conversation_id: id, sender_id, created_at: hace(d), card: type ? { type } : null });
};

test("the figures of each section, without administrators nor test accounts", async () => {
  hilo("h1", CARLA, PRO, PABLO, { project_id: SOL, proposal_id: uid(50) }, [PABLO, 9, "proposal"], [CARLA, 8.5]);
  hilo("h2", CARLA, PROE, EVA, { subject: "dos por uno " }, [CARLA, 5], [EVA, 4]); hilo("h3", CARLA, PRO, PABLO, { subject: "Una consulta" }, [CARLA, 5]);
  const { secciones: s } = await ver();
  assert.deepEqual(s.requests, { publicadas: 2, conContacto: 2, propuestas: 3, postulaciones: 0, conversaciones: 1, whatsapp: 1, a48h: { sin: 1, de: 2 }, a7d: { sin: 1, de: 2 }, respuestaTipicaMs: 12 * HORA });
  assert.deepEqual(s.jobs, { publicadas: 1, conContacto: 1, propuestas: 0, postulaciones: 2, conversaciones: 0, whatsapp: 0, a48h: { sin: 1, de: 2 }, a7d: { sin: 1, de: 2 }, respuestaTipicaMs: DIA });
  assert.deepEqual(s.offers, { publicadas: 1, conContacto: 1, propuestas: 0, postulaciones: 0, conversaciones: 1, whatsapp: 1, a48h: { sin: 0, de: 1 }, a7d: { sin: 0, de: 0 }, respuestaTipicaMs: DIA });
});

test("an answer that came late counts as late, and the typical time is the middle one", () => {
  const c = (at, r) => ({ seccion: "jobs", ref: "j", persona: "x", dueno: "d", at: AHORA - at * DIA, respuesta: r === null ? null : AHORA - r * DIA, tipo: "postulacion" });
  const r = app.contarRespuestas({ publicaciones: [], contactos: [c(20, 19), c(20, 17), c(20, 5), c(20, null), c(1, null), { ...c(20, null), persona: "d" }], toques: [], conversaciones: [], fuera: new Set(), ahora: AHORA }).jobs;
  assert.deepEqual([r.a48h, r.a7d, r.respuestaTipicaMs / DIA, r.postulaciones], [{ sin: 3, de: 4 }, { sin: 2, de: 4 }, 3, 5]);
  assert.deepEqual([0.5, 1, 30, 72].map((h) => app.enPalabras(h * HORA)), ["menos de 1 hora", "1 hora", "30 horas", "3 días"]);
});

test("what waits today: together by publication, oldest first, with its address", async () => {
  hilo("h2", CARLA, PROE, EVA, { subject: "Dos por uno", professional_unread_count: 1 }, [CARLA, 3]); hilo("h4", ADMIN, PROE, EVA, { subject: "Dos por uno", professional_unread_count: 1 }, [ADMIN, 3]);
  const { pendientes } = await ver(); assert.deepEqual(pendientes.map((p) => [p.seccion, p.tipo, p.cuantos, p.ruta]), [["requests", "propuesta", 2, `/solicitudes/${SOL}`], ["jobs", "postulacion", 1, `/empleos/${EMP}`], ["offers", "mensaje", 1, `/promociones/${PROMO}`]]);
  // The client answered one of the two proposals.
  hilo("h1", CARLA, PRO, PABLO, { project_id: SOL }, [CARLA, 1]); assert.equal((await ver()).pendientes[0].cuantos, 1);
});

test("without a last day and without activity: only old ones, and not of whoever opened the app or wrote", async () => {
  assert.deepEqual((await ver()).sinFecha, []); t.job_posts[0].updated_at = hace(100); t.professional_offers[0].updated_at = hace(120); assert.deepEqual((await ver()).sinFecha.map((x) => x.ref), [PROMO, EMP]);
  t.user_push_tokens.push({ user_id: EVA, last_seen_at: hace(20) }); assert.deepEqual((await ver()).sinFecha, []); t.user_push_tokens = []; hilo("h9", CARLA, PROE, EVA, {}, [EVA, 30]); assert.deepEqual((await ver()).sinFecha, []);
});

test("the round: which rules are on, what was sent and paused, and a base without its tables", async () => {
  const hecho = (action, via, d) => ({ rule: "jobs", action, ref_id: EMP, episode: "", person_id: EVA, via, at: hace(d) }); t.publication_round_log.push(hecho("sigue_disponible", "correo", 9), hecho("pausado", "ninguno", 2), hecho("sigue_disponible", "aviso", 60));
  assert.deepEqual((await ver()).ronda, { instalada: true, reglas: [{ regla: "jobs", desde: hace(5) }, { regla: "stale", desde: null }], hechos: [{ regla: "jobs", accion: "sigue_disponible", correo: 1, aviso: 0, ninguno: 0 }, { regla: "jobs", accion: "pausado", correo: 0, aviso: 0, ninguno: 1 }], ultima: hace(2) });
  const falta = { code: "PGRST205", message: "missing" }, sin = await ver({ publication_rules: falta, publication_round_log: falta }); assert.deepEqual(sin.ronda, { instalada: false, reglas: [], hechos: [], ultima: null }); assert.ok(sin.secciones && sin.pendientes);
});

test("a part that cannot be read is null, never a zero, and the others stay", async () => {
  const a = await ver({ interaction_events: true }); assert.equal(a.secciones, null); assert.ok(a.pendientes && a.sinFecha && a.ronda);
  hilo("h1", CARLA, PRO, PABLO, { project_id: SOL }, [CARLA, 1]); const b = await ver({ direct_messages: true }); assert.deepEqual([b.secciones, b.pendientes, !!b.sinFecha, !!b.ronda], [null, null, true, true]); assert.deepEqual((await ver({ profiles: true })).secciones, null);
});

test("the block on the page: figures, what waits, and the notice of what could not be read", async () => {
  const { AdminPublicationAnswers: Bloque } = await load("export * from './src/components/admin/admin-publication-answers';", stubs), pintar = async (fails) => renderToStaticMarkup(createElement(Bloque, { data: await ver(fails) }));
  const html = await pintar(); for (const x of ["Solicitudes", "Empleos", "Promociones", "Sin contestar a las 48 horas", `href="/solicitudes/${SOL}"`, "2 propuestas", "Preguntar si un empleo sigue disponible"]) assert.ok(html.includes(x), x);
  assert.ok(!html.includes("data-load-failed")); const roto = await pintar({ interaction_events: true }); assert.equal(roto.split("data-load-failed").length - 1, 1); assert.ok(roto.includes("No pudimos cargar las cifras"));
});
