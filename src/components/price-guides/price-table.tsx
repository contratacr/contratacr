import type { ReactNode } from "react";
import { VARIES, areaText, dateLabel, examples, noTypicalText, unitLabel, variesALot } from "@/lib/price-guides/format";
import { money, type PriceJob, type PriceSource } from "@/lib/price-guides/guides";

const TAX: Record<PriceSource["tax"], readonly [string, string]> = {
  incluido: ["IVA incluido", "VAT included"], mas_iva: ["más IVA", "plus VAT"], no_indica: ["no indica si incluye IVA", "does not say if VAT is included"], exento: ["sin IVA", "no VAT"],
};
/** Who says the price, when it is not the business itself. */
const TYPE: Partial<Record<PriceSource["type"], readonly [string, string]>> = {
  guia: ["Guía", "Guide"], prensa: ["Nota de prensa", "News article"], anuncio: ["Anuncio", "Listing"],
};
const i = (en: boolean) => (en ? 1 : 0);

function amount(s: PriceSource, currency: PriceJob["currency"], en: boolean) {
  const value = s.high ? `${money(s.low, currency, en)} ${en ? "to" : "a"} ${money(s.high, currency, en)}` : money(s.low, currency, en);
  return s.from ? `${en ? "from" : "desde"} ${value}` : value;
}

/** One row per published price: amount, source with its link, VAT and date. Columns on wide screens, a block on phones. */
function Sources({ job, en, list = job.sources }: { job: PriceJob; en: boolean; list?: PriceSource[] }) {
  return (
    <ul className="divide-y divide-[#eef2f6]" data-price-sources>
      {list.map((s, n) => (
        <li key={`${s.url}-${n}`} className="grid gap-x-4 gap-y-0.5 py-3 text-[14px] leading-5 text-[#52627a] sm:grid-cols-[11rem_minmax(0,1fr)_12rem]">
          <span className="text-[15px] font-bold tabular-nums text-[#162543]">{amount(s, job.currency, en)}</span>
          <span className="min-w-0 break-words">
            <a href={s.url} target="_blank" rel="noopener nofollow" className="font-semibold text-[#007aa0] underline underline-offset-2">{s.name}</a>
            <span className="block">{TYPE[s.type] ? `${TYPE[s.type]![i(en)]}, ` : ""}{TAX[s.tax][i(en)]}</span>
          </span>
          <span>{s.published
            ? `${en ? "Published" : "Publicado"} ${dateLabel(s.published, en)}`
            : `${en ? "No publication date. Read" : "Sin fecha de publicación. Leído"} ${dateLabel(s.readOn, en)}`}</span>
        </li>
      ))}
    </ul>
  );
}

/** Low and high at the ends, the typical price as a mark between them. The drawing repeats the figures, so it is hidden from readers. */
function RangeBar({ job, en }: { job: PriceJob & { level: "range" }; en: boolean }) {
  const place = job.high > job.low ? Math.round(((job.typical - job.low) / (job.high - job.low)) * 100) : 50;
  return (
    <div className="mt-4">
      <div aria-hidden className="relative mx-2 h-2 rounded-full bg-[#cdeefb]">
        <span className="absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-[3px] border-white bg-[#009FD9] shadow-sm" style={{ left: `${place}%` }} />
      </div>
      <dl className="mt-2.5 flex justify-between gap-4 text-[14px] leading-5 text-[#52627a]">
        <div><dt>{en ? "Low" : "Bajo"}</dt><dd className="text-[15px] font-bold tabular-nums text-[#162543]">{money(job.low, job.currency, en)}</dd></div>
        <div className="text-right"><dt>{en ? "High" : "Alto"}</dt><dd className="text-[15px] font-bold tabular-nums text-[#162543]">{money(job.high, job.currency, en)}</dd></div>
      </dl>
    </div>
  );
}

/**
 * One job. With 5 or more sources: the typical price, its range and the sources folded. Without a typical price: every
 * published one in view or, when most are from one site, how far they go, three of them and the rest folded. `featured` is the first card of the guide; `children` are its buttons.
 */
export function PriceJobCard({ job, en, featured = false, children }: { job: PriceJob; en: boolean; featured?: boolean; children?: ReactNode }) {
  const range = job.level === "range", folded = !range && !!job.why, shown = folded ? examples(job.sources, 3) : job.sources, hidden = job.sources.filter((s) => !shown.includes(s)), Title = featured ? "h2" : "h3";
  return (
    <article id={job.id} {...(range ? { "data-price-job": job.id } : { "data-price-reference": job.id })} className={`scroll-mt-20 rounded-2xl border border-[#e5e7eb] bg-white p-4 sm:p-5 ${featured ? "shadow-sm" : ""}`}>
      <Title className="text-[17px] font-bold leading-6">{job[en ? "en" : "es"]}</Title>
      {range ? (
        <>
          <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{en ? "Typical price" : "Precio típico"}</p>
          <p className="tabular-nums"><span className={`font-extrabold leading-tight ${featured ? "text-[32px] sm:text-[40px]" : "text-[26px]"}`}>{money(job.typical, job.currency, en)}</span> <span className="text-[15px] font-medium text-[#52627a]">{unitLabel(job.unit, en)}</span></p>
          <RangeBar job={job} en={en} />
          {job.total && <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{en ? `Calculated with ${job.count} of ${job.total} sources, so that no site weighs more than half.` : `Calculado con ${job.count} de ${job.total} fuentes, para que ningún sitio pese más de la mitad.`}</p>}
          {variesALot(job) && <p className="mt-2 text-[14px] leading-5 text-[#52627a]">{VARIES[i(en)]}</p>}
          <details className="mt-2">
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-[#007aa0] hover:underline">{en ? `See the ${job.total ?? job.count} sources` : `Ver las ${job.total ?? job.count} fuentes`}</summary>
            <Sources job={job} en={en} />
          </details>
        </>
      ) : (
        <>
          <p className="mb-1 text-[14px] leading-5 text-[#52627a]">{en ? `Published prices, ${unitLabel(job.unit, en)}` : `Precios publicados, ${unitLabel(job.unit, en)}`}</p>
          {folded && <>
            <p className="text-[22px] font-extrabold leading-tight tabular-nums">{amount({ ...job.sources[0], from: undefined, low: Math.min(...job.sources.map((s) => s.low)), high: Math.max(...job.sources.map((s) => s.high ?? s.low)) }, job.currency, en)}</p>
            <p className="mt-1.5 text-[14px] leading-5 text-[#52627a]">{noTypicalText(job.why, en)}</p>
          </>}
          {job.area && <p className="mt-1.5 text-[14px] leading-5 text-[#52627a]" data-price-area>{areaText(job.area, en)}</p>}
          <Sources job={job} en={en} list={shown} />
          {hidden.length > 0 && <details>
            <summary className="inline-flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-[#007aa0] hover:underline">{en ? `See the other ${hidden.length} prices` : `Ver los otros ${hidden.length} precios`}</summary>
            <Sources job={job} en={en} list={hidden} />
          </details>}
        </>
      )}
      {children && <div className="mt-3 border-t border-[#eef2f6] pt-4">{children}</div>}
    </article>
  );
}
