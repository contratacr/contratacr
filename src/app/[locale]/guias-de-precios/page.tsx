import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { DirectoryShell } from "@/components/directory/directory-shell";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { DatosEstructurados } from "@/components/seo/datos-estructurados";
import { dateLabel, unitLabel } from "@/components/price-guides/price-table";
import { CATEGORY_GROUPS, getCategoryLabel, getCategoryGroupId, getCategoryGroupLabel } from "@/lib/data/categories";
import { PRICE_GUIDES, PRICE_GUIDES_UPDATED, money, priceGuidePath, type PriceGuide } from "@/lib/price-guides/guides";
import { guideBreadcrumbs } from "@/lib/price-guides/breadcrumbs";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { CategoryIcon } from "@/lib/visuals/section-icon";

// Index of the price guides (owner 2026-12-22): the services that have one, by category. Static data, no database.
const COPY = {
  es: { title: "Guías de precios", h1: "¿Cuánto cuesta un servicio en Costa Rica?", intro: "Precios publicados por negocios y medios de Costa Rica, con el enlace a cada fuente.", updated: "Actualizado el", reference: "Precios de referencia", typical: "Precio típico" },
  en: { title: "Price guides", h1: "How much does a service cost in Costa Rica?", intro: "Prices published by businesses and media in Costa Rica, with a link to every source.", updated: "Updated on", reference: "Reference prices", typical: "Typical price" },
} as const;
const copyFor = (locale: string) => COPY[locale as keyof typeof COPY] ?? COPY.es;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const c = copyFor(locale);
  return metadatosDePantalla({ locale, ruta: "/guias-de-precios", titulo: `${c.title} | ContrataCR`, descripcion: c.intro });
}

function summary(guide: PriceGuide, locale: string) {
  const c = copyFor(locale), en = locale === "en", job = guide.jobs[0];
  return job.level === "range" ? `${c.typical}: ${money(job.typical, job.currency)} ${unitLabel(job.unit, en)} (${job[en ? "en" : "es"]})` : c.reference;
}

export default async function PriceGuidesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  const c = copyFor(locale), en = locale === "en";
  const order = CATEGORY_GROUPS.map((g) => g.id);
  const byGroup = new Map<string, PriceGuide[]>();
  for (const g of PRICE_GUIDES) { const id = getCategoryGroupId(g.service) ?? "otras"; byGroup.set(id, [...(byGroup.get(id) ?? []), g]); }
  const groups = [...byGroup].sort(([a], [b]) => order.indexOf(a) - order.indexOf(b));
  return (
    <DirectoryShell footer="full" section={{ title: c.title }}>
      <SectionHeaderTitle title={c.title} fallbackHref="/" tambienEnLaWeb />
      <DatosEstructurados datos={guideBreadcrumbs(locale, [{ name: c.title, path: "/guias-de-precios" }])} />
      <main id="contenido" data-price-guides className="mx-auto max-w-3xl px-4 pb-12 pt-5 text-[#162543] sm:pt-10">
        <h1 className="text-[26px] font-extrabold leading-tight sm:text-4xl">{c.h1}</h1>
        <p className="mt-3 text-[16px] leading-7 text-[#52627a]">{c.intro}</p>
        <p className="mt-1 text-[14px] text-[#52627a]">{c.updated} {dateLabel(PRICE_GUIDES_UPDATED, en)}</p>
        {groups.map(([id, guides]) => (
          <section key={id} aria-labelledby={`guias-${id}`} data-price-guides-group={id} className="mt-8">
            <h2 id={`guias-${id}`} className="mb-3 text-xl font-extrabold">{getCategoryGroupLabel(id, locale)}</h2>
            <ul className="space-y-2">
              {guides.map((guide) => (
                <li key={guide.service}>
                  <Link href={priceGuidePath(guide.service)} data-price-guide={guide.service} className="ccr-toque flex min-h-[60px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3 hover:bg-[#f8fbfd]">
                    <CategoryIcon id={guide.service} size="sm" />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-[15px] font-semibold leading-5">{getCategoryLabel(guide.service, locale)}</span>
                      <span className="mt-0.5 block text-[14px] leading-5 tabular-nums text-[#52627a]">{summary(guide, locale)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </main>
    </DirectoryShell>
  );
}
