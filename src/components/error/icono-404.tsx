"use client";

import { useEffect, useRef, type ReactNode } from "react";
import "./icono-404.css";

/**
 * The 404 icon (motion brief 2026-12-16): it floats up once on arrival (C21) and, on a computer with a mouse, leans
 * toward the pointer, at most 6° (C22). Touch screens and reduced motion: it only sits there. The page's own
 * `ccr-caja-icono` circle comes from ErrorScreen; this wraps just the glyph's circle contents.
 */
export function Icono404({ children }: { children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const fino = window.matchMedia("(hover: hover) and (pointer: fine)");
    const quieto = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!fino.matches || quieto.matches) return;
    let raf = 0;
    let x = 0;
    let y = 0;
    const pintar = () => {
      raf = 0;
      const r = el.getBoundingClientRect();
      const dx = (x - (r.left + r.width / 2)) / (window.innerWidth / 2);
      const dy = (y - (r.top + r.height / 2)) / (window.innerHeight / 2);
      const lim = (v: number) => Math.max(-1, Math.min(1, v)) * 6;
      el.style.setProperty("--ccr-404-y", `${lim(dx).toFixed(2)}deg`);
      el.style.setProperty("--ccr-404-x", `${(-lim(dy)).toFixed(2)}deg`);
    };
    const mover = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return;
      x = e.clientX;
      y = e.clientY;
      if (!raf) raf = requestAnimationFrame(pintar);
    };
    const soltar = () => {
      el.style.removeProperty("--ccr-404-x");
      el.style.removeProperty("--ccr-404-y");
    };
    window.addEventListener("pointermove", mover, { passive: true });
    document.documentElement.addEventListener("pointerleave", soltar);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", mover);
      document.documentElement.removeEventListener("pointerleave", soltar);
    };
  }, []);
  return <div ref={ref} className="ccr-404-icono ccr-caja-icono flex h-16 w-16 items-center justify-center rounded-full">{children}</div>;
}
