"use client";

import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import "./movimiento-panel.css";

const reducido = () => typeof window !== "undefined" && !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * C30: la píldora del menú lateral de Mi panel (computadora). Un solo rectángulo detrás de las filas que se desliza a la
 * fila activa con transform (translateY + scaleY desde arriba, 220 ms): la altura nunca se anima. La primera medida va sin
 * transición, así al abrir el panel no se desliza nada. La fila activa se marca con `data-panel-fila-activa`.
 */
export function PildoraDelMenu({ menu, clave }: { menu: RefObject<HTMLElement | null>; clave: string }) {
  const pildora = useRef<HTMLDivElement>(null);
  const medida = useRef(false);
  useLayoutEffect(() => {
    const nav = menu.current, el = pildora.current;
    if (!nav || !el) return;
    const colocar = (animar: boolean) => {
      const fila = nav.querySelector<HTMLElement>("[data-panel-fila-activa]");
      if (!fila) { el.style.opacity = "0"; return; }
      const navTop = nav.getBoundingClientRect().top, caja = fila.getBoundingClientRect();
      const destino = `translateY(${caja.top - navTop}px) scaleY(${caja.height})`;
      // La primera llamada de un ResizeObserver nuevo (justo después de empezar a deslizar) no cambia nada: sin esto
      // cortaba el deslizamiento. Con la píldora a medio camino, la medida usa la fila, no la píldora.
      if (!animar && el.style.transform === destino && el.style.opacity === "1") return;
      el.style.transition = animar && !reducido() ? "" : "none";
      el.style.opacity = "1";
      el.style.transform = destino;
      if (!animar) void el.offsetHeight;
      el.style.transition = "";
    };
    colocar(medida.current);
    medida.current = true;
    // Un cambio de tamaño (fuente, insignias, ancho) vuelve a medir sin deslizar.
    const observador = new ResizeObserver(() => colocar(false));
    observador.observe(nav);
    return () => observador.disconnect();
  }, [menu, clave]);
  return (
    <div
      ref={pildora}
      aria-hidden
      data-panel-pildora
      className="pointer-events-none absolute inset-x-0 top-0 h-px origin-top bg-[#f6fbfe] opacity-0 transition-transform duration-[220ms] ease-ccr"
    />
  );
}

/**
 * C11: al pasar del esqueleto al contenido, el esqueleto se queda encima un momento y se funde (200 ms) sobre el contenido
 * ya pintado. Solo si el esqueleto llegó a verse: aparece con 180 ms de espera, así que una carga más corta no muestra
 * nada (el primer pintado sigue siendo inmediato). Devuelve si hay que pintar el esqueleto que sale.
 */
export function useSalidaDeEsqueleto(cargando: boolean) {
  const visto = useRef(false);
  const [sale, setSale] = useState(false);
  useLayoutEffect(() => {
    if (cargando) {
      visto.current = false;
      // ¿Ya se ve? (pintado por el servidor antes de hidratar, o sin espera por venir de otro esqueleto). Si no, cuenta
      // como visto cuando pasa su espera de 180 ms.
      const yaSeVe = [...document.querySelectorAll<HTMLElement>('[role="status"][aria-busy="true"]')]
        .some((el) => el.getClientRects().length > 0 && parseFloat(getComputedStyle(el).opacity) > 0.5);
      if (yaSeVe) { visto.current = true; return; }
      const t = window.setTimeout(() => { visto.current = true; }, 220);
      return () => window.clearTimeout(t);
    }
    if (visto.current && !reducido()) setSale(true);
    visto.current = false;
  }, [cargando]);
  const terminar = useCallback(() => setSale(false), []);
  return { sale, terminar };
}

/** El esqueleto que se va: encima del contenido, sin recibir toques y quieto (sin brillo). */
export function EsqueletoQueSale({ children, onFin }: { children: ReactNode; onFin: () => void }) {
  useLayoutEffect(() => {
    const t = window.setTimeout(onFin, 400);
    return () => window.clearTimeout(t);
  }, [onFin]);
  return (
    <div aria-hidden inert className="ccr-esqueleto-sale pointer-events-none absolute inset-x-0 top-0 z-[70] overflow-hidden" onAnimationEnd={(e) => { if (e.target === e.currentTarget) onFin(); }}>
      {children}
    </div>
  );
}

/**
 * C28: una cifra de Mi negocio que cambia entra con un fundido de 200 ms; nunca un contador que corre. Un solo nodo con la
 * cifra (nunca dos a la vez en el texto). La primera vez se pinta tal cual.
 */
export function CifraQueCambia({ valor, children }: { valor: string | number; children: ReactNode }) {
  const anterior = useRef(valor);
  const [cambios, setCambios] = useState(0);
  useLayoutEffect(() => {
    if (anterior.current === valor) return;
    anterior.current = valor;
    setCambios((n) => n + 1);
  }, [valor]);
  return cambios === 0 ? <>{children}</> : <span key={cambios} className="ccr-cifra-cambia">{children}</span>;
}
