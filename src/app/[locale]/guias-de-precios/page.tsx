import type { Metadata } from "next";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { DirectoryShell } from "@/components/directory/directory-shell";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { DatosEstructurados } from "@/components/seo/datos-estructurados";
import { GuideSearch, type GuideSearchItem } from "@/components/price-guides/guide-search";
import { dateLabel } from "@/lib/price-guides/format";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { getAllCategoryGroups, getCategoryLabel, getCategoryGroupId, getCategoryGroupLabel } from "@/lib/data/categories";
import { unitLabel } from "@/lib/price-guides/format";
import { PRICE_GUIDES, PRICE_GUIDES_UPDATED, money, officialInstead, officialText, priceGuidePath, type PriceGuide, type PriceJob } from "@/lib/price-guides/guides";
import { guideBreadcrumbs } from "@/lib/price-guides/breadcrumbs";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { CategoryIcon } from "@/lib/visuals/section-icon";

// Index of the price guides (owner 2026-12-22): the services that have one, by category. Static data, no database.
const COPY = {
  es: { title: "Guías de precios", h1: "¿Cuánto cuesta un servicio en Costa Rica?", intro: "Precios estimados a partir de precios publicados en Costa Rica.", updated: "Actualizado el", reference: "Precios estimados", typical: "Precio típico", jobs: ["trabajo", "trabajos"], top: "Trabajos con más precios", request: "Publicar una solicitud" },
  en: { title: "Price guides", h1: "How much does a service cost in Costa Rica?", intro: "Estimated prices based on prices published in Costa Rica.", updated: "Updated on", reference: "Estimated prices", typical: "Typical price", jobs: ["job", "jobs"], top: "Jobs with the most prices", request: "Post a request" },
} as const;
const copyFor = (locale: string) => COPY[locale as keyof typeof COPY] ?? COPY.es;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const c = copyFor(locale);
  return metadatosDePantalla({ locale, ruta: "/guias-de-precios", imagen: "/guias-de-precios", titulo: `${c.title} | ContrataCR`, descripcion: c.intro });
}

/** The first job already opens the page; the others go straight to their card. */
const enLaGuia = (guide: PriceGuide, id: string) => guide.jobs[0]?.id === id ? priceGuidePath(guide.service) : `${priceGuidePath(guide.service)}#${id}`;

const jobDetail = (job: PriceJob, locale: string) => {
  const official = officialInstead(job);
  if (official) return officialText(official, locale === "en");
  return job.level === "range"
    ? `${copyFor(locale).typical}: ${money(job.typical, job.currency, locale === "en")} ${unitLabel(job.unit, locale === "en")}` : copyFor(locale).reference;
};

/** Row of a service: its first typical price, or how many jobs have published prices. */
function guideDetail(guide: PriceGuide, locale: string) {
  const [first] = guide.jobs, n = guide.jobs.length, c = copyFor(locale), en = locale === "en";
  if (guide.jobs.every(officialInstead)) return jobDetail(first, locale);
  return first.level === "range" && !officialInstead(first) ? `${jobDetail(first, locale)} · ${first[en ? "en" : "es"]}` : `${c.reference}: ${n} ${c.jobs[n === 1 ? 0 : 1]}`;
}

/** First block of the index: one job with a typical price per service, most sources first. We have no visit figures, so it does not say "popular". */
const TOP_JOBS = PRICE_GUIDES.flatMap((guide) => guide.jobs.filter((job) => job.level === "range" && !officialInstead(job)).slice(0, 1).map((job) => ({ guide, job }))).sort((a, b) => b.job.count - a.job.count).slice(0, 6);

export default async function PriceGuidesPage({ params }: { params: Promise<{ locale: string }> }) {
  const [{ locale }] = await Promise.all([params, ensureServerCategoryCatalog()]);
  const c = copyFor(locale), en = locale === "en";
  const order = getAllCategoryGroups().map((g) => g.id);
  const place = (id: string) => (order.indexOf(id) + order.length + 1) % (order.length + 1); // unknown groups last
  const byGroup = new Map<string, PriceGuide[]>();
  for (const g of PRICE_GUIDES) { const id = getCategoryGroupId(g.service) ?? "otras"; byGroup.set(id, [...(byGroup.get(id) ?? []), g]); }
  const groups = [...byGroup].sort(([a], [b]) => place(a) - place(b));
  const jobName = (job: PriceJob) => job[en ? "en" : "es"];
  const items: GuideSearchItem[] = PRICE_GUIDES.flatMap((g) => g.jobs.map((job) => ({ key: `${g.service}-${job.id}`, href: enLaGuia(g, job.id), service: getCategoryLabel(g.service, locale), job: jobName(job), detail: jobDetail(job, locale) })));
  return (
    <DirectoryShell footer="full" section={{ title: c.title }}>
      <SectionHeaderTitle title={c.title} fallbackHref="/" tambienEnLaWeb />
      <DatosEstructurados datos={guideBreadcrumbs(locale, [{ name: c.title, path: "/guias-de-precios" }])} />
      <main id="contenido" data-price-guides className="mx-auto max-w-5xl px-4 pb-12 pt-5 text-[#162543] sm:pt-10">
        <h1 className="text-[26px] font-extrabold leading-tight sm:text-4xl">{c.h1}</h1>
        <p className="mt-3 text-[16px] leading-7 text-[#52627a]">{c.intro}</p>
        <p className="mt-1 text-[14px] text-[#52627a]">{c.updated} {dateLabel(PRICE_GUIDES_UPDATED, en)}</p>
        <GuideSearch items={items} en={en}>
        <section aria-labelledby="guias-destacadas" data-price-guides-top className="mt-8">
          <h2 id="guias-destacadas" className="mb-3 text-xl font-extrabold">{c.top}</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {TOP_JOBS.map(({ guide, job }) => (
              <li key={`${guide.service}-${job.id}`}>
                <Link href={enLaGuia(guide, job.id)} prefetch={false} data-price-top-job={job.id} className="ccr-toque flex h-full items-start gap-3 rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm hover:bg-[#f8fbfd]">
                  <CategoryIcon id={guide.service} size="md" />
                  <span className="min-w-0 flex-1 break-words">
                    <span className="block text-[15px] font-semibold leading-5">{jobName(job)}</span>
                    {job.level === "range" && <span className="mt-1.5 block leading-6 tabular-nums"><span className="text-[19px] font-extrabold">{money(job.typical, job.currency, en)}</span> <span className="text-[14px] text-[#52627a]">{unitLabel(job.unit, en)}</span></span>}
                    <span className="block text-[13px] leading-5 tabular-nums text-[#52627a]">{c.typical}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
        {groups.map(([id, guides]) => (
          <section key={id} aria-labelledby={`guias-${id}`} data-price-guides-group={id} className="mt-8">
            <h2 id={`guias-${id}`} className="mb-3 text-xl font-extrabold">{getCategoryGroupLabel(id, locale)}</h2>
            <ul className="grid gap-2 md:grid-cols-2">
              {guides.map((guide) => (
                <li key={guide.service}>
                  <Link href={priceGuidePath(guide.service)} data-price-guide={guide.service} className="ccr-toque flex h-full min-h-[60px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3 hover:bg-[#f8fbfd]">
                    <CategoryIcon id={guide.service} size="sm" />
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-[15px] font-semibold leading-5">{getCategoryLabel(guide.service, locale)}</span>
                      <span className="mt-0.5 block text-[14px] leading-5 tabular-nums text-[#52627a]">{guideDetail(guide, locale)}</span>
                    </span>
                    <ChevronRight className="h-4 w-4 shrink-0 text-[#b6c4d4]" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        </GuideSearch>
        <Link href="/publicar-solicitud" prefetch={false} data-price-guides-request className="ccr-toque mt-8 flex min-h-12 items-center justify-center rounded-full bg-[#0083b0] px-6 py-2 text-center text-[15px] font-bold leading-5 text-white hover:bg-[#00749d] sm:inline-flex">{c.request}</Link>
      </main>
    </DirectoryShell>
  );
}
