"use client";
import { EMPLEOS_VISIBLE } from "@/lib/feature-flags";

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { LandingNavbar } from "@/components/landing/landing-navbar";
import { SectionHeaderTitle } from "@/components/mobile/section-header-title";
import { LandingFooter } from "@/components/landing/landing-footer";
import { AppDownloadSection } from "@/components/landing/app-download";
import { Link } from "@/i18n/navigation";
import {
  Briefcase,
  ChevronDown,
  ClipboardList,
  Headset,
  MessageCircle,
  FileSignature,
  FileUser,
  Check,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Star,
  Store,
  UserCheck,
} from "lucide-react";
import { OfferTagPercentIcon } from "@/components/icons/offer-tag-percent-icon";
import { rowIcon } from "@/lib/visuals/row-icon";

// `cat` is the index of the text (cat0Title…); it stays the same when a topic is hidden.
// Icons are the ones each section has in the menu and in Mi panel.
const TOPICS = [
  { icon: Search, faq: 3, cat: 1 },
  { icon: ClipboardList, faq: 6, cat: 3 },
  { icon: FileSignature, faq: 12, cat: 8 },
  { icon: Star, faq: 5, cat: 4 },
  { icon: Briefcase, faq: 9, cat: 6 },
  { icon: FileUser, faq: 19, cat: 12 },
  { icon: OfferTagPercentIcon, faq: 10, cat: 7 },
  { icon: UserCheck, faq: 1, cat: 0 },
  { icon: Store, faq: 17, cat: 11 },
  { icon: Check, faq: 2, cat: 2 }, // inside the circle this reads as the verified seal
  { icon: MessageCircle, faq: 13, cat: 9 },
  { icon: Sparkles, faq: 20, cat: 13 },
  { icon: ShieldCheck, faq: 16, cat: 10 },
  { icon: Settings, faq: 14, cat: 14 },
  { icon: Smartphone, faq: 8, cat: 5 },
].filter((topic) => EMPLEOS_VISIBLE || topic.cat !== 6);
// Question 9 is about applying for a job.
const FAQS = [0, 3, 4, 6, 12, 5, 15, 16, 9, 19, 10, 21, 1, 17, 2, 22, 18, 13, 20, 11, 8, 7, 14].filter((faq) => EMPLEOS_VISIBLE || faq !== 9);

export default function AyudaPage() {
  const tSeccion = useTranslations("sectionTitles");
  const t = useTranslations("ayuda");
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [showInstallGuide, setShowInstallGuide] = useState(false);

  useEffect(() => {
    if (window.location.hash !== "#agregar-a-inicio") return;
    const timer = window.setTimeout(() => {
      setShowInstallGuide(true);
      requestAnimationFrame(() => document.getElementById("descargar-app")?.scrollIntoView({ block: "start" }));
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  function selectTopic(faq: number) {
    setOpenFaq(faq);
    requestAnimationFrame(() => document.getElementById(`faq-${faq}`)?.scrollIntoView({ behavior: "smooth", block: "center" }));
  }

  function openInstallGuide() {
    setShowInstallGuide(true);
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById("descargar-app")?.scrollIntoView({ behavior: "smooth", block: "start" })));
  }

  return (
    <div className="flex min-h-screen flex-col bg-white">
      <LandingNavbar seccionInicial={{ title: tSeccion("help") }} />
      <SectionHeaderTitle title={tSeccion("help")} fallbackHref="/yo" tambienEnLaWeb />
      <div className="ccr-navbar-spacer h-16" aria-hidden />
      <main className="flex-1">
        <section className="border-b border-[#e5e7eb] px-4 pb-10 pt-4 sm:pb-12 lg:pt-8">
          <div className="mx-auto max-w-4xl">
            <p className="text-xs font-bold uppercase text-[#009fd9]">{t("eyebrow")}</p>
            <div className="mt-3 flex flex-col justify-between gap-5 sm:flex-row sm:items-end">
              <div>
                <h1 className="text-3xl font-black leading-tight text-[#162543] sm:text-5xl">{t("title")}</h1>
                <p className="mt-3 max-w-xl text-base leading-7 text-[#6b7280]">{t("subtitle")}</p>
              </div>
              <Link href="/soporte" className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-[#cdd8e1] px-5 text-sm font-bold text-[#162543] hover:border-[#009fd9] hover:text-[#0089bb]">
                <Headset className="h-4 w-4" />{t("contactCta")}
              </Link>
            </div>
          </div>
        </section>

        <section className="bg-white px-4 py-10 sm:py-14">
          <div className="mx-auto grid max-w-4xl gap-8 lg:grid-cols-[17rem_minmax(0,1fr)]">
            <aside>
              <h2 className="text-sm font-extrabold text-[#162543]">{t("topicsTitle")}</h2>
              <p className="mt-1 text-sm leading-6 text-[#6b7280]">{t("topicsSubtitle")}</p>
              <nav className="mt-5 grid grid-cols-1 gap-2 min-[360px]:grid-cols-2 lg:grid-cols-1" aria-label={t("topicsTitle")}>
                {TOPICS.map(({ icon: Icon, faq, cat }) => (
                  <button key={cat} type="button" onClick={() => selectTopic(faq)} className={`${faq === 8 ? "ccr-solo-web " : ""}flex w-full items-center gap-3 rounded-lg border px-3 py-3 text-left lg:px-4 transition-colors ${openFaq === faq ? "border-[#9bd8ef] bg-[#eaf7fd] text-[#0089bb]" : "border-[#e5e7eb] bg-white text-[#162543] hover:border-[#b8dcea]"}`}>
                    <span className={rowIcon(openFaq === faq ? "active" : "brand", "sm")}><Icon /></span>
                    <span className="min-w-0 flex-1 text-sm font-bold leading-5">{t(`cat${cat}Title`)}</span>
                  </button>
                ))}
              </nav>
            </aside>

            <div className="rounded-lg border border-[#e5e7eb] bg-white px-5 sm:px-7">
              <div className="border-b border-[#e5e7eb] py-5">
                <h2 className="text-xl font-extrabold text-[#162543]">{t("faqTitle")}</h2>
                <p className="mt-1 text-sm text-[#6b7280]">{t("faqSubtitle")}</p>
              </div>
              {FAQS.map((index) => (
                <div key={index} id={`faq-${index}`} className={`${index === 8 ? "ccr-solo-web " : ""}scroll-mt-28 border-b border-[#eef2f6] last:border-0`}>
                  <button type="button" onClick={() => setOpenFaq(openFaq === index ? null : index)} aria-expanded={openFaq === index} aria-controls={`faq-answer-${index}`} className="flex w-full items-center justify-between gap-4 py-5 text-left">
                    <span className="text-sm font-bold leading-6 text-[#162543]">{t(`faq${index}Q`)}</span>
                    <ChevronDown className={`h-5 w-5 shrink-0 text-[#68778d] transition-transform ${openFaq === index ? "rotate-180 text-[#009fd9]" : ""}`} />
                  </button>
                  {/* Always in the HTML, so the browser and search engines can find every answer. */}
                  <p id={`faq-answer-${index}`} hidden={openFaq !== index} className="pb-5 text-sm leading-6 text-[#4b5563]">
                    {t(`faq${index}A`)}
                    {index === 8 && <>{" "}<button type="button" onClick={openInstallGuide} className="font-bold text-[#0089bb] hover:underline">{t("faq8Link")}</button></>}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </section>

        {showInstallGuide && <AppDownloadSection />}

        <section className="border-t border-[#e5e7eb] px-4 py-12">
          <div className="mx-auto flex max-w-4xl flex-col items-start justify-between gap-5 sm:flex-row sm:items-center">
            <div><h2 className="text-xl font-extrabold text-[#162543]">{t("contactTitle")}</h2><p className="mt-1 text-sm text-[#6b7280]">{t("contactSubtitle")}</p></div>
            <Link href="/soporte" className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[#009fd9] px-5 text-sm font-bold text-white hover:bg-[#0089bb]"><Headset className="h-4 w-4" />{t("contactCta")}</Link>
          </div>
        </section>
      </main>
      <LandingFooter />
    </div>
  );
}
