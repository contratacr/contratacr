import { Star } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ScrollRow } from "@/components/landing/scroll-row";
import { searchProfessionals } from "@/lib/queries/professionals";
import { isLowered } from "@/lib/contact/no-response";
import { loadTopPlaces } from "@/components/directory/app-home-data";
import { outOfTime } from "@/lib/edge-cache/out-of-time";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { getCategoryLabel } from "@/lib/data/categories";
import { DIRECTORY_SECTION_LABELS } from "@/lib/search/directory-search";
import { CategoryIcon } from "@/lib/visuals/section-icon";
import { BusinessAvatar } from "@/components/directory/business-avatar";
import { Skeleton } from "@/components/ui/content-loading";
import { formatBusinessName, nombreVisible } from "@/lib/display-name";

/**
 * Directory on (owner 2026-11-26): under the hero, instead of the brands strip, the best-rated accounts — professionals and
 * companies together, ranked by rating weighted by the number of reviews — in one row that slides. Real data only; nothing is drawn without reviews.
 */
export async function HomeTopRated() {
  const locale = await getLocale();
  const t = await getTranslations("landing.topRated");
  const ranked = searchProfessionals({ sortBy: "rating" } as Parameters<typeof searchProfessionals>[0]);
  const [pros, ...places] = await Promise.all([
    Promise.race([ranked, outOfTime<ProfessionalCardData[]>(ranked, [], 2500, "home-top-rated")]).catch(() => [] as ProfessionalCardData[]),
    ...["restaurantes", "cafes", "farmacias", "supermercados", "belleza", "talleres"].map((s) => loadTopPlaces(s)),
  ]);
  const items = [
    ...pros.filter((p) => p.reviewCount > 0 && !isLowered(p)).map((p) => ({ key: `p:${p.id}`, href: `/profesionales/${p.slug}`, name: nombreVisible(p.fullName, p.businessName), photo: p.avatarUrl ?? null, icon: <CategoryIcon id={p.categoryId} size="xl" />, avg: p.ratingAvg, count: p.reviewCount, sub: [getCategoryLabel(p.categoryId, locale), p.cantonName || p.provinceName].filter(Boolean).join(" · ") })),
    ...places.flat().map((p) => ({ key: `l:${p.slug}`, href: `/negocios/${p.slug}`, name: formatBusinessName(p.name), photo: p.photo, icon: <BusinessAvatar name={p.name} verticalId={p.vertical} logo={p.logo} className="h-20 w-20" />, avg: p.average ?? 0, count: p.count, sub: [(DIRECTORY_SECTION_LABELS[p.section] as Record<string, string> | undefined)?.[locale] ?? "", p.area].filter(Boolean).join(" · ") })),
  ]
    // Rating weighted by how many reviews back it (a 5.0 with one review must not beat a 4.7 with eighty): the average
    // pulled toward 4.0 as if it had five extra reviews; ties go to more reviews.
    .map((i) => ({ ...i, score: (i.avg * i.count + 4 * 5) / (i.count + 5) }))
    .sort((a, b) => b.score - a.score || b.count - a.count).slice(0, 12);
  if (!items.length) return null;
  return (
    <section data-home-top-rated className="bg-white pb-3 pt-6">
      {/* Bigger horizontal cards (owner 2026-11-26): photo on top, name, stars with the review count, section and area. */}
      <ScrollRow title={<h2 className="pr-24 text-left text-[22px] font-extrabold text-[#1a2744] sm:text-3xl">{t("title")}</h2>} prevLabel={t("prev")} nextLabel={t("next")}>
        {items.map((i) => (
          <li key={i.key} className="w-[168px] shrink-0 snap-start sm:w-[190px]">
            <Link href={i.href} prefetch={false} data-home-top-rated-item className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white">
              {/* Without a photo: a professional shows the icon of the service, a business its logo or monogram (2026-12-10). */}
              <span className="grid aspect-square w-full place-items-center overflow-hidden bg-[#eef6fa]">
                {i.photo
                  // eslint-disable-next-line @next/next/no-img-element -- remote photo
                  ? <img src={i.photo} alt="" className="h-full w-full object-cover" loading="lazy" />
                  : i.icon}
              </span>
              <span className="flex flex-1 flex-col gap-0.5 p-2.5">
                <span className="text-[14px] font-extrabold leading-snug text-[#162543]">{i.name}</span>
                <span className="flex items-center gap-1 text-[12px]"><Star className="h-3.5 w-3.5 fill-[#f59e0b] text-[#f59e0b]" aria-hidden /><span className="font-bold text-[#162543]">{i.avg.toFixed(1)}</span><span className="text-[#6b7a8f]">({i.count} {t(i.count === 1 ? "review" : "reviews")})</span></span>
                {i.sub && <span className="text-[11.5px] leading-snug text-[#6b7a8f]">{i.sub}</span>}
              </span>
            </Link>
          </li>
        ))}
      </ScrollRow>
    </section>
  );
}

/**
 * Suspense fallback of HomeTopRated (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the same title and the same card
 * boxes (168/190 px wide, square photo, three text lines) with the house Skeleton, so the row keeps its place while the
 * ratings load and nothing below it jumps. Before, the fallback was nothing and the page moved down when the row arrived.
 */
export async function HomeTopRatedSkeleton() {
  const t = await getTranslations("landing.topRated");
  return (
    <section aria-busy="true" className="bg-white pb-3 pt-6">
      <ScrollRow title={<h2 className="pr-24 text-left text-[22px] font-extrabold text-[#1a2744] sm:text-3xl">{t("title")}</h2>} prevLabel={t("prev")} nextLabel={t("next")}>
        {[0, 1, 2, 3, 4, 5].map((n) => (
          <li key={n} className="w-[168px] shrink-0 sm:w-[190px]">
            <span className="flex h-full flex-col overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white">
              <Skeleton className="aspect-square w-full" />
              <span className="flex flex-col gap-1.5 p-2.5">
                <Skeleton className="h-[15px] w-4/5 rounded" />
                <Skeleton className="h-[13px] w-3/5 rounded" />
                <Skeleton className="h-[12px] w-2/3 rounded" />
              </span>
            </span>
          </li>
        ))}
      </ScrollRow>
    </section>
  );
}
