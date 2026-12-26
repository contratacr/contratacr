import { base64UrlText } from "./cookie";

// Checks a session token inside the Worker, against the public keys of the accounts server, without asking it anything.
// It only ever says YES. Whatever is not a perfect token (expired, altered, other issuer or audience, unknown key,
// symmetric signature, keys unavailable…) answers null, and the caller asks the accounts server as always. So a failure
// here can never sign anybody out, and a "no" is always the accounts server's.
//
// What a local YES does not know: that the account was blocked, or the session closed, after the token was issued. That
// is why only the non-sensitive reads of docs/infra/salida-de-supabase.md use it alone, and the rest needs the copy of
// session-copy.ts too. No verdict is kept between requests:
// only the public keys are.

export type SessionClaims = { sub: string; aal: "aal1" | "aal2"; exp: number; session_id?: string; /** As old as the token: up to one hour. */ metadata?: Record<string, unknown> };

type Jwk = JsonWebKey & { kid?: string };
type KeyStore = { origin: string; keys: Map<string, { alg: string; key: CryptoKey }>; loadedAt: number; retryAt: number };

const KEYS_TTL_MS = 10 * 60_000;
/** After a failed or useless download nobody asks again for a while: a forged `kid` must not cost one download each time. */
const KEYS_RETRY_MS = 30_000;
const ALGORITHMS: Record<string, { import: EcKeyImportParams | RsaHashedImportParams; verify: AlgorithmIdentifier | EcdsaParams }> = {
  ES256: { import: { name: "ECDSA", namedCurve: "P-256" }, verify: { name: "ECDSA", hash: "SHA-256" } },
  RS256: { import: { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, verify: { name: "RSASSA-PKCS1-v1_5" } },
};
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

let store: KeyStore = { origin: "", keys: new Map(), loadedAt: 0, retryAt: 0 };
/** Tests only. */
export function resetSessionKeys() {
  store = { origin: "", keys: new Map(), loadedAt: 0, retryAt: 0 };
}

/** The switch. Off unless SESSION_LOCAL_VERIFY is exactly "1". */
export function localVerifyOn(): boolean {
  return process.env.SESSION_LOCAL_VERIFY === "1";
}

function bytes(value: string): Uint8Array<ArrayBuffer> {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64 + "=".repeat((4 - (base64.length % 4)) % 4)), (c) => c.charCodeAt(0));
}

async function signingKey(origin: string, kid: string, alg: string, fetcher: typeof fetch, now: number): Promise<CryptoKey | null> {
  if (store.origin !== origin) store = { origin, keys: new Map(), loadedAt: 0, retryAt: 0 };
  const known = () => {
    const found = store.keys.get(kid);
    return found && found.alg === alg ? found.key : null;
  };
  const fresh = now - store.loadedAt < KEYS_TTL_MS;
  if (fresh && known()) return known();
  if (now < store.retryAt) return null;
  // The promise is not shared between requests: a Worker request cannot wait for another request's download.
  store.retryAt = now + KEYS_RETRY_MS;
  const response = await fetcher(`${origin}/.well-known/jwks.json`, { headers: { Accept: "application/json" } });
  if (!response.ok) return null;
  const body = await response.json() as { keys?: Jwk[] };
  const keys: KeyStore["keys"] = new Map();
  for (const jwk of Array.isArray(body.keys) ? body.keys : []) {
    const algorithm = jwk.alg ? ALGORITHMS[jwk.alg] : undefined;
    if (!jwk.kid || !jwk.alg || !algorithm) continue;
    const { kty, crv, x, y, n, e } = jwk;
    keys.set(jwk.kid, { alg: jwk.alg, key: await crypto.subtle.importKey("jwk", { kty, crv, x, y, n, e }, algorithm.import, false, ["verify"]) });
  }
  store = { origin, keys, loadedAt: now, retryAt: store.retryAt };
  return known();
}

/**
 * Claims of `token` when it is valid beyond doubt; null in any other case (never throws).
 * `minValidityMs`: how much life it must have left, for callers that leave the renewal to the usual path.
 */
export async function verifySessionLocally(
  token: string | null | undefined,
  options: { supabaseUrl: string; fetcher: typeof fetch; now?: number; minValidityMs?: number },
): Promise<SessionClaims | null> {
  try {
    const parts = token?.split(".") ?? [];
    if (parts.length !== 3) return null;
    const now = options.now ?? Date.now();
    const header = JSON.parse(base64UrlText(parts[0])) as { alg?: string; kid?: string };
    const algorithm = header.alg && Object.hasOwn(ALGORITHMS, header.alg) ? ALGORITHMS[header.alg] : undefined;
    if (!algorithm || !header.alg || !header.kid) return null;
    const claims = JSON.parse(base64UrlText(parts[1])) as Record<string, unknown>;
    const issuer = `${options.supabaseUrl.replace(/\/+$/, "")}/auth/v1`;
    if (claims.iss !== issuer || claims.role !== "authenticated") return null;
    if (claims.aud !== "authenticated" && !(Array.isArray(claims.aud) && claims.aud.includes("authenticated"))) return null;
    if (typeof claims.exp !== "number" || claims.exp * 1000 <= now + (options.minValidityMs ?? 0)) return null;
    if (typeof claims.nbf === "number" && claims.nbf * 1000 > now) return null;
    if (typeof claims.sub !== "string" || !UUID.test(claims.sub) || claims.is_anonymous === true) return null;
    if (claims.aal !== "aal1" && claims.aal !== "aal2") return null;
    const key = await signingKey(issuer, header.kid, header.alg, options.fetcher, now);
    if (!key) return null;
    if (!await crypto.subtle.verify(algorithm.verify, key, bytes(parts[2]), new TextEncoder().encode(`${parts[0]}.${parts[1]}`))) return null;
    return { sub: claims.sub, aal: claims.aal, exp: claims.exp, ...(typeof claims.session_id === "string" ? { session_id: claims.session_id } : {}),
      ...(claims.user_metadata && typeof claims.user_metadata === "object" ? { metadata: claims.user_metadata as Record<string, unknown> } : {}) };
  } catch {
    return null;
  }
}
