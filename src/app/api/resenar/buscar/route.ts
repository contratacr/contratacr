import { enforceRateLimit } from "@/lib/rate-limit";
import { searchProfessionals } from "@/lib/queries/professionals";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { getCategoryLabel } from "@/lib/data/categories";

export const dynamic = "force-dynamic";

const plain = (value: string) => value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

// «¿A quién quiere reseñar?» (owner 2026-12-31): professionals by name. The same public list as the search (so hidden,
// banned or resting accounts stay out); businesses of the directory are answered by /api/negocio/buscar.
export async function GET(request: Request) {
  const limited = await enforceRateLimit(request, "review-name-lookup", 60, 60_000);
  if (limited) return limited;
  const url = new URL(request.url);
  const words = plain(url.searchParams.get("q") ?? "").split(" ").filter((w) => w.length >= 2).slice(0, 5);
  if (!words.length) return Response.json({ items: [] });
  const locale = url.searchParams.get("locale") === "en" ? "en" : "es";
  const items = (await searchProfessionals({}))
    .filter((p) => { const name = plain(`${p.fullName ?? ""} ${p.businessName ?? ""}`); return words.every((w) => name.includes(w)); })
    .slice(0, 8)
    .map((p) => ({ slug: p.slug, name: getProfessionalDisplayName(p.fullName, p.businessName).primaryDesktop, section: p.categoryId ? getCategoryLabel(p.categoryId, locale) : "" }));
  return Response.json({ items }, { headers: { "Cache-Control": "no-store" } });
}
