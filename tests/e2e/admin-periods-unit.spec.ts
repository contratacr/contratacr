import { test, expect } from "playwright/test";
import { parsePeriod, periodWindow } from "../../src/lib/admin/periods";

// Owner 2026-12-31: Hoy, Ayer, 7 and 30 days, as days of Costa Rica, each against the equivalent one before.
const now = Date.parse("2026-12-31T04:00:00Z"); // 30-dic 22:00 in Costa Rica
const iso = (ms: number) => new Date(ms).toISOString();
test("periods follow the Costa Rica day", () => {
  const today = periodWindow("today", now), yesterday = periodWindow("yesterday", now), week = periodWindow("7", now);
  expect([iso(today.from), iso(today.to), iso(today.prevFrom), iso(today.prevTo)]).toEqual(["2026-12-30T06:00:00.000Z", iso(now), "2026-12-29T06:00:00.000Z", "2026-12-30T04:00:00.000Z"]);
  expect([iso(yesterday.from), iso(yesterday.to), iso(yesterday.prevFrom)]).toEqual(["2026-12-29T06:00:00.000Z", "2026-12-30T05:59:59.999Z", "2026-12-28T06:00:00.000Z"]);
  expect([iso(week.from), iso(week.prevFrom)]).toEqual(["2026-12-24T06:00:00.000Z", "2026-12-17T06:00:00.000Z"]);
  expect([parsePeriod(undefined), parsePeriod("week"), parsePeriod("today"), parsePeriod("all")]).toEqual(["7", "7", "today", "all"]);
});
