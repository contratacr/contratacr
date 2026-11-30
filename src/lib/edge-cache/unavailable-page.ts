import { SERVICE_UNAVAILABLE_COPY } from "../errors/service-unavailable-copy";

// Light 503 of the public directory pages (docs/infra/supabase-io-budget.md): the same screen as
// components/error/service-unavailable-screen.tsx, as static HTML. It needs no database, no React and no build file, so
// the Worker can answer it when Next could not render and there is no earlier copy of the page. Logo: the approved
// assets, sizes and zero gap of ContrataCRLogo. Retries by itself three times, like the app's error boundary.
export const RETRY_AFTER_SECONDS = 30;

// Per-tab reload counter (sessionStorage, the path only, no personal data): at most 3 reloads 5 s apart, then it stops and
// clears itself. It reloads only when its own write reads back, so blocked or non-persistent storage means no reload at all
// (never a loop).
export const RETRY_SCRIPT = 'try{var s=window.sessionStorage,k="ccr:503:"+location.pathname,n=+(s.getItem(k)||0);if(n<3){s.setItem(k,String(n+1));if(s.getItem(k)===String(n+1))setTimeout(function(){location.reload()},5000)}else s.removeItem(k)}catch(e){}';

export function unavailableHtml(pathname: string): string {
  const english = /^\/en(?:\/|$)/.test(pathname);
  const lang = english ? "en" : "es";
  const t = SERVICE_UNAVAILABLE_COPY[lang];
  const home = english ? "/en" : "/";
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${t.title} - ContrataCR</title><style>
*{box-sizing:border-box}body{margin:0;background:#fff;font-family:Inter,system-ui,-apple-system,"Segoe UI",sans-serif}
main{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:48px 16px;text-align:center}
.logo{display:flex;align-items:center;gap:0;margin-bottom:36px;text-decoration:none}.logo img{display:block}
.code{margin:0 0 8px;font-size:12px;font-weight:700;letter-spacing:.2em;text-transform:uppercase;color:#009fd9}
h1{margin:0;font-size:24px;line-height:1.25;font-weight:800;color:#1a2744}.msg{margin:12px 0 0;max-width:28rem;font-size:15px;line-height:1.6;color:#6b7280}
.acts{margin-top:28px;display:flex;flex-direction:column;gap:12px;width:100%;max-width:320px}
.acts a{display:block;padding:12px 20px;border-radius:12px;font-size:14px;font-weight:700;text-decoration:none;border:1px solid #e5e7eb;color:#374151}.acts a.primary{background:#009fd9;border-color:#009fd9;color:#fff}
@media(min-width:640px){h1{font-size:30px}.acts{flex-direction:row;justify-content:center;max-width:none}}
</style></head><body><main data-service-unavailable><a class="logo" href="${home}" aria-label="ContrataCR"><img src="/logo-mark-transparent.png" alt="ContrataCR" width="32" height="32"><img src="/brand/wordmark-light.svg" alt="" aria-hidden="true" width="105" height="24"></a>
<p class="code">${t.code}</p><h1>${t.title}</h1><p class="msg">${t.message}</p><div class="acts"><a class="primary" href="">${t.retry}</a><a href="${home}">${t.home}</a></div></main>
<script>${RETRY_SCRIPT}</script></body></html>`;
}

/** The 503 that replaces a failed render. Keeps the failed answer's security headers and session cookies. */
export function unavailableResponse(request: Request, failed: Response | null): Response {
  const headers = new Headers(failed?.headers);
  for (const name of ["content-length", "content-encoding", "transfer-encoding", "etag", "link", "x-nextjs-cache"]) headers.delete(name);
  headers.set("Content-Type", "text/html; charset=utf-8");
  headers.set("Cache-Control", "private, no-store");
  headers.set("Retry-After", String(RETRY_AFTER_SECONDS));
  headers.set("X-CCR-Origin-Status", failed ? String(failed.status) : "exception");
  return new Response(request.method === "HEAD" ? null : unavailableHtml(new URL(request.url).pathname), { status: 503, headers });
}
