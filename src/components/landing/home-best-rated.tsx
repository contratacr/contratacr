import { MapPin, Star } from "lucide-react";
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
const MIN_ROW = 4;

/** Best rated first: the average pulled toward 4.0 as if it had five more reviews, ties to more reviews. */
const score = (i: Item) => (i.avg * i.count + 20) / (i.count + 5);

/** The top of ONE kind (owner 2026-12-21: professionals and businesses are never one list); a category shown twice is skipped. */
function pick(list: Item[], minRating: number, minCount: number): Item[] {
  const sorted = list.filter((i) => i.avg >= minRating && i.count >= minCount).sort((a, b) => score(b) - score(a) || b.count - a.count);
  const used = new Map<string, number>();
  const out: Item[] = [];
  for (const next of sorted) {
    if (out.length >= MAX_ITEMS) break;
    if ((used.get(next.group) ?? 0) >= MAX_PER_GROUP) continue;
    used.set(next.group, (used.get(next.group) ?? 0) + 1);
    out.push(next);
  }
  return out;
}

/** Fewest reviews accepted only when needed: with few reviews in the whole app (prod 2026-12-12: 3 accounts with 3+),
 * a row of 1-review accounts beats a hidden one. The score above still ranks more reviews first. */
function pickRow(list: Item[]): Item[] {
  const strict = pick(list, 4.5, 5);
  if (strict.length >= MAX_ITEMS) return strict;
  const three = pick(list, 4.5, 3);
  const items = three.length >= 8 ? three : pick(list, 4.5, 1);
  // A row of fewer than 4 is not shown (HomeBestRated).
  return items.length >= MIN_ROW ? items : [];
}

type Rows = { pros: Item[]; places: Item[]; /** When it was computed (ms). */ at: number };

async function computeRows(locale: string): Promise<Rows> {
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
  const rows = { pros: pickRow(proItems), places: pickRow(placeItems), at: Date.now() };
  // Nothing at all is an error, so it is not kept and the next visit tries again. One missing row is kept: it can be real
  // (a base with fewer than 4 businesses that qualify), and throwing here repeated the search on every render of the home.
  // A row missing because its read failed or was cut at 2.5 s is not kept either: outOfTime and the reads mark the
  // request as degraded and cleanCache does not store it (clean-cache-core.ts).
  if (!rows.pros.length && !rows.places.length) throw new Error("home-best-rated: empty");
  return rows;
}

const TAGS = ["public-professionals"];
// Same list for every visitor: kept 30 minutes so the first paint already has its final content.
const loadBestRated = cleanCache(computeRows, ["home-best-rated-v6"], { revalidate: 1800, tags: TAGS });
const PARTIAL_SECONDS = 300;
const loadPartial = cleanCache(computeRows, ["home-best-rated-v6-partial"], { revalidate: PARTIAL_SECONDS, tags: TAGS });

/** A list with only one of the two rows is good for 5 minutes, not 30: the missing row shows soon after it exists. */
async function loadRows(locale: string): Promise<Rows> {
  const rows = await loadBestRated(locale);
  if ((rows.pros.length && rows.places.length) || Date.now() - rows.at < PARTIAL_SECONDS * 1000) return rows;
  return loadPartial(locale).catch(() => rows);
}

/**
 * Directory on only: replaces the brands strip under the hero. A static row (ScrollRow, no drift or autoplay since 2026-12-21) of the
 * best-rated professionals and businesses, real photos only: swipe on phones, arrows on computers. Owner 2026-12-21:
 * never one mixed list: the professionals' row first, then the businesses' row.
 */
const lastGood = new Map<string, Pick<Rows, "pros" | "places">>();

export async function HomeBestRated() {
  const locale = await getLocale();
  const t = await getTranslations("landing.bestRated");
  // A slow or failed load (the database busy with a bulk import, 2026-12-14) must not make the section disappear: keep the last
  // good list of this Worker instance and show it until a fresh one loads.
  const last = lastGood.get(locale);
  const loaded = await loadRows(locale).catch(() => null);
  const rows = { pros: loaded?.pros.length ? loaded.pros : last?.pros ?? [], places: loaded?.places.length ? loaded.places : last?.places ?? [] };
  lastGood.set(locale, rows);
  if (!rows.pros.length && !rows.places.length) return null;
  const tRow = await getTranslations("landing.topRated");
  // Owner 2026-12-12: the top 10, a row the person moves (arrows on the title row, swipe on phones), not a moving belt. 2026-12-21 (prod review: the drift looked laggy): STATIC, no drift and no autoplay; swipe on phones, arrows on computers.
  // Owner 2026-12-21 (later): professionals and businesses never in one list: two rows, professionals first.
  return (
    <section data-home-best-rated className="bg-white pb-3 pt-6" aria-label={t("title")}>
      {rows.pros.length > 0 && <BestRatedRow kind="pros" heading={t("title")} title={rows.places.length > 0 ? t("prosLabel") : undefined} items={rows.pros} reviewLabel={(n) => t(n === 1 ? "review" : "reviews")} prevLabel={tRow("prev")} nextLabel={tRow("next")} />}
      {rows.places.length > 0 && <BestRatedRow kind="places" heading={rows.pros.length > 0 ? undefined : t("title")} title={rows.pros.length > 0 ? t("placesLabel") : undefined} items={rows.places} reviewLabel={(n) => t(n === 1 ? "review" : "reviews")} prevLabel={tRow("prev")} nextLabel={tRow("next")} />}
    </section>
  );
}

/** One title for the section, «Los mejor calificados» (owner 2026-12-22); with both rows, each says what it lists. */
function BestRatedRow({ kind, heading, title, items, reviewLabel, prevLabel, nextLabel }: { kind: "pros" | "places"; heading?: string; title?: string; items: Item[]; reviewLabel: (count: number) => string; prevLabel: string; nextLabel: string }) {
  return (
    <div data-home-best-rated-row={kind} className={kind === "places" ? "mt-6" : undefined}>
      <ScrollRow center title={<div className="pr-24 text-left">{heading && <h2 data-b3 className="text-[22px] font-extrabold text-[#1a2744] sm:text-3xl">{heading}</h2>}{title && <h3 data-b3 className="mt-0.5 text-[16px] font-bold text-[#526277] sm:text-lg">{title}</h3>}</div>} prevLabel={prevLabel} nextLabel={nextLabel}>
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
                <span className="flex items-center gap-1 text-[12.5px] text-[#68778d]"><Star aria-hidden className="h-3.5 w-3.5 fill-[#ff9b32] text-[#ff9b32]" /><span className="font-bold text-[#162543]">{i.avg.toFixed(1)}</span>({i.count} {reviewLabel(i.count)})</span>
                {i.category && <span className="text-[12.5px] font-semibold text-[#6b7280]">{i.category}</span>}
                {i.area && <span className="flex min-w-0 items-center gap-1 text-[12.5px] text-[#68778d]"><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0" /><span>{i.area}</span></span>}
              </span>
            </Link>
          </li>
        ))}
        {/* Owner 2026-12-21 (later): only the top 10, no «Ver todos» card (that list mixed professionals and businesses). */}
      </ScrollRow>
    </div>
  );
}
