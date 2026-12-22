import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { ChevronRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { FooterSoloWeb } from "@/components/landing/footer-solo-web";
import { LoadFailed } from "@/components/error/load-failed";
import { ProfessionalCard } from "@/components/professionals/professional-card";
import { SaveableCard } from "@/components/professionals/save-button";
import { PlaceCard } from "@/components/directory/place-card";
import { ProfessionalCardSkeleton, SearchCardContactBoundary } from "@/components/search/professional-card-loading";
import { loadZoneBusinessMix } from "@/components/search/businesses-block";
import { ContactAvailabilityProvider } from "@/hooks/use-profesional-con-app";
import { getCantonBySlugOrId, getProvinceBySlugOrId, nombreDeLugar, type Canton, type Province } from "@/lib/data/cr-geography";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { cardData, resolveSearchResults } from "@/lib/search/query-core";
import { redactContactEnListado } from "@/lib/contact/redact";
import { metadatosDePantalla } from "@/lib/seo/alternates";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { perfilesBloqueadosPor } from "@/lib/queries/bloqueos";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { directorySectionHref, directorySectionLabel } from "@/lib/search/directory-search";

/**
 * «Ver todo en {provincia}» de la portada (owner 2026-12-21): TODO lo de la zona, en dos secciones y en este orden:
 * los profesionales (las mismas tarjetas de la búsqueda, y «Ver todos los profesionales» a la búsqueda por provincia) y
 * los negocios (las mismas filas de lugares, y sus categorías filtradas por la provincia). Antes el enlace abría la
 * búsqueda de profesionales con unos pocos negocios intercalados.
 *
 * Carga: la página pinta de inmediato su encabezado y un esqueleto por sección (las mismas filas de la búsqueda); cada
 * sección llega por su cuenta (Suspense), así una sección lenta no detiene a la otra. Ninguna sección cambia de alto
 * al llegar más que lo que ocupan sus filas reales.
 *
 * `?canton=<slug|id>` (2026-12-21): lo mismo para un cantón de la provincia (los cantones de «Busque por zona» de la
 * portada). Un cantón que no es de la provincia se ignora (queda la provincia).
 */
export const dynamic = "force-dynamic";

const SHOWN = 6;

type Params = Promise<{ locale: string; provincia: string }>;
type Query = Promise<{ canton?: string | string[] }>;

/** The zone of the URL: a province and, optionally, one of its cantons. */
function zoneOf(provincia: string, canton: string | string[] | undefined) {
  const province = getProvinceBySlugOrId(decodeURIComponent(provincia).toLowerCase());
  if (!province) return null;
  const cantonValue = Array.isArray(canton) ? canton[0] : canton;
  const cantonFound = cantonValue ? getCantonBySlugOrId(province, cantonValue) : undefined;
  return { province, canton: cantonFound, name: nombreDeLugar(cantonFound, province) };
}

export async function generateMetadata({ params, searchParams }: { params: Params; searchParams: Query }): Promise<Metadata> {
  const [{ locale, provincia }, { canton }] = await Promise.all([params, searchParams]);
  const zone = zoneOf(provincia, canton);
  if (!zone) return {};
  const t = await getTranslations({ locale, namespace: "landing.zones" });
  const cantonQuery = zone.canton ? `?canton=${zone.canton.slug ?? zone.canton.id}` : "";
  return metadatosDePantalla({
    locale,
    ruta: `/zona/${zone.province.slug}${cantonQuery}`,
    titulo: `${t("pageTitle", { province: zone.name })} | ContrataCR`,
    descripcion: t("pageDesc", { province: zone.name }),
  });
}

export default async function ZonePage({ params, searchParams }: { params: Params; searchParams: Query }) {
  const [{ locale, provincia }, { canton: cantonParam }] = await Promise.all([params, searchParams]);
  const zone = zoneOf(provincia, cantonParam);
  if (!zone) notFound();
  const { province, canton } = zone;
  const t = await getTranslations({ locale, namespace: "landing.zones" });
  const title = t("pageTitle", { province: zone.name });
  const sections = sitemapSections().map((s) => s.section as string);

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <LandingNavbar seccionInicial={{ title }} />
      <SectionHeaderTitle title={title} fallbackHref="/" tambienEnLaWeb />
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      <main id="contenido" data-zone-page={province.id} data-zone-canton={canton?.id} className="mx-auto w-full max-w-3xl flex-1 pb-12 pt-4 lg:pt-8">
        <h1 className="hidden px-4 text-2xl font-extrabold text-[#1A2744] lg:block">{title}</h1>

        <section data-zone-section="pros" aria-labelledby="zona-profesionales" className="mt-2 lg:mt-6">
          <h2 id="zona-profesionales" className="px-4 text-lg font-extrabold text-[#1A2744]">{t("prosIn", { province: zone.name })}</h2>
          <Suspense fallback={<SectionSkeleton />}>
            <ProsSection province={province} canton={canton} locale={locale} />
          </Suspense>
        </section>

        {sections.length > 0 && (
          <section data-zone-section="businesses" aria-labelledby="zona-negocios" className="mt-8 border-t-4 border-[#f6f8fb] pt-6 lg:border-t-0">
            <h2 id="zona-negocios" className="px-4 text-lg font-extrabold text-[#1A2744]">{t("companiesIn", { province: zone.name })}</h2>
            <Suspense fallback={<SectionSkeleton withCount={false} />}>
              <BusinessesSection province={province} canton={canton} locale={locale} sections={sections} />
            </Suspense>
            {/* There is no single search of every business: the way to all of them is their categories, filtered by the province. */}
            <div className="px-4 pt-4">
              <p className="text-sm font-bold text-[#1A2744]">{t("viewAllCompanies")}</p>
              <ul className="mt-2 flex flex-wrap gap-2">
                {sections.map((section) => (
                  <li key={section}>
                    <Link href={directorySectionHref(section, "", { provinceId: province.id, cantonId: canton?.id })} className="inline-flex min-h-10 items-center rounded-full border border-[#d7e2ea] bg-white px-4 text-sm font-semibold text-[#1A2744] transition-colors hover:border-[#009FD9] hover:text-[#007fae]">
                      {directorySectionLabel(section, locale)}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        )}
      </main>
      <FooterSoloWeb />
    </div>
  );
}

/** The count line (professionals only: the businesses have no real total) and SHOWN rows of the search's own loading card: what each section is while its results are on the way. */
function SectionSkeleton({ withCount = true }: { withCount?: boolean }) {
  return (
    <div role="status" aria-busy="true">
      {withCount && <div className="px-4 pt-1"><div className="h-5 w-32 animate-pulse rounded bg-[#eef2f6]" /></div>}
      <div className="mt-2 flex flex-col gap-1.5 lg:gap-3">
        {Array.from({ length: SHOWN }, (_, n) => <ProfessionalCardSkeleton key={n} />)}
      </div>
    </div>
  );
}

function CountLine({ text }: { text: string }) {
  return <p className="h-5 px-4 pt-1 text-sm leading-5 text-[#526277]">{text}</p>;
}

async function ProsSection({ province, canton, locale }: { province: Province; canton?: Canton; locale: string }) {
  const zoneName = nombreDeLugar(canton, province);
  const t = await getTranslations({ locale, namespace: "landing.zones" });
  const viewerPromise = createClient().then((supabase) => safeGetUser(supabase)).catch(() => null);
  const [viewer, resolved] = await Promise.all([viewerPromise, resolveSearchResults({ provincia: province.id, ...(canton ? { canton: canton.id } : {}) }).catch(() => null)]);
  if (!resolved) return <LoadFailed className="justify-start px-4 py-8" />;
  const blocked = await perfilesBloqueadosPor(viewer?.id).catch(() => new Set<string>());
  const all = blocked.size ? resolved.ordered.filter((pro) => !blocked.has(String(pro.profileId ?? ""))) : resolved.ordered;
  const shown = all.slice(0, SHOWN);
  const viewerProfileId = viewer?.id;
  const searchHref = rutaDeBusqueda({ provincia: province.id, ...(canton ? { canton: canton.id } : {}) });
  const searchedPlace = { provinceId: province.id, provinceName: province.name, ...(canton ? { cantonId: canton.id, cantonName: canton.name } : {}) };
  if (shown.length === 0) return <CountLine text={t("noProsYetIn", { province: zoneName })} />;
  return (
    <>
      <CountLine text={t("prosCount", { count: all.length })} />
      <div className="mt-2 flex flex-col gap-1.5 lg:gap-3">
        {/* Contact buttons are completed by the browser (skeleton pills), as in the search. */}
        <ContactAvailabilityProvider viewerId={viewerProfileId ?? ""} values={{}} resolvedAt={0}>
          {shown.map((pro, i) => (
            <div key={pro.id} data-pro-id={pro.id} className="ccr-search-card-slot relative w-full lg:rounded-2xl">
              <SearchCardContactBoundary professionalId={pro.id}>
                <SaveableCard pro={pro} isOwn={!!viewerProfileId && viewerProfileId === pro.profileId}>
                  <ProfessionalCard
                    professional={redactContactEnListado(cardData(pro))}
                    viewerProfileId={viewerProfileId}
                    rank={i + 1}
                    searchedPlace={searchedPlace}
                    searchReturnHref={`/zona/${province.slug}${canton ? `?canton=${canton.slug ?? canton.id}` : ""}`}
                  />
                </SaveableCard>
              </SearchCardContactBoundary>
            </div>
          ))}
        </ContactAvailabilityProvider>
      </div>
      <SeeAll href={searchHref} label={t("viewAllPros")} />
    </>
  );
}

async function BusinessesSection({ province, canton, locale, sections }: { province: Province; canton?: Canton; locale: string; sections: string[] }) {
  const mix = await loadZoneBusinessMix(sections, locale, { provinceId: province.id, cantonId: canton?.id });
  // A failed or late read is not «0 negocios»; a zone with none shows nothing. The section links stay in both.
  if (!mix) return null;
  if (mix.failed) return <LoadFailed what="businesses" className="justify-start px-4 py-6" />;
  const shown = mix.items.slice(0, SHOWN);
  return (
    <div className="mt-2 flex flex-col gap-1.5 lg:gap-3">
      {shown.map((item, i) => (
        <div key={item.slug} data-business-card="" className="ccr-search-card-slot relative w-full lg:rounded-2xl">
          <PlaceCard item={item} locale={locale} extra={mix.extras[item.slug] ?? null} rank={i + 1} />
        </div>
      ))}
    </div>
  );
}

function SeeAll({ href, label }: { href: string; label: string }) {
  return (
    <p className="px-4 pt-3">
      <Link href={href} className="inline-flex min-h-11 items-center gap-1 text-[15px] font-bold text-[#007fae] hover:underline">
        {label}<ChevronRight aria-hidden className="h-4 w-4 shrink-0" />
      </Link>
    </p>
  );
}
