// Launch flag (2026-11-18): ContrataCR PRO (/dashboard/pro, /api/pro/*, /admin/pro, /pagar, /sitio, /pro-preview and the
// other Pro-only pages). Server variable PRO_ENABLED ('true' | 'false', never NEXT_PUBLIC_). Unset: ON in local
// development, OFF in any production build. Read on the server only (middleware, route handlers, server components):
// client components receive it as a prop.
//
// Central gates that read it: the middleware (src/middleware.ts, PRO_ROUTE_PREFIXES → 404 for pages and APIs),
// proApiAccess (src/lib/pro/api-access.ts) and the public entry points (claim benefits, /eventos, the professional
// dashboard card, the admin shell) and by every Pro route and page: the former per-route development-only locks were replaced
// by this flag (2026-11-22). Client components read the build-time mirror NEXT_PUBLIC_PRO_ENABLED (src/lib/pro/enabled-client.ts).
// ON in the test Worker and, from 2026-12-14 (Isaac), in production deployed from main with PRO_ACCESS=admins
// (cloudflare-compatibility.yml: EFFECTIVE_PRO_ENABLED, EFFECTIVE_PRO_ACCESS).
// Still closed on purpose: routes tied to a local-only database (appointment reminders) and directory classified listings.
export const PRO_ENABLED=process.env.PRO_ENABLED==='true'||(process.env.PRO_ENABLED!=='false'&&process.env.NODE_ENV==='development');

/** Path prefixes (without the /en locale prefix) that belong only to Pro. /herramientas is not one (owner 2026-12-16): its free
 * tools (CV, letter) are for everyone; the page itself hides the Pro row and groups unless Pro is open to all. */
export const PRO_ROUTE_PREFIXES=[
 '/dashboard/pro','/admin/pro','/pro-preview','/contratacr-pro','/pagar','/sitio','/baja-pro','/confirmar-pro','/licitacion-proveedor','/orden-proveedor',
 '/formulario-contacto','/dashboard/cotizaciones','/dashboard/subcontratista','/dashboard/unirse-proyecto','/dashboard/mi-proyecto',
] as const;
/** The second is a route of Pro served by the main Worker (./moved.ts; written here too because scripts load this file alone, and a test compares them). */
export const PRO_API_PREFIXES=['/api/pro','/api/negocio/anuncios'] as const;
export function isProOnlyPath(pathWithoutLocale:string):boolean{
 const hit=(p:string)=>pathWithoutLocale===p||pathWithoutLocale.startsWith(p+'/');
 return PRO_ROUTE_PREFIXES.some(hit)||PRO_API_PREFIXES.some(hit);
}

// Access mode (owner 2026-12-14): who may use Pro («Mi negocio» and every Pro-only path) when PRO_ENABLED is on.
// Server variable PRO_ACCESS ('all' | 'admins', never NEXT_PUBLIC_): 'all' = every account Pro already lets in (today's test);
// 'admins' = ONLY admin accounts (profiles.role='admin', not disabled, TOTP session); everyone else gets the same 404 as Pro
// off. Unset: 'all' in local development, 'admins' in any production build (fail closed: production can never open Pro to
// everyone by forgetting a variable). The test Workers also run 'admins' since 2026-12-16 (cloudflare-compatibility.yml;
// repo variable TEST_PRO_ACCESS=all reopens test). The local CI stack (pro-local-regression.yml) sets 'all' for its fixtures. Enforced by the middleware (src/lib/pro/admin-gate.ts) and proApiAccess.
// Client mirror: NEXT_PUBLIC_PRO_ACCESS (src/lib/pro/enabled-client.ts, UI only).
export type ProAccessMode='all'|'admins';
export function proAccessMode(value:string|undefined,nodeEnv:string|undefined):ProAccessMode{
 if(value==='all'||value==='admins')return value;
 return nodeEnv==='development'?'all':'admins';
}
export const PRO_ACCESS_MODE:ProAccessMode=proAccessMode(process.env.PRO_ACCESS,process.env.NODE_ENV);
export const PRO_ADMINS_ONLY=PRO_ENABLED&&PRO_ACCESS_MODE==='admins';
/** Pro features woven into public (non-Pro) pages and routes: on only when Pro is open to everyone. */
export const PRO_PUBLIC_ENABLED=PRO_ENABLED&&PRO_ACCESS_MODE==='all';
/**
 * Sessionless machine or recipient paths that stay reachable in 'admins' mode: provider webhooks (signed server-to-server
 * calls) and the e-mail unsubscribe page/API (a recipient of a Pro e-mail must always be able to opt out). Each still
 * checks PRO_ENABLED and its own token or signature.
 */
export function isProAdminGateExempt(pathWithoutLocale:string):boolean{
 return /^\/api\/pro\/integrations\/webhooks(?:\/|$)/.test(pathWithoutLocale)
  ||/^\/api\/pro\/marketing-unsubscribe(?:\/|$)/.test(pathWithoutLocale)
  ||/^\/baja-pro\/?$/.test(pathWithoutLocale);
}
