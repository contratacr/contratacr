import { getLocale, getTranslations } from "next-intl/server";
import { ServiciosPorSeccion, type SeccionDeServicios } from "@/components/landing/servicios-por-seccion";
import { DEMANDA_DE_SERVICIOS } from "@/lib/data/home-categories";
import { CATEGORY_GROUPS, CATEGORY_GROUP_LABELS_EN, getCategoryLabel } from "@/lib/data/categories";
import { categoryGroupId, categoryImageUrl } from "@/lib/data/category-images";
import { getSupplyCounts } from "@/lib/queries/supply";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { sitemapSections } from "@/lib/directory/sitemap-sections";

// Directory on: businesses shown in the first tab, next to the top trades. Their photos come from section-visuals.
const NEGOCIOS_POPULARES = [
  { section: "restaurantes", es: "Restaurantes", en: "Restaurants" },
  { section: "farmacias", es: "Farmacias", en: "Pharmacies" },
  { section: "supermercados", es: "Supermercados", en: "Supermarkets" },
  { section: "veterinarias", es: "Veterinarias", en: "Vets" },
] as const;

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

  // Each section tab follows production's rule: four services with professionals. With the directory on, a first
  // "Populares" tab mixes businesses and trades (static data, no query); with it off the section is production's.
  const secciones: SeccionDeServicios[] = CATEGORY_GROUPS
    .map((g) => ({ g, ids: cuatro(porSeccion.get(g.id) ?? []) }))
    .filter(({ ids }) => ids.length === 4)
    .sort((a, b) => orden(a.ids[0]) - orden(b.ids[0]))
    .slice(0, 9)
    .map(({ g, ids }) => ({
      id: g.id,
      label: (locale === "en" && CATEGORY_GROUP_LABELS_EN[g.id]) || g.label,
      servicios: ids.map((id) => ({ id, label: getCategoryLabel(id, locale), href: rutaDeBusqueda({ categoria: id }) })),
    }));

  const directorio = sitemapSections();
  const negocios = NEGOCIOS_POPULARES.flatMap((n) => {
    const place = directorio.find((s) => s.section === n.section);
    return place ? [{ id: n.section, label: locale === "en" ? n.en : n.es, href: `/${n.section}`, place: place.id }] : [];
  });
  // Business, trade, business, trade: 2×4 on phone, 4×2 on desktop. The trade is the top one of each leading section.
  const oficios = secciones.slice(0, NEGOCIOS_POPULARES.length).map((s) => s.servicios[0]);
  const conNegocios = negocios.length === NEGOCIOS_POPULARES.length && oficios.length === negocios.length;
  const pestanas: SeccionDeServicios[] = conNegocios
    ? [
        { id: "populares", label: t("popularTab"), icono: "popular", servicios: negocios.flatMap((n, i) => [n, oficios[i]]) },
        ...secciones.slice(0, 8),
      ]
    : secciones;

  return (
    <section className="ccr-home-services-section bg-white pb-5 pt-5 sm:pb-7 sm:pt-7">
      <div className="mx-auto max-w-6xl px-4 sm:px-6 lg:px-8">
        <h2 className={`mb-4 whitespace-nowrap text-[clamp(1.15rem,6.3vw,2.25rem)] font-extrabold leading-tight text-[#1a2744] sm:mb-8 sm:text-center sm:text-4xl`}>
          {t(conNegocios ? "titleDirectoryPre" : "titlePre")} <span className="text-[#009FD9]">{t(conNegocios ? "titleDirectoryHighlight" : "titleHighlight")}</span>
        </h2>
        <ServiciosPorSeccion secciones={pestanas} verTodos={{ href: "/servicios", label: t("viewAll") }} masSecciones={t("moreSections")} />
      </div>
    </section>
  );
}
