import { ArrowRight, MapPin, Star } from "lucide-react";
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
import { formatBusinessName, nombreVisible } from "@/lib/display-name";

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
      ? [{ key: `p:${p.id}`, kind: "pro" as const, group: `c:${p.categoryId}`, href: `/profesionales/${p.slug}`, name: nombreVisible(p.fullName, p.businessName), photo: p.avatarUrl, avg: p.ratingAvg, count: p.reviewCount, category: getCategoryLabel(p.categoryId, locale), area: p.cantonName || p.provinceName }]
      : []);
    const placeItems: Item[] = places.flat().flatMap((p) => p.photo && p.average != null && p.count > 0
      ? [{ key: `l:${p.slug}`, kind: "place" as const, group: `s:${p.section}`, href: `/negocios/${p.slug}`, name: formatBusinessName(p.name), photo: p.photo, avg: p.average, count: p.count, category: (DIRECTORY_SECTION_LABELS[p.section] as Record<string, string> | undefined)?.[locale] ?? "", area: p.area }]
      : []);
    // Fewest reviews accepted only when needed: with few reviews in the whole app (prod 2026-12-12: 3 accounts with 3+),
    // a section of 1-review accounts beats a hidden one. The score above still ranks more reviews first.
    const strict = pick(proItems, placeItems, 4.5, 5);
    if (strict.length >= 12) return strict;
    const three = pick(proItems, placeItems, 4.5, 3);
    const items = three.length >= 8 ? three : pick(proItems, placeItems, 4.5, 1);
    // A slow search (2.5 s cut) returned [] and that short list stayed cached 30 minutes: the section vanished from
    // the home (owner 2026-12-12). A short list is an error now, so it is not cached and the next visit tries again.
    if (items.length < 4) throw new Error("home-best-rated: short list");
    return items;
  },
  ["home-best-rated-v4"],
  { revalidate: 1800, tags: ["public-professionals"] },
);

/**
 * Directory on only: replaces the brands strip under the hero. A static row (ScrollRow, no drift or autoplay since 2026-12-21) of the
 * best-rated professionals and businesses, real photos only: swipe on phones, arrows on computers.
 */
const lastGood = new Map<string, Item[]>();

export async function HomeBestRated() {
  const locale = await getLocale();
  const t = await getTranslations("landing.bestRated");
  // A slow or failed load (the database busy with a bulk import, 2026-12-14) must not make the section disappear: keep the last
  // good list of this Worker instance and show it until a fresh one loads.
  const items = await loadBestRated(locale).then((list) => { lastGood.set(locale, list); return list; }).catch(() => lastGood.get(locale) ?? ([] as Item[]));
  if (items.length < 4) return null;
  const tRow = await getTranslations("landing.topRated");
  // Owner 2026-12-12: the top 10, a row the person moves (arrows on the title row, swipe on phones), not a moving belt. 2026-12-21 (prod review: the drift looked laggy): STATIC, no drift and no autoplay; swipe on phones, arrows on computers.
  return (
    <section data-home-best-rated className="bg-white pb-3 pt-6" aria-label={t("title")}>
      <ScrollRow center title={<h2 data-b3 className="pr-24 text-left text-[22px] font-extrabold text-[#1a2744] sm:text-3xl">{t("title")}</h2>} prevLabel={tRow("prev")} nextLabel={tRow("next")}>
        {items.slice(0, MAX_ITEMS).map((i, n) => (
          <li key={i.key} {...(n < 6 ? { "data-b3": "", style: { ["--b3" as string]: Math.min(n + 1, 5) } } : {})} className="w-[72%] max-w-[260px] shrink-0 snap-start">
            {/* Owner 2026-12-12: the same card as «Profesionales similares» and «negocios cerca» — photo on top, data below. */}
            <Link href={i.href} prefetch={false} data-home-best-rated-item
              className="ccr-toque group flex h-full flex-col overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
              <span className="relative block aspect-[16/10] overflow-hidden bg-[#dfe8ef]">
                {/* eslint-disable-next-line @next/next/no-img-element -- remote real photo */}
                <img src={i.photo} alt="" loading="eager" decoding="async" draggable={false} className="h-full w-full object-cover" />
                <span className="absolute left-2.5 top-2.5 inline-flex h-7 min-w-7 items-center justify-center rounded-full bg-[#162543]/90 px-2 text-[12.5px] font-extrabold text-white shadow-sm">{n + 1}</span>
                <span aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-black/25 to-transparent" />
              </span>
              <span className="flex flex-col gap-1 p-3.5">
                <span className="break-words text-[15px] font-bold leading-snug text-[#111827] group-hover:text-[#0083b0]">{i.name}</span>
                <span className="flex items-center gap-1 text-[12.5px] text-[#68778d]"><Star aria-hidden className="h-3.5 w-3.5 fill-[#ff9b32] text-[#ff9b32]" /><span className="font-bold text-[#162543]">{i.avg.toFixed(1)}</span>({i.count} {t(i.count === 1 ? "review" : "reviews")})</span>
                {i.category && <span className="text-[12.5px] font-semibold text-[#6b7280]">{i.category}</span>}
                {i.area && <span className="flex min-w-0 items-center gap-1 text-[12.5px] text-[#68778d]"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" /><span>{i.area}</span></span>}
              </span>
            </Link>
          </li>
        ))}
        {/* Owner 2026-12-21: the row ends at #10 (no loop) with a last card to the whole list, best rated first. */}
        <li className="w-[72%] max-w-[260px] shrink-0 snap-start">
          <Link href="/buscar?sortBy=rating" prefetch={false} data-home-best-rated-all
            className="ccr-toque flex h-full min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border border-[#e5e9ee] bg-[#f6fafd] p-5 text-center shadow-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
            <span aria-hidden className="grid h-12 w-12 place-items-center rounded-full bg-white text-[#009FD9] shadow-sm"><ArrowRight className="h-5 w-5" /></span>
            <span className="break-words text-[15px] font-bold leading-snug text-[#162543]">{t("seeAll")}</span>
          </Link>
        </li>
      </ScrollRow>
    </section>
  );
}
