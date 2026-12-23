import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";
import { getLocale, getTranslations } from "next-intl/server";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { LandingFooter } from "@/components/landing/landing-footer";
import { Link } from "@/i18n/navigation";
import {
  ArrowRight,
  Briefcase,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  FileSignature,
  Images,
  Lightbulb,
  ListChecks,
  MapPin,
  Star,
} from "lucide-react";
import { OfferTagPercentIcon } from "@/components/icons/offer-tag-percent-icon";

const PROFILE_ACTIONS = [
  { index: 0, icon: Camera },
  { index: 1, icon: Check },
  { index: 2, icon: Images },
  { index: 4, icon: Star },
  { index: 5, icon: MapPin },
  { index: 7, icon: ListChecks },
];

const SECTIONS = [
  { key: "projects", icon: ClipboardList, href: "/solicitudes" },
  { key: "quotes", icon: FileSignature, href: "/cotizar" },
  { key: "offers", icon: OfferTagPercentIcon, href: "/promociones" },
  { key: "jobs", icon: Briefcase, href: "/empleos" },
].filter((section) => EMPLEOS_VISIBLE || section.key !== "jobs");

export default async function ProfileTipsPage() {
  const [t, locale] = await Promise.all([getTranslations("atraerClientes"), getLocale()]);
  const en = locale === "en";
  const dos = t.raw("dos") as string[];
  const donts = t.raw("donts") as string[];

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <LandingNavbar seccionInicial={{ title: en ? "Tips for your profile" : "Consejos para su perfil" }} />
      <SectionHeaderTitle title={en ? "Tips for your profile" : "Consejos para su perfil"} fallbackHref="/dashboard/profesional" tambienEnLaWeb />
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      <main className="flex-1">
        <section className="border-b border-[#e5e7eb] px-4 pb-12 pt-4 sm:pb-14 lg:pt-8">
          <div className="mx-auto max-w-3xl text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full ccr-caja-icono"><Lightbulb className="h-5 w-5" /></div>
            <p className="mt-4 text-xs font-bold uppercase text-[#009fd9]">{t("eyebrow")}</p>
            <h1 className="mt-3 text-3xl font-black leading-tight text-[#162543] sm:text-5xl">{t("titleA")} {t("titleB")}</h1>
            <p className="mx-auto mt-4 max-w-2xl text-base leading-7 text-[#6b7280] sm:text-lg">{t("subtitle")}</p>
          </div>
        </section>

        <section className="bg-white px-4 py-10 sm:py-14">
          <div className="mx-auto max-w-4xl">
            <div className="mb-7 max-w-2xl">
              <h2 className="text-2xl font-extrabold text-[#162543]">{t("profileChecklistTitle")}</h2>
              <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("profileChecklistSubtitle")}</p>
            </div>
            <div className="divide-y divide-[#e5e7eb] rounded-lg border border-[#e5e7eb] bg-white px-5 sm:px-7">
              {PROFILE_ACTIONS.map(({ index, icon: Icon }) => (
                <article key={index} className="grid gap-3 py-6 sm:grid-cols-[2.5rem_minmax(0,1fr)]">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full ccr-caja-icono"><Icon className="h-5 w-5" /></div>
                  <div>
                    <h3 className="text-sm font-bold text-[#162543]">{t(`tip${index}Title`)}</h3>
                    <p className="mt-1 text-sm leading-6 text-[#6b7280]">{t(`tip${index}Body`)}</p>
                    <p className="mt-2 text-xs font-semibold text-[#0089bb]">{t(`tip${index}Highlight`)}</p>
                  </div>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 py-10 sm:py-14">
          <div className="mx-auto max-w-4xl">
            <div className="mb-7 max-w-2xl">
              <h2 className="text-2xl font-extrabold text-[#162543]">{t("growthToolsTitle")}</h2>
              <p className="mt-2 text-sm leading-6 text-[#6b7280]">{t("growthToolsSubtitle")}</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              {SECTIONS.map(({ key, icon: Icon, href }) => (
                <article key={key} className="flex flex-col rounded-lg border border-[#e5e7eb] bg-white p-6">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full ccr-caja-icono"><Icon className="h-5 w-5" /></div>
                  <h3 className="mt-4 text-base font-bold text-[#162543]">{t(`${key}Title`)}</h3>
                  <p className="mt-2 flex-1 text-sm leading-6 text-[#6b7280]">{t(`${key}Body`)}</p>
                  <Link href={href} className="mt-3 inline-flex min-h-11 items-center gap-2 self-start text-sm font-bold text-[#0089bb] hover:text-[#007aa7]">{t(`${key}Cta`)}<ArrowRight className="h-4 w-4" /></Link>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="bg-white px-4 py-10 sm:py-14">
          <div className="mx-auto max-w-4xl">
            <div className="mb-7">
              <h2 className="text-2xl font-extrabold text-[#162543]">{t("dosDontsTitle")}</h2>
              <p className="mt-2 text-sm text-[#6b7280]">{t("dosDontsSubtitle")}</p>
            </div>
            <div className="grid gap-5 md:grid-cols-2">
              <div className="rounded-lg border border-[#cae8db] bg-[#f3fbf7] p-5">
                <h3 className="text-sm font-bold text-[#166534]">{t("dosTitle")}</h3>
                <ul className="mt-4 space-y-3">{dos.map((item) => <li key={item} className="flex gap-2 text-sm leading-6 text-[#374151]"><CheckCircle2 className="mt-1 h-4 w-4 shrink-0 text-[#16a34a]" />{item}</li>)}</ul>
              </div>
              <div className="rounded-lg border border-[#f0d3d3] bg-[#fff8f8] p-5">
                <h3 className="text-sm font-bold text-[#b91c1c]">{t("dontsTitle")}</h3>
                <ul className="mt-4 space-y-3">{donts.map((item) => <li key={item} className="flex gap-2 text-sm leading-6 text-[#374151]"><span className="font-bold text-[#dc2626]">×</span>{item}</li>)}</ul>
              </div>
            </div>
          </div>
        </section>

        <section className="border-t border-[#e5e7eb] bg-white px-4 py-12">
          <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
            <div><h2 className="text-xl font-extrabold text-[#162543]">{t("ctaTitle")}</h2><p className="mt-2 text-sm text-[#6b7280]">{t("ctaSubtitle")}</p></div>
            <Link href="/registro/profesional" className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-[#009fd9] px-5 text-sm font-bold text-white hover:bg-[#0089bb]">{t("ctaRegister")}<ArrowRight className="h-4 w-4" /></Link>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
