"use client";

import { Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { EnlaceDeFiltro } from "@/components/search/enlace-de-filtro";
import { PanelEmptyState } from "@/components/ui/content-loading";

/**
 * El vacío de /buscar, con el MISMO dibujo que el resto del app.
 *
 * Existe como componente de cliente porque `/profesionales` es una página de servidor
 * y un icono no se puede pasar por las props a través de esa frontera; antes
 * por eso el vacío estaba copiado a mano y se había quedado con un mosaico de
 * 80px que empujaba el botón fuera de la pantalla.
 */
// UNA SOLA SALIDA. Si lo que dejó la lista vacía fueron los filtros, el botón los
// quita (`replace`: la flecha atrás no los vuelve a poner); si no, publica lo que
// se necesita.
export function SearchEmptyState({ title, description, cta, href, replace = false, compact = false }: { title: string; description: string; cta?: string; href?: string; /** The way out changes this same screen (its filters): no history step. */ replace?: boolean; /** Something follows it (the «Negocios» block, 2026-12-21): its own height, not the column's. */ compact?: boolean }) {
  return (
    // EN COMPUTADORA LLENA LA COLUMNA. El mapa de al lado mide
    // `calc(100vh-104px)`; la tarjeta del vacío medía 20rem y debajo quedaba
    // media pantalla gris, como si la página se hubiera cortado. Con la misma
    // altura del mapa, el vacío se lee como una sección entera y el contenido
    // queda centrado en ella.
    <div data-search-empty-state className={`-mx-4 flex w-[calc(100%+2rem)] flex-col bg-white lg:mx-0 ${compact ? "" : "lg:min-h-[calc(100vh-104px)]"} lg:w-full lg:rounded-2xl lg:border lg:border-[#e5e7eb] lg:shadow-sm`}>
      <PanelEmptyState
        plano
        icon={Search}
        title={title}
        description={description}
        className="flex-1 lg:min-h-[20rem] lg:px-8 lg:py-12"
        action={!cta || !href ? undefined : (
          // LA MISMA PASTILLA DE 44 px QUE TODO EL APP. Sin alto, el botón
          // salía aplastado —solo el texto con su relleno lateral— y era el
          // único así. Dice «Publicar proyecto», como en todo el sitio
          // (cabecera, pie, paneles, cómo funciona): desde el 8-oct-2026 el
          // llamado usa la palabra de la sección para que se vuelva conocida.
          <div className="flex justify-center">
            {/* Quitar filtros cambia esta misma pantalla: nunca pasa por la de carga. */}
            {replace ? <EnlaceDeFiltro
              href={href}
              className="inline-flex h-11 items-center justify-center rounded-full bg-[#009FD9] px-6 text-sm font-bold text-white whitespace-nowrap transition-colors hover:bg-[#0089bb]"
            >
              {cta}
            </EnlaceDeFiltro> : <Link
              href={href}
              className="inline-flex h-11 items-center justify-center rounded-full bg-[#009FD9] px-6 text-sm font-bold text-white whitespace-nowrap transition-colors hover:bg-[#0089bb]"
            >
              {cta}
            </Link>}
          </div>
        )}
      />
    </div>
  );
}
