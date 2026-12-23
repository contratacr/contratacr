import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { prefijoDeIdioma } from "@/lib/prefijo-de-idioma";
import { alternativasDeIdioma } from "@/lib/seo/alternates";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { LandingFooter } from "@/components/landing/landing-footer";
import { Link } from "@/i18n/navigation";
import {
  ArrowRight,
  Check,
  Briefcase,
  ClipboardList,
  FileSignature,
  FileUser,
  LayoutGrid,
  Mail,
  Star,
  Store,
} from "lucide-react";
import { OfferTagPercentIcon } from "@/components/icons/offer-tag-percent-icon";
import { rutaImagenSocial } from "@/lib/seo/imagen-social";

type IconComponent = (props: { className?: string }) => ReactNode;

const TOOLS = [
  { icon: FileSignature, key: "toolQuote", href: "/cotizar" },
  { icon: FileUser, key: "toolResume", href: "/dashboard/profesional?tab=cv" },
  { icon: Mail, key: "toolLetter", href: "/dashboard/profesional?tab=carta" },
] as const;

const APP_URL = (process.env.NEXT_PUBLIC_APP_URL || "https://contratacr.com").replace(/\/$/, "");

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations("comoFunciona");
  const path = `${prefijoDeIdioma(locale)}/como-funciona`;
  const imageUrl = `${APP_URL}${rutaImagenSocial(locale)}`;

  return {
    title: t("metaTitle"),
    description: t("metaDesc"),
    // La misma pantalla en los dos idiomas: sin `hreflang`, Google trata /es y
    // /en como dos páginas que compiten entre sí.
    alternates: alternativasDeIdioma(locale, "/como-funciona"),
    openGraph: {
      title: t("metaTitle"),
      description: t("metaDesc"),
      url: path,
      siteName: "ContrataCR",
      images: [{ url: imageUrl, width: 1200, height: 630, alt: "ContrataCR" }],
    },
    twitter: { card: "summary_large_image", title: t("metaTitle"), description: t("metaDesc"), images: [imageUrl] },
  };
}

function Journey({
  icon: Icon,
  label,
  title,
  description,
  steps,
  href,
  cta,
}: {
  icon: IconComponent;
  label: string;
  title: string;
  description: string;
  steps: Array<{ title: string; body: string }>;
  href: "/servicios" | "/publicar-solicitud" | "/registro/profesional";
  cta: string;
}) {
  return (
    <article className="border-b border-[#e5e7eb] py-9 last:border-0 sm:py-11">
      <div className="grid gap-6 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-10">
        <div>
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-full ccr-caja-icono">
            <Icon className="h-5 w-5" />
          </div>
          <p className="text-xs font-bold uppercase text-[#009fd9]">{label}</p>
          <h2 className="mt-2 text-xl font-extrabold text-[#162543] sm:text-2xl">{title}</h2>
          <p className="mt-3 text-sm leading-6 text-[#6b7280]">{description}</p>
          <Link href={href} className="mt-5 inline-flex min-h-11 items-center gap-2 rounded-full bg-[#009fd9] px-5 text-sm font-bold text-white hover:bg-[#0089bb]">
            {cta}<ArrowRight className="h-4 w-4" />
          </Link>
        </div>
        <ol className="space-y-5">
          {steps.map((step, index) => (
            <li key={step.title} className="flex gap-4">
              <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#bfe5f4] bg-white text-xs font-black text-[#0089bb]">
                {index + 1}
              </span>
              <div>
                <h3 className="text-sm font-bold text-[#162543]">{step.title}</h3>
                <p className="mt-1 text-sm leading-6 text-[#6b7280]">{step.body}</p>
              </div>
            </li>
          ))}
        </ol>
      </div>
    </article>
  );
}

export default async function ComoFuncionaPage() {
  const t = await getTranslations("comoFunciona");
  const en = (await getLocale()) === "en";
  const steps = (prefix: "client" | "publish" | "pro") => [0, 1, 2].map((i) => ({
    title: t(`${prefix}Step${i}Title`),
    body: t(`${prefix}Step${i}Body`),
  }));

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <LandingNavbar seccionInicial={{ title: en ? "How it works" : "Cómo funciona" }} />
      <SectionHeaderTitle title={en ? "How it works" : "Cómo funciona"} fallbackHref="/" tambienEnLaWeb />
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      <main className="flex-1">
        <section className="border-b border-[#e5e7eb] px-4 pb-12 pt-4 sm:pb-14 lg:pt-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase text-[#009fd9]">{t("eyebrow")}</p>
            <h1 className="mt-3 text-3xl font-black leading-tight text-[#162543] sm:text-5xl">{t("title")}</h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#6b7280] sm:text-lg">{t("subtitle")}</p>
          </div>
        </section>

        <section className="px-4 py-10 sm:py-12">
          <div className="mx-auto max-w-4xl">
            <Journey icon={LayoutGrid} label={t("clientPathBadge")} title={t("clientPathTitle")} description={t("clientPathDesc")} steps={steps("client")} href="/servicios" cta={t("clientPathCta")} />
            <Journey icon={ClipboardList} label={t("publishPathBadge")} title={t("publishPathTitle")} description={t("publishPathDesc")} steps={steps("publish")} href="/publicar-solicitud" cta={t("publishPathCta")} />
            <Journey icon={Store} label={t("prosEyebrow")} title={t("proFlowTitle")} description={t("proFlowDesc")} steps={steps("pro")} href="/registro/profesional" cta={t("prosCta")} />
          </div>
        </section>

        <section className="border-y border-[#e5e7eb] bg-white px-4 py-12">
          <div className="mx-auto max-w-4xl">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase text-[#009fd9]">{t("marketplaceEyebrow")}</p>
              <h2 className="mt-2 text-2xl font-extrabold text-[#162543]">{t("marketplaceTitle")}</h2>
              <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("marketplaceSubtitle")}</p>
            </div>
            <div className="mt-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {EMPLEOS_VISIBLE && (
              <Link href="/empleos" className="group flex min-h-40 flex-col justify-between rounded-lg border border-[#e5e7eb] bg-white p-5 transition-colors hover:border-[#9bd8ef]">
                <div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full ccr-caja-icono"><Briefcase className="h-5 w-5" /></span>
                  <h3 className="mt-4 text-lg font-bold text-[#162543]">{t("marketplaceJobsTitle")}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("marketplaceJobsBody")}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#0089bb]">
                  {t("marketplaceJobsCta")}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
              )}
              <Link href="/solicitudes" className="group flex min-h-40 flex-col justify-between rounded-lg border border-[#e5e7eb] bg-white p-5 transition-colors hover:border-[#9bd8ef]">
                <div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full ccr-caja-icono"><ClipboardList className="h-5 w-5" /></span>
                  <h3 className="mt-4 text-lg font-bold text-[#162543]">{t("marketplaceProjectsTitle")}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("marketplaceProjectsBody")}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#0089bb]">
                  {t("marketplaceProjectsCta")}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
              <Link href="/promociones" className="group flex min-h-40 flex-col justify-between rounded-lg border border-[#e5e7eb] bg-white p-5 transition-colors hover:border-[#9bd8ef]">
                <div>
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full ccr-caja-icono"><OfferTagPercentIcon className="h-5 w-5" /></span>
                  <h3 className="mt-4 text-lg font-bold text-[#162543]">{t("marketplaceOffersTitle")}</h3>
                  <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("marketplaceOffersBody")}</p>
                </div>
                <span className="mt-4 inline-flex items-center gap-2 text-sm font-bold text-[#0089bb]">
                  {t("marketplaceOffersCta")}<ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
                </span>
              </Link>
            </div>
          </div>
        </section>

        {/* Same names, icons and destinations as «Herramientas» in the menu. */}
        <section className="border-b border-[#e5e7eb] px-4 py-12" data-como-funciona-tools>
          <div className="mx-auto max-w-4xl">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase text-[#009fd9]">{t("toolsEyebrow")}</p>
              <h2 className="mt-2 text-2xl font-extrabold text-[#162543]">{t("toolsTitle")}</h2>
              <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("toolsSubtitle")}</p>
            </div>
            <div className="mt-7 grid gap-3 sm:grid-cols-3">
              {TOOLS.map(({ icon: Icon, key, href }) => (
                <Link key={key} href={href} prefetch={false} className="flex min-h-16 items-center gap-3 rounded-lg border border-[#e5e7eb] bg-white px-4 py-3 text-sm font-bold text-[#162543] transition-colors hover:border-[#9bd8ef] hover:text-[#0089bb]">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ccr-caja-icono"><Icon className="h-5 w-5" /></span>
                  <span className="min-w-0 flex-1">{t(key)}</span>
                </Link>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 py-12">
          <div className="mx-auto max-w-4xl">
            <div className="mb-7 max-w-2xl">
              <p className="text-xs font-bold uppercase text-[#009fd9]">{t("trustEyebrow")}</p>
              <h2 className="mt-2 text-2xl font-extrabold text-[#162543]">{t("trustTitle")}</h2>
              <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("trustSubtitle")}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {[
                { icon: Check, title: t("trust0Title"), body: t("trust0Body") },
                { icon: Star, title: t("trust1Title"), body: t("trust1Body") },
              ].map(({ icon: Icon, title, body }) => (
                <div key={title} className="flex gap-3 rounded-lg border border-[#e5e7eb] bg-white p-5">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full ccr-caja-icono"><Icon className="h-5 w-5" /></span>
                  <div><h3 className="text-sm font-bold text-[#162543]">{title}</h3><p className="mt-1 text-sm leading-6 text-[#6b7280]">{body}</p></div>
                </div>
              ))}
            </div>
          </div>
        </section>

        <section className="border-t border-[#e5e7eb] px-4 py-12 text-center">
          <h2 className="text-2xl font-extrabold text-[#162543]">{t("ctaTitle")}</h2>
          <p className="mx-auto mt-3 max-w-xl text-sm leading-6 text-[#6b7280]">{t("ctaSubtitle")}</p>
          <Link href="/ayuda" className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-full border border-[#cdd8e1] px-5 text-sm font-bold text-[#162543] hover:border-[#009fd9] hover:text-[#0089bb]">
            {t("helpCta")}<ArrowRight className="h-4 w-4" />
          </Link>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}

