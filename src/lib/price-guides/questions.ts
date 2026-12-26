import { money, noTypicalText, unitLabel } from "./format";
import type { PriceGuide, PriceJob, PriceSource } from "./guides";

export type GuideQuestion = { q: string; a: string };
const middle = (s: PriceSource) => (s.low + (s.high ?? s.low)) / 2;

function costAnswer(job: PriceJob, en: boolean): string {
  const unit = unitLabel(job.unit, en);
  // The low and the high can round to the same amount: "between X and X" is said as one.
  if (job.level === "range" && job.low === job.high) return en
    ? `The typical price is ${money(job.typical, job.currency, en)} ${unit}, according to ${job.count} sources. Most of them publish that amount or one very close to it.`
    : `El precio típico es ${money(job.typical, job.currency, en)} ${unit}, según ${job.count} fuentes. La mayoría publica ese monto o uno muy parecido.`;
  if (job.level === "range") return en
    ? `The typical price is ${money(job.typical, job.currency, en)} ${unit}, according to ${job.count} sources. Half of the prices are between ${money(job.low, job.currency, en)} and ${money(job.high, job.currency, en)}.`
    : `El precio típico es ${money(job.typical, job.currency, en)} ${unit}, según ${job.count} fuentes. La mitad de los precios está entre ${money(job.low, job.currency, en)} y ${money(job.high, job.currency, en)}.`;
  const values = [...job.sources].sort((a, b) => middle(a) - middle(b));
  const low = Math.min(...values.map((s) => s.low)), high = Math.max(...values.map((s) => s.high ?? s.low));
  if (low === high) return en ? `The ${job.count} sources we found publish ${money(low, job.currency, en)} ${unit}.${job.area ? ` ${noTypicalText(job, en)}` : ""}` : `Las ${job.count} fuentes que encontramos publican ${money(low, job.currency, en)} ${unit}.${job.area ? ` ${noTypicalText(job, en)}` : ""}`;
  return en
    ? `The ${job.count} sources we found publish prices from ${money(low, job.currency, en)} to ${money(high, job.currency, en)} ${unit}. ${noTypicalText(job, en)}`
    : `Las ${job.count} fuentes que encontramos publican precios de ${money(low, job.currency, en)} a ${money(high, job.currency, en)} ${unit}. ${noTypicalText(job, en)}`;
}

/** Common questions of a guide. Every answer is computed from the guide's own sources: nothing is written by hand per service. */
export function guideQuestions(guide: PriceGuide, en: boolean): GuideQuestion[] {
  const sources = guide.jobs.flatMap((j) => j.sources);
  const included = sources.filter((s) => s.tax === "incluido").length, plus = sources.filter((s) => s.tax === "mas_iva").length;
  const from = sources.filter((s) => s.from).length, all = sources.length;
  const list: GuideQuestion[] = guide.jobs.slice(0, 3).map((job) => ({
    q: en ? `${job.en}: how much does it cost?` : `${job.es}: ¿cuánto cuesta?`, a: costAnswer(job, en),
  }));
  list.push({
    q: en ? "Do these prices include VAT?" : "¿Estos precios incluyen el IVA?",
    a: en
      ? `Of the ${all} published prices, ${included} say VAT is included and ${plus} say it is added. The rest do not say or are exempt. Ask for the final amount before you hire.`
      : `De los ${all} precios publicados, ${included} indican que el IVA está incluido y ${plus} que se suma aparte. Los demás no lo indican o están exentos. Pida el monto final antes de contratar.`,
  });
  if (from > 0) list.push({
    q: en ? "Can the final price be higher?" : "¿El precio final puede ser mayor?",
    a: en ? `Yes. ${from} of the ${all} prices are published as "from", so the final amount depends on your case.` : `Sí. ${from} de los ${all} precios se publican como "desde", así que el monto final depende de su caso.`,
  });
  return list;
}
