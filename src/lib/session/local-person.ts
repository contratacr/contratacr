import { accountsFetch } from "@/lib/cuentas/puerta";
import { boundedSupabaseFetch, createSupabaseBreaker } from "@/lib/supabase/bounded-fetch";
import { accessTokenFromCookies, sessionCookieName, settledTokenFromCookies } from "./cookie";
import { localVerifyOn, verifySessionLocally, type SessionClaims } from "./local-verify";
import { isAlwaysLivePath, knownState, sessionCopyOn, type KnownState } from "./session-copy";

// The local side of the session door (gateway.ts), apart so the middleware does not load the rest.

/** Life a token must have left to be read in the middleware. Above supabase-js's margin (90 s): the renewal of a session,
 * and what happens when it fails, stays entirely in the usual path. */
const MIN_VALIDITY_MS = 120_000;
/** The keys have a short limit and a breaker of their own: they never block the ordinary session check. */
const keysFetch = accountsFetch(boundedSupabaseFetch(1_500, createSupabaseBreaker()));

async function localClaims(readToken: () => PromiseLike<string | null | undefined>, minValidityMs: number): Promise<SessionClaims | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl) return null;
  try {
    return await verifySessionLocally(await readToken(), { supabaseUrl, fetcher: keysFetch, minValidityMs });
  } catch {
    return null;
  }
}

/** The person of a token checked here. Null = switched off or not certain: ask the accounts server. */
export async function localPerson(readToken: () => PromiseLike<string | null | undefined>, minValidityMs = 0): Promise<{ id: string } | null> {
  const claims = localVerifyOn() ? await localClaims(readToken, minValidityMs) : null;
  return claims && { id: claims.sub };
}

export type KnownSession = { id: string; claims: SessionClaims; state: KnownState };
/** The session of a token checked here that the copy in D1 says is still open (session-copy.ts). Null = off or not certain: ask the accounts server. */
export async function sessionInCopy(readToken: () => PromiseLike<string | null | undefined>, minValidityMs = 0): Promise<KnownSession | null> {
  if (!sessionCopyOn()) return null;
  const claims = await localClaims(readToken, minValidityMs), state = await knownState(claims);
  return claims && state && { id: claims.sub, claims, state };
}
/** The same for the middleware, from the cookies, when what comes after will use that same token. Never for the paths that always ask. */
export async function sessionOfRequest(pathWithoutLocale: string, cookies: readonly { name: string; value: string }[]): Promise<KnownSession | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || isAlwaysLivePath(pathWithoutLocale)) return null;
  return sessionInCopy(async () => settledTokenFromCookies(cookies, sessionCookieName(supabaseUrl), MIN_VALIDITY_MS), MIN_VALIDITY_MS);
}

/** Public reading sections. Anything not listed (panel, account, registration, sign-in, admin…) is always asked live. */
const READING_SECTIONS = /^\/(?:$|(?:profesionales|negocios|servicios|categorias|empleos|promociones|solicitudes|marca|lista|guias-de-precios|precios|negocios-y-profesionales|restaurantes|cafes|pulperias|supermercados|mercados-y-carnicerias|tiendas|centros-comerciales|farmacias|ferreterias|salud|belleza|gimnasios|veterinarias|talleres|gasolineras|parqueos|lavacar|hospedaje|tours|atracciones|eventos|educacion|bancos|transporte|lugares|vehiculos|inmuebles|como-funciona|terminos|privacidad)(?:\/|$))/;
/** Screens inside those sections that write or handle personal data. */
const NOT_READING = /\/(?:publicar|editar|postular|mis-[a-z-]+|reclamar|crear|solicitar)(?:\/|$)/;

export function isReadingPath(pathWithoutLocale: string): boolean {
  return READING_SECTIONS.test(pathWithoutLocale) && !NOT_READING.test(pathWithoutLocale);
}

/** True when the middleware may let a page through without asking who it is: the session is certainly valid. With the copy in D1 on, any page but
 * those that always ask; `complete`: this page also needs a finished registration, which only a "yes" of both sources proves. */
export async function pageSessionIsValid(pathWithoutLocale: string, cookies: readonly { name: string; value: string }[], complete: boolean): Promise<boolean> {
  if (!sessionCopyOn()) return !complete && readingSessionIsValid(pathWithoutLocale, cookies);
  const known = await sessionOfRequest(pathWithoutLocale, cookies);
  return !!known && (!complete || (known.state.onboarded && known.claims.metadata?.onboarding_completed === true));
}
async function readingSessionIsValid(pathWithoutLocale: string, cookies: readonly { name: string; value: string }[]): Promise<boolean> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!supabaseUrl || !isReadingPath(pathWithoutLocale)) return false;
  return !!await localPerson(async () => accessTokenFromCookies(cookies, sessionCookieName(supabaseUrl)), MIN_VALIDITY_MS);
}
