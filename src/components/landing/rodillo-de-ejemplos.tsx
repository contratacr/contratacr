"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { oficiosDeArranque } from "@/lib/data/oficios-de-arranque";
import { cn } from "@/lib/utils";
import { useSiteFeatures } from "@/components/site-features";
import { alternateExamples, heroBusinessExamples } from "@/lib/search/directory-search";

/**
 * «Busca» FIJO Y EL SERVICIO RUEDA (3-oct-2026). Lo usan el buscador de la
 * portada y el que entra en la cabecera al bajar: es el mismo buscador, así
 * que dice lo mismo y se mueve igual.
 *  - Los ejemplos son «Los más buscados» del buscador completo (uno por grupo,
 *    solo donde hay profesionales) que caben enteros junto a «Busca».
 *  - El primero es siempre el de la lista fija: es el que pinta el servidor, y
 *    cambiarlo al montar sería un salto sin animación.
 *  - La palabra nueva aparece subiendo y fundiéndose (una sola a la vez), como un
 *    rodillo; cada 3 s, en 0,8 s. Se detiene con `quieto` (alguien escribe).
 *  - Con el directorio encendido (2026-12-09) alterna negocio y servicio
 *    («restaurantes», «electricidad», «farmacias»…), como el buscador del
 *    directorio. El primero es un negocio fijo: el servidor ya lo pinta.
 *  - Portada con el directorio (owner 2026-12-16): las palabras son las de las
 *    fotos del hero (`palabras`, `indice`, `anterior`) y el reloj es el de las
 *    fotos, así que la palabra cambia con la foto. El giro es el mismo de
 *    producción; aquí no hay intervalo propio. El servidor pinta la primera.
 */
export function RodilloDeEjemplos({ quieto = false, className, palabras, claves, indice = 0, anterior = null }: {
  quieto?: boolean; className?: string;
  /** Controlled by the hero slides: the word of every slide, its key (data hook), the current one and the one before. */
  palabras?: readonly string[]; claves?: readonly string[]; indice?: number; anterior?: number | null;
}) {
  const controlado = !!palabras?.length;
  const t = useTranslations("landing.hero");
  const locale = useLocale();
  const { directorySections } = useSiteFeatures();
  const negocios = heroBusinessExamples(directorySections, locale);
  const claveNegocios = negocios.join("|");
  const servicios = t.raw("ejemplosBusqueda") as string[];
  const fija = negocios.length ? alternateExamples(negocios, servicios) : servicios;
  const primero = fija[0];
  const [vuelta, setVuelta] = useState(0);
  const [lista, setLista] = useState<string[] | null>(null);
  useEffect(() => {
    const vivos = new Set(getAllCategories().map((c) => c.id));
    const nombres = oficiosDeArranque().filter((id) => vivos.has(id)).slice(0, 8)
      .map((id) => getCategoryLabel(id, locale)).filter(Boolean)
      .map((nombre) => nombre.charAt(0).toLocaleLowerCase(locale) + nombre.slice(1))
      .filter((nombre) => nombre.length <= 20);
    // Keep the server-rendered example first and exclude it from the live
    // alternatives: hydration must not rename it or repeat it on the next turn.
    const negociosVivos = claveNegocios ? claveNegocios.split("|") : [];
    const alternados = negociosVivos.length ? alternateExamples(negociosVivos, nombres) : nombres;
    if (nombres.length >= 3) queueMicrotask(() => setLista([primero, ...alternados.filter((nombre) => nombre !== primero)]));
  }, [locale, primero, claveNegocios]);
  useEffect(() => {
    if (controlado || quieto || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Con la app en segundo plano o el menú abierto encima no se gira: el
    // teléfono pausa las animaciones ahí y el cambio quedaría a medias.
    const id = window.setInterval(() => { if (document.visibilityState === "visible" && !document.querySelector(".ccr-menu-completo.ccr-menu-abierto")) setVuelta((n) => n + 1); }, 3000);
    return () => window.clearInterval(id);
  }, [quieto, controlado]);
  const ejemplos = lista ?? fija;
  const palabra = (i: number) => ejemplos[i % ejemplos.length];
  // Controlled: the column holds the slide before and the current one, keyed by the change, so a jump back or a swipe
  // rolls the same way; the first paint (no previous slide) has no roll, like production's server word.
  const gira = controlado ? anterior !== null : vuelta > 0;
  const giro = controlado ? `${anterior ?? "-"}-${indice}` : vuelta;
  const antes = controlado ? (anterior !== null ? palabras![anterior] : undefined) : vuelta > 0 ? palabra(vuelta - 1) : undefined;
  const ahora = controlado ? palabras![indice] : palabra(vuelta);
  return (
    <span aria-hidden className={cn("flex min-w-0 items-center overflow-hidden", className)}>
      <span className="shrink-0">{t("buscaPrefijo")}&nbsp;</span>
      {/* RODILLO DE VERDAD, A PRUEBA DE PAUSAS (4-oct-2026): una columna con la
          palabra anterior y la nueva, en una ventana de UNA línea de alto, y
          se mueve la COLUMNA entera hacia arriba. Si Safari frena la animación
          (menú abierto, otra pestaña), la ventana sigue mostrando una sola
          palabra: nunca quedan dos a la vista. */}
      <span className="relative block h-[1.5em] min-w-0 overflow-hidden font-semibold leading-[1.5em] text-[#162543]">
        <span key={giro} className={cn("flex flex-col", gira && "ccr-rodillo-gira")}>
          {gira && <span className="h-[1.5em] whitespace-nowrap">{antes}</span>}
          <span className="h-[1.5em] whitespace-nowrap" data-hero-slide-word={controlado ? claves?.[indice] : undefined}>{ahora}</span>
        </span>
      </span>
    </span>
  );
}
