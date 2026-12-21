"use client";
import { useEffect } from "react";

/**
 * Nieve navideña solo en la foto del hero de la portada (revisión 2026-12-21, más realista y visible en la app).
 * Copos redondos y suaves (radial-gradient, sin filter ni canvas) de 2 a 7 px, opacidad 0.5–0.95, caída lenta de 8 a 16 s
 * con un vaivén suave dentro del mismo keyframe: cada copo es un solo elemento y una sola capa. Los copos grandes («cerca»)
 * tienen el borde más difuso y caen un poco más rápido. Retrasos negativos repartidos: el hero ya arranca con nieve, sin ráfaga.
 * Teléfonos (≤ 640 px): 12 copos; computadora: 24. Vive DENTRO de .ccr-hero-foto (z 5): encima de la foto (z 0) y detrás
 * del buscador y los textos (z 10); no recibe clics y no sale del hero. Fuera de temporada (sin html[data-navidad]) no existe.
 * Con «reducir movimiento» no sale.
 *
 * Por qué no se veía en la app (2026-12-21): antes duraba 10 s una vez por sesión y el reloj corría desde el montaje. En la
 * app de iPhone esos 10 s se gastaban detrás del splash nativo o de la bienvenida (que el IntersectionObserver no ve) y la
 * marca de sesión del WebView, que dura lo que el proceso de la app, impedía que volviera. Ahora nieva mientras la foto se ve.
 * Mientras la foto no se ve, la pestaña está oculta o la bienvenida de la app está encima, los copos SALEN del documento
 * (sin capas ni trabajo) y vuelven con un fundido al verse otra vez.
 */

const aleatorio = (a: number, b: number) => a + Math.random() * (b - a);

function crearCopos(cont: HTMLElement, cantidad: number) {
  for (let k = 0; k < cantidad; k++) {
    // Tamaños repartidos de 2 a 7 px (sin amontonarse en uno), con algo de azar.
    const t = Math.min(7, Math.max(2, 2 + ((k + Math.random()) / cantidad) * 5));
    const cerca = (t - 2) / 5; // 0 = lejos, 1 = cerca
    const dur = Math.min(16, Math.max(8, 16 - cerca * 6 + aleatorio(-1.5, 1.5)));
    const copo = document.createElement("span");
    copo.className = cerca > 0.7 ? "nieve-copo nieve-copo-cerca" : "nieve-copo";
    copo.style.cssText = [
      `--t:${t.toFixed(1)}px`,
      `--x:${aleatorio(1, 99).toFixed(1)}%`,
      `--a:${(0.5 + cerca * 0.3 + aleatorio(0, 0.15)).toFixed(2)}`,
      `--dur:${dur.toFixed(2)}s`,
      // Retraso negativo: cada copo empieza en otro punto de su caída (sin ráfaga ni hero vacío al principio).
      `--ret:${(-((k + Math.random()) / cantidad) * dur).toFixed(2)}s`,
      `--dd:${aleatorio(6, 10 + cerca * 10).toFixed(1)}px`,
    ].join(";");
    cont.appendChild(copo);
  }
}

export function NieveNavidena() {
  useEffect(() => {
    const html = document.documentElement;
    if (!html.hasAttribute("data-navidad")) return;
    const calma = window.matchMedia("(prefers-reduced-motion: reduce)");
    const movil = window.matchMedia("(max-width: 640px)").matches;

    const cont = document.createElement("div");
    cont.className = "nieve-navidena";
    cont.setAttribute("aria-hidden", "true");
    crearCopos(cont, movil ? 12 : 24);

    let hero: HTMLElement | null = null;
    let heroVisible = true;
    let io: IntersectionObserver | null = null;
    const ro = typeof ResizeObserver === "function"
      ? new ResizeObserver(() => { if (hero) cont.style.setProperty("--alto", `${hero.clientHeight}px`); })
      : null;

    const decidir = () => {
      const ver = !!hero && hero.isConnected && heroVisible && !document.hidden && !calma.matches
        && !html.classList.contains("ccr-native-first-run-pending");
      if (ver && hero && cont.parentElement !== hero) {
        cont.style.setProperty("--alto", `${hero.clientHeight}px`);
        hero.appendChild(cont); // al volver a entrar, las animaciones siguen desde sus retrasos negativos (sin ráfaga)
      } else if (!ver && cont.isConnected) {
        cont.remove();
      }
    };

    // El hero puede llegar después (hidratación) o cambiarse: se busca hasta encontrarlo y se vuelve a buscar si se va.
    const enlazar = () => {
      const actual = document.querySelector<HTMLElement>(".ccr-hero-foto");
      if (actual === hero) return;
      io?.disconnect(); ro?.disconnect();
      hero = actual;
      heroVisible = true;
      if (hero) {
        io = typeof IntersectionObserver === "function"
          ? new IntersectionObserver(([e]) => { heroVisible = !!e?.isIntersecting; decidir(); })
          : null;
        io?.observe(hero);
        ro?.observe(hero);
      }
      decidir();
    };
    enlazar();
    const mo = new MutationObserver(() => { if (!hero || !hero.isConnected) enlazar(); else decidir(); });
    mo.observe(document.body, { childList: true, subtree: true });
    // La clase de la bienvenida de la app vive en <html>.
    const moHtml = new MutationObserver(decidir);
    moHtml.observe(html, { attributes: true, attributeFilter: ["class"] });
    document.addEventListener("visibilitychange", decidir);
    calma.addEventListener?.("change", decidir);

    return () => {
      mo.disconnect(); moHtml.disconnect(); io?.disconnect(); ro?.disconnect();
      document.removeEventListener("visibilitychange", decidir);
      calma.removeEventListener?.("change", decidir);
      cont.remove();
    };
  }, []);
  return null;
}
