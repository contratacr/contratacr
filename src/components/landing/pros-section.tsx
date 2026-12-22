import type { ReactNode } from "react";
import { Skeleton } from "@/components/ui/content-loading";
import { getLocale, getTranslations } from "next-intl/server";
import { ServiciosPorSeccion, type SeccionDeServicios } from "@/components/landing/servicios-por-seccion";
import { DEMANDA_DE_SERVICIOS } from "@/lib/data/home-categories";
import { CATEGORY_GROUPS, CATEGORY_GROUP_LABELS_EN, getCategoryLabel } from "@/lib/data/categories";
import { categoryGroupId, categoryImageUrl } from "@/lib/data/category-images";
import { getSupplyCounts } from "@/lib/queries/supply";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { isBusinessServiceId } from "@/lib/directory/service-business-sections";
import { sectionPhotoId } from "@/lib/visuals/section-visuals";
import { SECTION_PHOTO_BLUR } from "@/lib/visuals/section-photo-blur";
import { firstLevelPlaces, GROUP_TREE, isDuplicateServiceId, treeGroupOfService } from "@/lib/directory/group-tree";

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

  const directorio = sitemapSections();
  const conDirectorio = directorio.length > 0;
  // Directory on: one tab per group of the group tree (lib/directory/group-tree.ts): the group's place sections first
  // (their section photo), then its most searched services, four tiles per tab; a tab that cannot fill four tiles is left
  // out, as in production. Order (33c519174): business, service, business, service…, each kind in tree order, with
  // the businesses as the first tab.
  if (conDirectorio) {
    const secciones = directorio.map((s) => s.section);
    const porGrupo = new Map<string, string[]>();
    for (const id of todos) {
      if (oferta(id) < 1 || !categoryImageUrl(id) || isDuplicateServiceId(id) || isBusinessServiceId(id)) continue;
      const grupo = treeGroupOfService(id, categoryGroupId(id));
      porGrupo.set(grupo, [...(porGrupo.get(grupo) ?? []), id]);
    }
    // First level (owner 2026-12-21): businesses and places are ONE tab of their own, never inside a group tab; the group
    // tabs are services only. Places in tree order with the food ones first, each with its section photo.
    const grupos = [...GROUP_TREE].sort((a, b) => Number(b.id === "comer") - Number(a.id === "comer"));
    const lugares = grupos.flatMap((g) => firstLevelPlaces(secciones).filter((p) => p.groupId === g.id)).flatMap((p) => {
      const place = directorio.find((s) => s.section === p.section);
      const photo = sectionPhotoId(p.visual);
      // Blurred preview inline (owner 2026-12-12): the tile shows the photo's colours at once, never an empty box.
      // A type without its own photo (Panaderías) is not one of the eight tiles; it is in «Ver todas las categorías».
      return place && photo ? [{ id: p.visual, label: p.label[locale === "en" ? "en" : "es"], href: p.href, place: place.id, ...(SECTION_PHOTO_BLUR[photo] ? { blur: SECTION_PHOTO_BLUR[photo] } : {}) }] : [];
    });
    const pestanaLugares: SeccionDeServicios[] = lugares.length >= 4
      ? [{ id: "negocios-y-lugares", label: t("placesTab"), iconoArbol: "comer", servicios: lugares.slice(0, 8), maxTiles: 8 }]
      : [];
    const oficios = grupos.flatMap((g) => {
      const servicios = cuatro(porGrupo.get(g.id) ?? []).map((id) => ({ id, label: getCategoryLabel(id, locale), href: rutaDeBusqueda({ categoria: id }) }));
      return servicios.length === 4 ? [{ id: g.id, label: locale === "en" ? g.en : g.es, iconoArbol: g.id, servicios }] : [];
    });
    const pestanas: SeccionDeServicios[] = [...pestanaLugares, ...oficios];
    return <ServiciosLayout titulo={[t("titleDirectoryPre"), t("titleDirectoryHighlight")]} pestanas={pestanas} verTodos={t("viewAllCategories")} masSecciones={t("moreSections")} />;
  }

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

/**
 * What holds the place of ProsSection while its data arrives, with the same measures: without it «Así funciona» was painted
 * here first and then pushed out of the screen (QA 2026-12-22, CLS 0.479). Title, tab row, the tiles of the first tab
 * (eight with the directory on, four without) and the «Ver todas» line.
 */
export async function ProsSectionSkeleton() {
  const t = await getTranslations("landing.carousel");
  const directory = sitemapSections().length > 0;
  return (
    <ServiciosMarco titulo={directory ? [t("titleDirectoryPre"), t("titleDirectoryHighlight")] : [t("titlePre"), t("titleHighlight")]}>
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
          {Array.from({ length: directory ? 8 : 4 }, (_, n) => <Skeleton key={n} className="aspect-[4/5] rounded-2xl lg:aspect-[4/5.2]" />)}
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
