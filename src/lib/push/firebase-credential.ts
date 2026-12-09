// Firebase service-account OAuth on Web Crypto (2026-12-09, Worker size): firebase-admin and google-auth-library added
// about 430 KiB gzip to the Worker for one token request. Same flow as google-auth-library's JWT client: an RS256
// assertion (iss = service account, scope = firebase.messaging, aud = token URL, one hour) exchanged at Google's token
// endpoint with Workers' native fetch, cached until five minutes before it expires.

const GOOGLE_TOKEN_URL = "https://oauth2.googleapis.com/token";
const FIREBASE_MESSAGING_SCOPE = "https://www.googleapis.com/auth/firebase.messaging";
const TOKEN_TIMEOUT_MS = 15_000;
const REFRESH_MARGIN_MS = 5 * 60 * 1_000;

export type FirebasePushAccessToken = { access_token: string; expires_in: number };
export type FirebasePushCredential = { getAccessToken(): Promise<FirebasePushAccessToken> };
type FetchImplementation = (input: string, init?: RequestInit) => Promise<Response>;

const encoder = new TextEncoder();

function base64Url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function pemToDer(pem: string) {
  const body = pem.replace(/-----(BEGIN|END) [A-Z ]+-----/g, "").replace(/\s+/g, "");
  const binary = atob(body);
  const der = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) der[index] = binary.charCodeAt(index);
  return der;
}

async function signedAssertion(clientEmail: string, privateKey: string) {
  const key = await globalThis.crypto.subtle.importKey(
    "pkcs8",
    pemToDer(privateKey),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const iat = Math.floor(Date.now() / 1_000);
  const header = base64Url(encoder.encode(JSON.stringify({ alg: "RS256", typ: "JWT" })));
  const claims = base64Url(encoder.encode(JSON.stringify({
    iss: clientEmail,
    scope: FIREBASE_MESSAGING_SCOPE,
    aud: GOOGLE_TOKEN_URL,
    exp: iat + 3_600,
    iat,
  })));
  const signature = await globalThis.crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, encoder.encode(`${header}.${claims}`));
  return `${header}.${claims}.${base64Url(new Uint8Array(signature))}`;
}

export function createFirebasePushCredential(
  clientEmail: string,
  privateKey: string,
  fetchImplementation: FetchImplementation = (input, init) => globalThis.fetch(input, init),
): FirebasePushCredential {
  let cached: { token: string; expiresAt: number } | null = null;
  // One token request at a time: the parallel sends of a multicast share it.
  let pending: Promise<{ token: string; expiresAt: number }> | null = null;
  const requestToken = async () => {
    const response = await fetchImplementation(GOOGLE_TOKEN_URL, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
        assertion: await signedAssertion(clientEmail, privateKey),
      }).toString(),
      signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS),
    });
    const body = await response.json().catch(() => null) as { access_token?: unknown; expires_in?: unknown } | null;
    const token = typeof body?.access_token === "string" ? body.access_token : "";
    const expiresIn = typeof body?.expires_in === "number" ? body.expires_in : 0;
    if (!response.ok || !token || expiresIn <= 0) {
      throw new Error("Firebase OAuth did not return a usable access token.");
    }
    return { token, expiresAt: Date.now() + expiresIn * 1_000 };
  };
  return {
    async getAccessToken() {
      if (!cached || cached.expiresAt - REFRESH_MARGIN_MS <= Date.now()) {
        pending ??= requestToken().finally(() => { pending = null; });
        cached = await pending;
      }
      return {
        access_token: cached.token,
        expires_in: Math.floor((cached.expiresAt - Date.now()) / 1_000),
      };
    },
  };
}
