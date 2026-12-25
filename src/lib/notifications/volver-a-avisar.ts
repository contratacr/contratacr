import { enforceRateLimitKey } from "@/lib/rate-limit";

const UN_DIA = 86_400_000;
/** Beyond the first notice of each publication: how many more a person can cause in a day, adding all their publications. */
const REPETIDOS_POR_DIA = 3;

/**
 * Whether what just happened to a publication (`cerrada:<id>`, `elegida:<id>`, `promocion:<id>`) may be told to other people
 * again (docs/infra/puerta-de-avisos.md, section 6). The first time in a day always; after that, a few times a day per person.
 * It never decides whether the publication can change. If the counter does not answer, the notice goes out: somebody waiting
 * for an answer must not miss it because of us.
 */
export async function puedeVolverAAvisar(persona: string, publicacion: string): Promise<boolean> {
  const cabe = async (llave: string, tope: number) => (await enforceRateLimitKey(llave, tope, UN_DIA))?.status !== 429;
  return await cabe(`aviso-publicacion:${publicacion}`, 1) || await cabe(`aviso-repetido:${persona}`, REPETIDOS_POR_DIA);
}
