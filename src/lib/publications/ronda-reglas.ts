import type { Regla } from "./reglas";

// What the round decides, without the database (docs/infra/reglas-de-publicaciones.md). Everything here is tested with node.
export const HORA = 3_600_000, DIA = 24 * HORA;
/** Two days without an answer; a job, seven, and seven more before it is paused; the WhatsApp of a request, three. */
export const LIMITES = { respuesta: 2 * DIA, empleo: 7 * DIA, pausa: 7 * DIA, whatsapp: 3 * DIA } as const;
/** How many people the round tells at most in one go. The rest wait for the next one, a few hours later. */
export const PERSONAS_POR_RONDA = 60;

// Costa Rica is always six hours behind UTC.
const enCR = (ms: number) => new Date(ms - 6 * HORA);
export const diaCR = (ms: number): string => enCR(ms).toISOString().slice(0, 10);
export const inicioDelDiaCR = (ms: number): number => Date.parse(`${diaCR(ms)}T06:00:00Z`);
/** Whether something may be sent now: from 8 a.m. to 5 p.m. GitHub may start a round late. */
export const enHorario = (ms: number): boolean => { const h = enCR(ms).getUTCHours(); return h >= 8 && h < 17; };

/** Of something that arrived at `llego`: old enough to be reminded, and after the rule was turned on. */
export const leToca = (llego: string | null | undefined, desde: number, limite: number, ahora: number): boolean => {
  const t = Date.parse(llego ?? "");
  return Number.isFinite(t) && t >= desde && ahora - t >= limite;
};

export type Mensaje = { sender: string; at: string; card?: string | null };
/** The cards that have their own reminder: a proposal, a quote that was asked, an application. */
const CON_LO_SUYO = new Set(["proposal", "quote_request", "job_application"]);

export type Hilo = { cliente: string; profesional: string; sinLeerCliente: number; sinLeerProfesional: number };
/**
 * Whoever has to answer a conversation, or null. `mensajes`: in order. The last ones are of the same person, the first of them has waited two days, and
 * the other one either has not read it, or read it and never wrote anything there: "ok, thanks" at the end of a conversation needs no answer.
 */
export function quienDebeContestar(hilo: Hilo, mensajes: readonly Mensaje[], desde: number, ahora: number): { persona: string; leido: boolean } | null {
  const ultimo = mensajes.at(-1);
  if (!ultimo || ![hilo.cliente, hilo.profesional].includes(ultimo.sender)) return null;
  let i = mensajes.length - 1;
  while (i > 0 && mensajes[i - 1].sender === ultimo.sender) i--;
  const espera = mensajes.slice(i), persona = ultimo.sender === hilo.cliente ? hilo.profesional : hilo.cliente;
  if (espera.some((m) => CON_LO_SUYO.has(m.card ?? ""))) return null;
  if (!leToca(espera[0].at, desde, LIMITES.respuesta, ahora)) return null;
  const leido = (persona === hilo.cliente ? hilo.sinLeerCliente : hilo.sinLeerProfesional) <= 0;
  return leido && mensajes.some((m) => m.sender === persona) ? null : { persona, leido };
}

export type Postulacion = { status: string; created_at: string; updated_at?: string | null };
/**
 * Whether a job has to be asked about: it has an application that nobody reviewed, and whoever published it did nothing with the job for seven days.
 * `movimientos`: when they edited it, wrote to an applicant or changed another application.
 */
export function preguntarPorEmpleo(postulaciones: readonly Postulacion[], movimientos: readonly (string | null | undefined)[], desde: number, ahora: number): boolean {
  const sinRevisar = postulaciones.filter((p) => p.status === "submitted").map((p) => Date.parse(p.created_at)).filter((t) => t >= desde);
  if (!sinRevisar.length) return false;
  const suyos = [...movimientos, ...postulaciones.filter((p) => ["reviewing", "shortlisted", "rejected", "hired"].includes(p.status)).map((p) => p.updated_at)]
    .map((x) => Date.parse(x ?? "")).filter(Number.isFinite);
  return ahora - Math.max(Math.min(...sinRevisar), ...suyos) >= LIMITES.empleo;
}

/** The last day passed: from the next morning, and for three more in case a round did not run. `ultimo`: a date. */
export const vencioHaceNada = (ultimo: string | null | undefined, desde: number, ahora: number): boolean => {
  if (!ultimo || !/^\d{4}-\d\d-\d\d/.test(ultimo)) return false;
  const paso = Date.parse(`${ultimo.slice(0, 10)}T06:00:00Z`) + DIA;
  return paso <= ahora && paso >= desde && ahora - paso < 4 * DIA;
};

/** Something one person has to know. `ref` and `episodio`: what it is about, once. */
export type Asunto = {
  rule: Regla; action: string; ref: string; episodio: string; persona: string;
  /** One sentence for the e-mail, and its button. */
  frase: string; boton: string; ruta: string;
  /** Also in Notificaciones, when nothing there told them yet. */
  aviso?: { type: string; title: string; message: string; data: Record<string, unknown> };
};

/** Everything of one person goes in one e-mail, at most one a day: whoever already had theirs today waits for tomorrow. */
export function porPersona(asuntos: readonly Asunto[], yaHoy: ReadonlySet<string>, tope = PERSONAS_POR_RONDA): { envios: Map<string, Asunto[]>; esperan: number } {
  const todos = new Map<string, Asunto[]>();
  for (const a of asuntos) if (!yaHoy.has(a.persona)) todos.set(a.persona, [...(todos.get(a.persona) ?? []), a]);
  const envios = new Map([...todos].slice(0, tope));
  return { envios, esperan: new Set(asuntos.map((a) => a.persona)).size - envios.size };
}

export function correoDe(asuntos: readonly Asunto[]) {
  const [uno] = asuntos;
  if (asuntos.length === 1) return { asunto: uno.frase.length <= 90 ? uno.frase.replace(/\.$/, "") : "Tiene algo pendiente en ContrataCR", titular: uno.frase, parrafos: [] as string[], boton: { texto: uno.boton, ruta: uno.ruta }, enlaces: undefined };
  return {
    asunto: `Tiene ${asuntos.length} asuntos pendientes en ContrataCR`, titular: "Esto espera su respuesta:", parrafos: [] as string[],
    boton: { texto: "Abrir ContrataCR", ruta: "/notificaciones" }, enlaces: asuntos.map((a) => ({ frase: a.frase, texto: a.boton, ruta: a.ruta })),
  };
}
