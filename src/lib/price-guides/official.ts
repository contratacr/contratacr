// Official figures by the name of a job, for the assistant. Apart from guides.ts so that its Worker does not carry every source of every guide (data.json).
// officials.json is written by scripts/directory/service-prices/build-price-guides.mjs; it is never edited by hand.
import raw from "./officials.json";
import { money } from "./format";
import { inForceOn, officialMinimumOver } from "./official-minimum.mjs";

/** `kind`: a minimum ("minimo") or a set amount or band ("tarifa"). Always in colones, never part of a range. */
export type OfficialPrice = {
  kind: "minimo" | "tarifa"; high?: number; /** What it includes or leaves out. */ noteEs?: string; noteEn?: string; validTo?: string; readOn?: string; es: string; en: string; low: number; unitEs: string; unitEn: string; sourceEs: string; sourceEn: string; url: string; /** Only when the source says since when. */ validFrom?: string };

const OFFICIALS = raw as unknown as Record<string, { official: OfficialPrice[]; jobs: { id: string; es: string; unit: string; currency: string; low: number }[] } | undefined>;
/** The official minimum in place of the estimate of a job, by its name, or undefined. */
export function officialInsteadOf(service: string, jobName: string): OfficialPrice | undefined {
  const guide = OFFICIALS[service], job = guide?.jobs.find((j) => j.es === jobName);
  return guide && job && officialMinimumOver(inForceOn(guide.official), job, job.low);
}
/** "Mínimo oficial: ₡90.750 por hora". */
export function officialText(o: OfficialPrice, en: boolean): string {
  return `${en ? "Official minimum" : "Mínimo oficial"}: ${money(o.low, "CRC", en)} ${en ? o.unitEn : o.unitEs}`;
}
