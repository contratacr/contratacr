import type { Context } from "./command";
import { refuse } from "./errors";
import { entitled } from "./permissions";
import type { Hours } from "./session";
import { dayInCostaRica, iso } from "./store";

// When a business can receive somebody: pro_appointment_slot_free, _slots, _calendar and what they stand on, over the jobs of this object, the hours it opened one by
// one and the week of its public profile, which arrives with the request.

export const MINUTE = 60_000, DAY = 86_400_000, CR = 6 * 3_600_000, AHEAD_DAYS = 90;
/** An hour as the panel and the site write it: "2026-12-28T09:00:00-06:00". */
export const clock = (ms: number | null): string | null => (ms === null ? null : `${iso(ms - CR).slice(0, 19)}-06:00`);
/** The moment of a text with its zone, or null (pro_instant). */
export function instant(v: unknown): number | null {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2})$/.test(v)) return null;
  const at = Date.parse(v), day = v.slice(0, 10), real = Date.parse(`${day}T00:00:00Z`);
  return Number.isNaN(at) || Number.isNaN(real) || iso(real).slice(0, 10) !== day ? null : at;
}
export const dayStart = (day: string) => Date.parse(`${day}T00:00:00Z`) + CR;
export const isDuration = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 15 && (v as number) <= 480 && (v as number) % 15 === 0;
const minutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));

/** The business receives requests at all (pro_appointment_enabled): Pro in force and a public profile. */
export const receives = (ctx: Context) => entitled(ctx.session.owner, ctx.now) && !!ctx.session.owner?.professional;
export function hoursOf(ctx: Context): Hours | null { return ctx.session.hours === undefined ? refuse("XX000", "The hours of the business did not arrive") : ctx.session.hours; }

export type VisitSettings = { revision: number; buffer_minutes: number; notice_minutes: number; questions: string };
export const visitSettings = (ctx: Context): VisitSettings => ctx.store.one<VisitSettings>("select revision, buffer_minutes, notice_minutes, questions from visit_settings") ?? { revision: 0, buffer_minutes: 0, notice_minutes: 15, questions: "[]" };

/** What is taken and what is open between two moments, read once: a month asks about three thousand quarters of an hour. */
export function agenda(ctx: Context, from: number, to: number, except: string | null = null) {
  const hours = hoursOf(ctx), { buffer_minutes, notice_minutes } = visitSettings(ctx), gap = buffer_minutes * MINUTE;
  const taken = ctx.store.all<{ s: number; e: number }>("select starts_at s, ends_at e from jobs where cancelled = 0 and starts_at < ? and ends_at > ? and id is not ?", to + 480 * MINUTE + gap, from - gap, except);
  const open = ctx.store.all<{ s: number; e: number }>("select starts_at s, ends_at e from openings where starts_at <= ? and ends_at > ?", to, from);
  /** The blocks of one day: its own, or those of its day of the week. */
  const blocks = (at: number) => {
    const day = dayInCostaRica(at), own = hours?.specialHours.filter((b) => b.date === day) ?? [], weekday = new Date(`${day}T00:00:00Z`).getUTCDay() || 7;
    return own.length ? own : (hours?.weekly.filter((b) => b.weekday === weekday) ?? []);
  };
  const minute = (at: number) => (((at - CR) % DAY) + DAY) % DAY / MINUTE;
  return {
    /** It can be agreed: far enough, whole quarters, inside the hours and with nothing else at that time. */
    free(at: number | null, duration: number): at is number {
      if (at === null || !isDuration(duration) || at <= ctx.now + notice_minutes * MINUTE || at >= ctx.now + AHEAD_DAYS * DAY || at % (15 * MINUTE) !== 0) return false;
      const end = at + duration * MINUTE, m = minute(at);
      if (hours?.closedDates.includes(dayInCostaRica(at))) return false;
      if (!open.some((o) => o.s <= at && o.e >= end) && !blocks(at).some((b) => m >= minutes(b.start) && m + duration <= minutes(b.end))) return false;
      return !taken.some((j) => j.s < end + gap && j.e > at - gap);
    },
    /** It is one of the hours that are offered: counted from where each block starts. Without a week, any. */
    offered(at: number): boolean {
      if (!hours) return true;
      const step = hours.durationMinutes, m = minute(at);
      return open.some((o) => o.s <= at && o.e > at && ((at - o.s) / MINUTE) % step === 0) || blocks(at).some((b) => m >= minutes(b.start) && m < minutes(b.end) && (m - minutes(b.start)) % step === 0);
    },
  };
}
export type Slot = { start: string; end: string };
export function slotsOf(calendar: ReturnType<typeof agenda>, day: string, duration: number, any = false): Slot[] {
  const first = dayStart(day), all: Slot[] = [];
  for (let at = first; at < first + DAY; at += 15 * MINUTE) if (calendar.free(at, duration) && (any || calendar.offered(at))) all.push({ start: clock(at)!, end: clock(at + duration * MINUTE)! });
  return all;
}
/** A day that can still be asked for. */
export function askable(ctx: Context, day: string): boolean { const today = dayInCostaRica(ctx.now); return day >= today && day <= dayInCostaRica(ctx.now + AHEAD_DAYS * DAY); }
