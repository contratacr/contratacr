import { boundedSupabaseFetch, createSupabaseBreaker } from "@/lib/supabase/bounded-fetch";
import { accessTokenFromCookies, sessionCookieName } from "./cookie";
import { localVerifyOn, verifySessionLocally } from "./local-verify";

// The local side of the session door (gateway.ts), apart so the middleware does not load the rest.

/** Life a token must have left to be read in the middleware. Above supabase-js's margin (90 s): the renewal of a session,
 * and what happens when it fails, stays entirely in the usual path. */
const MIN_VALIDITY_MS = 120_000;
/** The keys have a short limit and a breaker of their own: they never block the ordinary session check. */
const keysFetch = boundedSupabaseFetch(1_500, createSupabaseBreaker());

/** The person of a token checked here. Null = switched off or not certain: ask the accounts server. */
export async function localPerson(readToken: () => PromiseLike<string | null | undefined>, minValidityMs = 0): Promise<{ id: string } | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!localVerifyOn() || !supabaseUrl) return null;
  try {
    const claims = await verifySessionLocally(await readToken(), { supabaseUrl, fetcher: keysFetch, minValidityMs });
    return claims ? { id: claims.sub } : null;
  } catch {
    return null;
  }
}

/** Public reading sections. Anything not listed (panel, account, registration, sign-in, admin…) is always asked live. */
const READING_SECTIONS = /^\/(?:$|(?:profesionales|negocios|servicios|categorias|empleos|promociones|solicitudes|marca|lista|guias-de-precios|precios|negocios-y-profesionales|restaurantes|cafes|pulperias|supermercados|mercados-y-carnicerias|tiendas|centros-comerciales|farmacias|ferreterias|salud|belleza|gimnasios|veterinarias|talleres|gasolineras|parqueos|lavacar|hospedaje|tours|atracciones|eventos|educacion|bancos|transporte|lugares|vehiculos|inmuebles|como-funciona|terminos|privacidad)(?:\/|$))/;
/** Screens inside those sections that write or handle personal data. */
const NOT_READING = /\/(?:publicar|editar|postular|mis-[a-z-]+|reclamar|crear|solicitar)(?:\/|$)/;

export function isReadingPath(pathWithoutLocale: string): boolean {
  return READING_SECTIONS.test(pathWithoutLocale) && !NOT_READING.test(pathWithoutLocale);
}

/** True when the middleware may let a reading page through without asking who it is: the session is certainly valid. */
export async function readingSessionIsValid(pathWithoutLocale: string, cookies: readonly { name: string; value: string }[]): Promise<boolean> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || !isReadingPath(pathWithoutLocale)) return false;
  return !!await localPerson(async () => accessTokenFromCookies(cookies, sessionCookieName(supabaseUrl)), MIN_VALIDITY_MS);
}
