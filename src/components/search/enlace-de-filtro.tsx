"use client";
import type { ComponentProps } from "react";
import { useLocale } from "next-intl";
import { useRouter } from "next/navigation";
import { rutaConIdioma, sinPrefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { withPendingResults } from "@/lib/search/results-pending";

/**
 * A link that changes the filters of the results already on screen (owner 2026-12-23: «no debería haber un hard refresh, nada
 * más cambia el data»). Every «Limpiar» and every «quitar este filtro» uses it: the address is replaced in place, the cards
 * stay dimmed until the new ones arrive and the sheet keeps its height. `data-en-su-lugar` tells the loading frame
 * (search-pending-screen.tsx) and the tap bar that this is not a trip to another screen.
 */
export function EnlaceDeFiltro({ href, onClick, children, ...resto }: Omit<ComponentProps<"a">, "href"> & { href: string }) {
  const router = useRouter();
  // Some callers already carry «/en» and others do not.
  const destino = rutaConIdioma(useLocale(), sinPrefijoDeIdioma(href));
  return (
    <a {...resto} href={destino} data-en-su-lugar="" onClick={(e) => {
      onClick?.(e);
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      e.preventDefault();
      router.replace(withPendingResults(destino), { scroll: false });
    }}>{children}</a>
  );
}
