"use client";

import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { abreDentroDeLaApp, registrarNavegacion } from "@/lib/abrir-pantalla";
import { TIPOS_NAVEGAR } from "@/lib/motion/tipos-de-transicion";

// The Pro space is another Worker with its own build: the way out of it is a document load.
const PRO = /^\/(?:(?:es|en)\/)?(?:dashboard\/pro|pro-preview)(?:\/|$)/;

/**
 * Every plain link to a screen of the app is an in-app navigation (2026-12-23, see src/lib/abrir-pantalla.ts). It listens on
 * `window`, after React's own handlers: what a <Link> or a button already took (preventDefault) is left alone. `data-recarga`
 * on a link keeps its document load.
 */
export function EnlacesSinRecarga() {
  const router = useRouter();
  const enPro = PRO.test(usePathname() ?? "");
  useEffect(() => {
    if (enPro) return;
    const ir = (href: string) => router.push(href, { transitionTypes: TIPOS_NAVEGAR });
    registrarNavegacion(ir);
    const alTocar = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const enlace = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!enlace || !enlace.href || (enlace.target && enlace.target !== "_self") || enlace.hasAttribute("download") || enlace.hasAttribute("data-recarga")) return;
      const destino = new URL(enlace.href, window.location.href);
      // An anchor or a filter of this same page belongs to the page.
      if (destino.pathname === window.location.pathname) return;
      if (!abreDentroDeLaApp(destino, window.location)) return;
      e.preventDefault();
      ir(destino.pathname + destino.search + destino.hash);
    };
    window.addEventListener("click", alTocar);
    return () => { window.removeEventListener("click", alTocar); registrarNavegacion(null); };
  }, [enPro, router]);
  return null;
}
