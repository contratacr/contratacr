// Public Pro demo (owner, 2026-12-09): on the TEST site only, a signed-out visitor can enter the shared demo company
// (demo-pro@contratacr.test, seeded by scripts/pro/demo/seed-pro-demo.mjs) without an account, through POST /api/pro/demo.
// Server flag PRO_DEMO_ENABLED ('true' only in the test Workers, .github/workflows/cloudflare-compatibility.yml) AND
// PRO_ENABLED. Never on by default, not even in development. Client mirror: NEXT_PUBLIC_PRO_DEMO_ENABLED (UI only).
// Production: both flags are off, so the route 404s (middleware, Pro prefix), the buttons and banner never render and
// the demo-session guard below is a no-op.
import { PRO_ENABLED } from "@/lib/pro/enabled";

export const PRO_DEMO_ENABLED = PRO_ENABLED && process.env.PRO_DEMO_ENABLED === "true";
export const PRO_DEMO_EMAIL = "demo-pro@contratacr.test";

type CookieLike = { name: string; value: string };

function b64urlDecode(value: string): string {
  const b64 = value.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

/**
 * E-mail claim of the Supabase session in the auth cookies (sb-<ref>-auth-token[.N], "base64-" JSON), decoded
 * WITHOUT verifying the signature and without any network call. Only for UI hints and for BLOCKING requests: a
 * forged cookie can only get a visitor blocked or shown a banner, never authorised (routes still verify the session).
 */
export function sessionEmailFromCookies(all: CookieLike[]): string | null {
  const parts = all
    .filter((c) => /^sb-[^.]+-auth-token(?:\.\d+)?$/.test(c.name))
    .sort((a, b) => Number(a.name.split(".")[1] ?? -1) - Number(b.name.split(".")[1] ?? -1));
  if (!parts.length) return null;
  try {
    let raw = parts.map((c) => c.value).join("");
    if (raw.startsWith("base64-")) raw = b64urlDecode(raw.slice(7));
    const token = (JSON.parse(raw) as { access_token?: string }).access_token;
    const payload = token?.split(".")[1];
    if (!payload) return null;
    const email = (JSON.parse(b64urlDecode(payload)) as { email?: string }).email;
    return typeof email === "string" ? email.toLowerCase() : null;
  } catch {
    return null;
  }
}

export function isDemoSession(all: CookieLike[]): boolean {
  return PRO_DEMO_ENABLED && sessionEmailFromCookies(all) === PRO_DEMO_EMAIL;
}

// In the shared demo session nothing may leave the platform or change the account itself: invitations, e-mails,
// SMS/WhatsApp, marketing, e-signature requests, payment links, public links, connectors, domains, team changes,
// the AI tools (cost), and every non-Pro write (account, password, deletion, reviews, chat, reports...). Pro data edits stay allowed.
const DEMO_BLOCKED_PRO =
  /^\/api\/pro\/(?:team|team-roles|project-invitation|work-client-invitations|invoice-delivery|marketing|marketing-confirm|marketing-lists|marketing-unsubscribe|social|social-content|esign|payment-links|pay|payment-plan-reminders|quote-link|schedule-links|bid-portal-links|purchase-order-vendor-links|po-portal|sub-portal|company-email-tools|correos-prueba|company-site-domain|connectors|integrations|oauth|einvoice|invoice-einvoice|notification-channels|appointment-reminders|work-messages|work-message-files|request-followups|lead-followups|review-replies|promotions|ads-tracking|contact-form|identity-lookup|editions|subcontractors|company-support|ai|ai-meetings|ai-takeoff-review|daily-log-autofill|catalog-clipper)(?:\/|$)/;

/** True when a write in the demo session must be refused (see DEMO_BLOCKED_PRO). The demo route itself is allowed. */
// 2026-12-10 (owner, «solo para visualizarlo»): the demo is READ-ONLY. Every write is refused, so the shared sample
// company always looks the same for the next visitor and no nightly reset is needed. DEMO_BLOCKED_PRO stays as the
// documented list of what can never be allowed even if edits come back.
export function isDemoBlockedWrite(method: string, path: string): boolean {
  if (method === "GET" || method === "HEAD" || method === "OPTIONS") return false;
  if (path === "/api/pro/demo") return false;
  if (/^\/api\/(?:analytics|client-error|attribution)(?:\/|$)/.test(path)) return false;
  return path.startsWith("/api/") || DEMO_BLOCKED_PRO.test(path);
}
