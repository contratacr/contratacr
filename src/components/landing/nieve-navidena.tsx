"use client";
import { useEffect } from "react";

/**
 * Nieve navideña solo en la foto del hero de la portada (revisión 2026-12-22: que parezca nieve de verdad).
 * Copos suaves (radial-gradient, sin filter ni canvas) de 3 a 11 px y cristales de 13 a 20 px que giran; caída de 8 a 18 s
 * con un vaivén suave dentro del mismo keyframe: cada copo es un solo elemento y una sola capa. Los grandes
 * caen un poco más rápido. Retrasos negativos repartidos: el hero ya arranca con nieve, sin ráfaga.
 * Teléfonos (≤ 640 px): 32 copos; computadora: 70. Cae por encima del hero y de «Los mejor calificados» (ver abajo); no
 * recibe clics. Fuera de temporada (sin html[data-navidad]) no existe.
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
    // Uno de cada cinco es un cristal de seis puntas; los demás, copos suaves de varios tamaños (lejos → cerca).
    const cristal = k % 5 === 1;
    const cerca = Math.random();
    const t = cristal ? 13 + cerca * 7 : 3.5 + cerca * cerca * 8;
    const dur = Math.min(18, Math.max(8, (cristal ? 17 : 16) - cerca * 6 + aleatorio(-1.5, 1.5)));
    const copo = document.createElement("span");
    copo.className = cristal ? "nieve-copo nieve-cristal" : "nieve-copo";
    copo.style.cssText = [
      `--t:${t.toFixed(1)}px`,
      // Repartidos a lo ancho, para que no queden franjas vacías.
      `--x:${Math.min(99, Math.max(1, (((k * 0.618034) % 1) * 100) + aleatorio(-3, 3))).toFixed(1)}%`,
      `--a:${(0.7 + cerca * 0.25).toFixed(2)}`,
      `--dur:${dur.toFixed(2)}s`,
      // Retraso negativo: cada copo empieza en otro punto de su caída (sin ráfaga ni hero vacío al principio).
      `--ret:${(-Math.random() * dur).toFixed(2)}s`,
      `--dd:${aleatorio(8, 14 + cerca * 14).toFixed(1)}px`,
      `--giro:${aleatorio(12, 24).toFixed(0)}s`,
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
    crearCopos(cont, movil ? 32 : 70);

    // Desde 2026-12-21 (dueño): la capa va en <main> (no dentro del hero, que recorta), POR ENCIMA del hero y de la
    // sección siguiente («Los mejor calificados»), desde arriba del hero hasta el final de esa sección. La cabecera
    // (z 50) y la barra de abajo (z 90) siguen por encima. Los copos se desvanecen en el último 15 % de su caída.
    let hero: HTMLElement | null = null;
    let tramo: HTMLElement | null = null; // la sección que sigue al hero
    const vistos = new Set<Element>();
    let io: IntersectionObserver | null = null;
    const medir = () => {
      const padre = hero?.parentElement;
      if (!hero || !padre) return;
      const p = padre.getBoundingClientRect();
      const h = hero.getBoundingClientRect();
      const fin = (tramo ?? hero).getBoundingClientRect().bottom;
      const alto = Math.max(1, fin - h.top);
      cont.style.top = `${(h.top - p.top).toFixed(1)}px`;
      cont.style.height = `${alto.toFixed(1)}px`;
      cont.style.setProperty("--alto", `${alto.toFixed(1)}px`);
    };
    const ro = typeof ResizeObserver === "function" ? new ResizeObserver(medir) : null;

    const decidir = () => {
      const ver = !!hero && hero.isConnected && (io ? vistos.size > 0 : true) && !document.hidden && !calma.matches
        && !html.classList.contains("ccr-native-first-run-pending");
      const padre = hero?.parentElement;
      if (ver && padre && cont.parentElement !== padre) {
        medir();
        padre.appendChild(cont); // al volver a entrar, las animaciones siguen desde sus retrasos negativos (sin ráfaga)
      } else if (!ver && cont.isConnected) {
        cont.remove();
      }
    };

    // El hero puede llegar después (hidratación) o cambiarse: se busca hasta encontrarlo y se vuelve a buscar si se va.
    const enlazar = () => {
      const actual = document.querySelector<HTMLElement>(".ccr-hero-foto");
      const siguiente = (actual?.nextElementSibling as HTMLElement | null) ?? null;
      if (actual === hero && siguiente === tramo) return;
      io?.disconnect(); ro?.disconnect(); vistos.clear();
      hero = actual; tramo = siguiente;
      if (hero) {
        io = typeof IntersectionObserver === "function"
          ? new IntersectionObserver((es) => { for (const e of es) { if (e.isIntersecting) vistos.add(e.target); else vistos.delete(e.target); } decidir(); })
          : null;
        for (const el of [hero, tramo]) if (el) { io?.observe(el); ro?.observe(el); }
      }
      medir();
      decidir();
    };
    enlazar();
    const mo = new MutationObserver(() => { if (!hero || !hero.isConnected || hero.nextElementSibling !== tramo) enlazar(); else decidir(); });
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
