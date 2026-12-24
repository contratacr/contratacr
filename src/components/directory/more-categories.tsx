"use client";
import { CABECERA_BOTON, CABECERA_GLIFO } from "@/components/layout/cabecera";
import { useEffect } from "react";
import { useLocale } from "next-intl";
import { ArrowLeft, Briefcase, ChevronRight, FileText, Megaphone } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useSiteFeatures } from "@/components/site-features";
import { headingHref, menuGroups } from "@/lib/directory/category-menu";
import { CATEGORY_SHORTCUTS } from "@/lib/directory/category-tree";
import { useCustomCategories } from "@/lib/data/use-custom-categories";
import { IconBadge } from "@/lib/visuals/section-icon";

/**
 * "Más categorías", the sheet opened by the "Más" tile of the app home: the headings of the category tree, same names and
 * order as Categorías (each one opens its categories), under four short lists of everyday categories; then the other
 * sections of the app.
 */
export function MoreCategories({ variant, onClose }: { variant: "page" | "sheet"; onClose?: () => void }) {
  const locale = useLocale();
  const en = locale === "en";
  const t = (es: string, english: string) => (en ? english : es);
  const { directorySections } = useSiteFeatures();
  useCustomCategories();

  useEffect(() => {
    if (variant !== "sheet") return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose?.(); };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.removeEventListener("keydown", onKey); document.body.style.overflow = previous; };
  }, [variant, onClose]);

  const menu = menuGroups(directorySections as readonly string[], locale);
  const byKey = new Map(menu.flatMap((g) => g.items.map((i) => [i.key, { ...i, fallback: g.Icon }] as const)));
  const shortcuts = CATEGORY_SHORTCUTS.map((s) => ({
    id: s.id,
    label: en ? s.en : s.es,
    rows: s.rows.flatMap((key) => {
      const i = byKey.get(key);
      return i?.href ? [{ key: `${s.id}-${key}`, label: i.label, icon: i.icon ?? i.fallback, href: i.href }] : [];
    }),
  })).filter((s) => s.rows.length > 0);
  const groups = [
    ...shortcuts,
    { id: "categorias", label: t("Todas las categorías", "All categories"), rows: menu.map((g) => ({ key: g.id, label: g.label, icon: g.Icon, href: headingHref(g.id) })) },
    { id: "mas", label: t("Más en ContrataCR", "More on ContrataCR"), rows: [
      { key: "empleos", label: t("Empleos", "Jobs"), icon: Briefcase, href: "/empleos" },
      { key: "promociones", label: t("Promociones", "Promotions"), icon: Megaphone, href: "/promociones" },
      { key: "solicitudes", label: t("Solicitudes", "Requests"), icon: FileText, href: "/solicitudes" },
    ] },
  ];

  const body = (
    <div data-more-categories className="flex min-h-full flex-col bg-[#f4f7fa] text-[#162543]">
      <header className={`${variant === "page" ? "" : "ccr-tope-seguro "}sticky top-0 z-10 flex min-h-16 items-center gap-2 border-b border-[#e5e9ee] bg-white px-4`}>
        {variant === "sheet" ? (
          <button type="button" onClick={onClose} aria-label={t("Volver", "Back")} data-more-back className={`${CABECERA_BOTON} -ml-2.5 -mr-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]`}>
            <ArrowLeft className={CABECERA_GLIFO} aria-hidden />
          </button>
        ) : (
          <Link href="/" aria-label={t("Volver", "Back")} data-more-back className={`${CABECERA_BOTON} -ml-2.5 -mr-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]`}>
            <ArrowLeft className={CABECERA_GLIFO} aria-hidden />
          </Link>
        )}
        <h1 className="text-[19px] font-extrabold leading-6">{t("Más categorías", "More categories")}</h1>
      </header>
      <div className="mx-auto w-full max-w-xl flex-1 space-y-5 px-4 pb-28 pt-4">
        {groups.map((g) => (
          <section key={g.id} aria-labelledby={`more-${g.id}`} data-more-group={g.id}>
            <h2 id={`more-${g.id}`} className="mb-2 px-1 text-[13px] font-extrabold uppercase tracking-wide text-[#5b6b82]">{g.label}</h2>
            <ul className="overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white">
              {g.rows.map((r) => {
                return (
                  <li key={r.key} className="border-b border-[#eef2f6] last:border-b-0">
                    <Link href={r.href} onClick={onClose} data-more-row={r.key} className="flex min-h-12 items-center gap-3 px-4 py-2.5 text-[15px] font-semibold hover:bg-[#EBF5FB] focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[#009FD9]">
                      <IconBadge icon={r.icon} size="md" className="!shadow-none" />
                      <span className="min-w-0 flex-1">{r.label}</span>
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
