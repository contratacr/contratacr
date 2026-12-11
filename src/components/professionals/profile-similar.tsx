import { MapPin, Star } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { VerifiedSeal } from "@/components/ui/verified-seal";
import { r2Thumb } from "@/lib/r2-image-url";
import { ScrollRow } from "@/components/landing/scroll-row";
import { categoryIcon } from "@/lib/visuals/section-visuals";
import { IconBadge } from "@/lib/visuals/section-icon";

/**
 * «Profesionales similares» at the end of the professional profile (directory on only, 2026-11-26 redesign; the
 * professional twin of «Lugares similares cerca»). Same trade, best first, the profile itself left out; computed on
 * the server (page.tsx) from the public search so nothing here is invented. Same province first, up to 10, in a
 * sideways rail with arrows on the title row (owner 2026-11-27, like «Negocios similares cerca»); text never cut.
 */
export type SimilarPro = {
  slug: string;
  name: string;
  avatarUrl: string | null;
  trade: string;
  categoryId?: string | null;
  area: string;
  ratingAvg: number;
  reviewCount: number;
  verified: boolean;
};

export function ProfileSimilar({ pros, en, flush = false }: { pros: SimilarPro[]; en: boolean; flush?: boolean }) {
  if (!pros.length) return null;
  return (
    <section aria-labelledby="pro-similar" data-pro-similar={pros.length} className={flush ? "-mx-4" : "-mx-4 mt-10"}>
      <ScrollRow center title={<h2 id="pro-similar" className="pr-24 text-xl font-extrabold tracking-tight text-[#162543] sm:text-2xl">{en ? "Similar professionals" : "Profesionales similares"}</h2>} prevLabel={en ? "Previous" : "Anteriores"} nextLabel={en ? "Next" : "Siguientes"}>
        {pros.map((p) => {
          const Icon = categoryIcon(p.categoryId ?? "");
          return (
            <li key={p.slug} className="w-[72%] max-w-[260px] shrink-0 snap-start">
              {/* Same card as «negocios cerca» (owner 2026-12-10): picture on top, data below, no empty sides. */}
              <Link href={`/profesionales/${p.slug}`} prefetch={false} data-pro-similar-card={p.slug}
                className="group flex h-full flex-col overflow-hidden rounded-2xl border border-[#e5e9ee] bg-white shadow-sm transition-shadow hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]">
                {p.avatarUrl ? (
                  <span className="relative block aspect-[16/10] overflow-hidden bg-[#dfe8ef]">
                    {/* eslint-disable-next-line @next/next/no-img-element -- thumbnail */}
                    <img src={r2Thumb(p.avatarUrl, 640)} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
                  </span>
                ) : (
                  <span aria-hidden="true" className="grid aspect-[16/10] place-items-center bg-[#f4f8fb]">
                    <IconBadge icon={Icon} className="!h-20 !w-20" glyphClassName="!h-9 !w-9" />
                  </span>
                )}
                <span className="flex flex-col gap-1 p-3.5">
                  <span className="flex min-w-0 flex-wrap items-center gap-1">
                    <span className="text-[15px] font-bold leading-snug text-[#111827] group-hover:text-[#0083b0]">{p.name}</span>
                    {p.verified && <VerifiedSeal className="h-4 w-4 shrink-0 text-[#009FD9]" label={en ? "Verified" : "Verificado"} />}
                  </span>
                  {p.reviewCount > 0 && <span className="flex items-center gap-1 text-[12.5px] text-[#68778d]"><Star aria-hidden="true" className="h-3.5 w-3.5 fill-[#ff9b32] text-[#ff9b32]" /><span className="font-bold text-[#162543]">{p.ratingAvg.toFixed(1)}</span>({p.reviewCount})</span>}
                  {p.trade && <span className="text-[12.5px] font-semibold text-[#6b7280]">{p.trade}</span>}
                  {p.area && <span className="flex min-w-0 items-center gap-1 text-[12.5px] text-[#68778d]"><MapPin aria-hidden="true" className="h-3.5 w-3.5 shrink-0" /><span>{p.area}</span></span>}
                </span>
              </Link>
            </li>
          );
        })}
      </ScrollRow>
    </section>
  );
}
