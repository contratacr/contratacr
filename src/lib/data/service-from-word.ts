import { ALL_CATEGORIES, normalizeText, resolveCategoryIntent } from "@/lib/data/categories";
import { SERVICE_SEARCH_ALIASES } from "@/lib/data/service-search-aliases";
import { canonicalServiceId } from "@/lib/data/service-id-aliases";

/**
 * The service a person means when the address carries the trade instead of the service
 * (/profesionales/electricista/alajuela → electricidad). Exact words only, from the reviewed vocabulary of the search
 * (names, keywords and aliases); a word that belongs to two services goes where the
 * search box takes it, so the address and the box agree. It never guesses: an unknown word stays as it was.
 */
const plana = (texto: string) => normalizeText(texto).replace(/[^a-z0-9]+/g, " ").trim();
let palabras: Map<string, string | null> | null = null;

function vocabulario() {
  if (palabras) return palabras;
  const mapa = new Map<string, string | null>();
  for (const c of ALL_CATEGORIES) {
    const id = canonicalServiceId(c.id);
    for (const texto of [c.label, ...c.keywords, ...(SERVICE_SEARCH_ALIASES[c.id] ?? [])]) {
      const clave = plana(texto);
      if (clave.length < 4) continue;
      const previo = mapa.get(clave);
      mapa.set(clave, previo === undefined || previo === id ? id : null);
    }
  }
  // Services that only live in the catalogue of the database (oftalmologia): their reviewed words, without taking any from the others.
  const deAntes = new Set(mapa.keys()), conocidos = new Set(ALL_CATEGORIES.map((c) => c.id));
  for (const [servicio, textos] of Object.entries(SERVICE_SEARCH_ALIASES)) {
    if (conocidos.has(servicio)) continue;
    const id = canonicalServiceId(servicio);
    for (const clave of textos.map(plana)) {
      if (clave.length < 4 || deAntes.has(clave)) continue;
      const previo = mapa.get(clave);
      mapa.set(clave, previo === undefined || previo === id ? id : null);
    }
  }
  return (palabras = mapa);
}

export function servicioDeUnaPalabra(tramo: string): string | null {
  const dicho = plana(tramo);
  if (!dicho || dicho.split(" ").length > 4) return null;
  const mapa = vocabulario();
  for (const forma of [dicho, dicho.replace(/s$/, ""), dicho.replace(/es$/, "")]) {
    const id = mapa.get(forma);
    if (id) return id;
    // Shared by two services: the same answer the search gives when the word is typed there.
    if (id === null) {
      const firme = resolveCategoryIntent(forma);
      return firme ? canonicalServiceId(firme.id) : null;
    }
  }
  return null;
}
