import type { Seccion } from "@/lib/publications/asuntos";
import { DIA } from "@/lib/publications/ronda-reglas";

// The figures of "Respuestas en solicitudes, empleos y promociones" (Analítica), without the database, so that they can be tested.
export const SECCIONES: readonly Seccion[] = ["requests", "jobs", "offers"];
export const VENTANA_DIAS = 28;

export type Publicacion = { id: string; seccion: Seccion; persona: string | null };
/** Somebody who wrote about a publication and waits for an answer: a proposal, an application or a first message. `respuesta`: when it was answered. */
export type Contacto = { seccion: Seccion; ref: string | null; persona: string; dueno: string; at: number; respuesta: number | null; tipo: "propuesta" | "postulacion" | "mensaje" };
export type ToqueDeWhatsapp = { seccion: Seccion; ref: string; persona: string | null };
/** A conversation where somebody wrote something, besides sending a proposal or an application. */
export type Conversacion = { seccion: Seccion; cliente: string; profesional: string };
export type CifrasDeSeccion = {
  publicadas: number; conContacto: number; propuestas: number; postulaciones: number; conversaciones: number; whatsapp: number;
  /** Of the contacts that already had that time to be answered (`de`), how many were not answered within it. */
  a48h: { sin: number; de: number }; a7d: { sin: number; de: number };
  /** The middle one of the times until the first answer. Null: nobody answered yet. */
  respuestaTipicaMs: number | null;
};

const mediana = (tiempos: number[]) => {
  if (!tiempos.length) return null;
  const orden = [...tiempos].sort((a, b) => a - b), mitad = orden.length >> 1;
  return orden.length % 2 ? orden[mitad] : (orden[mitad - 1] + orden[mitad]) / 2;
};

/** `fuera`: administrators and test accounts. Nothing of theirs, nor sent to them, is counted. */
export function contarRespuestas({ publicaciones, contactos, toques, conversaciones, fuera, ahora }: { publicaciones: readonly Publicacion[]; contactos: readonly Contacto[]; toques: readonly ToqueDeWhatsapp[]; conversaciones: readonly Conversacion[]; fuera: ReadonlySet<string>; ahora: number }): Record<Seccion, CifrasDeSeccion> {
  const sinContar = (persona: string | null) => persona !== null && fuera.has(persona);
  const validos = contactos.filter((c) => c.persona !== c.dueno && !sinContar(c.persona) && !sinContar(c.dueno)), clics = toques.filter((t) => !sinContar(t.persona));
  const tarde = (lista: readonly Contacto[], limite: number) => {
    const conTiempo = lista.filter((c) => ahora - c.at >= limite);
    return { de: conTiempo.length, sin: conTiempo.filter((c) => c.respuesta === null || c.respuesta - c.at > limite).length };
  };
  return Object.fromEntries(SECCIONES.map((seccion) => {
    const suyos = validos.filter((c) => c.seccion === seccion), toco = clics.filter((t) => t.seccion === seccion), publicadas = publicaciones.filter((p) => p.seccion === seccion && !sinContar(p.persona));
    const conAlgo = new Set([...suyos.map((c) => c.ref), ...toco.map((t) => t.ref)]), de = (tipo: Contacto["tipo"]) => suyos.filter((c) => c.tipo === tipo).length;
    return [seccion, {
      publicadas: publicadas.length, conContacto: publicadas.filter((p) => conAlgo.has(p.id)).length, propuestas: de("propuesta"), postulaciones: de("postulacion"), conversaciones: conversaciones.filter((c) => c.seccion === seccion && !sinContar(c.cliente) && !sinContar(c.profesional)).length, whatsapp: toco.length,
      a48h: tarde(suyos, 2 * DIA), a7d: tarde(suyos, 7 * DIA), respuestaTipicaMs: mediana(suyos.flatMap((c) => (c.respuesta === null ? [] : [Math.max(0, c.respuesta - c.at)]))),
    }];
  })) as Record<Seccion, CifrasDeSeccion>;
}

/** One publication with something without an answer today. */
export type SinContestar = { seccion: Seccion; ref: string; titulo: string; ruta: string; cuantos: number; desde: string; tipo: Contacto["tipo"] };
/** Together by publication, the one that waits longest first. */
export function juntarPendientes(filas: readonly Omit<SinContestar, "cuantos">[]): SinContestar[] {
  const por = new Map<string, SinContestar>();
  for (const f of filas) {
    const k = `${f.ref}|${f.tipo}`, ya = por.get(k);
    por.set(k, ya ? { ...ya, cuantos: ya.cuantos + 1, desde: ya.desde < f.desde ? ya.desde : f.desde } : { ...f, cuantos: 1 });
  }
  return [...por.values()].sort((a, b) => a.desde.localeCompare(b.desde));
}
export function enPalabras(ms: number): string {
  const horas = ms / 3_600_000;
  if (horas < 1) return "menos de 1 hora";
  if (horas < 48) { const h = Math.round(horas); return h === 1 ? "1 hora" : `${h} horas`; }
  const dias = Math.round(horas / 24);
  return `${dias} días`;
}
