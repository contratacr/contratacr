"use client";
import { CABECERA_BOTON, CABECERA_GLIFO } from "@/components/layout/cabecera";
import { useEffect } from "react";
import { useLocale } from "next-intl";
import { ArrowLeft, Briefcase, ChevronRight, FileText, LayoutGrid, Megaphone, type LucideIcon } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { pick, type Bilingual } from "@/lib/directory/directory-groups";
import { firstLevelPlaces, PLACES_GROUP_LABEL, serviceDivisions } from "@/lib/directory/group-tree";
import { getAllCategories, getCategoryGroupLabel, getCategoryLabel } from "@/lib/data/categories";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { treeServiceIcon } from "@/lib/visuals/category-tree-icons";
import { sectionIcon } from "@/lib/visuals/section-visuals";
import { IconBadge } from "@/lib/visuals/section-icon";

/**
 * "Más categorías" (Yelp "More Categories" model, our own colours and icons). ONE component for the sheet opened by the
 * "Más" tile of the home and for /categorias. Rows come from the group tree (lib/directory/group-tree.ts): one per service
 * inside its division, then one per business type (/restaurantes, /cafes?kind=bar,pub, /salud?kind=optician).
 */
export type Row = { key: string; label: Bilingual; icon: LucideIcon; href: string; id?: string };
export type Group = { id: string; label: Bilingual; rows: Row[] };

/** The first-level businesses (group-tree.ts firstLevelPlaces) with their icon. */
export function placeRows(enabled: readonly string[], linkShown?: (link: string) => boolean): Row[] {
  return firstLevelPlaces(enabled, linkShown).map((p) => ({ key: p.key, label: p.label, icon: sectionIcon(p.visual), href: p.href, id: p.id }));
}

/** The service divisions (group-tree.ts serviceDivisions): one row per SERVICE, so each one is reachable from every menu. */
export function treeGroups(): Group[] {
  const catalogue = getAllCategories();
  const groupOf = new Map(catalogue.map((c) => [c.id, c.groupId]));
  return serviceDivisions(catalogue).map((d) => ({
    id: d.id,
    label: d.label ?? { es: getCategoryGroupLabel(d.id, "es"), en: getCategoryGroupLabel(d.id, "en") },
    rows: d.services.map((id) => ({ key: id, label: { es: getCategoryLabel(id, "es"), en: getCategoryLabel(id, "en") }, icon: treeServiceIcon(id, groupOf.get(id)), href: rutaDeBusqueda({ categoria: id }) })),
  }));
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

  useEffect(() => {
    if (variant !== "sheet") return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [variant, onClose]);

  const lugares = placeRows(enabled);
  const groups = [...treeGroups(), ...(lugares.length ? [{ id: "lugares", label: PLACES_GROUP_LABEL, rows: lugares }] : []), MORE_IN_APP];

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
