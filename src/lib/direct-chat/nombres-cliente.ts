// The names of the list of Mensajes are not kept in D1 (docs/infra/lista-mensajes-d1.md, section 1). While the list is open, each quiet reload says which
// names it holds, and the server only reads them again if one of those people changed, or is another. Opening the list always asks for them.
// Only in the memory of this tab, and forgotten on signing out.

type Fila = Record<string, unknown> & { id: string; professionals?: (Record<string, unknown> & { profiles?: Record<string, unknown> | null }) | null; client_profile?: Record<string, unknown> | null };
type Respuesta = { conversations?: Fila[]; nombres?: string; mismos?: boolean; error?: string };
type Guardados = { marca: string; de: Map<string, { profesional: unknown; numero: unknown; cliente: unknown }> };

const guardados = new Map<string, Guardados>();
export const olvidarNombres = () => guardados.clear();

const nombresDe = (filas: Fila[]) => new Map(filas.map((c) => [c.id, { profesional: c.professionals?.profiles?.full_name, numero: c.professional_whatsapp, cliente: c.client_profile?.full_name }]));

/** With the names that are held. Null: one is missing. */
function conNombres(filas: Fila[], de: Guardados["de"]): Fila[] | null {
  const todas: Fila[] = [];
  for (const c of filas) {
    const n = de.get(c.id);
    if (!n) return null;
    todas.push({
      ...c, professional_whatsapp: n.numero,
      professionals: c.professionals ? { ...c.professionals, profiles: { ...c.professionals.profiles, full_name: n.profesional } } : c.professionals,
      client_profile: c.client_profile ? { ...c.client_profile, full_name: n.cliente } : c.client_profile,
    });
  }
  return todas;
}

/** `callada`: nobody opened the list just now; it is being kept up to date. */
export async function pedirLista<R extends { ok: boolean; json(): Promise<unknown> }>(url: string, bandeja: string, callada: boolean, pedir: (url: string) => Promise<R>): Promise<{ res: R; json: Respuesta }> {
  // The ones of the moment of asking: another answer may arrive meanwhile with others.
  const tiene = callada ? guardados.get(bandeja) : undefined;
  const res = await pedir(tiene ? `${url}${url.includes("?") ? "&" : "?"}nombres=${tiene.marca}` : url);
  const json = await res.json() as Respuesta;
  if (!res.ok || !Array.isArray(json?.conversations)) return { res, json };
  if (json.mismos) {
    const filas = tiene && conNombres(json.conversations, tiene.de);
    if (filas) return { res, json: { ...json, conversations: filas } };
    guardados.delete(bandeja);
    return pedirLista(url, bandeja, false, pedir);
  }
  if (json.nombres) guardados.set(bandeja, { marca: json.nombres, de: nombresDe(json.conversations) });
  else guardados.delete(bandeja);
  return { res, json };
}
