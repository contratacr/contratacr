import { MapPin, Star } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Link } from "@/i18n/navigation";
import { getCategoryLabel } from "@/lib/data/categories";
import type { ProfessionalCardData } from "@/lib/data/mock-professionals";
import { nombreVisible } from "@/lib/display-name";

/**
 * «Restaurantes con perfil en ContrataCR» (owner 2026-12-21): the section's businesses that registered with a professional
 * profile, in a titled block of their own above the places. Above, because the list below never ends (it loads as the
 * person scrolls); one sliding row on phones, two columns on computers.
 */
export function SectionAccounts({ accounts, label, locale }: { accounts: readonly ProfessionalCardData[]; label: string; locale: string }) {
  if (!accounts.length) return null;
  const en = locale === "en";
  return (
    <section data-section-accounts={accounts.length} aria-labelledby="cuentas-de-la-seccion" className="-mx-4 border-b-4 border-[#f6f8fb] bg-white pb-4 pt-3 lg:mx-0 lg:border-b-0 lg:pb-2 lg:pt-0">
      <h2 id="cuentas-de-la-seccion" className="px-4 text-[16px] font-extrabold leading-snug text-[#162543] lg:px-0">{en ? `${label} with a ContrataCR profile` : `${label} con perfil en ContrataCR`}</h2>
      <ul className="scrollbar-none mt-2.5 flex snap-x scroll-px-4 gap-2.5 overflow-x-auto overscroll-x-contain px-4 pb-1 lg:grid lg:grid-cols-2 lg:overflow-visible lg:px-0">
        {accounts.map((a) => {
          const name = nombreVisible(a.fullName, a.businessName);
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
                  <span className="font-semibold">{getCategoryLabel(a.categoryId, locale)}</span>
                  {a.reviewCount > 0 && <span className="flex items-center gap-1"><Star aria-hidden className="h-3.5 w-3.5 fill-[#ff9b32] text-[#ff9b32]" /><span className="font-bold text-[#162543]">{a.ratingAvg.toFixed(1)}</span>({a.reviewCount})</span>}
                  {area && <span className="flex items-start gap-1"><MapPin aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />{area}</span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
