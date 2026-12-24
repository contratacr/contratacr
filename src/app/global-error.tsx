"use client";

import { useEffect, useState } from "react";
import { HomeRecoveryLink } from "@/components/error/home-recovery-link";
import { getRuntimeErrorKind } from "@/lib/errors/runtime-error-kind";
import { reportClientError } from "@/lib/report-client-error";
import { CONTRATACR_LOGO_SVG } from "@/lib/maintenance";
import { idiomaDeRuta, rutaConIdioma } from "@/lib/prefijo-de-idioma";

// Publishing a new version while a page is loading (seen twice on test, 2026-12-16, each within a minute of a deploy
// cutover): the open page asks the new Worker for pieces of the old build and the root layout throws ~1 s after load,
// so the whole page, header included, was replaced by this screen. The first time per page and session we reload
// at once (the new HTML and its files match again) and paint nothing meanwhile; only if it fails again is this
// screen shown. sessionStorage stops a reload loop.
function recargarUnaVez(): boolean {
  if (typeof window === "undefined") return false;
  const marca = `ccr:recarga-global:${window.location.pathname}`;
  try {
    if (window.sessionStorage.getItem(marca) === "1") return false;
    window.sessionStorage.setItem(marca, "1");
  } catch { return false; }
  return true;
}

// Root-level boundary (catches errors in the root layout itself). Must render
// its own <html>/<body> and can't rely on the app stylesheet having loaded —
// so it's on-brand via inline styles (navy #1a2744 + blue #009FD9 + logo).
export default function GlobalError({
  error,
  reset,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  reset?: () => void;
  unstable_retry?: () => void;
}) {
  const [offline] = useState(() => typeof navigator !== "undefined" && navigator.onLine === false);
  // Decided once, on the first render: reload now (offline excluded, a reload would not help there).
  const [recargando] = useState(() => !offline && recargarUnaVez());
  // Both ways home keep the language of the address.
  const [home] = useState(() => typeof window === "undefined" ? "/" : rutaConIdioma(idiomaDeRuta(window.location.pathname), "/"));
  const [en] = useState(() => typeof window !== "undefined" && idiomaDeRuta(window.location.pathname) === "en");
  const retry = unstable_retry ?? reset ?? (() => window.location.reload());
  const kind = getRuntimeErrorKind(error, offline);
  // Servidor caído o que no responde (no mantenimiento): un mensaje tranquilo y de la casa, el mismo del 503 del Worker.
  const title = kind === "offline" ? (en ? "No internet connection" : "Sin conexión a internet") : (en ? "We have a temporary problem" : "Tenemos un problema temporal");
  const message =
    kind === "offline"
      ? (en ? "Check your connection and try again; your data is safe." : "Revise su conexión y vuelva a intentarlo; sus datos están a salvo.")
      : (en ? "We are working on it. Try again in a few minutes; your data is safe." : "Estamos trabajando para resolverlo. Intente de nuevo en unos minutos; sus datos están a salvo.");

  useEffect(() => {
    console.error("[global error boundary]", error);
    reportClientError("boundary", error);
    if (recargando) window.location.reload();
  }, [error, recargando]);

  if (recargando) return <html lang="es"><body style={{ margin: 0, background: "#ffffff" }} /></html>;

  return (
    <html lang={en ? "en" : "es"}>
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, Arial, sans-serif", background: "#ffffff" }}>
        <div style={{ minHeight: "100vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "48px 16px", textAlign: "center", boxSizing: "border-box" }}>
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href={home} aria-label="ContrataCR" style={{ display: "inline-flex", alignItems: "center", gap: 0, marginBottom: 36, textDecoration: "none" }}>
            {/* SVG en línea: si el sitio está caído, las imágenes del logo tampoco cargarían. Texto fijo, sin datos. */}
            <span aria-hidden style={{ display: "inline-flex", alignItems: "center" }} dangerouslySetInnerHTML={{ __html: CONTRATACR_LOGO_SVG }} />
          </a>

          <h1 style={{ fontSize: 26, fontWeight: 800, color: "#1a2744", margin: 0, lineHeight: 1.2 }}>
            {title}
          </h1>
          <p style={{ color: "#6b7280", marginTop: 12, maxWidth: 420, fontSize: 15, lineHeight: 1.6 }}>
            {message}
          </p>

          <div style={{ marginTop: 28, display: "flex", flexWrap: "wrap", gap: 12, justifyContent: "center" }}>
            <button
              onClick={retry}
              style={{ background: "#009FD9", color: "white", border: "none", borderRadius: 12, padding: "12px 22px", fontWeight: 700, fontSize: 14, cursor: "pointer" }}
            >
              {en ? "Try again" : "Reintentar"}
            </button>
            <HomeRecoveryLink
              documentNavigation
              href={home}
              style={{ border: "1px solid #e5e7eb", color: "#374151", background: "white", borderRadius: 12, padding: "12px 44px", fontWeight: 700, fontSize: 14, textDecoration: "none" }}
            >
              {en ? "Go to home" : "Ir al inicio"}
            </HomeRecoveryLink>
          </div>
        </div>
      </body>
    </html>
  );
}
