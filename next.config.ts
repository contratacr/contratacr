import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Security headers applied to every response. Conservative set that hardens
// against clickjacking, MIME-sniffing, and protocol downgrade without risking
// breakage (no restrictive CSP default-src that could block Cloudinary/Supabase).
const securityHeaders = [
  // Force HTTPS for 2 years (incl. subdomains) once seen over HTTPS.
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  // Block MIME-type sniffing.
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Anti-clickjacking (legacy header + modern CSP frame-ancestors).
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  // Don't leak full URLs to other origins.
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  // Drop powerful features the app doesn't use; allow geolocation for the map.
  { key: "Permissions-Policy", value: "camera=(), microphone=(self), payment=(), usb=(), geolocation=(self)" },
];

const nextConfig: NextConfig = {
  env: {
    // The browser asks the site for the accounts (src/lib/cuentas/puerta.ts), with the same switch as the server. Off by default.
    NEXT_PUBLIC_ACCOUNTS_DOOR: (process.env.D1_SWITCHES ?? "").split(/\s+/).includes("ACCOUNTS_D1=1") ? "1" : "",
    // The one switch of electronic invoicing in "Mi negocio" (src/lib/pro/einvoice-switch.ts), mirrored for the browser.
    NEXT_PUBLIC_PRO_EINVOICE_ENABLED: process.env.PRO_EINVOICE_ENABLED === "true" ? "true" : "false",
    // Online payments in "Mi negocio" (src/lib/pro/online-payments-switch.ts), mirrored the same way.
    NEXT_PUBLIC_PRO_ONLINE_PAYMENTS_ENABLED: process.env.PRO_ONLINE_PAYMENTS_ENABLED === "true" ? "true" : "false",
  },
  // Local Pro QA traverses more than the default five development entries.
  // Keep compiled modules between flows; never relax authentication timeouts
  // or change the production cache/data policy to accommodate compilation.
  ...(process.env.NODE_ENV === "development"
    && process.env.NEXT_PUBLIC_SUPABASE_URL === "http://127.0.0.1:54321"
    ? { onDemandEntries: { maxInactiveAge: 15 * 60 * 1000, pagesBufferLength: 20 } }
    : {}),
  // Development only. `next dev` without --hostname trusts only localhost; a page opened at http://127.0.0.1:3000 (what
  // the local Supabase env and the Playwright base URLs use) had its HMR socket refused as cross-origin, so the client
  // never hydrated and the dev overlay reloaded the page every ~40 s: the panel sat on its skeleton for minutes.
  ...(process.env.NODE_ENV === "development"
    ? { allowedDevOrigins: ["127.0.0.1", ...(process.env.NEXT_PUBLIC_PRO_LAN_ORIGIN ? [new URL(process.env.NEXT_PUBLIC_PRO_LAN_ORIGIN).hostname] : [])] } : {}),
  // Sin el círculo «N» de desarrollo: caía justo encima de la pestaña
  // Profesionales del menú de abajo y el toque le llegaba a él, no a la pestaña
  // (parecía que el botón no respondía). Los errores de compilación y de
  // ejecución se siguen mostrando igual. En producción no existe.
  devIndicators: false,
  // Split Workers on test (docs/infra/pro-worker-split.md): the Pro Worker serves its own build's files under /_pro, so
  // both builds' /_next/static never collide on the same host. Unset everywhere else.
  // Its build drops every non-Pro route file, so files that import types from those routes do not type-check there; the
  // same source is type-checked by the main and unsplit builds.
  ...(process.env.NEXT_PUBLIC_CCR_WORKER === "pro" ? { assetPrefix: "/_pro", typescript: { ignoreBuildErrors: true } } : {}),
  // Aux Worker (docs/infra/prod-worker-split.md): /api/pro, social images and server PDFs, no pages, so no assetPrefix;
  // same type-check exemption as the Pro build for the same reason.
  ...(process.env.NEXT_PUBLIC_CCR_WORKER === "aux" ? { typescript: { ignoreBuildErrors: true } } : {}),
  // Worker size (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md section 8): jspdf and pdfjs-dist run only in the
  // browser (PDF exports on a click, reading an uploaded CV), but their client components were compiled into every server
  // layer too. Server builds get a stub; the browser gets the real package (by file path, so the alias does not loop).
  // The one server PDF, /profesionales/<slug>/cv, loads the Node build by path (src/lib/cv/jspdf-node.ts).
  turbopack: {
    resolveAlias: {
      jspdf: { browser: "jspdf/dist/jspdf.es.min.js", default: "./src/lib/pdf/browser-only-stub.ts" },
      "pdfjs-dist": { browser: "pdfjs-dist/build/pdf.mjs", default: "./src/lib/pdf/browser-only-stub.ts" },
      // Reading the photo of a CV (src/lib/cv/leer-imagen.ts) also happens only in the browser.
      "tesseract.js": { browser: "tesseract.js/src/index.js", default: "./src/lib/pdf/browser-only-stub.ts" },
      // The split builds only run on Cloudflare, where sharp (a native module) never loads: its JavaScript was dead weight
      // (docs/infra/prod-worker-split.md, "Peso"). `next dev`, `next start` and unsplit builds keep the real one.
      ...(process.env.NEXT_PUBLIC_CCR_WORKER ? { sharp: "./src/lib/cloudflare/sin-sharp.ts" } : {}),
      // jspdf only asks for these three to draw HTML or SVG, which the server PDFs do not do. The aux Worker has no pages, so no browser gets this.
      ...(process.env.NEXT_PUBLIC_CCR_WORKER === "aux" ? Object.fromEntries(["canvg", "html2canvas", "dompurify"].map((name) => [name, "./src/lib/pdf/browser-only-stub.ts"])) : {}),
    },
  },
  // Volver a una sección ya visitada no debe recargarla: el armazón de cada
  // página queda en el caché del cliente y la navegación es instantánea, sin
  // skeleton ni marca. Los datos frescos los piden las propias pantallas
  // (paneles, chat, tablones cachean y refrescan por su cuenta), así que
  // cachear el armazón unos minutos no muestra nada viejo.
  experimental: {
    // 177 importaciones de `lucide-react`: que cada una traiga su icono y no el barril.
    optimizePackageImports: ["lucide-react"],
    // Ronda 7C (Pro local): los archivos privados Pro admiten 20 MiB; el cuerpo JSON en base64 llega a
    // ~28 MB y el middleware (proxy) lo recorta a 10 MB por defecto. 30 MB cubre ese máximo.
    proxyClientMaxBodySize: "30mb",
    staleTimes: {
      dynamic: 300,
      static: 1800,
    },
  },
  images: {
    // Storage plan 2026-11-26 (docs/storage-plan.md): no image optimizer. Photos are resized in the browser
    // before upload and next/image is only used for a few static landing pictures, so the Worker never calls
    // Cloudflare Images (OpenNext serves the original when the IMAGES binding is absent).
    unoptimized: true,
    remotePatterns: [
      { protocol: "https", hostname: "randomuser.me" },
      { protocol: "https", hostname: "res.cloudinary.com" },
      { protocol: "https", hostname: "images.unsplash.com" },
      { protocol: "https", hostname: "plus.unsplash.com" },
      { protocol: "https", hostname: "assets.contratacr.com" },
    ],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders.filter(header => !["Content-Security-Policy", "Referrer-Policy"].includes(header.key)) },
      // Private print and file handlers own their stricter response CSP and referrer policy.
      // Global response headers would replace those dynamic route headers.
      { source: "/:path((?!api/pro/(?:invoice-print|payment-receipt-print|work-files|team-task-discussion|company-files|daily-log-files)/?$).*)", headers: securityHeaders.filter(header => ["Content-Security-Policy", "Referrer-Policy"].includes(header.key)) },
      // Next's global defaults also override route headers locally. Keep the
      // native handoff stricter; Cloudflare receives the same headers directly
      // from its route handler (it does not apply this Next header table).
      { source: "/auth/callback", has: [{ type: "query", key: "flow", value: "android-apple" }], headers: [
        { key: "Referrer-Policy", value: "no-referrer" },
        { key: "Content-Security-Policy", value: "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'" },
      ] },
      // Guardar y rellenar contraseñas en la app de iPhone (webcredentials):
      // Apple lee este archivo como JSON. En Cloudflare lo pone public/_headers.
      { source: "/.well-known/apple-app-site-association", headers: [{ key: "Content-Type", value: "application/json" }] },
      // Match the Workers asset policy during local/Next deployments. These
      // are public presentation images, not account or professional data.
      ...["/hero/:path*", "/featured-brands/:path*"].map(source => ({
        source,
        headers: [{ key: "Cache-Control", value: "public, max-age=86400, stale-while-revalidate=604800" }],
      })),
    ];
  },
  // Short vanity links for social bios ("contratacr.com/ig" reads clean where a
  // utm-laden URL would not). Each redirect lands on the home page carrying the
  // attribution parameters the app stores at registration (migration 177).
  async redirects() {
    return [
      { source: "/ig", destination: "/?utm_source=instagram&utm_medium=organic&utm_campaign=bio", permanent: false },
      { source: "/tt", destination: "/?utm_source=tiktok&utm_medium=organic&utm_campaign=bio", permanent: false },
      { source: "/fb", destination: "/?utm_source=facebook&utm_medium=organic&utm_campaign=bio", permanent: false },
      { source: "/wa", destination: "/?utm_source=whatsapp&utm_medium=referral&utm_campaign=bio", permanent: false },
    ];
  },
};

export default withNextIntl(nextConfig);
