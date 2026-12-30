import { money, noTypicalText, unitLabel } from "./format";
import { estimate, officialInstead, officialText, type PriceGuide, type PriceJob } from "./guides";

export type GuideQuestion = { q: string; a: string; /** The official source of the answer. */ link?: { url: string; name: string } };
function costAnswer(job: PriceJob, en: boolean): string {
  const unit = unitLabel(job.unit, en), { low, high } = estimate(job);
  const amount = (n: number) => money(n, job.currency, en);
  const said = low === high
    ? en ? `The estimated price is ${amount(low)} ${unit}.` : `El precio estimado es ${amount(low)} ${unit}.`
    : en ? `The estimated price is ${amount(low)} to ${amount(high)} ${unit}.` : `El precio estimado va de ${amount(low)} a ${amount(high)} ${unit}.`;
  if (job.level === "range") return low === high ? said : `${said} ${en ? `The typical price is ${amount(job.typical)}.` : `El precio típico es ${amount(job.typical)}.`}`;
  return `${said} ${noTypicalText(job, en)}`;
}

/** Common questions of a guide. Every answer is computed from the guide's own prices, without saying who published them. */
export function guideQuestions(guide: PriceGuide, en: boolean): GuideQuestion[] {
  // The questions about published prices are only of the jobs that show them.
  const estimated = guide.jobs.filter((j) => !officialInstead(j)), sources = estimated.flatMap((j) => j.sources);
  const list: GuideQuestion[] = guide.jobs.slice(0, 3).map((job) => {
    const q = en ? `${job.en}: how much does it cost?` : `${job.es}: ¿cuánto cuesta?`, o = officialInstead(job);
    if (!o) return { q, a: costAnswer(job, en) };
    const note = en ? o.noteEn : o.noteEs;
    return { q, a: `${officialText(o, en)}.${note ? ` ${note}` : ""}`, link: { url: o.url, name: en ? o.sourceEn : o.sourceEs } };
  });
  if (estimated.length) list.push({
    q: en ? "Do these prices include VAT?" : "¿Estos precios incluyen el IVA?",
    a: en
      ? "Not every published price says whether it includes VAT. When one says VAT is added, we add it. Ask for the final amount before you hire."
      : "No todos los precios publicados indican si incluyen el IVA. Cuando uno indica que se suma aparte, lo sumamos. Pida el monto final antes de contratar.",
  });
  if (sources.some((s) => s.from)) list.push({
    q: en ? "Can the final price be higher?" : "¿El precio final puede ser mayor?",
    a: en ? `Yes. Some prices are published as "from", so the final amount depends on your case.` : `Sí. Algunos precios se publican como "desde", así que el monto final depende de su caso.`,
  });
  return list;
}
