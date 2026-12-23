import { originalDeMiniatura } from "@/lib/r2-image-url";

/**
 * Pictures this document has already painted. A screen that comes back mounts its <img> again: the file is in the
 * browser's memory, but a component that fades every new picture in made each one leave and return («parpadeo»,
 * AGENTS.md «Carga inmediata y sin parpadeos»). A known picture is shown at once, without a fade. A missing small copy is
 * remembered too, so its original is asked for directly instead of failing again on every visit.
 */
const vistas = new Set<string>();
const sinCopia = new Set<string>();
const MAXIMO = 3_000;

function anotar(en: Set<string>, src: string) {
  if (en.size >= MAXIMO) en.clear();
  en.add(src);
}

export const fotoYaVista = (src: string): boolean => vistas.has(src);
export const anotarFotoVista = (src: string): void => anotar(vistas, src);
export const copiaAusente = (src: string): boolean => sinCopia.has(src);
/** `src`, or its original when the small copy is already known not to exist (it failed again on every return). */
export const copiaQueExiste = (src: string): string => (sinCopia.has(src) ? originalDeMiniatura(src) ?? src : src);
export const anotarCopiaAusente = (src: string): void => anotar(sinCopia, src);

/** For a plain <img> that mounts again: decoded with the frame it appears in, instead of leaving its box empty for one. */
export const enElActo = (src: string | undefined): { loading: "eager"; decoding: "sync" } | null =>
  (src && vistas.has(src) ? { loading: "eager", decoding: "sync" } : null);
