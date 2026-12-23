import { NextRequest, NextResponse } from "next/server";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import {
  searchCategories,
  categoryLabelSearchScore,
  getCategoryLabel,
  normalizeText,
  resolveCategoryIntent,
  searchTextScore,
} from "@/lib/data/categories";
import { DIRECTORY_SECTION_LABELS } from "@/lib/search/directory-search";
import { dedupeSuggestionsByConcept } from "@/lib/search/suggestion-dedupe";

const SUPABASE_CONFIGURED =
  !!process.env.NEXT_PUBLIC_SUPABASE_URL && !!process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

export type SearchSuggestion =
  | { type: "category"; id: string; label: string };

// Autocomplete for public service search bars. Keep suggestions focused on
// services: professional names would become long, incomplete and inconsistent as
// the marketplace grows.
//
// IMPORTANT: the static `searchCategories()` taxonomy lives in code; the DYNAMIC
// overlay of admin-approved custom categories is loaded CLIENT-SIDE (via
// `useCustomCategories`) and is therefore EMPTY on the server. So this endpoint
// reads the published catalogue (approved-catalog-cache.ts, the same source
// `/api/categories/approved` exposes, renewed by every admin edit) — otherwise the home
// search would miss newly-approved categories that the other searches already show.
export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim();
  const locale = url.searchParams.get("locale") ?? "es";
  if (q.length < 2) return NextResponse.json({ suggestions: [] });

  const norm = normalizeText(q);

  // Load the operational catalogue before resolving synonyms. A cold API
  // process otherwise knows only fixed services, unlike the browser registry.
  await ensureServerCategoryCatalog();

  // 1. Matching service categories and their reviewed synonyms, localized.
  const inferredCat = resolveCategoryIntent(q, locale);
  const dbCategoryLabels = new Map<string, { label: string; labelEn?: string }>();
  if (SUPABASE_CONFIGURED) {
    try {
      // The snapshot kept in Cloudflare: typing never reads the database, and a rename shows at once.
      const { getApprovedCatalog } = await import("@/lib/data/approved-catalog-cache");
      for (const row of (await getApprovedCatalog()).categories) dbCategoryLabels.set(row.id, { label: row.label, labelEn: row.labelEn });
    } catch (err) {
      console.error("[GET /api/search/suggestions] categories lookup failed:", err);
    }
  }
  const categoryLabel = (id: string) => {
    const dbLabel = dbCategoryLabels.get(id);
    if (dbLabel) return locale === "en" && dbLabel.labelEn ? dbLabel.labelEn : dbLabel.label;
    return getCategoryLabel(id, locale);
  };
  const matches = searchCategories(q, locale);
  // Natural requests still benefit from intent resolution. A literal name
  // match must retain the shared autocomplete order instead of being displaced
  // by an inferred synonym ("Flete": Mudanzas used to precede Fletes y carga).
  const hasLiteralName = matches.some((item) => categoryLabelSearchScore(item, q, locale) > 0);
  const orderedCats = inferredCat && !hasLiteralName
    ? [inferredCat, ...matches.filter((item) => item.id !== inferredCat.id)]
    : [...matches, ...(inferredCat && !matches.some((item) => item.id === inferredCat.id) ? [inferredCat] : [])];
  const staticCats: SearchSuggestion[] = orderedCats
    .slice(0, 6)
    .map((c) => ({ type: "category", id: c.id, label: categoryLabel(c.id) }));

  // 1b. Matching admin-managed categories of that catalogue, so newly approved
  //     services and label overrides appear here just like in the other searches.
  const customCats: SearchSuggestion[] = [];
  const customIds: string[] = [];
  if (SUPABASE_CONFIGURED) {
    try {
      const seen = new Set(staticCats.map((c) => (c.type === "category" ? c.id : "")));
      const scoredCustoms: Array<{ id: string; label: string; score: number }> = [];
      for (const [id, labels] of dbCategoryLabels) {
        const label = locale === "en" && labels.labelEn ? labels.labelEn : labels.label;
        if (!id || !label || seen.has(id)) continue;
        const score = Math.max(
          searchTextScore(label, norm, 120, 90, 55),
          labels.labelEn ? searchTextScore(labels.labelEn, norm, 120, 90, 55) : 0,
        );
        if (score <= 0) continue;
        scoredCustoms.push({ id, label, score });
      }
      scoredCustoms.sort((a, b) => b.score - a.score || a.label.localeCompare(b.label));
      for (const { id, label } of scoredCustoms) {
        seen.add(id);
        customIds.push(id);
        customCats.push({ type: "category", id, label });
      }
    } catch (err) {
      console.error("[GET /api/search/suggestions] approved categories lookup failed:", err);
    }
  }

  const nombresDeDirectorio = new Set(Object.values(DIRECTORY_SECTION_LABELS).flatMap((l) => [normalizeText(l.es), normalizeText(l.en)]));
  const categorySuggestions: SearchSuggestion[] = dedupeSuggestionsByConcept(
    [...staticCats, ...customCats],
    (c) => c.label,
    (c) => nombresDeDirectorio.has(normalizeText(c.label)),
  ).slice(0, 6);

  return NextResponse.json({
    suggestions: categorySuggestions.slice(0, 8),
  });
}
