// Modo mantenimiento (promoción a producción, 2026-12-20). Con MAINTENANCE=1 en el Worker, el middleware responde 503
// con una página propia a todo el que no traiga la cookie de paso (ccr_bypass=<MAINTENANCE_BYPASS>). Sin la variable,
// nada cambia: decideMaintenance devuelve "pass" antes de mirar cookies, rutas o la URL.
// Sin dependencias y solo con tipos borrables: la prueba (tests/ci/maintenance.test.mjs) lo carga con Node tal cual.

export const MAINTENANCE_BYPASS_COOKIE = "ccr_bypass";
/** 12 horas: alcanza para la ventana de mantenimiento y vence sola. */
export const MAINTENANCE_BYPASS_MAX_AGE = 12 * 60 * 60;
export const MAINTENANCE_RETRY_AFTER_SECONDS = 300;

/** Comparación en tiempo constante respecto al contenido (no hay node:crypto en el middleware de Workers). */
export function timingSafeEqualText(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const x = enc.encode(a);
  const y = enc.encode(b);
  // Se recorre siempre el largo mayor para no salir antes; el largo distinto ya marca la diferencia.
  const len = Math.max(x.length, y.length);
  let diff = x.length ^ y.length;
  for (let i = 0; i < len; i++) diff |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return diff === 0;
}

/** Rutas que siguen respondiendo en mantenimiento: chequeos de salud y archivos estáticos. */
export function isMaintenanceExemptPath(pathname: string): boolean {
  if (pathname === "/api/health" || pathname.startsWith("/api/health/")) return true;
  if (pathname.startsWith("/_next/") || pathname.startsWith("/_pro/")) return true;
  return /\.(?:png|jpe?g|gif|webp|avif|svg|ico|bmp|css|js|mjs|map|woff2?|ttf|otf|txt|xml|json|webmanifest)$/i.test(pathname);
}

export type MaintenanceInput = {
  /** process.env.MAINTENANCE */
  flag: string | undefined;
  /** process.env.MAINTENANCE_BYPASS */
  secret: string | undefined;
  pathname: string;
  /** Valor de la cookie ccr_bypass, si viene. */
  cookie: string | undefined;
  /** Valor de ?ccr_bypass=, si viene. */
  query: string | null | undefined;
};

/** "pass": seguir normal. "set-cookie": el ?ccr_bypass= es correcto, dejar la cookie y seguir. "block": página 503. */
export type MaintenanceDecision = "pass" | "set-cookie" | "block";

export function decideMaintenance(input: MaintenanceInput): MaintenanceDecision {
  if (input.flag !== "1") return "pass";
  if (isMaintenanceExemptPath(input.pathname)) return "pass";
  const secret = input.secret ?? "";
  // Sin secreto configurado nadie pasa (salvo salud y estáticos): un secreto vacío nunca abre el sitio.
  if (secret.length > 0) {
    if (typeof input.query === "string" && timingSafeEqualText(input.query, secret)) return "set-cookie";
    if (typeof input.cookie === "string" && timingSafeEqualText(input.cookie, secret)) return "pass";
  }
  return "block";
}

export const MAINTENANCE_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Retry-After": String(MAINTENANCE_RETRY_AFTER_SECONDS),
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'none'",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

export const MAINTENANCE_HTML = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>Estamos mejorando ContrataCR</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;height:100%}
body{display:flex;align-items:center;justify-content:center;padding:24px;background:#f3f5f7;color:#162543;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;text-align:center}
main{max-width:420px;width:100%;background:#fff;border:1px solid #e5e7eb;border-radius:16px;padding:40px 28px}
.marca{font-size:28px;font-weight:800;letter-spacing:-.02em;margin:0 0 28px}
.marca span{color:#009FD9}
h1{font-size:22px;line-height:1.3;margin:0 0 10px}
p{font-size:16px;line-height:1.5;margin:0;color:#4b5a70}
</style>
</head>
<body>
<main>
<div class="marca" aria-label="ContrataCR">Contrata<span>CR</span></div>
<h1>Estamos mejorando ContrataCR</h1>
<p>Volvemos en unos minutos.</p>
</main>
</body>
</html>
`;
