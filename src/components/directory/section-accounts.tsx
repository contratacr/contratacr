import { MapPin, Star } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link } from "@/i18n/navigation";
import { getTranslations } from "next-intl/server";
import { rutaDeBusqueda } from "@/lib/buscar-url";
import { getCategoryLabel } from "@/lib/data/categories";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { nombreVisible } from "@/lib/display-name";

/**
 * «Restaurantes con perfil en ContrataCR» (owner 2026-12-21): the section's businesses that registered with a professional
 * profile, in a titled block of their own above the places. Above, because the list below never ends (it loads as the
 * person scrolls); one sliding row on phones, two columns on computers.
 *
 * With merged services (owner 2026-12-22, one category per intent: mechanics in «Talleres mecánicos») the block is
 * «Profesionales» and the places below are titled «Negocios». The first SHOWN are here and the rest one tap away, in the
 * list of each service.
 */
const SHOWN = 8;
export async function SectionAccounts({ accounts: all, label, locale, services = [], place = {} }: { accounts: readonly ProfessionalCardData[]; label: string; locale: string; services?: readonly string[]; place?: { provincia?: string; canton?: string } }) {
  if (!all.length) return null;
  const en = locale === "en";
  const t = await getTranslations({ locale, namespace: "directoryRoutes" });
  const accounts = services.length ? all.slice(0, SHOWN) : all;
  const rest = all.length > accounts.length ? services.map((id) => ({ id, count: all.filter((a) => (a.professions ?? []).includes(id)).length })).filter((s) => s.count > 0) : [];
  return (
    <section data-section-accounts={all.length} aria-labelledby="cuentas-de-la-seccion" className="-mx-4 border-b-4 border-[#f6f8fb] bg-white pb-4 pt-3 lg:mx-0 lg:border-b-0 lg:pb-2 lg:pt-0">
      <h2 id="cuentas-de-la-seccion" className="px-4 text-[16px] font-extrabold leading-snug text-[#162543] lg:px-0">{services.length ? t("professionalsLabel") : en ? `${label} with a ContrataCR profile` : `${label} con perfil en ContrataCR`}</h2>
      <ul className="scrollbar-none mt-2.5 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto overscroll-x-contain px-4 pb-1 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0">
        {accounts.map((a) => {
          const name = nombreVisible(a.fullName, a.businessName);
          // The trade this page is about, not the person's main one («Plomería» read wrong under Llanteras).
          const trade = services.find((id) => (a.professions ?? []).includes(id)) ?? a.categoryId;
          const area = [a.cantonName, a.provinceName].filter(Boolean).join(", ");
          return (
            <li key={a.id} className={accounts.length === 1 ? "w-full" : "w-[82%] max-w-[300px] shrink-0 snap-start lg:w-auto lg:max-w-none"}>
              <Link href={`/profesionales/${a.slug}`} prefetch={false} data-section-account={a.slug} className="ccr-toque flex h-full items-center gap-3 rounded-2xl border border-[#e5e9ee] bg-white p-3 hover:border-[#009FD9] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]">
                <Avatar className="h-14 w-14 shrink-0">
                  <AvatarImage src={a.avatarUrl} alt="" />
                  {/* Only without a photo: a transparent logo would show the letter behind it. */}
                  {!a.avatarUrl && <AvatarFallback className="bg-[#EBF5FB] font-bold text-[#007fae]">{name.slice(0, 1).toUpperCase()}</AvatarFallback>}
                </Avatar>
                <span className="flex min-w-0 flex-col gap-0.5 text-[12.5px] text-[#68778d]">
                  <span className="text-[15px] font-bold leading-snug text-[#111827] [overflow-wrap:anywhere]">{name}</span>
                  <span className="font-semibold">{getCategoryLabel(trade, locale)}</span>
                  {a.reviewCount > 0 && <span className="flex items-center gap-1"><Star aria-hidden className="h-3.5 w-3.5 fill-[#ff9b32] text-[#ff9b32]" /><span className="font-bold text-[#162543]">{a.ratingAvg.toFixed(1)}</span>({a.reviewCount})</span>}
                  {area && <span className="flex items-start gap-1"><MapPin aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />{area}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {rest.length > 0 && (
        <p className="mt-2 flex flex-wrap gap-x-5 px-4 lg:px-0">
          {rest.map((s) => (
            <Link key={s.id} href={rutaDeBusqueda({ categoria: s.id, ...place })} prefetch={false} data-section-accounts-all={s.id} className="inline-flex min-h-10 items-center text-[14px] font-bold text-[#007fae] hover:underline">
              {t("seeAllProfessionals", { count: s.count, service: getCategoryLabel(s.id, locale) })}
            </Link>
          ))}
        </p>
      )}
    </section>
  );
}
