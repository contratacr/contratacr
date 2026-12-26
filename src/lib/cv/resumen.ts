import { parseCvDates } from "./dates";
import { aMediaFrase, enLista, habilidadEnFrase, porCuentaPropia, type CvDocumento } from "./documento";
import type { CvEntry } from "./model";

/**
 * "Escribirlo por mí" (owner 2026-12-26): the summary has to sound like the person wrote it, and every tap gives another
 * wording. No model behind it: short first-person sentences with only what the person already answered. No adjectives about
 * them ("responsable", "proactivo"): nobody said it, and it is what gives a generated text away.
 */
export function resumenesPosibles(cv: Pick<CvDocumento, "idioma" | "titular" | "experiencia" | "educacion" | "habilidades">): string[] {
  const en = cv.idioma === "en";
  const oficio = cv.titular.trim().replace(/[.\s]+$/, "");
  const [uno, dos] = cv.experiencia.filter((e) => e.title.trim() && !e.hidden);
  const estudio = cv.educacion.find((e) => e.title.trim() && !e.hidden);
  const puesto = (e: CvEntry) => (en ? `${/^[aeiou]/i.test(e.title.trim()) ? "an" : "a"} ${e.title.trim()}` : aMediaFrase(e.title));
  const lugar = (e: CvEntry) => {
    const o = e.organization.trim();
    if (!o) return "";
    if (porCuentaPropia(o)) return en ? " on my own" : " por cuenta propia";
    return en ? ` at ${o}` : ` en ${o}`;
  };
  const actual = (e: CvEntry) => !!parseCvDates(e.period)?.current;
  const anio = (e: CvEntry) => parseCvDates(e.period)?.startYear ?? "";
  // Another three skills in each wording, when there are more than three.
  const habilidades = (vuelta: number) => {
    const h = cv.habilidades.map((x) => x.trim()).filter(Boolean);
    const tres = h.length <= 3 ? h : [0, 1, 2].map((i) => h[(vuelta * 3 + i) % h.length]);
    return enLista(tres.map((x) => (en ? x : habilidadEnFrase(x))), cv.idioma);
  };
  const conHabilidades = (vuelta: number, frase: (h: string) => string) => { const h = habilidades(vuelta); return h ? frase(h) : ""; };
  const experiencia = (v: number) => conHabilidades(v, (h) => (en ? `I have experience with ${h}.` : `Tengo experiencia en ${h}.`));
  const fuertes = (v: number) => conHabilidades(v, (h) => (en ? `My strong points are ${h}.` : `Mis puntos fuertes son ${h}.`));
  // «Ingeniero de Software» is what one becomes, not what one studies.
  const deTitulo = !!estudio && /^(?:ingenier|licenciad|bachiller\b|t[eé]cnic[oa]\b|contador|abogad|enfermer|arquitect|profesor|doctor)/i.test(estudio.title.trim());
  const estudie = estudio && !(deTitulo && actual(estudio))
    ? (en ? `I ${actual(estudio) ? "am studying" : "studied"} ${estudio.title.trim()}${lugar(estudio)}.` : `${actual(estudio) ? "Estudio" : deTitulo ? "Me gradué de" : "Estudié"} ${aMediaFrase(estudio.title)}${lugar(estudio)}.`)
    : "";
  const titulo = oficio ? `${oficio}.` : "";
  const unir = (...partes: string[]) => partes.filter(Boolean).join(" ");

  const opciones: string[] = [];
  if (uno) {
    const desde = actual(uno) && anio(uno) ? (en ? ` since ${anio(uno)}` : ` desde ${anio(uno)}`) : "";
    const ahora = actual(uno)
      ? (en ? `I ${desde ? "have worked" : "work"} as ${puesto(uno)}${lugar(uno)}${desde}.` : `Trabajo como ${puesto(uno)}${lugar(uno)}${desde}.`)
      : (en ? `My last job was as ${puesto(uno)}${lugar(uno)}.` : `Mi último trabajo fue como ${puesto(uno)}${lugar(uno)}.`);
    const antes = dos ? (en ? `Before that I worked as ${puesto(dos)}${lugar(dos)}.` : `Antes trabajé como ${puesto(dos)}${lugar(dos)}.`) : "";
    const repetido = oficio.toLowerCase() === uno.title.trim().toLowerCase();
    opciones.push(
      unir(repetido ? "" : titulo, ahora, experiencia(0)),
      unir(ahora, antes, fuertes(1)),
      unir(titulo, dos
        ? (en ? `I have worked as ${puesto(uno)}${lugar(uno)} and as ${puesto(dos)}${lugar(dos)}.` : `He trabajado como ${puesto(uno)}${lugar(uno)} y como ${puesto(dos)}${lugar(dos)}.`)
        : (en ? `I have worked as ${puesto(uno)}${lugar(uno)}.` : `He trabajado como ${puesto(uno)}${lugar(uno)}.`), conHabilidades(2, (h) => (en ? `I can help with ${h}.` : `Puedo ayudar en ${h}.`))),
      unir(experiencia(3), ahora, estudie),
      unir(estudie, ahora, fuertes(4)),
    );
  } else {
    opciones.push(unir(titulo, estudie, experiencia(0)), unir(titulo, fuertes(1), estudie), unir(estudie, experiencia(2)), unir(titulo, conHabilidades(3, (h) => (en ? `I can help with ${h}.` : `Puedo ayudar en ${h}.`)), estudie));
  }
  return [...new Set(opciones.filter((o) => o && o.length <= 600))];
}

/** The wording after `actual`, going around; the first one when the text is the person's own. Null: nothing to write from yet. */
export function otroResumen(cv: Parameters<typeof resumenesPosibles>[0] & { resumen: string }): string | null {
  const opciones = resumenesPosibles(cv);
  if (!opciones.length) return null;
  return opciones[(opciones.indexOf(cv.resumen.trim()) + 1) % opciones.length];
}
