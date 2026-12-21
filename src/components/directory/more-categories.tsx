"use client";
import { CABECERA_BOTON, CABECERA_GLIFO } from "@/components/layout/cabecera";
import { useEffect } from "react";
import { useLocale } from "next-intl";
import { ArrowLeft, Briefcase, ChevronRight, FileText, LayoutGrid, Megaphone, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { pick, type Bilingual } from "@/lib/directory/directory-groups";
import { GROUP_TREE, isTreeView, treeLinkHref, treeLinkSection, type TreeCategory } from "@/lib/directory/group-tree";
import { getAllCategories } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { treeCategoryIcon } from "@/lib/visuals/category-tree-icons";
import { IconBadge } from "@/lib/visuals/section-icon";

/**
 * "Más categorías" (Yelp "More Categories" model, our own colours and icons). ONE component for the sheet opened by the
 * "Más" tile of the home and for /categorias. The groups and rows are the group tree (lib/directory/group-tree.ts): one row
 * per category, with its icon, linking to a route that already exists — its place section (/restaurantes), its filtered
 * view (/cafes?kind=bar,pub, /salud?kind=optician) or the professional search of its first service. A category whose place
 * section is off and that has no visible service is left out; an empty group is hidden.
 */
export type Row = { key: string; label: Bilingual; icon: LucideIcon; href: string; id?: string };
export type Group = { id: string; label: Bilingual; rows: Row[] };

/** FIRST LEVEL (owner 2026-12-21): a category that is a business section or a place view opens its results in ONE tap, so it
 * is listed here, once, in tree order, outside every division. Only services keep the group > category divisions. This
 * is the single source of the navbar menus, the Categorías page, «Más categorías» and the home block. */
export function placeHref(c: TreeCategory, enabled: readonly string[], linkShown?: (link: string) => boolean): string | null {
  const linkSection = c.link ? treeLinkSection(c.link) : null;
  if (c.link && linkSection && ((isTreeView(c.link) && enabled.length > 0) || enabled.includes(linkSection)) && (!linkShown || isTreeView(c.link) || linkShown(c.link))) return treeLinkHref(c.link);
  if (c.section && enabled.includes(c.section)) return `/${c.section}`;
  return null;
}

export const PLACES_GROUP_LABEL: Bilingual = { es: "Negocios y lugares", en: "Businesses and places" };

export function firstLevelPlaces(enabled: readonly string[], linkShown?: (link: string) => boolean): Row[] {
  return GROUP_TREE.flatMap((g) => g.categories.flatMap((c): Row[] => {
    const href = placeHref(c, enabled, linkShown);
    if (!href) return [];
    // `id` is the "lugar:" id the Categorías page already uses for places.
    return [{ key: c.key, label: { es: c.es, en: c.en }, icon: treeCategoryIcon(c, g.id), href, id: `lugar:${c.link && href !== `/${c.section}` ? c.link : c.section}` }];
  }));
}

/** The service divisions: group > category, services only (places are first level, see firstLevelPlaces). */
export function treeGroups(enabled: readonly string[], visible: ReadonlySet<string>): Group[] {
  return GROUP_TREE.map((g) => ({
    id: g.id,
    label: { es: g.es, en: g.en },
    rows: g.categories.flatMap((c): Row[] => {
      if (placeHref(c, enabled)) return [];
      const service = (c.services ?? []).find((id) => visible.has(id));
      return service ? [{ key: c.key, label: { es: c.es, en: c.en }, icon: treeCategoryIcon(c, g.id), href: rutaDeBusqueda({ categoria: service }) }] : [];
    }),
  })).filter((g) => g.rows.length > 0);
}

const MORE_IN_APP: Group = { id: "mas", label: { es: "Más en ContrataCR", en: "More on ContrataCR" }, rows: [
  { key: "profesionales", label: { es: "Categorías", en: "Categories" }, icon: LayoutGrid, href: "/servicios" },
  { key: "empleos", label: { es: "Empleos", en: "Jobs" }, icon: Briefcase, href: "/empleos" },
  { key: "promociones", label: { es: "Promociones", en: "Promotions" }, icon: Megaphone, href: "/promociones" },
  { key: "solicitudes", label: { es: "Solicitudes", en: "Requests" }, icon: FileText, href: "/solicitudes" },
] };

export function MoreCategories({ variant, onClose }: { variant: "page" | "sheet"; onClose?: () => void }) {
  const locale = useLocale();
  const en = locale === "en";
  const t = (es: string, english: string) => (en ? english : es);
  const { directorySections } = useSiteFeatures();
  const enabled = directorySections as readonly string[];
  useCustomCategories();
  const visible = new Set(getAllCategories().map((c) => c.id));

  useEffect(() => {
    if (variant !== "sheet") return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [variant, onClose]);

  const lugares = firstLevelPlaces(enabled);
  const groups = [...treeGroups(enabled, visible), ...(lugares.length ? [{ id: "lugares", label: PLACES_GROUP_LABEL, rows: lugares }] : []), MORE_IN_APP];

  const body = (
    <div data-more-categories className="flex min-h-full flex-col bg-[#f4f7fa] text-[#162543]">
      <header className={`${variant === "page" ? "" : "ccr-tope-seguro "}sticky top-0 z-10 flex items-center gap-3 border-b border-[#e5e9ee] bg-white px-4 py-3`}>
        {variant === "sheet" ? (
          <button type="button" onClick={onClose} aria-label={t("Volver", "Back")} data-more-back className={`${CABECERA_BOTON} focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]`}>
            <ArrowLeft className={CABECERA_GLIFO} aria-hidden />
          </button>
        ) : (
          <Link href="/" aria-label={t("Volver", "Back")} data-more-back className={`${CABECERA_BOTON} focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]`}>
            <ArrowLeft className={CABECERA_GLIFO} aria-hidden />
          </Link>
        )}
        <h1 className="text-[19px] font-extrabold leading-6">{t("Más categorías", "More categories")}</h1>
      </header>
      <div className="mx-auto w-full max-w-xl flex-1 space-y-5 px-4 pb-28 pt-4">
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`more-${g.id}`} data-more-group={g.id}>
            <h2 id={`more-${g.id}`} className="mb-2 px-1 text-[13px] font-extrabold uppercase tracking-wide text-[#5b6b82]">{pick(g.label, locale)}</h2>
            <ul className="overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white">
              {g.rows.map((r) => {
                return (
                  <li key={r.key} className="border-b border-[#eef2f6] last:border-b-0">
                    <Link href={r.href} onClick={onClose} data-more-row={r.key} className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-[15px] font-semibold hover:bg-[#EBF5FB] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#009FD9]">
                      <IconBadge icon={r.icon} size="md" className="!shadow-none" />
                      <span className="min-w-0 flex-1">{pick(r.label, locale)}</span>
                      <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c2d1]" aria-hidden />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );

  if (variant === "page") return <main>{body}</main>;
  return <div role="dialog" aria-modal="true" aria-label={t("Más categorías", "More categories")} data-more-sheet className="fixed inset-0 z-[90] overflow-y-auto overscroll-contain bg-[#f4f7fa]">{body}</div>;
}
