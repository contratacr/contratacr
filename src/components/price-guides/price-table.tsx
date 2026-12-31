import type { ReactNode } from "react";
import { VARIES, dateLabel, noTypicalText, unitLabel, variesALot } from "@/lib/price-guides/format";
import { estimate, money, officialInstead, type PriceJob } from "@/lib/price-guides/guides";

/** Where the typical price falls between the low and the high. The drawing repeats the figures, so it is hidden from readers. */
function RangeBar({ job }: { job: PriceJob & { level: "range" } }) {
  const place = Math.round(((job.typical - job.low) / (job.high - job.low)) * 100);
  return (
    <div aria-hidden className="relative mx-2 mt-4 h-2 rounded-full bg-[#cdeefb]">
      <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#009FD9] shadow-sm" style={{ left: `${place}%` }} />
    </div>
  );
}

/**
 * One job: its estimated price, and the typical one when there are enough published prices. Who published each price is
 * not shown (owner 2026-12-28). `featured` is the first card of the guide, with the month it was `updated` and its buttons.
 */
export function PriceJobCard({ job, en, featured = false, updated, children }: { job: PriceJob; en: boolean; featured?: boolean; updated?: string; children?: ReactNode }) {
  const range = job.level === "range", Title = featured ? "h2" : "h3";
  const { low, high } = estimate(job), one = low === high;
  const amount = (n: number) => money(n, job.currency, en);
  const official = officialInstead(job);
  // Only the first price of a guide is boxed; the rest are flat rows (owner 2026-12-31: a box only where it helps).
  const card = `scroll-mt-20 ${featured ? "rounded-2xl border border-[#e5e7eb] bg-white p-4 shadow-sm sm:p-5" : "py-4"}`;
  if (official) return (
    <article id={job.id} data-price-official-only={job.id} className={card}>
      <Title className="text-[17px] font-bold leading-6">{job[en ? "en" : "es"]}</Title>
      <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{en ? "Official minimum" : "Mínimo oficial"}</p>
      <p className="tabular-nums"><span className={`font-extrabold leading-tight ${featured ? "text-[28px] sm:text-[40px]" : "text-[22px]"}`}>{money(official.low, "CRC", en)}</span> <span className="text-[15px] font-medium text-[#52627a]">{en ? official.unitEn : official.unitEs}</span></p>
      <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{official.noteEs ? `${en ? official.noteEn : official.noteEs} ` : ""}<a href={official.url} target="_blank" rel="noopener nofollow" className="font-semibold text-[#007aa0] underline underline-offset-2">{en ? official.sourceEn : official.sourceEs}</a></p>
      {children && <div className="mt-3 border-t border-[#eef2f6] pt-4">{children}</div>}
    </article>
  );
  return (
    <article id={job.id} {...(range ? { "data-price-job": job.id } : { "data-price-reference": job.id })} className={card}>
      <Title className="text-[17px] font-bold leading-6">{job[en ? "en" : "es"]}</Title>
      <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{en ? "Estimated price" : "Precio estimado"}</p>
      <p className="tabular-nums" data-price-estimate><span className={`font-extrabold leading-tight ${featured ? "text-[28px] sm:text-[40px]" : "text-[22px]"}`}>{one ? amount(low) : `${amount(low)} ${en ? "to" : "a"} ${amount(high)}`}</span> <span className="text-[15px] font-medium text-[#52627a]">{unitLabel(job.unit, en)}</span></p>
      {range && !one && (
        <>
          <RangeBar job={job} />
          <p className="mt-2.5 text-[14px] leading-5 text-[#52627a]">{en ? "Typical price" : "Precio típico"}: <span className="text-[15px] font-bold tabular-nums text-[#162543]">{amount(job.typical)}</span></p>
        </>
      )}
      {range && variesALot(job) && <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{VARIES[en ? 1 : 0]}</p>}
      {job.level === "reference" && (job.why || job.area) && <p className="mt-1.5 text-[14px] leading-5 text-[#52627a]" data-price-reason>{noTypicalText(job, en)}</p>}
      {featured && updated && (
        <div className="mt-3 text-[14px] leading-5 text-[#52627a]">
          <p data-price-basis>{en ? `Calculated from prices published in Costa Rica, updated in ${dateLabel(updated.slice(0, 7), true)}.` : `Calculado con precios publicados en Costa Rica, actualizado en ${dateLabel(updated.slice(0, 7), false)}.`}</p>
          <p className="mt-1">{en ? "The final price is given by whoever does the job." : "El precio final lo da quien hace el trabajo."}</p>
        </div>
      )}
      {children && <div className="mt-3 border-t border-[#eef2f6] pt-4">{children}</div>}
    </article>
  );
}
