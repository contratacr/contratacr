"use client";
import { useEffect } from "react";

/**
 * Nieve navideña solo en la foto del hero de la portada (modelo de SG Solutions): un único copo de cristal de 6 brazos en tres capas
 * de profundidad, dibujado una vez por tamaño y animado solo con CSS (transform y opacity). Arranca de inmediato,
 * dura 10 s, una vez por sesión, no recibe clics y no se muestra fuera de temporada (html[data-navidad]).
 * Desde 2026-12-16 vive DENTRO de .ccr-hero-foto, detrás del buscador y los textos: cae solo sobre la foto y nunca
 * sobre tarjetas, textos ni el campo de búsqueda. La cabecera es blanca y opaca, así que la tapa arriba.
 * Con "reducir movimiento" no sale (reglas de diseño 2026-12-16: todo quieto; tampoco gasta la vez de la sesión).
 * Mientras la foto del hero no se ve o la pestaña está oculta, los copos SALEN del documento (no solo se pausan: un copo
 * pausado sigue siendo una capa) y vuelven con el fundido de entrada al verse otra vez; los 10 s solo corren a la vista.
 * Teléfonos (≤ 640 px): 10 copos en vez de 50; cada copo es un solo elemento y una sola capa (sin <i> animado ni will-change fijo).
 */

type Capa = { n: number; nMovil: number; r: [number, number]; caida: [number, number]; op: [number, number]; blur: number; giro: number; deriva: number };
// nMovil: teléfonos de hasta 640 px (5 + 3 + 2 = 10 copos; una capa por copo, revisión 2026-12-16).
const CAPAS: Capa[] = [
  { n: 24, nMovil: 5, r: [3.5, 5], caida: [16, 20], op: [0.6, 0.75], blur: 0.6, giro: 90, deriva: 10 },
  { n: 20, nMovil: 3, r: [6, 8.5], caida: [8, 11], op: [0.75, 0.88], blur: 0, giro: 140, deriva: 16 },
  { n: 6, nMovil: 2, r: [9.5, 12], caida: [5, 7], op: [0.85, 0.95], blur: 0.6, giro: 180, deriva: 22 },
];

const aleatorio = (a: number, b: number) => a + Math.random() * (b - a);
let yaSalio = false; // respaldo en memoria si sessionStorage no está disponible

function dibujarCopo(c: CanvasRenderingContext2D, R: number, color: string, ancho: number) {
  c.strokeStyle = color; c.lineCap = "round"; c.lineJoin = "round"; c.lineWidth = ancho;
  c.beginPath();
  for (let i = 0; i < 6; i++) {
    c.save(); c.rotate((i * Math.PI) / 3);
    c.moveTo(0, 0); c.lineTo(R, 0);
    for (const k of [0.4, 0.68]) {
      c.moveTo(R * k, 0); c.lineTo(R * (k + 0.2), R * 0.2);
      c.moveTo(R * k, 0); c.lineTo(R * (k + 0.2), -R * 0.2);
    }
    c.restore();
  }
  c.stroke();
}

function crearSprite(R: number, desenfoque: number, dpr: number) {
  const lado = Math.ceil((R * 2 + 10) * dpr);
  const s = document.createElement("canvas");
  s.width = s.height = lado;
  const c = s.getContext("2d");
  if (!c) return { url: "", tam: lado / dpr };
  c.scale(dpr, dpr); c.translate(lado / dpr / 2, lado / dpr / 2);
  if (desenfoque && "filter" in c) c.filter = `blur(${desenfoque}px)`;
  const grosor = Math.max(1.1, R * 0.16);
  c.shadowColor = "rgba(40,80,130,.35)"; c.shadowBlur = R * 0.3; c.shadowOffsetY = R * 0.1;
  dibujarCopo(c, R, "rgba(70,115,165,.9)", grosor + 2);
  c.shadowColor = "transparent"; c.shadowBlur = 0; c.shadowOffsetY = 0;
  dibujarCopo(c, R, "#fff", grosor);
  return { url: s.toDataURL(), tam: lado / dpr };
}

export function NieveNavidena() {
  useEffect(() => {
    if (!document.documentElement.hasAttribute("data-navidad")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try { if (sessionStorage.getItem("ccr_nieve") === "1") return; } catch { if (yaSalio) return; }
    if (yaSalio) return;
    const hero = document.querySelector<HTMLElement>(".ccr-hero-foto");
    if (!hero) return;
    yaSalio = true;
    try { sessionStorage.setItem("ccr_nieve", "1"); } catch {}

    const calma = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ancho = hero.clientWidth;
    const alto = hero.clientHeight;
    const movil = window.matchMedia("(max-width: 640px)").matches;
    // Las caídas se pensaron para toda la pantalla; en el hero, la misma velocidad.
    const escala = Math.min(1, Math.max(0.4, alto / Math.max(1, window.innerHeight)));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const total = calma ? 5 : 10; // segundos
    const genera = calma ? 7 * 0.5 : 7;

    const cont = document.createElement("div");
    cont.className = "nieve-navidena";
    cont.setAttribute("aria-hidden", "true");
    cont.style.setProperty("--alto", `${alto}px`);
    let terminada = false;
    let salir = 0;
    let quitar = 0;
    const retirar = () => { terminada = true; window.clearTimeout(salir); window.clearTimeout(quitar); cont.remove(); };

    for (const capa of CAPAS) {
      const sprites = [0, 0.5, 1].map((t) => crearSprite(capa.r[0] + (capa.r[1] - capa.r[0]) * t, capa.blur, dpr));
      const cantidad = Math.round((movil ? capa.nMovil : capa.n) * (calma ? 0.5 : 1));
      for (let k = 0; k < cantidad; k++) {
        const sp = sprites[Math.floor(Math.random() * sprites.length)];
        const dur = aleatorio(capa.caida[0], capa.caida[1]) * escala * (calma ? 1.4 : 1);
        const ret = calma || Math.random() < 0.6 ? -aleatorio(0, dur * 0.75) : aleatorio(0, genera * 0.55);
        const r0 = calma ? 0 : aleatorio(0, 360);
        const r1 = calma ? 0 : r0 + aleatorio(-capa.giro, capa.giro);
        const dd = calma ? 0 : aleatorio(0.6, 1) * capa.deriva * (Math.random() < 0.5 ? -1 : 1);
        const vueltas = calma ? 1 : Math.max(1, Math.ceil((genera - ret) / dur));
        const copo = document.createElement("span");
        copo.className = "nieve-copo";
        // One element and one layer per flake: the sprite, drift, turn and scale ride the fall animation (globals.css nieve-caer).
        copo.style.cssText = `background-image:url(${sp.url});--x:${aleatorio(0, ancho).toFixed(1)}px;--a:${aleatorio(capa.op[0], capa.op[1]).toFixed(2)};--t:${sp.tam.toFixed(1)}px;--dur:${dur.toFixed(2)}s;--ret:${ret.toFixed(2)}s;--n:${vueltas};--dd:${dd.toFixed(1)}px;--r0:${r0.toFixed(0)}deg;--r1:${r1.toFixed(0)}deg;--s:${aleatorio(0.9, 1.1).toFixed(2)}`;
        // A flake that finished leaves for good (it must not fall again when the snow comes back on screen).
        copo.addEventListener("animationend", (e) => {
          if (e.target !== e.currentTarget || (e as AnimationEvent).animationName !== "nieve-caer") return;
          copo.remove();
          if (!cont.childElementCount) retirar();
        });
        cont.appendChild(copo);
      }
    }
    // On screen only while the hero photo is visible and the tab is shown. Off screen the container is detached (no layers,
    // no work) and its time stops; back on screen it is appended again and comes in with its 0.5 s fade (nieve-entra), no flash.
    let restante = total * 1000;
    let desde = 0;
    let heroVisible = true;
    const montar = () => {
      if (terminada || cont.isConnected) return;
      hero.appendChild(cont);
      desde = performance.now();
      salir = window.setTimeout(() => cont.setAttribute("data-saliendo", ""), Math.max(0, restante - 1500));
      quitar = window.setTimeout(retirar, restante);
    };
    const desmontar = () => {
      if (terminada || !cont.isConnected) return;
      window.clearTimeout(salir); window.clearTimeout(quitar);
      restante = Math.max(0, restante - (performance.now() - desde));
      cont.remove();
    };
    const decidir = () => { if (heroVisible && !document.hidden) montar(); else desmontar(); };
    montar();
    const io = typeof IntersectionObserver === "function"
      ? new IntersectionObserver(([e]) => { heroVisible = !!e?.isIntersecting; decidir(); })
      : null;
    io?.observe(hero);
    document.addEventListener("visibilitychange", decidir);
    return () => {
      window.clearTimeout(salir); window.clearTimeout(quitar);
      document.removeEventListener("visibilitychange", decidir);
      io?.disconnect();
      cont.remove();
      // Si se desmontó antes de terminar (p. ej. el doble montaje de desarrollo), permitir que arranque de nuevo.
      if (!terminada) { yaSalio = false; try { sessionStorage.removeItem("ccr_nieve"); } catch {} }
    };
  }, []);
  return null;
}
