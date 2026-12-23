import { getCategoryLabel } from "@/lib/data/categories";

type Pair = readonly [es: string, en: string];
/** Question of the H1 and what changes the price, per service. Every service in data.json needs an entry (the unit test checks it). */
export const GUIDE_COPY: Record<string, { question: Pair; factors: readonly Pair[] }> = {};

const pick = ([es, english]: Pair, locale: string) => ({ es, en: english })[locale] ?? es;
export function guideQuestion(service: string, locale: string): string {
  const copy = GUIDE_COPY[service];
  if (copy) return pick(copy.question, locale);
  const name = getCategoryLabel(service, locale).toLowerCase();
  return pick([`¿Cuánto cuesta el servicio de ${name} en Costa Rica?`, `How much does ${name} cost in Costa Rica?`], locale);
}
export function guideFactors(service: string, locale: string): string[] {
  return (GUIDE_COPY[service]?.factors ?? []).map((f) => pick(f, locale));
}
