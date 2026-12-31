// Periods of «Analítica» (owner 2026-12-31): today, yesterday, 7 and 30 days, as days of Costa Rica (UTC−6 all year),
// each with the equivalent one right before it. «Hoy» is compared with yesterday up to the same hour.
export const PERIODS = [["today", "Hoy"], ["yesterday", "Ayer"], ["7", "7 días"], ["30", "30 días"]] as const;
export type AnalyticsPeriod = (typeof PERIODS)[number][0] | "week" | "all";

export function parsePeriod(value: string | undefined): AnalyticsPeriod {
  return value === "today" || value === "yesterday" || value === "30" || value === "all" ? value : "7";
}

const DAY = 86400000, OFFSET = 6 * 3600000;
export type PeriodWindow = { from: number; to: number; prevFrom: number; prevTo: number; days: number; label: string };

export function periodWindow(period: AnalyticsPeriod, now = Date.now()): PeriodWindow {
  const start = Math.floor((now - OFFSET) / DAY) * DAY + OFFSET;
  if (period === "all") return { from: 0, to: now, prevFrom: 0, prevTo: -1, days: 0, label: "Todo el tiempo" };
  const days = period === "today" || period === "yesterday" ? 1 : period === "30" ? 30 : 7;
  const to = period === "yesterday" ? start - 1 : now;
  const from = period === "yesterday" ? start - DAY : start - (days - 1) * DAY;
  return { from, to, prevFrom: from - days * DAY, prevTo: to - days * DAY, days, label: period === "today" ? "Hoy" : period === "yesterday" ? "Ayer" : `Últimos ${days} días` };
}
