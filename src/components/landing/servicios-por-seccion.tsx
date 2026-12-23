"use client";

import { moverCarril, posicionDeCarril } from "@/lib/mover-carril";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { HeroTile } from "@/components/directory/biz-ui";
import { sectionPhoto, treeGroupIcon } from "@/lib/visuals/section-visuals";
import { Link } from "@/i18n/navigation";
import { ServiceImage } from "@/components/professionals/service-image";
import { getCategoryGroupVisual } from "@/lib/data/category-group-visuals";
import { cn } from "@/lib/utils";

export type SeccionDeServicios = {
  id: string;
  label: string;
  servicios: { id: string; label: string; href: string; place?: string; blur?: string }[];
  /** Directory on: the group of the group tree (lib/directory/group-tree.ts) whose icon the tab shows; tiles that are
   * places carry `place`. */
  iconoArbol?: string;
  /** Tiles shown (default 4): the first-level businesses and places tab shows two rows. */
  maxTiles?: number;
};

// SERVICIOS POR SECCIÓN, como Thumbtack: una fila de pestañas con el ícono de
// cada sección (Hogar, Tecnología, Salud…) y debajo los servicios MÁS BUSCADOS
// de esa sección, con foto. Antes era un carrusel que pasaba solo: quien
// buscaba algo de salud tenía que esperar a que apareciera. Aquí va directo.
// Los cuatro más buscados de cada sección: 2×2 en el teléfono, una fila en computadora.
export function ServiciosPorSeccion({ secciones, verTodos, masSecciones = "" }: { secciones: SeccionDeServicios[]; verTodos?: { href: string; label: string }; masSecciones?: string }) {
  const [activa, setActiva] = useState(0);
  // El servicio tocado queda marcado (data-tocado) hasta que la página nueva reemplaza a esta; la foto no se mueve.
  const [tocado, setTocado] = useState<string | null>(null);
  const fila = useRef<HTMLDivElement | null>(null);
  // Keep visited/anticipated tabs mounted, without downloading every hidden grid.
  const [preparadas, setPreparadas] = useState<ReadonlySet<number>>(() => new Set([0]));
  const preparar = (indice: number) => setPreparadas(actuales => actuales.has(indice) ? actuales : new Set([...actuales, indice]));
  const seccion = secciones[activa] ?? secciones[0];

  // The chosen tab lives in its history entry: back from a photo shows the same tab and the same photos.
  useLayoutEffect(() => {
    const guardada = (window.history.state as { ccrPestanaPortada?: unknown } | null)?.ccrPestanaPortada;
    const indice = typeof guardada === "string" ? secciones.findIndex((s) => s.id === guardada) : -1;
    if (indice < 1) return;
    // Read once from the history entry (not available on the server), before the first paint.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setPreparadas(new Set([0, indice]));
    setActiva(indice);
    // Only the row moves sideways; the page keeps the height RouteScrollReset gives it.
    const f = fila.current;
    const boton = f?.querySelectorAll<HTMLElement>('[role="tab"]')[indice];
    if (f && boton) f.scrollLeft += boton.getBoundingClientRect().left - f.getBoundingClientRect().left - (f.clientWidth - boton.offsetWidth) / 2;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when the screen opens
  }, []);

  // Flechas «‹ ›» a los lados cuando las pestañas no caben (como Yelp): viven fuera de la fila, así no tapan ninguna.
  const [hayMas, setHayMas] = useState(false);
  const [hayAntes, setHayAntes] = useState(false);
  useEffect(() => {
    const f = fila.current;
    if (!f) return;
    const medir = () => { setHayMas(f.scrollLeft + f.clientWidth < f.scrollWidth - 4); setHayAntes(f.scrollLeft > 4); };
    medir();
    f.addEventListener("scroll", medir, { passive: true });
    window.addEventListener("resize", medir);
    return () => { f.removeEventListener("scroll", medir); window.removeEventListener("resize", medir); };
  }, [secciones.length]);

  if (!seccion) return null;

  const elegir = (indice: number, boton: HTMLButtonElement) => {
    preparar(indice);
    setActiva(indice);
    window.history.replaceState({ ...window.history.state, ccrPestanaPortada: secciones[indice].id }, "");
    // La pestaña elegida queda a la vista aunque la fila se desplace.
    boton.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  };

  return (
    <div>
      <div data-b3 style={{ ["--b3" as string]: 1 }} className="relative lg:flex lg:items-center lg:gap-2">
      {(hayAntes || hayMas) && (
        <FlechaFila lado="izq" visible={hayAntes} label={masSecciones} onClick={() => { const f = fila.current; if (f) moverCarril(f, posicionDeCarril(f) - f.clientWidth * 0.7); }} />
      )}
      <div
        ref={fila}
        role="tablist"
        // Borde que se desvanece donde quedan más pestañas, para que la de la orilla no se vea cortada de golpe.
        style={hayAntes || hayMas ? { maskImage: `linear-gradient(to right, ${hayAntes ? "transparent, #000 48px" : "#000"}, ${hayMas ? "#000 calc(100% - 48px), transparent" : "#000"})` } : undefined}
        aria-label={seccion.label}
        className="scrollbar-none -mx-4 flex min-w-0 gap-1 lg:flex-1 overflow-x-auto overflow-y-hidden overscroll-x-contain border-b border-[#e3e9ef] px-4 sm:mx-0 sm:px-0 lg:gap-2"
      >
        {secciones.map((s, indice) => {
          const Icon = s.iconoArbol ? treeGroupIcon(s.iconoArbol) : getCategoryGroupVisual(s.id).Icon;
          const elegida = indice === activa;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={elegida}
              aria-controls="servicios-de-la-seccion"
              onPointerEnter={() => preparar(indice)}
              onPointerDown={() => preparar(indice)}
              onFocus={() => preparar(indice)}
              onClick={(event) => elegir(indice, event.currentTarget)}
              className={cn(
                "relative flex min-w-[84px] shrink-0 flex-col items-center gap-1.5 px-3 pb-3 pt-1 text-[14px] font-semibold transition-colors sm:min-w-[96px] sm:text-[15px] lg:min-w-[120px] lg:gap-2.5 lg:px-5 lg:pb-4 lg:text-[17px] lg:font-medium",
                elegida ? "text-[#009FD9]" : "text-[#6b7686] hover:text-[#162543]",
              )}
            >
              <Icon className="h-6 w-6 lg:h-7 lg:w-7" strokeWidth={1.6} aria-hidden />
              <span className="whitespace-nowrap">{s.label}</span>
              <span
                aria-hidden
                className={cn("absolute inset-x-2 bottom-0 h-[3px] rounded-full transition-opacity", elegida ? "bg-[#009FD9] opacity-100" : "opacity-0")}
              />
            </button>
          );
        })}
      </div>
      {(hayAntes || hayMas) && (
        <FlechaFila lado="der" visible={hayMas} label={masSecciones} onClick={() => { const f = fila.current; if (f) moverCarril(f, posicionDeCarril(f) + f.clientWidth * 0.7); }} />
      )}
      </div>

      {/* Los cuatro más buscados de la sección: 2×2 en el teléfono (como
          Thumbtack), una fila de cuatro desde computadora. */}
      {/* Loaded tabs stay mounted so revisiting one preserves decoded photos. */}
      <div className="relative mt-4 sm:mt-7">
        {secciones.map((s, indice) => (
          <div
            key={s.id}
            id={indice === activa ? "servicios-de-la-seccion" : undefined}
            role={indice === activa ? "tabpanel" : undefined}
            aria-hidden={indice !== activa || undefined}
            className={cn(
              "grid grid-cols-2 gap-3 transition-opacity duration-200 sm:gap-4 lg:grid-cols-4",
              indice === activa ? "relative opacity-100" : "pointer-events-none invisible absolute inset-x-0 top-0 opacity-0",
            )}
          >
            {s.servicios.slice(0, s.maxTiles ?? 4).map((servicio, n) => (
              <Link
                key={servicio.id}
                href={servicio.href}
                tabIndex={indice === activa ? undefined : -1}
                onClick={() => setTocado(servicio.id)}
                data-tocado={tocado === servicio.id || undefined}
                // B3 on the home: only the first tab's tiles join the entry cascade; a tab opened later never replays it.
                data-b3={indice === 0 || undefined}
                style={indice === 0 ? { ["--b3" as string]: 2 + n } : undefined}
                className={cn("ccr-toque group relative block overflow-hidden data-[tocado]:scale-[0.97] rounded-2xl bg-[#e8eef3] shadow-[0_6px_18px_-12px_rgba(15,23,42,0.45)]", "aspect-[4/5] lg:aspect-[4/5.2]")}
              >
                {/* Start the four prepared photos together, including the second
                    mobile row. Unvisited groups still mount no photos, and the
                    hero retains high network priority over these normal requests. */}
                {/* A business section (directory on): its one section photo, the same as Categorías (owner 2026-11-27). */}
                {servicio.place && sectionPhoto(servicio.id)
                  ? <span className="pointer-events-none absolute inset-0 bg-cover bg-center" style={servicio.blur ? { backgroundImage: `url(${servicio.blur})` } : undefined}>
                      {/* eslint-disable-next-line @next/next/no-img-element -- remote CDN photo, sized by the URL */}
                      {(indice === activa || preparadas.has(indice)) && <img src={sectionPhoto(servicio.id, 600)!} alt="" loading="eager" decoding="async" data-section-photo={servicio.id} className="h-full w-full object-cover" />}
                    </span>
                  : servicio.place
                  ? <HeroTile verticalId={servicio.place} className="pointer-events-none absolute inset-0 h-full w-full" iconClass="h-12 w-12 lg:h-16 lg:w-16" />
                  : <ServiceImage categoryId={servicio.id} badge={false} loading="eager" diferida={indice !== activa && !preparadas.has(indice)} className="pointer-events-none absolute inset-0 h-full w-full" />}
                <span aria-hidden className="absolute inset-0" style={{ background: "linear-gradient(to top, rgba(0,0,0,0.7) 0%, rgba(0,0,0,0.25) 22%, rgba(0,0,0,0) 42%)" }} />
                <span className={cn("absolute inset-x-0 bottom-0 font-bold leading-tight text-white drop-shadow", "px-2.5 py-3.5 text-[clamp(12px,3.85vw,15px)] sm:p-4 sm:text-base lg:p-6 lg:text-2xl")}>
                  {servicio.label}
                </span>
              </Link>
            ))}
          </div>
        ))}
      </div>
      {verTodos && (
        <div data-b3 style={{ ["--b3" as string]: 5 }} className="mt-5 text-center">
          <Link href={verTodos.href} className="text-[14px] font-bold text-[#009FD9] hover:underline">{verTodos.label}</Link>
        </div>
      )}
    </div>
  );
}

// Sin espacio de sobra la flecha ocupa su lugar aunque esté oculta, así la fila no salta al aparecer la otra.
function FlechaFila({ lado, visible, label, onClick }: { lado: "izq" | "der"; visible: boolean; label: string; onClick: () => void }) {
  const Icon = lado === "izq" ? ChevronLeft : ChevronRight;
  return (
    <button
      type="button"
      aria-label={label}
      aria-hidden={!visible}
      tabIndex={visible ? undefined : -1}
      onClick={onClick}
      className={cn(
        "hidden h-10 w-10 shrink-0 -translate-y-1.5 place-items-center rounded-full border border-[#e3e9ef] bg-white text-[#162543] shadow-md transition hover:bg-[#f5f8fb] lg:grid",
        !visible && "pointer-events-none invisible",
      )}
    >
      <Icon className="h-5 w-5" />
    </button>
  );
}
