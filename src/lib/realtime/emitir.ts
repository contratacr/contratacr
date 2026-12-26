import type { SupabaseClient } from "@supabase/supabase-js";
import { despuesDeResponder } from "@/lib/after-response";
import { avisosPrimero, traerAvisos } from "@/lib/notifications/primero";
import { areaEncendida, areasEncendidas, enlaceTiempoReal } from "./areas-server";
import type { Senal } from "./senales";

// Who sends each signal: the server, right after it wrote. The browser never can. The receivers always come from the row that
// was written (its owner, the two people of the conversation), so whoever is not in it gets nothing.
// With an area off its signals are dropped here, before any other work. Never throws and never delays an answer.
const ESPERA_MS = 3_000;
const A_LA_VEZ = 25;
/** A notice for thousands (a promotion) does not wake thousands of objects: the rest find it in the safety poll. */
const MAX_PERSONAS = 300;

type Persona = string | null | undefined;

async function enviar(personas: string[], llamar: (objeto: { avisar(s: unknown[]): Promise<unknown>; cerrar(): Promise<unknown> }) => Promise<unknown>) {
  const enlace = await enlaceTiempoReal();
  if (!enlace) return;
  let fallos = 0;
  for (let i = 0; i < personas.length; i += A_LA_VEZ) {
    await Promise.all(personas.slice(i, i + A_LA_VEZ).map(async (persona) => {
      let reloj: ReturnType<typeof setTimeout> | undefined;
      try {
        const tarde = new Promise<never>((_, no) => { reloj = setTimeout(() => no(new Error("timeout")), ESPERA_MS); });
        await Promise.race([llamar(enlace.get(enlace.idFromName(persona))), tarde]);
      } catch { fallos += 1; } finally { clearTimeout(reloj); }
    }));
  }
  if (fallos) console.error(`[tiempo-real] ${fallos} of ${personas.length} not told`); // never who
}

const unicas = (personas: readonly Persona[]) => [...new Set(personas.filter((p): p is string => !!p))].slice(0, MAX_PERSONAS);

/** Tells these people. Ignores the areas that are off. A notice that the database wrote by itself reaches D1 before its owner is told, when
 * that is where they read it (docs/infra/avisos-primero-d1.md); the other signals do not wait for it. */
export function avisar(personas: Persona | readonly Persona[], ...senales: Senal[]): void {
  const avisos = avisosPrimero() ? senales.filter((s) => s.tema === "avisos") : [], ids = avisos.length ? unicas(Array.isArray(personas) ? personas : [personas as Persona]) : [];
  avisarCopiado(personas, ...(avisos.length ? senales.filter((s) => s.tema !== "avisos") : senales));
  if (ids.length) despuesDeResponder(traerAvisos(ids).then(() => avisarCopiado(ids, ...avisos)), "avisos:traer");
}
/** The same when what changed is already where each one reads it. */
export function avisarCopiado(personas: Persona | readonly Persona[], ...senales: Senal[]): void {
  const areas = areasEncendidas();
  if (!areas.length) return;
  const mias = senales.filter((s) => areas.includes(s.tema)), ids = unicas(Array.isArray(personas) ? personas : [personas as Persona]);
  if (mias.length && ids.length) despuesDeResponder(enviar(ids, (objeto) => objeto.avisar(mias)), "tiempo-real");
}

/** Cuts every open channel of an account that was closed or disabled; it can only come back through the session door. */
export function cerrarCanales(persona: string): void {
  // D1 stops being first for a closed account; without this, a minute later.
  if (avisosPrimero()) despuesDeResponder(traerAvisos([persona]), "avisos:cerrar");
  if (areasEncendidas().length) despuesDeResponder(enviar([persona], (objeto) => objeto.cerrar()), "tiempo-real:cerrar");
}

type Partes = { id: string; client_id: string; professional_profile_id: string };
const otraParte = (c: Partes, persona: string) => (c.client_id === persona ? c.professional_profile_id : c.client_id);

/** A message was sent. The person who gets it also has a notice (trigger of direct_messages, migration 806). */
export function avisarMensaje(c: Partes, remitente: string): void {
  avisar(otraParte(c, remitente), { tema: "chat", que: "mensaje", c: c.id }, { tema: "avisos", que: "nuevo" });
  avisar(remitente, { tema: "chat", que: "bandeja", c: c.id });
}
/** A message was edited or deleted for everyone. */
export function avisarHilo(c: Partes, autor: string): void {
  avisar(otraParte(c, autor), { tema: "chat", que: "hilo", c: c.id }, { tema: "avisos", que: "cambio" });
  avisar(autor, { tema: "chat", que: "bandeja", c: c.id });
}
/** The list of these people changed (new, archived, read, blocked…). Reading or deleting a chat also moves its notice (806). */
export function avisarBandeja(personas: Persona | readonly Persona[], id?: string): void {
  avisar(personas, { tema: "chat", que: "bandeja", ...(id ? { c: id } : {}) }, { tema: "avisos", que: "cambio" });
}

/** For callers that only have the conversation's id. Asks who is in it only when somebody would be told. */
export function avisarMensajePorId(db: SupabaseClient, conversacion: string, remitente: string): void {
  if (!areasEncendidas().length) return;
  despuesDeResponder((async () => {
    const { data } = await db.from("direct_conversations").select("id, client_id, professional_profile_id").eq("id", conversacion).maybeSingle();
    const c = data as Partes | null;
    if (c && (c.client_id === remitente || c.professional_profile_id === remitente)) avisarMensaje(c, remitente);
  })(), "tiempo-real:mensaje");
}

/** The team asked whoever suggested a service about it: the notice is written by SQL (request_service_clarification), which only says how many. */
export function avisarAclaracion(db: SupabaseClient, sugerencia: string): void {
  if (!areaEncendida("avisos")) return;
  despuesDeResponder((async () => {
    const { data } = await db.from("service_suggestion_requests").select("profile_id").eq("suggestion_id", sugerencia).not("clarification_ticket_id", "is", null);
    avisar(((data ?? []) as { profile_id: string | null }[]).map((r) => r.profile_id), { tema: "avisos", que: "nuevo" });
  })(), "tiempo-real:aclaracion");
}

/** Conversations with a business: the notice is written by SQL (dir_place_thread_notify), for the client or the managers. */
export function avisarHilosDeNegocio(db: SupabaseClient, hilos: readonly unknown[], autor: string): void {
  const ids = hilos.filter((h): h is string => typeof h === "string");
  if (!areaEncendida("avisos") || !ids.length) return;
  despuesDeResponder((async () => {
    const { data } = await db.from("dir_place_threads").select("customer_id, place_id").in("id", ids);
    const filas = (data ?? []) as { customer_id: string | null; place_id: string }[];
    const { data: equipo } = await db.from("dir_place_managers").select("user_id").in("place_id", [...new Set(filas.map((f) => f.place_id))]).eq("status", "active");
    const personas = [...filas.map((f) => f.customer_id), ...((equipo ?? []) as { user_id: string }[]).map((m) => m.user_id)];
    avisar(personas.filter((p) => p !== autor), { tema: "avisos", que: "nuevo" });
  })(), "tiempo-real:negocio");
}
