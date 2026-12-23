import { languageOfficialId } from "@/lib/data/languages";
import { narrows } from "@/lib/directory/section-filters";
import { OTRA_ASEGURADORA, OTRO_IDIOMA } from "@/lib/data/otros-valores";

// QUÉ OFRECEN LOS FILTROS DE PROFESIONALES (dueño, 22-dic-2026: los filtros siguen a los resultados). Sale de la lista
// que la búsqueda ya tiene en memoria, sin otra consulta: una opción se ofrece si alguien de ESTA búsqueda la cumple y si
// elegirla cambia la lista (el español, que lo hablan todos, no se ofrece). Lo elegido lo agrega quien pinta el filtro,
// para poder quitarlo. Los textos escritos a mano («otro:», «otra:») nunca llegan aquí.
export type OpcionesDeBusqueda = {
  languages: string[];
  insurers: string[];
  modalities: ("in_person" | "video")[];
  /** «Más experiencia» ordena algo: alguien de la lista la publicó. */
  experience: boolean;
};
type Resultado = { languages?: string[]; insuranceNetworks?: string[]; videoconsulta?: boolean; coverage?: { country?: boolean } | null };

export function opcionesDeResultados<T extends Resultado>(lista: T[], es: { presencial: (pro: T) => boolean; experiencia: (pro: T) => boolean }): OpcionesDeBusqueda {
  const idiomas = new Map<string, number>();
  const aseguradoras = new Map<string, number>();
  const sumar = (mapa: Map<string, number>, valores: Iterable<string>) => { for (const v of valores) mapa.set(v, (mapa.get(v) ?? 0) + 1); };
  let presencial = 0, video = 0;
  for (const pro of lista) {
    // Quien no marcó nada habla español (así lo muestra la búsqueda).
    const habla = pro.languages?.length ? pro.languages : ["es"];
    sumar(idiomas, new Set(habla.map((v) => languageOfficialId(String(v))).filter((v): v is string => !!v)));
    sumar(aseguradoras, new Set((pro.insuranceNetworks ?? []).filter((v) => typeof v === "string" && !v.startsWith(OTRA_ASEGURADORA) && !v.startsWith(OTRO_IDIOMA))));
    if (es.presencial(pro)) presencial++;
    if (pro.videoconsulta || pro.coverage?.country) video++;
  }
  const utiles = (mapa: Map<string, number>) => [...mapa].filter(([, n]) => narrows(n, lista.length)).map(([v]) => v);
  return {
    languages: utiles(idiomas),
    insurers: utiles(aseguradoras),
    modalities: [...(narrows(presencial, lista.length) ? ["in_person" as const] : []), ...(narrows(video, lista.length) ? ["video" as const] : [])],
    experience: lista.length > 1 && lista.some(es.experiencia),
  };
}
