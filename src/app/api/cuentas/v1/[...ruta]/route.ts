import { toString as draw } from "qrcode";
import { sendLetter } from "@/lib/cuentas/correo";
import { answerHere } from "@/lib/cuentas/entorno";

// The accounts for the browser and the applications (docs/infra/cuentas-d1.md, section 12). Off by default. Who may do what is decided in src/lib/cuentas/servidor.ts, by the
// session that each request brings. The only cookie that is looked at is its own, which says which browser this is and gives nothing by itself: it is for the limits (codigos.ts). The server itself does not come through here (puerta.ts), and administering accounts is refused from here.
export const dynamic = "force-dynamic";

const PREFIX = "/api/cuentas/v1";
const BROWSER = "ccr_navegador";
const noStore = { "Cache-Control": "no-store" };

async function answer(request: Request): Promise<Response> {
  const url = new URL(request.url), path = url.pathname.slice(url.pathname.indexOf(PREFIX) + PREFIX.length) || "/";
  const goes = request.method === "GET" && path === "/authorize", comes = path === "/callback";
  if (process.env.ACCOUNTS_D1 !== "1") return new Response(null, { status: 404, headers: noStore });
  if (path.startsWith("/admin")) return Response.json({ code: 403, error_code: "not_admin", msg: "User not allowed" }, { status: 403, headers: noStore });
  // Another site cannot use the browser of somebody for this. Apple comes back with a form of its own: its state says whose it is.
  const origin = request.headers.get("origin"), mine = [process.env.NEXT_PUBLIC_APP_URL, url.origin].some((o) => o && new URL(o).origin === origin);
  if (request.method !== "GET" && !comes && origin && !mine) return Response.json({ code: 403, error_code: "validation_failed", msg: "Origin not allowed" }, { status: 403, headers: noStore });
  const had = new RegExp(`(?:^|;\\s*)${BROWSER}=([A-Za-z0-9_-]{43})(?:;|$)`).exec(request.headers.get("cookie") ?? "")?.[1], enters = request.method === "POST" && /^\/(?:token|signup|otp|verify|factors\/[^/]+\/verify)$/.test(path);
  const device = had ?? (enters ? Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("base64url") : null);
  // Only the address that Cloudflare writes: any other header is of whoever asks.
  const said = await answerHere(request, path, { inside: false, ip: request.headers.get("cf-connecting-ip"), device, session: request.headers.get("x-ccr-session") },
    { letter: (letter, site, resend) => sendLetter(letter, site, resend), draw: (uri) => draw(uri, { type: "svg", margin: 2 }) });
  if (said && enters && !had) said.headers.append("Set-Cookie", `${BROWSER}=${device}; Path=${PREFIX}; Max-Age=34560000; HttpOnly; SameSite=Lax${url.protocol === "https:" ? "; Secure" : ""}`);
  if (said) return said;
  // Supabase leads. Somebody who goes to a provider goes on there; the rest is asked again by the browser.
  if (goes) return new Response(null, { status: 302, headers: { ...noStore, Location: `${process.env.NEXT_PUBLIC_SUPABASE_URL}/auth/v1/authorize${url.search}` } });
  return new Response(null, { status: 421, headers: noStore });
}

export { answer as GET, answer as POST, answer as PUT, answer as DELETE };
