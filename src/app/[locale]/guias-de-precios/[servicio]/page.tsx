import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ChevronDown } from "lucide-react";
import { Link, redirect } from "@/i18n/navigation";
import { DirectoryShell } from "@/components/directory/directory-shell";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { DatosEstructurados } from "@/components/seo/datos-estructurados";
import { PriceJobCard } from "@/components/price-guides/price-table";
import { GuideProfessionals, guideProfessionals } from "@/components/price-guides/guide-professionals";
import { acceptsRequests } from "@/lib/data/accepts-requests";
import { ensureServerCategoryCatalog } from "@/lib/data/server-category-catalog";
import { getCategoryGroupId, getCategoryLabel } from "@/lib/data/categories";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { guideBreadcrumbs } from "@/lib/price-guides/breadcrumbs";
import { guideFactors, guideQuestion } from "@/lib/price-guides/copy";
import { dateLabel } from "@/lib/price-guides/format";
import { crDay, notExpired } from "@/lib/price-guides/official-minimum.mjs";
import { PRICE_GUIDES, guideUpdated, money, priceGuideFromSlug, priceGuideId, priceGuidePath, officialInstead, RETIRED_GUIDES } from "@/lib/price-guides/guides";
import { guideQuestions } from "@/lib/price-guides/questions";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { CategoryIcon } from "@/lib/visuals/section-icon";

type Params = { params: Promise<{ locale: string; servicio: string }> };
const COPY = {
  es: {
    index: "Guías de precios", jobs: "Más precios por trabajo",
    referencesNote: "Cuando hay pocos precios publicados, o la mayoría es de una misma zona, damos el precio estimado sin un precio típico.",
    official: "Referencia oficial", officialNote: "Es una tarifa o un mínimo fijado por una institución. No forma parte de los demás precios.", minimo: "Mínimo oficial", tarifa: "Tarifa oficial", validFrom: "rige desde", startsOn: "regirá desde", validTo: "hasta",
    factors: "Qué cambia el precio", how: "Cómo obtuvimos estos precios",
    howBody: [
      "Usamos precios publicados en Costa Rica. No son precios de ContrataCR.",
      "Con suficientes precios, la mitad de ellos está entre los dos montos del estimado y el precio típico es el del centro. Si no alcanzan, el estimado va del más bajo al más alto. Los montos están redondeados.",
      "Ningún cantón, ninguna provincia fuera de la GAM y ningún editor de listas o notas pesa más de la mitad en el precio típico. Si alguno aporta más, contamos solo una parte de sus precios, repartida del más bajo al más alto. Si aun así no alcanzan, no damos un precio típico.",
      "Si un precio se publica como rango, para el precio típico usamos el punto medio. Si indica \"más IVA\", sumamos el 13 %. Muchos precios son \"desde\": el monto final puede ser mayor.",
      "No usamos precios de otros países ni publicaciones de más de tres años.",
      "Son una guía, no una cotización. Confirme el monto y lo que incluye antes de contratar.",
    ],
    professionals: "Ver profesionales de", request: "Publicar una solicitud", more: "Guías relacionadas", all: "Ver todas las guías", questions: "Preguntas frecuentes", pros: "Profesionales y negocios de",
    description: "Precios estimados a partir de precios publicados en Costa Rica.", officialDescription: "Mínimo oficial fijado por una institución, con el enlace a la fuente.",
  },
  en: {
    index: "Price guides", jobs: "More prices by job",
    referencesNote: "When few prices are published, or most are from one area, we give the estimated price without a typical one.",
    official: "Official reference", officialNote: "It is a fee or a minimum set by an institution. It is not part of the other prices.", minimo: "Official minimum", tarifa: "Official fee", validFrom: "in force since", startsOn: "takes effect", validTo: "until",
    factors: "What changes the price", how: "How we got these prices",
    howBody: [
      "We use prices published in Costa Rica. They are not prices of ContrataCR.",
      "With enough prices, half of them fall between the two amounts of the estimate and the typical price is in the middle. Otherwise the estimate goes from the lowest to the highest. Amounts are rounded.",
      "No canton, no province outside the Greater Metropolitan Area and no publisher of lists or articles weighs more than half in the typical price. If one has more, we count only part of its prices, spread from the lowest to the highest. If that is not enough, we give no typical price.",
      "When a price is published as a range, the typical price uses its midpoint. When it says \"plus VAT\", we add 13%. Many prices are \"from\": the final amount can be higher.",
      "We use no prices from other countries and nothing published more than three years ago.",
      "This is a guide, not a quote. Confirm the amount and what it includes before you hire.",
    ],
    professionals: "See professionals:", request: "Post a request", more: "Related guides", all: "See all the guides", questions: "Common questions", pros: "Professionals and businesses:",
    description: "Estimated prices based on prices published in Costa Rica.", officialDescription: "Official minimum set by an institution, with the link to the source.",
  },
} as const;
const copyFor = (locale: string) => COPY[locale as keyof typeof COPY] ?? COPY.es;
const PRIMARY = "ccr-toque inline-flex min-h-12 items-center justify-center rounded-full bg-[#009FD9] px-6 py-2 text-center text-[15px] font-bold leading-5 text-white hover:bg-[#0089bb]";
const SECONDARY = "ccr-toque inline-flex min-h-12 items-center justify-center rounded-full border border-[#e5e7eb] bg-white px-6 py-2 text-center text-[15px] font-bold leading-5 text-[#162543] hover:bg-[#f3f4f6]";

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const [{ locale, servicio }] = await Promise.all([params, ensureServerCategoryCatalog()]);
  const guide = priceGuideFromSlug(servicio);
  if (!guide) return {};
  return metadatosDePantalla({ locale, ruta: priceGuidePath(guide.service), imagen: priceGuidePath(guide.service), titulo: `${guideQuestion(guide.service, locale)} | ContrataCR`, descripcion: `${getCategoryLabel(guide.service, locale)}. ${copyFor(locale)[guide.jobs.every(officialInstead) ? "officialDescription" : "description"]}` });
}

export default async function PriceGuidePage({ params }: Params) {
  const [{ locale, servicio }] = await Promise.all([params, ensureServerCategoryCatalog()]);
  const guide = priceGuideFromSlug(servicio);
  if (!guide) {
    const id = priceGuideId(servicio);
    // Published before, and left without prices: its address leads to who does that work.
    if (RETIRED_GUIDES.includes(id)) redirect({ href: rutaDeBusqueda({ categoria: id }), locale });
    notFound();
  }
  const c = copyFor(locale), en = locale === "en", name = getCategoryLabel(guide.service, locale), question = guideQuestion(guide.service, locale);
  // The jobs with a typical price come first in the data, so the first card is the best supported figure of the service.
  const [first, ...rest] = guide.jobs;
  const estimated = guide.jobs.filter((j) => !officialInstead(j));
  const hasReference = estimated.some((j) => j.level === "reference");
  const today = crDay(), officialList = notExpired(guide.official, today);
  const factors = guideFactors(guide.service, locale);
  const group = getCategoryGroupId(guide.service);
  const others = PRICE_GUIDES.filter((g) => g.service !== guide.service && getCategoryGroupId(g.service) === group);
  const questions = guideQuestions(guide, en);
  const pros = await guideProfessionals(guide.service);
  const actions = (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
      {acceptsRequests(guide.service) && <Link href={`/publicar-solicitud?categoria=${encodeURIComponent(guide.service)}`} prefetch={false} data-price-guide-request className={PRIMARY}>{c.request}</Link>}
      <Link href={rutaDeBusqueda({ categoria: guide.service })} prefetch={false} data-price-guide-professionals className={SECONDARY}>{c.professionals} {name}</Link>
    </div>
  );
  return (
    <DirectoryShell footer="full" section={{ title: c.index }}>
      <SectionHeaderTitle title={c.index} fallbackHref="/guias-de-precios" tambienEnLaWeb />
      <DatosEstructurados datos={guideBreadcrumbs(locale, [{ name: c.index, path: "/guias-de-precios" }, { name, path: priceGuidePath(guide.service) }])} />
      <DatosEstructurados datos={{ "@context": "https://schema.org", "@type": "FAQPage", mainEntity: questions.map(({ q, a, link }) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: link ? `${a} ${link.name}: ${link.url}` : a } })) }} />
      <main id="contenido" data-price-guide-page={guide.service} className="mx-auto max-w-3xl space-y-9 px-4 pb-12 pt-5 text-[#162543] sm:pt-10">
        <header>
          <nav aria-label={en ? "Breadcrumbs" : "Migas de pan"} className="mb-3 hidden text-[14px] text-[#52627a] lg:block">
            <Link href="/guias-de-precios" className="font-semibold text-[#007aa0] hover:underline">{c.index}</Link> <span aria-hidden>›</span> {name}
          </nav>
          <div className="flex items-start gap-3 sm:gap-4">
            <CategoryIcon id={guide.service} size="lg" className="mt-0.5" />
            <div className="min-w-0 flex-1">
              <h1 className="break-words text-[26px] font-extrabold leading-tight sm:text-4xl">{question}</h1>
            </div>
          </div>
          <div className="mt-5"><PriceJobCard job={first} en={en} featured updated={guideUpdated(guide)}>{actions}</PriceJobCard></div>
          {hasReference && <p className="mt-3 text-[14px] leading-5 text-[#52627a]">{c.referencesNote}</p>}
        </header>
        {factors.length > 0 && (
          <section aria-labelledby="guia-factores">
            <h2 id="guia-factores" className="mb-2 text-xl font-extrabold">{c.factors}</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-[16px] leading-7 text-[#334155]">{factors.map((f) => <li key={f}>{f}</li>)}</ul>
          </section>
        )}
        {rest.length > 0 && (
          <section aria-labelledby="guia-precios" data-price-more-jobs>
            <h2 id="guia-precios" className="mb-3 text-xl font-extrabold">{c.jobs}</h2>
            <div className="space-y-3">{rest.map((job) => <PriceJobCard key={job.id} job={job} en={en} />)}</div>
          </section>
        )}
        {officialList.length > 0 && (
          <section aria-labelledby="guia-oficial" data-price-official>
            <h2 id="guia-oficial" className="text-xl font-extrabold">{c.official}</h2>
            <p className="mb-3 mt-1 text-[15px] leading-6 text-[#52627a]">{c.officialNote}</p>
            <ul className="space-y-3">
              {officialList.map((o) => (
                <li key={`${o.es} ${o.validFrom ?? ""}`} className="text-[15px] leading-6">
                  <span className="font-semibold">{o[en ? "en" : "es"]}.</span> {c[o.kind]}: <span className="font-bold tabular-nums">{money(o.low, "CRC", en)}{o.high ? ` ${en ? "to" : "a"} ${money(o.high, "CRC", en)}` : ""}</span> {o[en ? "unitEn" : "unitEs"]}. {o.noteEs ? `${o[en ? "noteEn" : "noteEs"]} ` : ""}<a href={o.url} target="_blank" rel="noopener nofollow" className="font-semibold text-[#007aa0] underline underline-offset-2">{o[en ? "sourceEn" : "sourceEs"]}</a>{o.validFrom ? `, ${o.validFrom > today ? c.startsOn : c.validFrom} ${dateLabel(o.validFrom, en)}` : ""}{o.validTo ? ` ${c.validTo} ${dateLabel(o.validTo, en)}` : ""}.
                </li>
              ))}
            </ul>
          </section>
        )}
        <GuideProfessionals title={`${c.pros} ${name}`} list={pros} service={guide.service} />
        <section aria-labelledby="guia-preguntas" data-price-questions>
          <h2 id="guia-preguntas" className="mb-1 text-xl font-extrabold">{c.questions}</h2>
          <div className="divide-y divide-[#e5e9ee]">
            {questions.map(({ q, a, link }) => (
              <details key={q} className="group">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 py-3 text-[16px] font-semibold leading-6 [&::-webkit-details-marker]:hidden"><span className="min-w-0 break-words">{q}</span><ChevronDown className="h-5 w-5 shrink-0 text-[#52627a] group-open:rotate-180" aria-hidden /></summary>
                <p className="pb-4 text-[16px] leading-7 text-[#334155]">{a}{link && <> <a href={link.url} target="_blank" rel="noopener nofollow" className="font-semibold text-[#007aa0] underline underline-offset-2">{link.name}</a></>}</p>
              </details>
            ))}
          </div>
        </section>
        {estimated.length > 0 && <section aria-labelledby="guia-metodo" data-price-method>
          <h2 id="guia-metodo" className="mb-2 text-xl font-extrabold">{c.how}</h2>
          <div className="space-y-3 text-[16px] leading-7 text-[#334155]">{c.howBody.map((p) => <p key={p}>{p}</p>)}</div>
        </section>}
        {actions}
          <section aria-label={c.more} data-price-guides-related>
            {others.length > 0 && <h2 className="mb-2 text-xl font-extrabold">{c.more}</h2>}
            <ul className="grid gap-2 sm:grid-cols-2">
              {others.map((g) => (
                <li key={g.service}>
                  <Link href={priceGuidePath(g.service)} prefetch={false} className="ccr-toque flex h-full min-h-[56px] items-center gap-3 rounded-2xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] font-semibold leading-5 hover:bg-[#f8fbfd]">
                    <CategoryIcon id={g.service} size="sm" /><span className="min-w-0 flex-1 break-words">{getCategoryLabel(g.service, locale)}</span>
                  </Link>
                </li>
              ))}
            </ul>
            <Link href="/guias-de-precios" prefetch={false} className="mt-2 inline-flex min-h-11 items-center text-[15px] font-semibold text-[#007aa0] hover:underline">{c.all}</Link>
          </section>
      </main>
    </DirectoryShell>
  );
}
