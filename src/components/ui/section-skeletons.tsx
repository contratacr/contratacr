import { Navbar } from "@/components/layout/navbar";
import { cn } from "@/lib/utils";
import { MarcaDeEsqueleto } from "./skeleton-continuity";

// El esqueleto del panel: lo usa la propia pantalla mientras resuelve sesión y
// datos, no una frontera de ruta. Las rutas ya no tienen pantalla de carga —
// al navegar se mantiene la pantalla actual hasta que la nueva está lista.

function Hueso({ className }: { className: string }) {
  return <span aria-hidden className={cn("ccr-delayed-loading ccr-skeleton-shimmer block", className)} />;
}

// Barra superior a la altura del encabezado real, para que no salte al llegar.
function BarraSuperior() {
  return (
    // En computadora la barra real vive en un contenedor centrado (logo a la
    // izquierda del contenedor, no del borde); el esqueleto tenía siempre la
    // forma del teléfono y el logo saltaba de x=16 al centro al llegar.
    <div className="bg-white">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 lg:px-8">
        <Hueso className="h-9 w-9 rounded-xl lg:hidden" />
        <Hueso className="h-5 w-36 rounded-full lg:h-7 lg:w-40" />
        <span className="flex-1" />
        <Hueso className="hidden h-11 w-96 rounded-full lg:block" />
        <span className="hidden flex-1 lg:block" />
        <Hueso className="h-9 w-9 rounded-full" />
        <Hueso className="hidden h-9 w-9 rounded-full lg:block" />
      </div>
    </div>
  );
}

// Panel: la tarjeta de perfil y la lista de tarjetas de sección.
/**
 * `seccion`: se entra DIRECTO a una sección del panel (Cotizaciones, Mis
 * proyectos…), no a su inicio. Esperar con la tarjeta de perfil del inicio y
 * que llegue una lista se leía como «contenedor blanco que parpadea y cambia»:
 * la espera tiene la forma de lo que viene, una lista.
 */
export function PanelSkeleton({ seccion = false }: { seccion?: boolean } = {}) {
  if (seccion) {
    // En computadora una sección abierta se ve igual que el panel (cabecera,
    // menú de la izquierda y tarjeta): la lista suelta de abajo es la forma del
    // TELÉFONO, y en la computadora el acomodo saltaba al llegar los datos.
    return (
      <>
      <div className="hidden lg:block"><PanelSkeleton /></div>
      <div className="min-h-screen bg-white lg:hidden" aria-busy="true" role="status">
        <MarcaDeEsqueleto />
        <BarraSuperior />
        <div className="mx-auto w-full max-w-xl space-y-3 px-4 pt-6 lg:max-w-4xl lg:px-8 lg:pt-8">
          {[0, 1, 2, 3].map((fila) => (
            <div key={fila} className="flex items-start gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4">
              <Hueso className="h-11 w-11 shrink-0 rounded-xl" />
              <div className="min-w-0 flex-1 space-y-2.5">
                <Hueso className="h-4 w-2/3 rounded-full" />
                <Hueso className="h-3 w-1/2 rounded-full" />
              </div>
            </div>
          ))}
        </div>
      </div>
      </>
    );
  }
  return (
    <div className="min-h-screen bg-white" aria-busy="true" role="status">
      <MarcaDeEsqueleto />
      <BarraSuperior />
      {/* Hasta 1023px: la forma del teléfono (una columna). De 1024px en
          adelante: la forma REAL del panel de escritorio —tarjeta de cabecera
          a lo ancho, columna de navegación de 260px y la tarjeta de contenido—.
          Antes el esqueleto era siempre el del teléfono, y en la computadora
          aparecía una columna angosta que luego saltaba al acomodo ancho. */}
      {/* Mismo relleno superior que la página real (pt-6 / lg:pt-8): con pt-4
          todo el contenido bajaba 8px al llegar y el pie saltaba con él. */}
      <div className="mx-auto w-full max-w-xl space-y-4 px-4 pt-6 lg:max-w-7xl lg:px-8 lg:pt-8">
        <div className="rounded-[22px] border border-[#e5e7eb] bg-white p-5 shadow-[0_12px_34px_-28px_rgba(15,23,42,0.55)] lg:max-w-[71.5rem]">
          <div className="flex items-center gap-4">
            <Hueso className="h-16 w-16 shrink-0 rounded-full" />
            <div className="min-w-0 flex-1 space-y-2.5">
              <Hueso className="h-5 w-40 rounded-full" />
              <Hueso className="h-3.5 w-32 rounded-full" />
            </div>
            <Hueso className="hidden h-11 w-40 rounded-full lg:block" />
          </div>
          <div className="mt-4 grid grid-cols-2 gap-3 lg:hidden">
            <Hueso className="h-11 rounded-full" />
            <Hueso className="h-11 rounded-full" />
          </div>
        </div>
        <div className="lg:flex lg:items-start lg:gap-5">
          <div className="space-y-2.5 lg:w-[260px] lg:shrink-0 lg:rounded-[22px] lg:border lg:border-[#e5e7eb] lg:bg-white lg:p-3 lg:space-y-1">
            {[0, 1, 2, 3, 4, 5].map((fila) => (
              <div key={fila} className="flex min-h-[60px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 lg:min-h-[44px] lg:border-0 lg:px-3 lg:shadow-none">
                <Hueso className="h-8 w-8 shrink-0 rounded-full lg:h-5 lg:w-5" />
                <Hueso className={cn("h-4 rounded-full", ["w-40", "w-32", "w-44", "w-36", "w-40", "w-32"][fila])} />
              </div>
            ))}
          </div>
          <div className="hidden min-w-0 flex-1 lg:block lg:max-w-[54rem]">
            <div className="overflow-hidden rounded-[22px] border border-[#e5e7eb] bg-white">
              <div className="border-b border-[#eef2f6] px-6 py-4"><Hueso className="h-5 w-36 rounded-full" /></div>
              <div className="space-y-3 p-6">
                {[0, 1, 2].map((fila) => (
                  <div key={fila} className="flex items-start gap-3 rounded-2xl border border-[#e5e7eb] p-5">
                    <Hueso className="h-11 w-11 shrink-0 rounded-xl" />
                    <div className="min-w-0 flex-1 space-y-2.5">
                      <Hueso className="h-4 w-2/3 rounded-full" />
                      <Hueso className="h-3 w-1/2 rounded-full" />
                      <Hueso className="h-3 w-5/6 rounded-full" />
                    </div>
                    <Hueso className="h-9 w-9 shrink-0 rounded-full" />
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

// Detalle de una publicación (oferta, empleo): imagen grande, título, precio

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
