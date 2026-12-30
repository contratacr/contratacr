"use client";

import { createContext, useContext, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { cabeceraDelPanelEnEspera } from "@/lib/panel-tab-labels";
import { Navbar } from "@/components/layout/navbar";
import { SupportThreadSkeleton } from "@/components/support/support-thread-skeleton";
import { EnPanelDeNegocio } from "@/components/pro/en-panel-de-negocio";
import { PRO_UI_ENABLED } from "@/lib/pro/enabled-client";
import { cn } from "@/lib/utils";
import { PanelListSkeleton } from "./content-loading";
import { useEsqueletoInmediato } from "./skeleton-continuity";

// El esqueleto del panel: lo usa la propia pantalla mientras resuelve sesión y
// datos. Cada forma es la de la pantalla de HOY (revisado el 10-dic-2026).

function Hueso({ className }: { className: string }) {
  return <span aria-hidden className={cn("ccr-skeleton-shimmer block", className)} />;
}

/** La espera de 180 ms va en el contenedor; si releva a otro esqueleto se ve en el acto (sin parpadeo). */
function useEspera(inmediato?: boolean) {
  return useEsqueletoInmediato(inmediato) ? "" : "ccr-delayed-loading";
}

// Barra superior a la altura del encabezado real, para que no salte al llegar.
// Teléfono: el inicio del panel lleva marca y título a la izquierda, campana y ☰
// a la derecha; una sección lleva flecha, título centrado y «···».
function BarraSuperior({ seccion = false }: { seccion?: boolean }) {
  return (
    <div className="border-b border-[#e5e7eb] bg-white">
      {seccion ? (
        <div className="flex h-[63px] items-center justify-between px-6 lg:hidden">
          <Hueso className="h-5 w-6 rounded-md" />
          <Hueso className="h-5 w-36 rounded-full" />
          <Hueso className="h-2 w-6 rounded-full" />
        </div>
      ) : (
        <div className="flex h-16 items-center gap-2 px-5 lg:hidden">
          <Hueso className="h-6 w-6 rounded-full" />
          <Hueso className="h-5 w-20 rounded-full" />
          <span className="flex-1" />
          <Hueso className="mr-6 h-5 w-5 rounded-full" />
          <Hueso className="h-4 w-5 rounded" />
        </div>
      )}
      {/* En computadora la barra real vive en un contenedor centrado. */}
      <div className="mx-auto hidden h-16 max-w-7xl items-center gap-3 px-8 lg:flex">
        <Hueso className="h-7 w-40 rounded-full" />
        <span className="flex-1" />
        <Hueso className="h-11 w-96 rounded-full" />
        <span className="flex-1" />
        <Hueso className="h-9 w-9 rounded-full" />
        <Hueso className="h-9 w-9 rounded-full" />
      </div>
    </div>
  );
}

// Panel: la tarjeta de perfil y las filas de sección, cada una con su círculo.
/**
 * `seccion`: se entra DIRECTO a una sección del panel (Cotizaciones, Mis
 * solicitudes…), no a su inicio. En el teléfono dibuja, en el mismo sitio, el
 * esqueleto que la propia sección muestra mientras llegan sus datos: antes tenía
 * otra forma y al abrir la dirección se veían dos esqueletos seguidos (2026-12-23).
 */
const LISTA_DE_SECCION: Record<string, Parameters<typeof PanelListSkeleton>[0]> = {
  sent_projects: { rows: 3, withTabs: true, withPublishedRequests: PRO_UI_ENABLED },
  received_requests: { rows: 3, withTabs: true },
  soporte: { rows: 3, withTabs: true },
  jobs: { rows: 2, withHeader: true, withTabs: true },
  offers: { rows: 2 },
};
/**
 * The panel's header while it loads is the REAL one (owner 2026-12-23: the header paints at once and never moves): the
 * same bar the loaded panel draws, titled from the address, which needs no data. Only the body below it is a skeleton,
 * shown at once (no 180 ms wait: that wait was a blank screen between the tap and the skeleton).
 */
function useCabeceraDelPanel(tab: string | null | undefined) {
  const t = useTranslations("proPanel");
  const en = useLocale() === "en";
  const params = useSearchParams();
  return cabeceraDelPanelEnEspera(params ?? { get: () => null }, en, (key) => (t.has(key) ? t(key) : null), tab);
}

export function PanelSkeleton({ seccion = false, tab }: { seccion?: boolean; tab?: string | null } = {}) {
  const cabecera = useCabeceraDelPanel(seccion ? tab : "home");
  return (
    <div className="min-h-screen bg-white">
      <Navbar mobileSearch={false} seccionInicial={cabecera} />
      <PanelSkeletonBody seccion={seccion && !cabecera.raiz} tab={tab} />
    </div>
  );
}

/**
 * The real body of the section, when it needs no data and the server already knows who may see it (the home of «Mi negocio»,
 * negocio-panel.tsx). It takes the place of the list skeleton, exactly where the section has it once loaded.
 */
export const PanelBodyReady = createContext<ReactNode>(null);

/** The identity card of Mi panel on a phone: photo and name, then (who offers services) the two buttons and the pending steps. */
export function PanelIdentitySkeleton({ ofrece = true }: { ofrece?: boolean }) {
  return (
    <>
      <div className="flex min-h-[72px] items-center gap-3">
        <Hueso className="h-[72px] w-[72px] shrink-0 rounded-full" />
        <div className="min-w-0 flex-1 space-y-2.5">
          <Hueso className="h-5 w-44 max-w-full rounded-full" />
          <Hueso className="h-4 w-28 rounded-full" />
        </div>
      </div>
      {ofrece && <>
        <div className="mt-4 grid grid-cols-2 gap-2">
          <Hueso className="h-11 rounded-full" />
          <Hueso className="h-11 rounded-full" />
        </div>
        <div className="mt-6 border-t border-[#eef2f6] pt-3">
          <Hueso className="h-1.5 rounded-full" />
          <span className="mt-1.5 block h-4" />
        </div>
      </>}
    </>
  );
}

/** The body alone, for a screen that already draws the header (mi-panel.tsx keeps its own bar mounted while it loads). */
export function PanelSkeletonBody({ seccion = false, tab, ofrece = true }: { seccion?: boolean; tab?: string | null; ofrece?: boolean } = {}) {
  // Counted as a mounted skeleton, so the section's own skeleton that takes over shows without a wait too.
  useEsqueletoInmediato(true);
  if (seccion) {
    // En computadora una sección abierta se ve igual que el panel (cabecera,
    // menú de la izquierda y tarjeta): la lista suelta de abajo es la forma del
    // TELÉFONO.
    return (
      <>
      <div className="hidden lg:block"><PanelSkeletonBody /></div>
      <div className="bg-white lg:hidden" aria-busy="true" role="status">
        <div className="px-4 pt-4 sm:px-5">
          <PanelListSkeleton {...(LISTA_DE_SECCION[tab ?? ""] ?? { rows: 3, compacto: true })} inmediato />
        </div>
      </div>
      </>
    );
  }
  return (
    <div className="bg-white" aria-busy="true" role="status">
      {/* Hasta 1023px: la forma del teléfono (una columna). De 1024px en
          adelante: tarjeta de cabecera a lo ancho, columna de navegación de
          260px y la tarjeta de contenido. */}
      {/* The same top, card and rows as the panel of a phone, so nothing moves when it takes this place. */}
      <div className="mx-auto w-full max-w-xl space-y-6 px-4 pt-6 lg:max-w-[75.5rem] lg:space-y-4 lg:px-8 lg:pt-8">
        <div data-panel-skeleton-card className="rounded-2xl border border-[#e5e7eb] bg-white px-4 py-5 shadow-sm lg:px-6">
          <div className="lg:hidden"><PanelIdentitySkeleton ofrece={ofrece} /></div>
          <div className="hidden items-center gap-5 lg:flex">
            <Hueso className="h-[72px] w-[72px] shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Hueso className="h-5 w-44 max-w-full rounded-full" />
              <Hueso className="h-5 w-32 rounded-full" />
            </div>
            <Hueso className="h-11 w-40 rounded-full" />
          </div>
        </div>
        <div className="lg:flex lg:items-start lg:gap-5">
          <div className="space-y-3 lg:w-[260px] lg:shrink-0 lg:space-y-1 lg:rounded-[22px] lg:border lg:border-[#e5e7eb] lg:bg-white lg:p-3">
            {[0, 1, 2, 3, 4, 5].map((fila) => (
              <div key={fila} className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 lg:min-h-[44px] lg:border-0 lg:px-3">
                <Hueso className="h-10 w-10 shrink-0 rounded-full lg:h-7 lg:w-7" />
                <Hueso className={cn("h-4 rounded-full", ["w-36", "w-16", "w-32", "w-20", "w-28", "w-28"][fila])} />
              </div>
            ))}
          </div>
          <div className="hidden min-w-0 flex-1 lg:block lg:max-w-[54rem]">
            <div className="overflow-hidden rounded-[22px] border border-[#e5e7eb] bg-white">
              <div className="border-b border-[#eef2f6] px-6 py-4"><Hueso className="h-5 w-36 rounded-full" /></div>
              <div className="space-y-3 p-6">
                {[0, 1, 2].map((fila) => (
                  <div key={fila} className="flex items-start gap-3 rounded-2xl border border-[#e5e7eb] p-5">
                    <Hueso className="h-11 w-11 shrink-0 rounded-full" />
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <Hueso className="h-4 w-2/3 rounded-full" />
                      <Hueso className="h-3 w-1/2 rounded-full" />
                      <Hueso className="h-3 w-5/6 rounded-full" />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CampoEnEspera() {
  return (
    <div className="space-y-2">
      <Hueso className="h-3.5 w-36 rounded-full" />
      <Hueso className="h-11 w-full rounded-xl" />
    </div>
  );
}

/** Los dos campos de la identidad mientras se sabe si la cuenta ya la tiene. */
export function IdentidadEnEspera() {
  return <div aria-busy="true" role="status" className={cn("space-y-4", useEspera())}><CampoEnEspera /><CampoEnEspera /></div>;
}

/** Registro (cuenta, cliente, «Ofrecer mis servicios») mientras se resuelve la sesión: cabecera, tarjeta y campos en
 *  su sitio, en vez de una rueda en la pantalla vacía seguida de otra dentro de la tarjeta (2026-12-23). */
export function RegistroSkeleton({ pasos = false }: { pasos?: boolean }) {
  return (
    <div className={cn("min-h-dvh bg-white", useEspera())} aria-busy="true" role="status">
      <BarraSuperior seccion />
      <div className="flex justify-center px-4 pt-4 sm:pt-16">
        <div className="w-full max-w-md space-y-5 rounded-3xl border border-[#e5e7eb] bg-white p-8 shadow-sm sm:max-w-lg">
          {pasos && <div className="flex items-center justify-center gap-10 pb-3">{[0, 1, 2].map((paso) => <Hueso key={paso} className="h-8 w-8 rounded-full" />)}</div>}
          {pasos && <Hueso className="h-[62px] w-full rounded-2xl" />}
          <CampoEnEspera /><CampoEnEspera /><CampoEnEspera />
        </div>
      </div>
    </div>
  );
}

/** El panel según la dirección: inicio o una sección (lo usa la guarda de registro, antes que la propia pantalla). */
export function PanelRouteSkeleton() {
  const params = useSearchParams();
  const tab = params.get("tab");
  if (tab === "soporte" && params.get("ticket")) return <SupportThreadSkeleton fullPage />;
  return <PanelSkeleton seccion={!!tab && tab !== "home"} tab={tab} />;
}

/**
 * ContrataCR Pro (/dashboard/pro). El MISMO dibujo en las tres esperas seguidas (ruta, sesión y permiso de Pro), para
 * que se vea un solo esqueleto: cabecera de Pro, «Crear» con sus ocho círculos en el inicio (una lista en las demás
 * secciones) y la barra de abajo.
 */
export function ProSkeleton({ label, inmediato }: { label?: string; /** It takes over from the route skeleton: show at once. */ inmediato?: boolean } = {}) {
  const espera = useEspera(inmediato);
  const pathname = usePathname() ?? "";
  const tab = useSearchParams()?.get("tab");
  const inicio = /\/dashboard\/pro\/?$/.test(pathname) && (!tab || tab === "pro_tools");
  // Inside the panel of «Mi negocio» the header and the menu are already there: only the shape of the content.
  if (useContext(EnPanelDeNegocio)) return <div data-pro-skeleton data-panel-loading=""><PanelListSkeleton withSearch /></div>;
  return (
    <div data-pro-skeleton data-panel-loading="" className={cn("min-h-screen bg-white", espera)} aria-busy="true" role="status" aria-label={label}>
      <div className="flex min-h-[57px] items-center gap-3 border-b border-[#e5e7eb] px-5">
        <Hueso className="h-5 w-6 rounded-md" />
        <div className="min-w-0 flex-1 space-y-1.5">
          {inicio && <Hueso className="h-3 w-40 rounded-full" />}
          <Hueso className="h-5 w-24 rounded-full" />
        </div>
        <Hueso className="h-5 w-5 rounded-full" />
        <Hueso className="ml-3 h-11 w-11 rounded-xl" />
      </div>
      <div className="mx-auto w-full max-w-3xl">
        {inicio ? (
          <>
            <div className="px-4 pb-6 pt-5">
              <Hueso className="h-5 w-16 rounded-full" />
              <div className="mt-4 grid grid-cols-4 gap-y-4">
                {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
                  <div key={n} className="flex flex-col items-center gap-2">
                    <Hueso className="h-14 w-14 rounded-full" />
                    <Hueso className="h-3 w-14 rounded-full" />
                  </div>
                ))}
              </div>
            </div>
            <div className="h-2 bg-[#f1f4f7]" />
            <div className="space-y-3 px-4 pt-5">
              <Hueso className="h-5 w-40 rounded-full" />
              <Hueso className="mt-5 h-4 w-3/4 rounded-full" />
              <Hueso className="h-3 w-1/2 rounded-full" />
              <Hueso className="mt-4 h-10 w-52 rounded-full" />
            </div>
          </>
        ) : (
          <div className="space-y-3 p-4">
            <Hueso className="h-11 w-full rounded-full" />
            {[0, 1, 2, 3].map((fila) => (
              <div key={fila} className="space-y-2.5 rounded-2xl border border-[#e5e7eb] p-4">
                <Hueso className="h-4 w-2/3 rounded-full" />
                <Hueso className="h-3 w-1/2 rounded-full" />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="fixed inset-x-0 bottom-0 grid grid-cols-5 border-t border-[#e5e7eb] bg-white pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-3 lg:hidden">
        {[0, 1, 2, 3, 4].map((n) => (
          <div key={n} className="flex flex-col items-center gap-1.5">
            <Hueso className="h-5 w-5 rounded-full" />
            <Hueso className="h-2.5 w-10 rounded-full" />
          </div>
        ))}
      </div>
    </div>
  );
}

// Lienzo neutro: el fondo de la app con la franja de la cabecera. Lo usan las
// pantallas que resuelven datos por su cuenta y antes pintaban la marca de
// carga; dentro de la app la marca es solo del arranque en frío.
export function LienzoNeutro() {
  return (
    <div className="min-h-screen bg-white" aria-hidden>
      <div className="h-16 bg-white shadow-[0_1px_0_#e5e7eb]" />
    </div>
  );
}

// Perfil de profesional: foto, nombre, acciones y sus tarjetas. Se usa mientras
// llegan los datos —también en un arranque en frío, cuando el caché de sesión
// ya no existe— en vez de un lienzo vacío.
export function PerfilSkeleton() {
  return (
    <div className="min-h-screen bg-white" aria-busy="true" role="status">
      {/* La barra de verdad, no una franja vacía: al llegar la ficha la
          cabecera ya está en su sitio y no «aparece» encima del esqueleto. */}
      <Navbar />
      {/* EN COMPUTADORA, la forma de la ficha de computadora: cabecera en
          tarjeta, pestañas debajo y la columna de contacto a la derecha. Antes
          salía el esqueleto del teléfono a todo lo ancho y al llegar la ficha
          todo cambiaba de sitio. */}
      <div className="ccr-delayed-loading mx-auto hidden max-w-7xl px-8 pb-8 pt-8 lg:block">
        <Hueso className="mb-6 h-5 w-44 rounded-full" />
        <div className="flex gap-6">
          <div className="min-w-0 flex-1">
            <div className="mb-6 flex items-center gap-5 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-sm">
              <Hueso className="h-[88px] w-[88px] shrink-0 rounded-full" />
              <div className="min-w-0 flex-1 space-y-3">
                {/* El «···» va en el renglón del nombre, como en la ficha. */}
                <div className="flex items-center justify-between gap-4">
                  <Hueso className="h-6 w-64 max-w-full rounded-full" />
                  <Hueso className="h-6 w-8 shrink-0 rounded-full" />
                </div>
                <Hueso className="h-4 w-40 max-w-full rounded-full" />
              </div>
            </div>
            <div className="rounded-2xl border border-[#e5e7eb] bg-white shadow-sm">
              <div className="flex gap-6 border-b border-[#eef2f6] px-6 py-4">
                {[0, 1, 2, 3].map((n) => <Hueso key={n} className="h-4 w-24 rounded-full" />)}
              </div>
              <div className="space-y-3 p-6">
                <Hueso className="h-5 w-48 rounded-full" />
                <Hueso className="h-3.5 w-full rounded-full" />
                <Hueso className="h-3.5 w-5/6 rounded-full" />
                <Hueso className="mt-4 h-48 w-full rounded-2xl" />
              </div>
            </div>
          </div>
          <div className="w-[352px] shrink-0">
            <div className="space-y-3 rounded-2xl border border-[#e5e7eb] bg-white p-6 shadow-sm">
              <Hueso className="h-5 w-40 rounded-full" />
              <Hueso className="h-12 w-full rounded-full" />
              <Hueso className="h-12 w-full rounded-full" />
            </div>
          </div>
        </div>
      </div>
      {/* Los huesos esperan 250 ms antes de verse (ccr-delayed-loading): si la
          ficha llega antes —lo normal al recargar—, no se ve ningún esqueleto. */}
      <div className="ccr-delayed-loading lg:hidden">
      <div className="bg-white px-4 pb-5 pt-5">
        <div className="mx-auto flex w-full max-w-3xl items-center gap-4">
          <Hueso className="h-20 w-20 shrink-0 rounded-full" />
          <div className="min-w-0 flex-1 space-y-2.5">
            <Hueso className="h-5 w-48 max-w-full rounded-full" />
            <Hueso className="h-3.5 w-36 max-w-full rounded-full" />
            <Hueso className="h-3.5 w-28 max-w-full rounded-full" />
          </div>
        </div>
        <div className="mx-auto mt-4 grid w-full max-w-3xl grid-cols-2 gap-2">
          <Hueso className="h-11 rounded-full" />
          <Hueso className="h-11 rounded-full" />
        </div>
      </div>
      <div className="mx-auto w-full max-w-3xl space-y-3 px-4 pt-4">
        {[0, 1, 2].map((fila) => (
          <div key={fila} className="rounded-2xl border border-[#e5e7eb] bg-white p-4">
            <Hueso className="h-4 w-40 max-w-full rounded-full" />
            <div className="mt-3 space-y-2">
              <Hueso className="h-3 w-full rounded-full" />
              <Hueso className="h-3 w-5/6 rounded-full" />
            </div>
          </div>
        ))}
      </div>
      </div>
    </div>
  );
}
