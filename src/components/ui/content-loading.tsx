"use client";

import type { ElementType, ReactNode } from "react";
import { cn } from "@/lib/utils";
import { useTranslations } from "next-intl";
import { useEsqueletoInmediato } from "./skeleton-continuity";
import { IconBadge } from "@/lib/visuals/icon-badge";

export function Skeleton({ className, immediate = false }: { className: string; immediate?: boolean }) {
  return <span aria-hidden className={`${immediate ? "" : "ccr-delayed-loading "}ccr-skeleton-shimmer block ${className}`} />;
}



// El esqueleto de una sección de lista tiene la forma de la sección: sus
// pestañas, su buscador y sus tarjetas, en teléfono y en escritorio.
//
// Antes solo dibujaba las tarjetas cuando la sección "ya tenía registros"
// (`hasData`), y caía al bloque genérico en caso contrario. Pero mientras se
// carga el dato todavía no existe, así que `hasData` era falso SIEMPRE y todas
// las secciones enseñaban el mismo bloque angosto pensado para el teléfono;
// en la computadora aparecía una columna estrecha que luego saltaba a la lista
// ancha. La sección sabe qué forma tiene aunque aún no sepa cuántas filas: eso
// es lo que se dibuja.
export function PanelListSkeleton({
  rows = 3,
  withTabs = false,
  withSearch = false,
  withHeader = false,
  withPublishedRequests = false,
  compacto = false,
  inmediato,
  className,
}: {
  rows?: number;
  withTabs?: boolean;
  withSearch?: boolean;
  /** Título y botón de publicar encima de la lista (Empleos, Promociones). */
  withHeader?: boolean;
  /** Mis solicitudes: sus dos botones y el recuadro de proyectos con profesionales, que van antes de las pestañas. */
  withPublishedRequests?: boolean;
  /** Filas de dos líneas (cotizaciones): la de tres líneas medía 114 px donde llegan 76. */
  compacto?: boolean;
  /**
   * Sin la espera de 180 ms. Sin indicarlo se decide solo: se ve en el acto cuando releva a otro esqueleto
   * (skeleton-continuity.tsx), así una página muestra un esqueleto continuo y no esqueleto, blanco y esqueleto.
   */
  inmediato?: boolean;
  className?: string;
}) {
  const t = useTranslations("loading");
  const sinEspera = useEsqueletoInmediato(inmediato);

  return (
    <div data-panel-loading="" className={cn(!sinEspera && "ccr-delayed-loading", "space-y-4", className)} aria-busy="true" role="status">
      <span className="sr-only">{t("generic")}</span>
      {withHeader && (
        // La cabecera real de Empleos/Promociones: título de 32 px y el botón
        // de publicar de 44 px; sin ella la lista llegaba 120 px más abajo.
        <div className="mb-5 flex flex-col gap-4">
          <Skeleton immediate={sinEspera} className="h-8 w-40 rounded-full" />
          <Skeleton immediate={sinEspera} className="h-11 w-full rounded-full" />
        </div>
      )}
      {withPublishedRequests && (
        <>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Skeleton immediate={sinEspera} className="hidden h-4 w-56 rounded-full lg:block" />
            <span aria-hidden className="hidden sm:block lg:hidden" />
            <div className="flex flex-wrap items-center gap-2">
              <Skeleton immediate={sinEspera} className="h-11 w-48 rounded-full" />
              <Skeleton immediate={sinEspera} className="h-11 w-full rounded-full sm:w-44" />
            </div>
          </div>
          <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Skeleton immediate={sinEspera} className="h-5 w-48 rounded-full" />
              <Skeleton immediate={sinEspera} className="h-11 w-56 rounded-full" />
            </div>
            <div className="space-y-2">
              <Skeleton immediate={sinEspera} className="h-3 w-full rounded-full" />
              <Skeleton immediate={sinEspera} className="h-3 w-full rounded-full lg:w-1/2" />
              <Skeleton immediate={sinEspera} className="h-3 w-2/3 rounded-full lg:hidden" />
            </div>
            <Skeleton immediate={sinEspera} className="h-[68px] w-full rounded-xl" />
          </div>
        </>
      )}
      {withSearch && (
        <div className="rounded-2xl border border-[#e5e7eb] bg-white p-3 shadow-sm">
          <Skeleton immediate={sinEspera} className="h-11 w-full rounded-xl" />
        </div>
      )}
      {withTabs && (
        // Misma geometría que `StatusFilterTabs`: pastilla segmentada de 36px, a lo ancho.
        <div className="flex w-full gap-1 rounded-xl bg-[#e6edf4] p-1">
          <Skeleton immediate={sinEspera} className="h-9 flex-1 rounded-lg" />
          <Skeleton immediate={sinEspera} className="h-9 flex-1 rounded-lg" />
          <Skeleton immediate={sinEspera} className="h-9 flex-1 rounded-lg" />
        </div>
      )}
      <div className="space-y-3">
        {Array.from({ length: rows }).map((_, index) => (
          // La misma tarjeta que las listas ya cargadas: círculo a la izquierda
          // (las de dos líneas, como Cotizaciones, no llevan), el texto y la
          // flecha de abrir. En escritorio las líneas son más cortas.
          <div key={index} className={cn("rounded-2xl border border-[#e5e7eb] bg-white p-4 sm:p-5", compacto && "min-h-[76px]")}>
            <div className="flex items-start gap-3 lg:gap-4">
              {!compacto && <Skeleton immediate={sinEspera} className="h-11 w-11 shrink-0 rounded-full" />}
              <div className="min-w-0 flex-1 space-y-2.5">
                <Skeleton immediate={sinEspera} className="h-4 w-2/3 rounded-full lg:w-1/4" />
                <Skeleton immediate={sinEspera} className="h-3 w-1/2 rounded-full lg:w-1/3" />
                {!compacto && <Skeleton immediate={sinEspera} className="h-3 w-5/6 rounded-full lg:w-1/4" />}
              </div>
              <Skeleton immediate={sinEspera} className="h-5 w-3 shrink-0 self-center rounded-full" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Vacío de UNA pestaña de filtro (Activas, Finalizadas…), no de la sección entera.
 * Es más bajo que `PanelEmptyState` y va en una caja punteada: se lee como
 * "esta vista está vacía", no como "no tienes nada". Con una línea gris suelta
 * la pantalla parecía rota.
 */
export function PanelFilterEmpty({
  icon: Icon,
  title,
  description,
  action,
  className,
  plano = false,
}: {
  icon: ElementType;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** La pantalla que lo contiene ya es blanca: sin tarjeta, para no anidar dos. */
  plano?: boolean;
}) {
  return (
    <div className={cn(
      "ccr-empty-state flex flex-col items-center justify-center px-5 py-10 text-center",
      // Vacío con la misma superficie que la lista llena: sobre el gris del
      // panel, el texto suelto se leía como "esto no cargó".
      // Phones never box an empty state (container rule, 2026-12-31).
      !plano && "sm:rounded-2xl sm:border sm:border-[#e5e7eb] sm:bg-white sm:shadow-sm",
      className,
    )}>
      {/* Versión compacta del mismo vacío: mismo círculo, misma tipografía. La
          caja punteada sobraba —el vacío ya se entiende— y hacía que esta
          pantalla no se pareciera a las demás. */}
      <IconBadge icon={Icon} size="xl" glyphClassName="h-6 w-6" />
      <p className="mt-3.5 text-base font-extrabold text-[#162543]">{title}</p>
      {description && <p className="mt-1.5 max-w-xs text-[13px] leading-6 text-[#68778d]">{description}</p>}
      {action && (
        <div className="mt-4 flex w-full max-w-[15rem] justify-center [&>a]:h-11 [&>a]:w-full [&>button]:h-11 [&>button]:w-full">
          {action}
        </div>
      )}
    </div>
  );
}

export function PanelEmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
  plano = false,
  tamano = "normal",
}: {
  icon: ElementType;
  title: ReactNode;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  /** La pantalla que lo contiene ya es blanca: sin tarjeta, para no anidar dos. */
  plano?: boolean;
  /** "compacto" cuando el alto es caro y la acción tiene que verse sin
   *  desplazar: el panel de /buscar sobre el mapa, el menú de la campana, un
   *  hilo de chat vacío. Mismo dibujo, todo más chico. */
  tamano?: "normal" | "compacto";
}) {
  const compacto = tamano === "compacto";
  return (
    <div className={cn(
      "ccr-empty-state flex flex-col items-center justify-center text-center",
      compacto ? "min-h-[13rem] px-5 py-7" : "min-h-[20rem] px-7 py-12 sm:min-h-[22rem]",
      // Phones never box an empty state (container rule, 2026-12-31).
      !plano && "sm:rounded-2xl sm:border sm:border-[#e5e7eb] sm:bg-white sm:shadow-sm",
      className,
    )}>
      {/* El mismo lenguaje que las tarjetas de crear cuenta: el icono a línea
          dentro del círculo del app, título marino y una línea de apoyo. */}
      <IconBadge icon={Icon} size="xl" className={compacto ? "h-12 w-12" : "h-16 w-16"} glyphClassName={compacto ? "h-5 w-5" : "h-7 w-7"} />
      <h2 className={cn("font-extrabold text-[#162543]", compacto ? "mt-3 text-base" : "mt-4 text-lg")}>{title}</h2>
      {description && <p className={cn("max-w-sm text-[#68778d]", compacto ? "mt-1 text-[13px] leading-5" : "mt-1.5 text-sm leading-6")}>{description}</p>}
      {/* En un estado vacío la acción ES la pantalla: ancha, centrada y con
          altura cómoda. Con lista, en cambio, el botón de crear va compacto
          arriba para no competir con el contenido. */}
      {action && (
        <div className={cn(
          "flex w-full max-w-xs justify-center",
          compacto ? "mt-4 [&>a]:h-10 [&>a]:w-full [&>button]:h-10 [&>button]:w-full" : "mt-5 [&>a]:h-11 [&>a]:w-full [&>button]:h-11 [&>button]:w-full",
        )}>
          {action}
        </div>
      )}
    </div>
  );
}
