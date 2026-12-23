import { money, type PriceJob, type PriceSource, type PriceUnit } from "@/lib/price-guides/guides";

const UNIT: Record<PriceUnit, readonly [string, string]> = {
  trabajo: ["por trabajo", "per job"], visita: ["por visita", "per visit"], hora: ["por hora", "per hour"], m2: ["por m²", "per m²"],
  mes: ["por mes", "per month"], sesion: ["por sesión", "per session"], equipo: ["por equipo", "per unit"], unidad: ["por unidad", "each"], tramite: ["por trámite", "per procedure"],
};
const TAX: Record<PriceSource["tax"], readonly [string, string]> = {
  incluido: ["IVA incluido", "VAT included"], mas_iva: ["más IVA", "plus VAT"], no_indica: ["no indica si incluye IVA", "does not say if VAT is included"], exento: ["sin IVA", "no VAT"],
};
const i = (en: boolean) => (en ? 1 : 0);

export function unitLabel(unit: PriceUnit, en: boolean) { return UNIT[unit][i(en)]; }
export function dateLabel(date: string, en: boolean) {
  const full = date.length > 7;
  return new Date(`${full ? date : `${date}-01`}T12:00:00Z`).toLocaleDateString(en ? "en-US" : "es-CR", { ...(full ? { day: "numeric" } : {}), month: "long", year: "numeric", timeZone: "UTC" });
}
function amount(s: PriceSource, currency: PriceJob["currency"], en: boolean) {
  const value = s.high ? `${money(s.low, currency)} ${en ? "to" : "a"} ${money(s.high, currency)}` : money(s.low, currency);
  return s.from ? `${en ? "from" : "desde"} ${value}` : value;
}

function Sources({ job, en, open }: { job: PriceJob; en: boolean; open?: boolean }) {
  const list = (
    <ul className="space-y-2.5 pt-1" data-price-sources>
      {job.sources.map((s, n) => (
        <li key={`${s.url}-${n}`} className="text-[14px] leading-5 text-[#52627a]">
          <span className="font-bold tabular-nums text-[#162543]">{amount(s, job.currency, en)}</span>{" · "}
          <a href={s.url} target="_blank" rel="noopener nofollow" className="inline-block py-1 font-semibold text-[#007aa0] underline underline-offset-2">{s.name}</a>
          {" · "}{TAX[s.tax][i(en)]}{" · "}
          {s.published ? `${en ? "published" : "publicado"} ${dateLabel(s.published, en)}` : `${en ? "no publication date, read" : "sin fecha de publicación, leído"} ${dateLabel(s.readOn, en)}`}
        </li>
      ))}
    </ul>
  );
  if (open) return list;
  return (
    <details className="group">
      <summary className="inline-flex min-h-11 cursor-pointer items-center text-[14px] font-semibold text-[#007aa0] hover:underline">{en ? `See the ${job.count} sources` : `Ver las ${job.count} fuentes`}</summary>
      {list}
    </details>
  );
}

/** The jobs with a range: a table on wide screens; on phones each job is a block with its three figures. */
export function PriceTable({ jobs, en, caption }: { jobs: PriceJob[]; en: boolean; caption: string }) {
  const head = en ? ["Job", "Low", "Typical", "High"] : ["Trabajo", "Bajo", "Típico", "Alto"];
  return (
    <table data-price-table className="block w-full text-left sm:table">
      <caption className="sr-only">{caption}</caption>
      <thead className="hidden sm:table-header-group">
        <tr className="border-b border-[#d7e1ea] text-[13px] font-semibold text-[#52627a]">{head.map((h, n) => <th key={h} scope="col" className={n ? "px-3 py-2 text-right" : "py-2 pr-3"}>{h}</th>)}</tr>
      </thead>
      {jobs.map((job) => job.level === "range" && (
        <tbody key={job.id} data-price-job={job.id} className="block border-b border-[#e5e9ee] py-4 sm:table-row-group sm:py-0">
          <tr className="grid grid-cols-3 gap-y-2 sm:table-row">
            <th scope="row" className="col-span-3 text-left text-[17px] font-bold leading-6 text-[#162543] sm:pr-3 sm:pt-4">
              {job[en ? "en" : "es"]} <span className="block text-[14px] font-medium text-[#52627a]">{unitLabel(job.unit, en)}</span>
            </th>
            {([["low", job.low], ["typical", job.typical], ["high", job.high]] as const).map(([key, value], n) => (
              <td key={key} className={`align-top tabular-nums sm:px-3 sm:pt-4 sm:text-right ${key === "typical" ? "text-[17px] font-extrabold text-[#162543]" : "text-[15px] font-semibold text-[#334155]"}`}>
                <span className="block text-[13px] font-medium text-[#52627a] sm:hidden">{head[n + 1]}</span>{money(value, job.currency)}
              </td>
            ))}
          </tr>
          <tr className="block sm:table-row"><td colSpan={4} className="block sm:table-cell sm:pb-3"><Sources job={job} en={en} /></td></tr>
        </tbody>
      ))}
    </table>
  );
}

/** Jobs with 2 to 4 sources: their individual figures, never a typical price. */
export function ReferencePrices({ jobs, en }: { jobs: PriceJob[]; en: boolean }) {
  return (
    <ul className="divide-y divide-[#e5e9ee]">
      {jobs.map((job) => (
        <li key={job.id} data-price-reference={job.id} className="py-4 first:pt-1">
          <h3 className="text-[17px] font-bold leading-6 text-[#162543]">{job[en ? "en" : "es"]}</h3>
          <p className="mb-1 text-[14px] font-medium text-[#52627a]">{unitLabel(job.unit, en)}</p>
          <Sources job={job} en={en} open />
        </li>
      ))}
    </ul>
  );
}
