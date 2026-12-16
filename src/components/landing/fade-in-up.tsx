"use client";

import { useEffect, useRef, ReactNode } from "react";

interface FadeInUpProps {
  children: ReactNode;
  delay?: number;
  className?: string;
}

export function FadeInUp({ children, delay = 0, className = "" }: FadeInUpProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    // Already on screen when it mounts (a return to the home inside the app, or a scroll before hydration): shown
    // as it is, without the entry cascade (.ccr-sin-cascada, portada-movimiento.css). Only what arrives by scrolling animates.
    let primera = true;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          el.classList.add("visible");
          if (primera) el.classList.add("ccr-sin-cascada");
          observer.unobserve(el);
        }
        primera = false;
      },
      // En cuanto asoma (no al 12 % y 40 px adentro): las secciones son altas y,
      // con aquel umbral, al bajar rápido se veía un hueco en blanco antes de
      // que apareciera.
      { threshold: 0, rootMargin: "0px 0px -6% 0px" }
    );

    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  return (
    <div
      ref={ref}
      // El script del final de la portada puede haberla marcado ya visible.
      suppressHydrationWarning
      className={`fade-in-up ${className}`}
      style={{ transitionDelay: `${delay}ms` }}
    >
      {children}
    </div>
  );
}
