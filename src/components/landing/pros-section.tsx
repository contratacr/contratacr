import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/content-loading";
import { getLocale, getTranslations } from "next-intl/server";
import { ServiciosPorSeccion, type SeccionDeServicios } from "@/components/landing/servicios-por-seccion";
import { DEMANDA_DE_SERVICIOS } from "@/lib/data/home-categories";
import { CATEGORY_GROUPS, CATEGORY_GROUP_LABELS_EN, getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { categoryGroupId, categoryImageUrl } from "@/lib/data/category-images";
import { HOME_PLACE_COUNTS } from "@/lib/data/home-place-counts";
import { homeTileName } from "@/lib/data/home-tile-names";
import { getSupplyCounts } from "@/lib/queries/supply";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { categoryMenu, mainRowOf, type MenuRow } from "@/lib/directory/group-tree";
import { PLACE_SECTIONS } from "@/lib/directory/place-verticals";
import { sectionPhotoId } from "@/lib/visuals/section-visuals";
import { SECTION_PHOTO_BLUR } from "@/lib/visuals/section-photo-blur";

/* «Profesionales para cada proyecto, cerca de ti»: pestañas por sección y, en
   cada una, sus servicios MÁS BUSCADOS (DEMANDA_DE_SERVICIOS). Solo servicios con
   al menos 2 profesionales —la portada no promete lo que no hay— y con foto; y
   solo secciones con al menos 2 de esos servicios. Las secciones van en orden de
   demanda: la de su servicio más buscado primero. */
export async function ProsSection() {
  const t = await getTranslations("landing.carousel");
  const locale = await getLocale();
  const supply = await getSupplyCounts();
  const rango = new Map(DEMANDA_DE_SERVICIOS.map((id, i) => [id, i]));
  const orden = (id: string) => rango.get(id) ?? 1000 - Math.min(999, supply.byCategory[id] ?? 0);

  // CUATRO POR SECCIÓN, todos con profesionales de verdad. Primero los que
  // tienen ≥2 profesionales, por demanda; si no llegan a cuatro, se completa
  // con los que tienen al menos 1. Una sección que ni así llega a cuatro no
  // sale: la portada no promete servicios vacíos.
  const sinDatos = supply.total === 0;
  const oferta = (id: string) => (sinDatos ? 2 : (supply.byCategory[id] ?? 0));
  if (sitemapSections().length > 0) {
    return <ServiciosLayout titulo={[t("titleDirectoryPre"), t("titleDirectoryHighlight")]} pestanas={directoryTabs(locale, oferta, orden)} verTodos={t("viewAllCategories")} masSecciones={t("moreSections")} />;
  }
  const todos = new Set<string>([...DEMANDA_DE_SERVICIOS, ...Object.keys(supply.byCategory)]);
  const porSeccion = new Map<string, string[]>();
  for (const id of todos) {
    if (oferta(id) < 1 || !categoryImageUrl(id)) continue;
    const grupo = categoryGroupId(id);
    if (!grupo) continue;
    porSeccion.set(grupo, [...(porSeccion.get(grupo) ?? []), id]);
  }
  const cuatro = (ids: string[]) => {
    const fuertes = ids.filter((id) => oferta(id) >= 2).sort((a, b) => orden(a) - orden(b));
    const resto = ids.filter((id) => oferta(id) < 2).sort((a, b) => orden(a) - orden(b));
    return [...fuertes, ...resto].slice(0, 4);
  };

  // Production: each section tab is four services with professionals (nine tabs).
  const pestanas: SeccionDeServicios[] = CATEGORY_GROUPS
    .map((g) => ({ g, ids: cuatro(porSeccion.get(g.id) ?? []) }))
    .filter(({ ids }) => ids.length === 4)
    .sort((a, b) => orden(a.ids[0]) - orden(b.ids[0]))
    .slice(0, 9)
    .map(({ g, ids }) => ({
      id: g.id,
      label: (locale === "en" && CATEGORY_GROUP_LABELS_EN[g.id]) || g.label,
      servicios: ids.map((id) => ({ id, label: getCategoryLabel(id, locale), href: rutaDeBusqueda({ categoria: id }) })),
    }));
  return <ServiciosLayout titulo={[t("titlePre"), t("titleHighlight")]} pestanas={pestanas} verTodos={t("viewAll")} masSecciones={t("moreSections")} />;
}

/** Photo of a row of the category tree: the one its section, variant or service shows everywhere else. Null: it has none of its own. */
function rowPhoto(r: MenuRow): { id: string; photo: string; place?: string; blur?: string } | null {
  if (r.type === "service") return categoryImageUrl(r.service) ? { id: r.service, photo: categoryImageUrl(r.service)! } : null;
  if (r.type !== "place") return null;
  // A subcategory shows its own photo or none: never the one of the whole section (Ópticas had a vaccination photo).
  const filter = r.row.q ?? r.row.kind?.split(",")[0] ?? r.row.cuisine;
  const own = r.row.link ?? (filter ? `${r.section}:${filter}` : r.section);
  // «Bancos» carries the photo of its section, which has no category of its own (group-tree.ts mainRowOf).
  const id = !sectionPhotoId(own) && mainRowOf(r.section) === r.row ? r.section : own;
  const photo = sectionPhotoId(id);
  return photo ? { id, photo, place: PLACE_SECTIONS.find((p) => p.section === r.section)?.id, ...(SECTION_PHOTO_BLUR[photo] ? { blur: SECTION_PHOTO_BLUR[photo] } : {}) } : null;
}

/** The rows of a whole section (Tiendas, Restaurantes) are a listing of everything, not a category: never a home tile (owner 2026-12-22). */
const WHOLE_SECTION: readonly string[] = ["p-restaurantes", "p-tiendas"];

/** A business category needs this many results to be a home tile. */
const MIN_TILE_PLACES = 5;

/**
 * Directory on: one tab per heading of the category tree with four photo tiles (owner 2026-12-22). Tiles go by results: the
 * services with more professionals, the businesses with more places (home-place-counts.ts), and none without results. A
 * heading is of businesses or of services by what most of its categories with a photo are (a tie is businesses); its own
 * kind fills the tiles first. One that cannot fill four different photos has no tab; it is in «Ver todas las categorías».
 * The tabs alternate, first a service and then a business, each kind from most to fewest results.
 */
function directoryTabs(locale: string, oferta: (id: string) => number, orden: (id: string) => number): SeccionDeServicios[] {
  const l = locale === "en" ? "en" : "es";
  const tabs = categoryMenu(getAllCategories(), sitemapSections().map((s) => s.section)).flatMap((h) => {
    const fichas = h.rows.flatMap((r) => {
      const visual = rowPhoto(r);
      if (!visual || r.type === "title" || WHOLE_SECTION.includes(r.key)) return [];
      const servicio = r.type === "service";
      const resultados = servicio ? oferta(r.service) : (HOME_PLACE_COUNTS[r.key] ?? 0);
      if (resultados < (servicio ? 1 : MIN_TILE_PLACES)) return [];
      return [{ servicio, resultados, photo: visual.photo, demanda: servicio ? orden(r.service) : 0, ficha: { id: visual.id, label: homeTileName(visual.id, servicio ? getCategoryLabel(r.service, locale) : r.label[l], l === "en"), href: servicio ? rutaDeBusqueda({ categoria: r.service }) : r.href, place: visual.place, blur: visual.blur } }];
    }).sort((a, b) => b.resultados - a.resultados || a.demanda - b.demanda);
    const deServicios = fichas.filter((f) => f.servicio).length * 2 > fichas.length;
    const vistas = new Set<string>();
    const cuatro = [...fichas.filter((f) => f.servicio === deServicios), ...fichas.filter((f) => f.servicio !== deServicios)]
      .filter((f) => !vistas.has(f.photo) && vistas.add(f.photo)).slice(0, 4);
    if (cuatro.length < 4) return [];
    // Results of the heading: its professionals or its places. A whole section counts once, not again for each of its types.
    const total = deServicios
      ? h.rows.reduce((n, r) => n + (r.type === "service" ? oferta(r.service) : 0), 0)
      : [...new Set(h.rows.flatMap((r) => (r.type === "place" ? [r.section] : [])))].reduce((n, s) => n + (HOME_PLACE_COUNTS[`p-${s}`] ?? h.rows.reduce((m, r) => m + (r.type === "place" && r.section === s ? HOME_PLACE_COUNTS[r.key] ?? 0 : 0), 0)), 0);
    return [{ deServicios, total, tab: { id: h.id, label: h.label[l], iconoArbol: h.id, servicios: cuatro.map((f) => f.ficha) } }];
  }).sort((a, b) => b.total - a.total);
  const servicios = tabs.filter((t) => t.deServicios), negocios = tabs.filter((t) => !t.deServicios);
  return Array.from({ length: Math.max(servicios.length, negocios.length) }, (_, i) => [servicios[i], negocios[i]]).flat().flatMap((t) => (t ? [t.tab] : []));
}

/**
 * What holds the place of ProsSection while its data arrives, with the same measures: without it «Así funciona» was painted
 * here first and then pushed out of the screen (QA 2026-12-22, CLS 0.479). Title, tab row, the four tiles of the
 * first tab and the «Ver todas» line.
 */
export async function ProsSectionSkeleton() {
  const t = await getTranslations("landing.carousel");
  return (
    <ServiciosMarco titulo={sitemapSections().length > 0 ? [t("titleDirectoryPre"), t("titleDirectoryHighlight")] : [t("titlePre"), t("titleHighlight")]}>
      <div data-home-services-skeleton="" aria-hidden>
        <div className="flex gap-1 overflow-hidden border-b border-[#e3e9ef] lg:gap-2">
          {[0, 1, 2, 3, 4, 5].map((n) => (
            <div key={n} className="flex min-w-[84px] shrink-0 flex-col items-center gap-1.5 px-3 pb-3 pt-1 text-[14px] sm:min-w-[96px] sm:text-[15px] lg:min-w-[120px] lg:gap-2.5 lg:px-5 lg:pb-4 lg:text-[17px]">
              <Skeleton className="h-6 w-6 rounded-lg lg:h-7 lg:w-7" />
              <span className="flex w-full items-center">&nbsp;<Skeleton className="h-3 w-full rounded-full" /></span>
            </div>
          ))}
        </div>
        <div className="mt-4 grid grid-cols-2 gap-3 sm:mt-7 sm:gap-4 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, n) => <Skeleton key={n} className="aspect-[4/5] rounded-2xl lg:aspect-[4/5.2]" />)}
        </div>
        <div className="mt-5 text-[14px] leading-6">&nbsp;</div>
      </div>
    </ServiciosMarco>
  );
}

function ServiciosLayout({ titulo, pestanas, verTodos, masSecciones }: { titulo: [string, string]; pestanas: SeccionDeServicios[]; verTodos: string; masSecciones: string }) {
  return (
    <ServiciosMarco titulo={titulo}>
      <ServiciosPorSeccion secciones={pestanas} verTodos={{ href: "/servicios", label: verTodos }} masSecciones={masSecciones} />
    </ServiciosMarco>
  );
}

function ServiciosMarco({ titulo, children }: { titulo: [string, string]; children: ReactNode }) {
  return (
    <section className="ccr-home-services-section bg-white pb-5 pt-5 sm:pb-7 sm:pt-7">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 data-b3 className={`mb-4 whitespace-nowrap text-[clamp(1.15rem,6.3vw,2.25rem)] font-extrabold leading-tight text-[#1a2744] sm:mb-8 sm:text-center sm:text-4xl`}>
          {titulo[0]} <span className="text-[#009FD9]">{titulo[1]}</span>
        </h2>
        {children}
      </div>
    </section>
  );
}
