import { Star } from "lucide-react";
import { getLocale, getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { ScrollRow } from "@/components/landing/scroll-row";
import { searchProfessionals } from "@/lib/queries/professionals";
import { loadTopPlaces } from "@/components/directory/app-home-data";
import { cleanCache } from "@/lib/edge-cache/clean-cache";
import { outOfTime } from "@/lib/edge-cache/out-of-time";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { getCategoryLabel } from "@/lib/data/categories";
import { DIRECTORY_SECTION_LABELS } from "@/lib/search/directory-search";

type Item = { key: string; kind: "pro" | "place"; group: string; href: string; name: string; photo: string; avg: number; count: number; category: string; area: string };

const SECTIONS = ["restaurantes", "cafes", "farmacias", "supermercados", "belleza", "talleres"];
const MAX_ITEMS = 10;
const MAX_PER_GROUP = 2;

/** Best rated first: the average pulled toward 4.0 as if it had five more reviews, ties to more reviews. */
const score = (i: Item) => (i.avg * i.count + 20) / (i.count + 5);

function pick(pros: Item[], places: Item[], minRating: number, minCount: number): Item[] {
  const sorted = (list: Item[]) => list.filter((i) => i.avg >= minRating && i.count >= minCount).sort((a, b) => score(b) - score(a) || b.count - a.count);
  const queues = [sorted(pros), sorted(places)];
  const used = new Map<string, number>();
  const out: Item[] = [];
  // Alternate professional / business; a category already shown twice is skipped.
  for (let turn = 0; out.length < MAX_ITEMS && queues.some((q) => q.length); turn++) {
    const q = queues[turn % 2];
    while (q.length) {
      const next = q.shift()!;
      if ((used.get(next.group) ?? 0) >= MAX_PER_GROUP) continue;
      used.set(next.group, (used.get(next.group) ?? 0) + 1);
      out.push(next);
      break;
    }
  }
  return out;
}

// Same list for every visitor: kept 30 minutes so the first paint already has its final content.
const loadBestRated = cleanCache(
  async (locale: string): Promise<Item[]> => {
    const ranked = searchProfessionals({ sortBy: "rating" } as Parameters<typeof searchProfessionals>[0]);
    const [pros, ...places] = await Promise.all([
      Promise.race([ranked, outOfTime<ProfessionalCardData[]>(ranked, [], 2500, "home-best-rated")]).catch(() => [] as ProfessionalCardData[]),
      ...SECTIONS.map((s) => loadTopPlaces(s)),
    ]);
    const proItems: Item[] = pros.flatMap((p) => p.avatarUrl && p.reviewCount > 0
      ? [{ key: `p:${p.id}`, kind: "pro" as const, group: `c:${p.categoryId}`, href: `/profesionales/${p.slug}`, name: p.fullName, photo: p.avatarUrl, avg: p.ratingAvg, count: p.reviewCount, category: getCategoryLabel(p.categoryId, locale), area: p.cantonName || p.provinceName }]
      : []);
    const placeItems: Item[] = places.flat().flatMap((p) => p.photo && p.average != null && p.count > 0
      ? [{ key: `l:${p.slug}`, kind: "place" as const, group: `s:${p.section}`, href: `/negocios/${p.slug}`, name: p.name, photo: p.photo, avg: p.average, count: p.count, category: (DIRECTORY_SECTION_LABELS[p.section] as Record<string, string> | undefined)?.[locale] ?? "", area: p.area }]
      : []);
    // Fewest reviews accepted only when needed: with few reviews in the whole app (prod 2026-12-12: 3 accounts with 3+),
    // a section of 1-review accounts beats a hidden one. The score above still ranks more reviews first.
    const strict = pick(proItems, placeItems, 4.5, 5);
    if (strict.length >= 12) return strict;
    const three = pick(proItems, placeItems, 4.5, 3);
    return three.length >= 8 ? three : pick(proItems, placeItems, 4.5, 1);
  },
  ["home-best-rated-v3"],
  { revalidate: 1800, tags: ["public-professionals"] },
);

/**
 * Directory on only: replaces the brands strip under the hero. An auto-scrolling row (CSS only, see .best-rated-*) of the
 * best-rated professionals and businesses, real photos only. Pauses on hover/touch; with reduced motion it is a plain
 * scrollable row.
 */
export async function HomeBestRated() {
  const locale = await getLocale();
  const t = await getTranslations("landing.bestRated");
  const items = await loadBestRated(locale).catch(() => [] as Item[]);
  if (items.length < 4) return null;
  const tRow = await getTranslations("landing.topRated");
  // Owner 2026-12-12: the top 10, a row the person moves (arrows on the title row, swipe on phones), not a moving belt.
  return (
    <section data-home-best-rated className="bg-white pb-3 pt-6" aria-label={t("title")}>
      <ScrollRow title={<h2 className="pr-24 text-left text-[22px] font-extrabold text-[#1a2744] sm:text-3xl">{t("title")}</h2>} prevLabel={tRow("prev")} nextLabel={tRow("next")}>
        {items.map((i) => (
          <li key={i.key} className="w-[168px] shrink-0 snap-start sm:w-[190px]">
            <Link href={i.href} prefetch={false} data-home-best-rated-item className="best-rated-card">
              {/* eslint-disable-next-line @next/next/no-img-element -- remote real photo */}
              <img src={i.photo} alt="" width={176} height={176} loading="eager" decoding="async" draggable={false} className="best-rated-photo" />
              <span className="flex flex-1 flex-col gap-0.5 p-2.5">
                <span className="break-words text-[14px] font-extrabold leading-tight text-[#162543]">{i.name}</span>
                <span className="flex flex-wrap items-center gap-1 text-[12px]">
                  <Star className="h-3.5 w-3.5 fill-[#f59e0b] text-[#f59e0b]" aria-hidden />
                  <span className="font-bold text-[#162543]">{i.avg.toFixed(1)}</span>
                  <span className="text-[#6b7a8f]">({i.count} {t(i.count === 1 ? "review" : "reviews")})</span>
                </span>
                <span className="text-[11.5px] leading-snug text-[#6b7a8f]">{[i.category, i.area].filter(Boolean).join(" · ")}</span>
              </span>
            </Link>
          </li>
        ))}
      </ScrollRow>
    </section>
  );
}
