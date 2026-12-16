"use client";

import { useLayoutEffect, useRef, useState } from "react";
import { animar, recordar, sinMovimiento, valorPrevio } from "@/lib/motion/animar";

/**
 * C5 (movimiento 2026-12-16): «N resultados» crossfades when the number changes after a filter, never on first paint.
 * The old text stays in the same grid cell (aria-hidden) while it fades out and the new one fades in, 200 ms each, so
 * the line never jumps. The text wraps; nothing is cut. `canal` names the counter: the results page remounts on each
 * filter, so the previous text is remembered for a moment (valorPrevio).
 */
export function TextoCruzado({ texto, canal, bloque = false }: { texto: string; canal: string; bloque?: boolean }) {
  const [previo, setPrevio] = useState<{ texto: string; n: number } | null>(null);
  const nuevo = useRef<HTMLSpanElement>(null);
  const viejo = useRef<HTMLSpanElement>(null);

  useLayoutEffect(() => {
    const antes = valorPrevio(canal, texto);
    let id = 0;
    if (antes !== undefined && !sinMovimiento()) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the outgoing text is kept for one 200 ms crossfade
      setPrevio((p) => ({ texto: antes, n: (p?.n ?? 0) + 1 }));
      animar(nuevo.current, [{ opacity: 0 }, { opacity: 1 }], { duration: 200 });
      id = window.setTimeout(() => setPrevio(null), 200);
    }
    return () => { window.clearTimeout(id); recordar(canal, texto); };
  }, [canal, texto]);

  useLayoutEffect(() => {
    if (previo) animar(viejo.current, [{ opacity: 1 }, { opacity: 0 }], { duration: 200, fill: "forwards" });
  }, [previo]);

  return (
    <span className={bloque ? "grid" : "inline-grid"}>
      {previo && <span ref={viejo} key={previo.n} aria-hidden="true" className="pointer-events-none [grid-area:1/1]">{previo.texto}</span>}
      <span ref={nuevo} className="[grid-area:1/1]">{texto}</span>
    </span>
  );
}
