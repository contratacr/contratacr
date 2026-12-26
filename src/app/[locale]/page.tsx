import { Suspense } from "react";
import { AppDownloadSection } from "@/components/landing/app-download";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { prefijoDeIdioma, rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { LandingHero } from "@/components/landing/landing-hero";
import { HOME_HERO_SLIDES } from "@/components/landing/home-hero-photos";
import { sitemapSections } from "@/lib/directory/sitemap-sections";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { categoryIcon, sectionIcon } from "@/lib/visuals/section-visuals";
import { FeaturedBrands } from "@/components/landing/featured-brands";
import { HomeBestRated } from "@/components/landing/home-best-rated";
import { DIR_ENABLED } from "@/lib/directory/feature-flags";
import { ProsSection, ProsSectionSkeleton } from "@/components/landing/pros-section";
import { WhyContratacr } from "@/components/landing/why-contratacr";
import { LandingFooter } from "@/components/landing/landing-footer";
import { FadeInUp } from "@/components/landing/fade-in-up";
import "@/components/landing/portada-movimiento.css";
import { NieveNavidena } from "@/components/landing/nieve-navidena";
import { SaludoNavideno } from "@/components/landing/saludo-navideno";
import { CheckCircle2 } from "lucide-react";
import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { tarjetaSocial } from "@/lib/seo/imagen-social";

// Señales para buscadores que faltaban en la portada: la dirección canónica,
// las versiones por idioma (hreflang) y los datos estructurados de la
// organización y del buscador del sitio. Sin ellas Google no sabía que /es y
// /en son la misma página en dos idiomas, y no tenía cómo mostrar el cuadro
// de búsqueda del sitio ni la ficha de la empresa.
export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" });
  const social = tarjetaSocial(locale, t("portada.titulo"), t("portada.descripcion"));
  return {
    openGraph: { ...social.openGraph, url: rutaConIdioma(locale, "/"), locale: t("portada.idioma") },
    twitter: social.twitter,
    alternates: {
      canonical: rutaConIdioma(locale, "/"),
      languages: { es: "/", en: "/en", "x-default": "/" },
    },
  };
}

const DATOS_ESTRUCTURADOS = (locale: string) => JSON.stringify([
  {
    "@context": "https://schema.org",
    "@type": "Organization",
    name: "ContrataCR",
    // LAS VARIANTES CON LAS QUE LA GENTE NOS BUSCA. Google corregía
    // «contratacr» a «contratar» —«estos son los resultados de contratar»—
    // porque no reconocía la marca y la trataba como un error de dedo.
    // `alternateName` es una de las señales con las que aprende que el nombre
    // existe; la otra son los enlaces de fuera, que no dependen del código.
    alternateName: ["Contrata CR", "contratacr.com", "Contrata Costa Rica"],
    url: "https://contratacr.com",
    logo: "https://contratacr.com/logo-mark.png",
    areaServed: { "@type": "Country", name: "Costa Rica" },
    // La ficha de Google Business va aquí: es lo que ata el sitio con el
    // negocio que Google ya tiene registrado.
    sameAs: [
      "https://www.instagram.com/contratacr",
      "https://www.facebook.com/contratacr",
      "https://www.tiktok.com/@contratacr",
      "https://g.page/r/CeZkdYZpL2enECE",
    ],
  },
  {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ContrataCR",
    alternateName: ["Contrata CR", "contratacr.com"],
    url: `https://contratacr.com${prefijoDeIdioma(locale) || "/"}`,
    inLanguage: locale,
    potentialAction: {
      "@type": "SearchAction",
      target: { "@type": "EntryPoint", urlTemplate: `https://contratacr.com${prefijoDeIdioma(locale)}/buscar?q={search_term_string}` },
      "query-input": "required name=search_term_string",
    },
  },
]);

/**
 * Hero slides, directory on only (owner 2026-12-09): business sections and most-searched services, alternating; each one
 * is a photo with a caption chip (icon + short name) linking to its results. Static
 * (no database), so the first slide comes with the first HTML. A business slide is listed only when its section is
 * public on this server. Directory off: undefined, and the hero is production's.
 */
function homeHeroSlides(locale: string) {
  const sections = new Set<string>(sitemapSections().map((s) => s.section));
  if (!sections.size) return undefined;
  return HOME_HERO_SLIDES.flatMap((s) => {
    if ("section" in s && !sections.has(s.section)) return [];
    const href = "section" in s ? `/${s.section}${s.view ? `?${s.view}` : ""}` : rutaDeBusqueda({ categoria: s.categoria });
    // The same icon the section or service shows everywhere (section-visuals.ts), drawn here so the client gets no icon map.
    const Icon = "section" in s ? sectionIcon(s.section) : categoryIcon(s.categoria);
    return [{ key: s.key, title: locale === "en" ? s.en : s.es, href, icon: <Icon className="h-4 w-4 shrink-0" strokeWidth={2.2} aria-hidden /> }];
  });
}

export default async function HomePage({
  searchParams,
  params,
}: {
  searchParams: Promise<{ accountDeletion?: string }>;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  // Services first (owner 2026-12-02): the home is the production one with the directory flag on or off. Businesses and
  // places live on the second level (Negocios y lugares), never on the home.
  const [query, t] = await Promise.all([
    searchParams,
    getTranslations("home.accountDeletion"),
  ]);
  const deletionStatus = query.accountDeletion === "completed"
    ? "completed"
    : query.accountDeletion === "pending"
      ? "pending"
      : null;

  return (
    <div className="min-h-screen flex flex-col bg-white">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: DATOS_ESTRUCTURADOS(locale) }} />
      <NieveNavidena />
      <SaludoNavideno />
      <LandingNavbar />
      {/* Computers: room for the fixed navbar (the groups live in its «Categorías ▾» menu since 2026-12-11). */}
      <div className="hidden h-16 lg:block" aria-hidden />

      <main className="ccr-portada flex-1">
        {deletionStatus && (
          <div className="mx-auto mt-5 flex w-[calc(100%-2rem)] max-w-4xl items-start gap-3 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-emerald-800 shadow-sm" role="status">
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" />
            <div>
              <p className="text-sm font-bold">{t(`${deletionStatus}Title`)}</p>
              <p className="mt-0.5 text-sm">{t(`${deletionStatus}Body`)}</p>
            </div>
          </div>
        )}
        {/* Hero: rotating headline + primary search. */}
        <LandingHero slides={homeHeroSlides(locale)} />

        {/* Negocios reales justo bajo el hero, antes de los servicios: la
            prueba de que ContrataCR ya tiene negocios de verdad. */}
        {DIR_ENABLED ? <FadeInUp className="ccr-b3"><HomeBestRated /></FadeInUp> : <FeaturedBrands />}
        {/* Services carousel. */}
        <FadeInUp className="ccr-b3">
          <Suspense fallback={<ProsSectionSkeleton />}><ProsSection /></Suspense>
        </FadeInUp>

        {/* How it works + trust, merged into one sticky-phone story. */}
        {/* The province map («Busque por zona») left the home on 2026-12-22 (owner): every search already takes a place. */}
        {/* The wrapper itself carries ccr-fin-de-portada: the app's end-of-page padding needs `.ccr-fin-de-portada > section`. */}
        <FadeInUp className="ccr-fin-de-portada ccr-b3">
          <WhyContratacr />
        </FadeInUp>
        {/* Lo que ya cabe en la primera pantalla se marca visible antes del
            primer cuadro: el aparecer solo es para lo que llega al desplazar. */}
        <script
          dangerouslySetInnerHTML={{
            __html: `try{document.querySelectorAll(".fade-in-up").forEach(function(e){if(e.getBoundingClientRect().top<innerHeight)e.classList.add("visible","ccr-sin-cascada")})}catch(e){}`,
          }}
        />
      </main>

      <AppDownloadSection />
      <LandingFooter />
    </div>
  );
}
