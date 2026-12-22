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

/** Textos de la pantalla de mantenimiento; los reusa la app (session-mfa-gate) para decir lo mismo. */
export const MAINTENANCE_TITLE = "Estamos mejorando ContrataCR";
export const MAINTENANCE_MESSAGE = "Volvemos en unos minutos. Gracias por su paciencia.";
/** Marca de la respuesta 503 de mantenimiento: la app la distingue así de un 503 de servidor caído. */
export const MAINTENANCE_MARKER_HEADER = "x-ccr-mantenimiento";
/** Instagram oficial (el mismo del pie del sitio). No hay un WhatsApp oficial en el código. */
const INSTAGRAM_URL = "https://www.instagram.com/contratacr";

// Único script de la página (sin datos de nadie). Cada 60 s, con la pestaña visible, pregunta a /api/health (sigue
// respondiendo 200 en mantenimiento y dice `mantenimiento: true`); recarga solo cuando el sitio volvió de verdad.
// En la app (Capacitor inyecta su puente también aquí) baja el splash, que el sitio normal baja al pintar.
// Si se cambia, la prueba tests/ci/maintenance.test.mjs recalcula el hash y avisa que hay que actualizar el CSP.
export const MAINTENANCE_SCRIPT = '(function(){try{var C=window.Capacitor,S=C&&C.Plugins&&C.Plugins.SplashScreen;if(S)S.hide()}catch(e){}function revisar(){if(document.visibilityState==="hidden")return;fetch("/api/health",{cache:"no-store"}).then(function(r){return r.ok&&r.headers.get("x-ccr-mantenimiento")!=="1"?r.json():null}).then(function(d){if(d&&d.status==="ok"&&!d.mantenimiento)location.reload()}).catch(function(){})}setInterval(revisar,60000)})();';
export const MAINTENANCE_SCRIPT_HASH = "sha256-XSzVpgPbHthDgwXpYaKBZbbXSBrdRZF6TZQNQoV9b5k=";

export const MAINTENANCE_HEADERS: Record<string, string> = {
  "Content-Type": "text/html; charset=utf-8",
  "Retry-After": String(MAINTENANCE_RETRY_AFTER_SECONDS),
  "Cache-Control": "no-store, max-age=0",
  "X-Robots-Tag": "noindex, nofollow",
  [MAINTENANCE_MARKER_HEADER]: "1",
  "Content-Security-Policy": `default-src 'none'; style-src 'unsafe-inline'; img-src data:; script-src '${MAINTENANCE_SCRIPT_HASH}'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'`,
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
};

/** Logotipo (símbolo 32 px + palabra 105×24) en SVG en línea: no depende de ningún archivo del sitio. */
export const CONTRATACR_LOGO_SVG = `<svg width="32" height="32" viewBox="0 0 910 890" aria-hidden="true"><g transform="translate(-180 -180)"><path fill="#009FD9" d="m 628.67574,1011.925 c -19.02832,-1.0755 -43.17303,-4.17 -62.17574,-7.9688 C 426.87918,976.04469 304.5222,875.40106 253.49895,746.5 239.92852,712.21676 231.96825,680.40899 227.34657,642 c -2.4737,-20.55804 -2.4681,-66.12528 0.0105,-85.5 C 238.36065,470.48805 275.87377,394.57921 337.5,333.62279 402.72629,269.10543 489.50257,230.68265 581.75723,225.47061 l 12.25722,-0.69248 -0.25722,65.83854 -0.25723,65.83855 -11.61971,1.14969 c -54.72914,5.41505 -112.97027,33.98665 -153.88998,75.49445 -66.82401,67.78438 -90.73973,167.20005 -61.92106,257.40064 13.36192,41.82195 34.98014,76.70501 66.68678,107.60548 18.9439,18.46224 38.07186,32.47549 60.91845,44.62919 24.18138,12.86377 53.6732,22.64345 80.82552,26.80228 6.05,0.92665 11.9,1.84414 13,2.03885 1.54611,0.27367 9.89856,16.19151 36.80358,70.13911 19.14196,38.3818 34.77946,70.03059 34.75,70.33059 -0.0839,0.8537 -14.12772,0.798 -30.37784,-0.1205 z M 838.98402,1000.25 C 833.78377,993.2375 790.03499,934.72159 741.76451,870.21465 693.49403,805.70771 654,752.72021 654,752.46465 654,752.20909 674.4186,752 699.37467,752 c 41.5108,0 46.4285,-0.17894 57.75,-2.10129 70.09992,-11.90272 122.37797,-67.98508 133.3249,-143.02705 2.01885,-13.83939 2.01715,-40.45664 -0.004,-54.94417 C 877.26502,457.42344 798.09301,379.26135 696.58164,360.53601 689.38674,359.2088 679.9,357.84793 675.5,357.51187 c -4.4,-0.33607 -9.4625,-0.83411 -11.25,-1.10677 L 661,355.90937 v -65.60709 -65.60709 l 12.75,0.67685 C 782.85529,231.16402 884.68266,284.43786 952.10264,371 c 55.51146,71.27252 82.78226,162.12554 74.44716,248.02198 -5.142,52.99078 -22.388,101.568 -51.22706,144.29262 -21.56372,31.94631 -52.24264,61.56872 -84.0983,81.20213 -6.35354,3.91585 -8.99208,6.07376 -8.37572,6.85001 0.49491,0.62329 9.58653,12.83326 20.2036,27.13326 10.61707,14.3 27.0146,36.35 36.43896,49 28.20847,37.86329 62.50872,84.5194 62.50872,85.0261 0,0.2606 -34.55122,0.4739 -76.78049,0.4739 h -76.78049 z"/><path fill="#162543" d="M 833.38951,992.90029 C 825.59683,982.49441 781.70838,924.70395 736.58206,863.8526 l -82.79137,-111.64144 46.53856,-0.29828 c 47.44357,-0.30408 52.51937,-0.5839 70.2163,-4.99944 35.71306,-8.91072 69.9309,-32.81534 91.33232,-64.86388 21.44529,-32.11423 30.48361,-67.14632 29.49948,-106.72554 C 890.03665,521.40428 868.32944,469.76596 828.3125,429.58207 786.06423,387.15754 731.01595,366.45509 668.70581,356.94155 L 660.96875,355.89002 661,290.24658 v -65.51845 l 12.10355,0.24083 c 109.53551,2.17946 206.51917,57.45049 277.92714,139.90972 10.61886,12.26226 27.26961,40.61546 34.47264,54.154 20.76837,39.03532 34.68817,84.42552 40.36837,129.43607 2.3159,18.35191 4.3344,61.20707 1.315,78.74731 -9.1346,53.06436 -25.7549,99.01214 -54.9926,140.63311 -20.34001,28.95473 -50.10796,59.11737 -79.09896,76.83325 -4.76737,2.91326 -10.07775,5.92024 -10.29676,6.2746 -0.219,0.35435 12.09732,16.28025 27.21317,36.5836 44.66912,59.99893 92.10425,124.44398 92.10425,124.98388 0,0.2762 -35.52245,0.6911 -77.73495,0.6521 l -75.94062,-0.1785 z"/></g></svg>
<svg width="105" height="24" viewBox="0 0 104.966 24" aria-hidden="true"><path fill="#1a2744" d="M7.30 18.18Q5.43 18.18 3.95 17.35Q2.47 16.53 1.61 14.94Q0.76 13.36 0.76 11.09Q0.76 8.81 1.62 7.22Q2.49 5.64 3.97 4.81Q5.46 3.99 7.30 3.99Q8.53 3.99 9.58 4.32Q10.63 4.66 11.43 5.31Q12.24 5.96 12.75 6.90Q13.25 7.85 13.40 9.05H10.09Q10.01 8.54 9.78 8.14Q9.56 7.73 9.21 7.45Q8.86 7.16 8.40 7.01Q7.94 6.86 7.38 6.86Q6.37 6.86 5.63 7.36Q4.89 7.86 4.50 8.81Q4.10 9.75 4.10 11.09Q4.10 12.47 4.51 13.42Q4.91 14.36 5.64 14.83Q6.37 15.30 7.36 15.30Q7.92 15.30 8.38 15.16Q8.85 15.01 9.20 14.72Q9.55 14.43 9.78 14.03Q10.01 13.63 10.10 13.12H13.41Q13.32 14.04 12.88 14.94Q12.45 15.83 11.67 16.57Q10.90 17.31 9.80 17.74Q8.71 18.18 7.30 18.18ZM19.53 18.19Q17.91 18.19 16.74 17.52Q15.57 16.84 14.94 15.64Q14.32 14.44 14.32 12.85Q14.32 11.24 14.94 10.04Q15.57 8.84 16.74 8.17Q17.91 7.49 19.53 7.49Q21.15 7.49 22.32 8.17Q23.49 8.84 24.11 10.04Q24.74 11.24 24.74 12.85Q24.74 14.44 24.11 15.64Q23.49 16.84 22.32 17.52Q21.15 18.19 19.53 18.19ZM19.53 15.71Q20.15 15.71 20.58 15.35Q21.01 14.99 21.22 14.34Q21.44 13.69 21.44 12.83Q21.44 11.96 21.22 11.32Q21.01 10.68 20.58 10.32Q20.15 9.97 19.53 9.97Q18.91 9.97 18.48 10.32Q18.06 10.68 17.84 11.32Q17.62 11.96 17.62 12.83Q17.62 13.69 17.84 14.34Q18.06 14.99 18.48 15.35Q18.91 15.71 19.53 15.71ZM29.24 12.08V18.0H26.00V7.62H29.05L29.10 9.87Q29.48 8.88 30.17 8.24Q30.98 7.49 32.35 7.49Q33.44 7.49 34.24 7.98Q35.05 8.46 35.50 9.34Q35.94 10.22 35.94 11.39V18.0H32.70V12.02Q32.70 11.15 32.26 10.65Q31.81 10.16 31.01 10.16Q30.50 10.16 30.09 10.38Q29.69 10.61 29.47 11.04Q29.24 11.46 29.24 12.08ZM43.19 7.62V10.03H41.33V14.82Q41.33 15.23 41.52 15.43Q41.72 15.63 42.15 15.63Q42.32 15.63 42.62 15.59Q42.92 15.56 43.05 15.52L43.47 17.87Q42.92 18.03 42.41 18.09Q41.90 18.14 41.45 18.14Q39.80 18.14 38.95 17.37Q38.09 16.59 38.09 15.11V10.03H36.72V7.62H38.09V5.16H41.33V7.62ZM44.38 18.0V7.62H47.52V9.52H47.64Q47.91 8.49 48.56 7.99Q49.20 7.49 50.06 7.49Q50.28 7.49 50.53 7.52Q50.77 7.55 50.98 7.60V10.42Q50.74 10.34 50.37 10.30Q49.99 10.26 49.70 10.26Q49.10 10.26 48.63 10.52Q48.16 10.79 47.89 11.25Q47.62 11.71 47.62 12.34V18.0ZM54.42 18.18Q53.42 18.18 52.65 17.84Q51.87 17.50 51.44 16.82Q51.00 16.14 51.00 15.12Q51.00 14.26 51.30 13.66Q51.60 13.07 52.14 12.70Q52.68 12.33 53.38 12.13Q54.07 11.94 54.86 11.87Q55.74 11.80 56.28 11.71Q56.82 11.62 57.07 11.45Q57.32 11.27 57.32 10.95V10.92Q57.32 10.55 57.15 10.30Q56.99 10.05 56.67 9.92Q56.35 9.79 55.91 9.79Q55.46 9.79 55.12 9.92Q54.77 10.05 54.55 10.29Q54.32 10.54 54.23 10.86L51.30 10.48Q51.50 9.59 52.10 8.92Q52.70 8.24 53.67 7.87Q54.64 7.49 55.94 7.49Q56.90 7.49 57.74 7.72Q58.58 7.95 59.21 8.39Q59.84 8.83 60.20 9.47Q60.55 10.12 60.55 10.95V18.0H57.51V16.54H57.42Q57.14 17.08 56.71 17.44Q56.28 17.80 55.71 17.99Q55.14 18.18 54.42 18.18ZM55.40 16.04Q55.95 16.04 56.39 15.81Q56.83 15.59 57.09 15.20Q57.35 14.81 57.35 14.30V13.31Q57.21 13.38 57.00 13.45Q56.79 13.51 56.54 13.57Q56.29 13.62 56.04 13.66Q55.79 13.70 55.56 13.74Q55.08 13.80 54.75 13.96Q54.42 14.12 54.24 14.37Q54.06 14.62 54.06 14.97Q54.06 15.31 54.24 15.55Q54.42 15.79 54.71 15.91Q55.01 16.04 55.40 16.04ZM67.81 7.62V10.03H65.95V14.82Q65.95 15.23 66.14 15.43Q66.34 15.63 66.77 15.63Q66.94 15.63 67.24 15.59Q67.54 15.56 67.67 15.52L68.09 17.87Q67.54 18.03 67.03 18.09Q66.52 18.14 66.07 18.14Q64.42 18.14 63.56 17.37Q62.71 16.59 62.71 15.11V10.03H61.33V7.62H62.71V5.16H65.95V7.62ZM71.99 18.18Q71.00 18.18 70.23 17.84Q69.45 17.50 69.01 16.82Q68.58 16.14 68.58 15.12Q68.58 14.26 68.88 13.66Q69.18 13.07 69.72 12.70Q70.26 12.33 70.95 12.13Q71.65 11.94 72.44 11.87Q73.32 11.80 73.86 11.71Q74.40 11.62 74.65 11.45Q74.90 11.27 74.90 10.95V10.92Q74.90 10.55 74.73 10.30Q74.56 10.05 74.25 9.92Q73.93 9.79 73.49 9.79Q73.04 9.79 72.69 9.92Q72.35 10.05 72.12 10.29Q71.90 10.54 71.81 10.86L68.88 10.48Q69.08 9.59 69.68 8.92Q70.28 8.24 71.25 7.87Q72.22 7.49 73.51 7.49Q74.48 7.49 75.32 7.72Q76.16 7.95 76.79 8.39Q77.42 8.83 77.77 9.47Q78.13 10.12 78.13 10.95V18.0H75.08V16.54H75.00Q74.72 17.08 74.29 17.44Q73.86 17.80 73.29 17.99Q72.72 18.18 71.99 18.18ZM72.98 16.04Q73.52 16.04 73.96 15.81Q74.40 15.59 74.66 15.20Q74.92 14.81 74.92 14.30V13.31Q74.79 13.38 74.58 13.45Q74.37 13.51 74.12 13.57Q73.87 13.62 73.62 13.66Q73.37 13.70 73.13 13.74Q72.66 13.80 72.33 13.96Q71.99 14.12 71.82 14.37Q71.64 14.62 71.64 14.97Q71.64 15.31 71.82 15.55Q71.99 15.79 72.29 15.91Q72.59 16.04 72.98 16.04Z"/><path fill="#009FD9" d="M86.03 18.18Q84.16 18.18 82.68 17.35Q81.20 16.53 80.35 14.94Q79.49 13.36 79.49 11.09Q79.49 8.81 80.35 7.22Q81.22 5.64 82.71 4.81Q84.19 3.99 86.03 3.99Q87.26 3.99 88.31 4.32Q89.36 4.66 90.17 5.31Q90.97 5.96 91.48 6.90Q91.98 7.85 92.13 9.05H88.82Q88.74 8.54 88.51 8.14Q88.29 7.73 87.94 7.45Q87.60 7.16 87.13 7.01Q86.67 6.86 86.11 6.86Q85.10 6.86 84.36 7.36Q83.62 7.86 83.23 8.81Q82.84 9.75 82.84 11.09Q82.84 12.47 83.24 13.42Q83.64 14.36 84.37 14.83Q85.10 15.30 86.09 15.30Q86.65 15.30 87.11 15.16Q87.58 15.01 87.93 14.72Q88.28 14.43 88.51 14.03Q88.75 13.63 88.83 13.12H92.14Q92.05 14.04 91.61 14.94Q91.18 15.83 90.40 16.57Q89.63 17.31 88.53 17.74Q87.44 18.18 86.03 18.18ZM93.46 18.0V4.17H99.12Q100.67 4.17 101.81 4.73Q102.94 5.29 103.55 6.32Q104.15 7.35 104.15 8.76Q104.15 10.18 103.53 11.19Q102.91 12.20 101.76 12.72Q101.76 12.72 101.75 12.72L104.64 18.0H101.05L98.51 13.24H96.73V18.0ZM96.73 10.65H98.43Q99.20 10.65 99.71 10.44Q100.23 10.24 100.49 9.82Q100.76 9.40 100.76 8.76Q100.76 8.11 100.49 7.69Q100.23 7.26 99.71 7.04Q99.19 6.83 98.42 6.83H96.73Z"/></svg>`;

// Autocontenida: logo e ilustración en SVG en línea, sin fuentes ni imágenes externas. Blanco y los dos azules de la
// marca. «Reintentar» es un enlace a la misma URL: recarga aunque el script no corra.
export const MAINTENANCE_HTML = `<!doctype html>
<html lang="es">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="robots" content="noindex, nofollow">
<meta name="theme-color" content="#ffffff">
<title>${MAINTENANCE_TITLE}</title>
<style>
*{box-sizing:border-box}
html,body{margin:0;min-height:100%;background:#fff}
body{color:#162543;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif;text-align:center;-webkit-text-size-adjust:100%}
main{min-height:100vh;min-height:100dvh;display:flex;flex-direction:column;align-items:center;justify-content:center;padding:max(40px,env(safe-area-inset-top)) 24px max(40px,env(safe-area-inset-bottom))}
.logo{display:flex;align-items:center;margin:0 0 40px}
.logo svg{display:block}
.ilus{width:200px;max-width:70vw;height:auto;margin:0 0 28px}
.g1{transform-origin:84px 92px;animation:girar 14s linear infinite}
.g2{transform-origin:136px 60px;animation:girar 10s linear infinite reverse}
.nube{animation:flotar 6s ease-in-out infinite}
@keyframes girar{to{transform:rotate(360deg)}}
@keyframes flotar{50%{transform:translateY(-4px)}}
h1{font-size:24px;line-height:1.25;font-weight:800;margin:0 0 12px;max-width:22em;overflow-wrap:break-word}
p{font-size:16px;line-height:1.55;margin:0;color:#4b5a70;max-width:26em;overflow-wrap:break-word}
.acciones{margin-top:28px;display:flex;flex-direction:column;align-items:center;gap:16px;width:100%}
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:48px;min-width:200px;padding:12px 28px;border-radius:999px;background:#009FD9;color:#fff;font-size:16px;font-weight:700;text-decoration:none}
.btn:hover{background:#008cc0}
.btn:focus-visible,.red:focus-visible{outline:3px solid #162543;outline-offset:3px}
.nota{font-size:14px;color:#68778d}
.red{display:inline-flex;align-items:center;justify-content:center;gap:8px;min-height:44px;padding:0 8px;color:#162543;font-weight:600;font-size:15px;text-decoration:none}
.red:hover{text-decoration:underline;text-underline-offset:3px}
@media(min-width:640px){h1{font-size:32px}p{font-size:17px}.ilus{width:240px}}
@media(prefers-reduced-motion:reduce){.g1,.g2,.nube{animation:none}}
</style>
</head>
<body>
<main data-native-onboarding-ready data-maintenance>
<div class="logo" role="img" aria-label="ContrataCR">
${CONTRATACR_LOGO_SVG}
</div>
<svg class="ilus" viewBox="0 0 200 150" aria-hidden="true">
<circle cx="100" cy="80" r="64" fill="#E6F6FC"/>
<g class="nube" fill="#009FD9" fill-opacity=".22"><circle cx="58" cy="50" r="5"/><circle cx="142" cy="112" r="7"/><circle cx="122" cy="128" r="3.5"/></g>
<g class="g1"><circle cx="84" cy="92" r="30" fill="none" stroke="#009FD9" stroke-width="12" stroke-dasharray="8 7.71"/><circle cx="84" cy="92" r="25" fill="#009FD9"/><circle cx="84" cy="92" r="9" fill="#E6F6FC"/></g>
<g class="g2"><circle cx="136" cy="60" r="19" fill="none" stroke="#162543" stroke-width="9" stroke-dasharray="6 5.94"/><circle cx="136" cy="60" r="15" fill="#162543"/><circle cx="136" cy="60" r="6" fill="#E6F6FC"/></g>
</svg>
<h1>${MAINTENANCE_TITLE}</h1>
<p>${MAINTENANCE_MESSAGE}</p>
<div class="acciones">
<a class="btn" href="">Reintentar</a>
<span class="nota">La página se actualizará sola cuando estemos de vuelta.</span>
<a class="red" href="${INSTAGRAM_URL}" rel="noopener noreferrer" target="_blank" aria-label="Novedades en Instagram, @contratacr"><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/><path d="M17.5 6.5h.01"/></svg><span>Novedades en @contratacr</span></a>
</div>
</main>
<script>${MAINTENANCE_SCRIPT}</script>
</body>
</html>
`;
