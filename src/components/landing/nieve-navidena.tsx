"use client";
import { useEffect, useRef } from "react";

const DURACION_MS = 10000;
const DESVANECE_MS = 2500;
const COPOS = 80;

/** Copo de nieve de seis puntas con ramas en ángulo cerrado (no se cruzan con los brazos vecinos), dibujado una sola vez (variante 0-2). */
function crearCopo(variante: number): HTMLCanvasElement {
  const T = 96;
  const c = document.createElement("canvas");
  c.width = T; c.height = T;
  const g = c.getContext("2d");
  if (!g) return c;
  g.translate(T / 2, T / 2);
  g.lineCap = "round"; g.lineJoin = "round";
  const largo = T / 2 - 7;
  // [posición sobre el brazo (0-1), largo de la rama respecto al brazo]
  const ramas: Array<[number, number]> = variante === 0 ? [[0.38, 0.2], [0.64, 0.19]] : variante === 1 ? [[0.32, 0.13], [0.5, 0.17], [0.7, 0.15]] : [[0.46, 0.25], [0.8, 0.14]];
  const s60 = Math.sin(Math.PI * 0.24), c60 = Math.cos(Math.PI * 0.24);
  const dibujar = (ancho: number, color: string) => {
    g.strokeStyle = color; g.lineWidth = ancho;
    for (let i = 0; i < 6; i++) {
      g.save(); g.rotate((Math.PI / 3) * i);
      g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -largo);
      for (const [f, lf] of ramas) {
        const y = -largo * f; const l = largo * lf;
        g.moveTo(0, y); g.lineTo(-l * s60, y - l * c60);
        g.moveTo(0, y); g.lineTo(l * s60, y - l * c60);
      }
      g.stroke(); g.restore();
    }
  };
  // Borde azul acero + relleno blanco: se ve sobre fotos oscuras y también sobre las secciones blancas.
  dibujar(7.6, "rgba(96,140,190,0.95)");
  g.beginPath(); g.arc(0, 0, 5.2, 0, Math.PI * 2); g.fillStyle = "rgba(96,140,190,0.95)"; g.fill();
  dibujar(4, "#fff");
  g.beginPath(); g.arc(0, 0, 3.4, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
  return c;
}

/**
 * Nieve navideña solo en la portada: cae unos 9 segundos, se desvanece y no vuelve en esa visita.
 * Empieza cuando la página ya está lista (no toca la primera pintura), no recibe clics,
 * y no corre con "reducir movimiento" ni fuera de temporada (html[data-navidad]).
 */
export function NieveNavidena() {
  const lienzo = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!document.documentElement.hasAttribute("data-navidad")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    try {
      if (sessionStorage.getItem("ccr_nieve") === "1") return;
    } catch {}
    let cancelado = false;
    let raf = 0;
    const arrancar = () => {
      const canvas = lienzo.current;
      const ctx = canvas?.getContext("2d");
      if (cancelado || !canvas || !ctx) return;
      try { sessionStorage.setItem("ccr_nieve", "1"); } catch {}
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      let w = window.innerWidth;
      let h = window.innerHeight;
      const ajustar = () => {
        w = window.innerWidth; h = window.innerHeight;
        canvas.width = w * dpr; canvas.height = h * dpr;
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      };
      ajustar();
      window.addEventListener("resize", ajustar);
      const sprites = [crearCopo(0), crearCopo(1), crearCopo(2)];
      // Profundidad: los cercanos son grandes, rápidos y algo desenfocados; los lejanos, pequeños, lentos y tenues.
      const copos = Array.from({ length: COPOS }, () => {
        const z = Math.random();
        return {
          x: Math.random() * w, y: Math.random() * h * 1.0 - h * 0.35,
          t: 9 + z * z * 15, v: 38 + z * 80, op: 0.55 + z * 0.4,
          a: Math.random() * Math.PI * 2, s: 0.5 + Math.random() * 1.1,
          rot: Math.random() * Math.PI * 2, vr: (Math.random() - 0.5) * 1.2,
          sp: sprites[Math.floor(Math.random() * 3)], desen: z > 0.85,
        };
      });
      const t0 = performance.now();
      let previo = t0;
      const cuadro = (ahora: number) => {
        if (cancelado) return;
        const total = ahora - t0;
        if (total > DURACION_MS) { ctx.clearRect(0, 0, w, h); canvas.remove(); window.removeEventListener("resize", ajustar); return; }
        const dt = Math.min((ahora - previo) / 1000, 0.05);
        previo = ahora;
        const opacidad = total > DURACION_MS - DESVANECE_MS ? (DURACION_MS - total) / DESVANECE_MS : 1;
        ctx.clearRect(0, 0, w, h);
        for (const c of copos) {
          c.y += c.v * dt; c.a += c.s * dt; c.rot += c.vr * dt; c.x += Math.sin(c.a) * 22 * dt;
          if (c.y > h + c.t) { c.y = -c.t; c.x = Math.random() * w; }
          ctx.save();
          ctx.globalAlpha = opacidad * c.op;
          ctx.translate(c.x, c.y); ctx.rotate(c.rot);
          if (c.desen) ctx.filter = "blur(0.7px)";
          ctx.drawImage(c.sp, -c.t / 2, -c.t / 2, c.t, c.t);
          ctx.restore();
        }
        raf = requestAnimationFrame(cuadro);
      };
      raf = requestAnimationFrame(cuadro);
    };
    // Arranca en cuanto se pinta el primer cuadro (dos frames): no espera a que cargue toda la página, y los copos ya están repartidos por la pantalla.
    raf = requestAnimationFrame(() => { raf = requestAnimationFrame(arrancar); });
    return () => { cancelado = true; cancelAnimationFrame(raf); };
  }, []);
  return <canvas ref={lienzo} aria-hidden="true" className="pointer-events-none fixed inset-0 z-[60] h-full w-full" />;
}
