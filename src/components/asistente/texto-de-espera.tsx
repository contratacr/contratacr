"use client";

import { useEffect, useState } from "react";

const COPIA = {
  es: { momento: "Un momento...", sigue: "Puede tardar unos segundos más." },
  en: { momento: "One moment...", sigue: "It may take a few more seconds." },
};

/** What the chat says while it waits. Most answers are instant; only one that is really taking time says what is being done
 *  («Redactando su carta...»), and a long one says so. No percentages: nobody knows them. */
export function TextoDeEspera({ texto, flujo, lang }: { texto: string; flujo: string | null; lang: "es" | "en" }) {
  const [tramo, setTramo] = useState(0);
  useEffect(() => {
    const relojes = [setTimeout(() => setTramo(1), 1200), setTimeout(() => setTramo(2), 9000)];
    return () => relojes.forEach(clearTimeout);
  }, []);
  const t = COPIA[lang], dice = flujo === null ? texto : tramo === 0 ? t.momento : flujo;
  return <span role="status" data-asistente-espera>{tramo === 2 ? `${dice} ${t.sigue}` : dice}</span>;
}
