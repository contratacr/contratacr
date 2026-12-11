import { aLas, clockTime } from "@/lib/clock-time";
import { z } from "zod";

/**
 * Horario de atención de un profesional (2026-11-29, Isaac: «que la gente encuentre quién atiende hoy o ahora»).
 *
 * UNA sola fuente: `pro_appointment_schedules.weekly` + `closed_dates`, la misma tabla de la que el calendario de
 * citas de Pro saca las horas que un cliente puede reservar (pro_appointment_schedule_covers / _start, migración 294).
 * Lo que el profesional pone aquí es lo que se reserva; no hay una copia aparte. La migración 630 deja una copia
 * derivada en `professionals.work_hours` (por disparador) solo para leerla barata desde la búsqueda y el panel.
 *
 * - weekday: 1 = lunes … 7 = domingo (ISO, igual que la tabla de Pro).
 * - start/end: "HH:MM" en cuartos de hora, el mismo día (end > start). Varias franjas por día (jornada partida).
 * - closedDates: días libres y feriados ("YYYY-MM-DD"), sin horario ese día.
 * - specialHours: otro horario para una fecha concreta (migración 740, columna special_hours). Reemplaza el horario
 *   semanal solo ese día y puede abrir un día que normalmente está cerrado. Si la fecha también está libre, gana libre.
 * - Todo se calcula con la hora de Costa Rica (UTC-6, sin horario de verano).
 */

export type WorkBlock = { weekday: number; start: string; end: string };
export type SpecialHours = { date: string; start: string; end: string };
export type WorkHours = { weekly: WorkBlock[]; closedDates: string[]; specialHours?: SpecialHours[] };

const time = z.string().regex(/^([01]\d|2[0-3]):(00|15|30|45)$/);
const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T12:00:00Z`);
  return Number.isFinite(+d) && d.toISOString().slice(0, 10) === v;
});
const block = z.object({ weekday: z.number().int().min(1).max(7), start: time, end: time }).strict().refine((v) => v.end > v.start);

const special = z.object({ date, start: time, end: time }).strict().refine((v) => v.end > v.start);

/** Same limits and rules as pro_appointment_schedule_record (294): ≤ 28 franjas, ≤ 90 días libres, sin cruces. */
export const workHoursInput = z.object({
  revision: z.number().int().nonnegative(),
  weekly: z.array(block).max(28),
  closedDates: z.array(date).max(90),
  /** Absent = leave what is stored (a database without migration 740, or a client that does not know the field). */
  specialHours: z.array(special).max(90).optional(),
}).strict().superRefine((v, c) => {
  const specialDates = (v.specialHours ?? []).map((s) => s.date);
  if (new Set(specialDates).size !== specialDates.length || specialDates.some((d) => v.closedDates.includes(d))) c.addIssue({ code: "custom", message: "Duplicate date" });
  if (new Set(v.closedDates).size !== v.closedDates.length) c.addIssue({ code: "custom", message: "Duplicate date" });
  for (let i = 0; i < v.weekly.length; i++) for (let j = 0; j < i; j++) {
    const a = v.weekly[i]!, b = v.weekly[j]!;
    if (a.weekday === b.weekday && a.start < b.end && b.start < a.end) c.addIssue({ code: "custom", message: "Overlapping hours" });
  }
});
export type WorkHoursInput = z.infer<typeof workHoursInput>;

/** Tolerant reader for stored JSON (professionals.work_hours or the Pro row): bad blocks are dropped, never invented. */
export function parseWorkHours(value: unknown): WorkHours | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as { weekly?: unknown; closedDates?: unknown; closed_dates?: unknown; specialHours?: unknown; special_hours?: unknown };
  const weekly = Array.isArray(raw.weekly) ? raw.weekly.filter((b): b is WorkBlock => block.safeParse(b).success) : [];
  const closedDates = parseClosedDates(raw.closedDates ?? raw.closed_dates);
  const specialHours = parseSpecialHours(raw.specialHours ?? raw.special_hours);
  return weekly.length ? { weekly, closedDates, ...(specialHours.length ? { specialHours } : {}) } : null;
}
export const parseSpecialHours = (value: unknown): SpecialHours[] =>
  Array.isArray(value) ? value.filter((s): s is SpecialHours => special.safeParse(s).success) : [];
export const parseClosedDates = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((d): d is string => typeof d === "string" && date.safeParse(d).success) : [];

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
/** "08:00" → "8:00" (como se dice la hora en la ficha). */
export const shortTime = clockTime;

/** Costa Rica date ("YYYY-MM-DD"), ISO weekday (1 = lunes) and minutes since midnight. */
export function crNow(nowMs = Date.now()) {
  const cr = new Date(nowMs - 6 * 3600_000);
  const day = cr.getUTCDay();
  return { date: cr.toISOString().slice(0, 10), weekday: day === 0 ? 7 : day, minute: cr.getUTCHours() * 60 + cr.getUTCMinutes() };
}
const addDays = (isoDate: string, days: number) => new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * 86400_000).toISOString().slice(0, 10);

/** Franjas de una fecha concreta, ordenadas: vacío si es día libre; el horario especial si la fecha lo tiene. */
export function blocksOn(hours: WorkHours, isoDate: string, weekday: number): WorkBlock[] {
  if (hours.closedDates.includes(isoDate)) return [];
  const own = hours.specialHours?.find((s) => s.date === isoDate);
  if (own) return [{ weekday, start: own.start, end: own.end }];
  return hours.weekly.filter((b) => b.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start));
}

export type WorkRange = { start: string; end: string };
export type WorkStatus =
  /** Atiende en este momento; `closes` = fin de la franja actual (franjas pegadas se unen). */
  | { state: "now"; closes: string }
  /** Hoy todavía atiende, más tarde: las franjas que quedan hoy. */
  | { state: "later"; today: WorkRange[] }
  /** Hoy ya no atiende (o no atiende); `next` = la próxima apertura en las dos semanas siguientes. */
  | { state: "off"; endedToday: boolean; next: { inDays: number; weekday: number; date: string; time: string } | null };

/** Estado de hoy y ahora. null cuando el profesional no publicó horario (no se inventa nada). */
export function workStatus(hours: WorkHours | null | undefined, nowMs = Date.now()): WorkStatus | null {
  if (!hours || !hours.weekly.length) return null;
  const now = crNow(nowMs);
  const today = blocksOn(hours, now.date, now.weekday);
  const current = today.find((b) => minutes(b.start) <= now.minute && now.minute < minutes(b.end));
  if (current) {
    let end = current.end;
    for (const b of today) if (b.start <= end && b.end > end) end = b.end;
    return { state: "now", closes: end };
  }
  const remaining = today.filter((b) => minutes(b.start) > now.minute);
  if (remaining.length) return { state: "later", today: remaining.map(({ start, end }) => ({ start, end })) };
  for (let inDays = 1; inDays <= 14; inDays++) {
    const d = addDays(now.date, inDays);
    const weekday = ((now.weekday - 1 + inDays) % 7) + 1;
    const first = blocksOn(hours, d, weekday)[0];
    if (first) return { state: "off", endedToday: today.length > 0, next: { inDays, weekday, date: d, time: first.start } };
  }
  return { state: "off", endedToday: today.length > 0, next: null };
}

/** «Atiende hoy»: le quedan horas hoy (ahora o más tarde). Quien ya cerró a las 17:00 no sirve a las 18:00. */
export const worksToday = (s: WorkStatus | null | undefined) => !!s && (s.state === "now" || s.state === "later");
export const worksNow = (s: WorkStatus | null | undefined) => s?.state === "now";
export type WorkFilter = "hoy" | "ahora";
export const parseWorkFilter = (value: string | null | undefined): WorkFilter | null => value === "hoy" || value === "ahora" ? value : null;
export const matchesWorkFilter = (s: WorkStatus | null | undefined, filter: WorkFilter) => filter === "ahora" ? worksNow(s) : worksToday(s);

/**
 * Los chips «Atiende hoy» / «Atiende ahora» solo salen cuando suficientes resultados tienen horario (como
 * `openNowUseful` de los lugares): ≥ 30 % del conjunto SIN filtrar y al menos 3 profesionales. Con menos, el
 * chip llevaría casi siempre a una lista vacía o de uno.
 */
export const WORK_HOURS_MIN_SHARE = 0.3;
export const WORK_HOURS_MIN_PROS = 3;
export const workHoursUseful = (total: number, withHours: number) =>
  total > 0 && withHours >= WORK_HOURS_MIN_PROS && withHours / total >= WORK_HOURS_MIN_SHARE;

const DAYS_ES = ["lunes", "martes", "miércoles", "jueves", "viernes", "sábado", "domingo"] as const;
const DAYS_EN = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"] as const;
/** Nombre del día ISO (1 = lunes). */
export const dayName = (weekday: number, en: boolean) => (en ? DAYS_EN : DAYS_ES)[(weekday - 1 + 7) % 7]!;

function rangesText(ranges: WorkRange[], en: boolean) {
  const parts = ranges.map((r) => en ? `${shortTime(r.start)} to ${shortTime(r.end)}` : `de ${shortTime(r.start)} a ${shortTime(r.end)}`);
  if (en) return `from ${parts.join(" and from ")}`;
  return parts.join(" y ");
}

/**
 * Texto corto para la ficha, las tarjetas y el asistente:
 * «Atiende hoy de 8 am a 5 pm» · «Atiende ahora · cierra a las 5 pm» · «No atiende hoy · vuelve el lunes a las 8 am».
 */
export function workStatusText(s: WorkStatus, en: boolean): { label: string; detail: string | null; open: boolean } {
  const t = (es: string, english: string) => en ? english : es;
  if (s.state === "now") return { label: t("Atiende ahora", "Available now"), detail: t(`cierra ${aLas(s.closes)}`, `closes at ${shortTime(s.closes)}`), open: true };
  if (s.state === "later") return { label: t(`Atiende hoy ${rangesText(s.today, false)}`, `Available today ${rangesText(s.today, true)}`), detail: null, open: true };
  const label = s.endedToday ? t("Ya no atiende hoy", "No longer available today") : t("No atiende hoy", "Not available today");
  if (!s.next) return { label, detail: null, open: false };
  const at = shortTime(s.next.time), alas = aLas(s.next.time);
  const when = s.next.inDays === 1
    ? t(`vuelve mañana ${alas}`, `back tomorrow at ${at}`)
    : s.next.inDays < 7
      ? t(`vuelve el ${dayName(s.next.weekday, false)} ${alas}`, `back ${dayName(s.next.weekday, true)} at ${at}`)
      : t(`vuelve el ${dayName(s.next.weekday, false)} ${Number(s.next.date.slice(8, 10))} ${alas}`, `back ${dayName(s.next.weekday, true)}, ${new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(new Date(`${s.next.date}T12:00:00Z`))} at ${at}`);
  return { label, detail: when, open: false };
}
/** One line: label + " · " + detail. */
export const workStatusLine = (s: WorkStatus, en: boolean) => {
  const { label, detail } = workStatusText(s, en);
  return detail ? `${label} · ${detail}` : label;
};

/**
 * La semana agrupada para leer de un vistazo: «Lunes a viernes: 8:00 a 17:00», «Sábado: 8:00 a 12:00»,
 * «Domingo: Cerrado». Días seguidos con las mismas franjas se juntan.
 */
export function weekSummary(hours: WorkHours, en: boolean): { days: string; hours: string; closed: boolean }[] {
  const key = (weekday: number) => hours.weekly.filter((b) => b.weekday === weekday).sort((a, b) => a.start.localeCompare(b.start)).map((b) => `${b.start}-${b.end}`).join(",");
  const rows: { from: number; to: number; key: string }[] = [];
  for (let d = 1; d <= 7; d++) {
    const k = key(d), last = rows[rows.length - 1];
    if (last && last.key === k && last.to === d - 1) last.to = d;
    else rows.push({ from: d, to: d, key: k });
  }
  const cap = (s: string) => s.charAt(0).toLocaleUpperCase(en ? "en-US" : "es-CR") + s.slice(1);
  return rows.map((r) => {
    const days = r.from === r.to ? cap(dayName(r.from, en))
      : r.to === r.from + 1 ? `${cap(dayName(r.from, en))} ${en ? "and" : "y"} ${dayName(r.to, en)}`
        : `${cap(dayName(r.from, en))} ${en ? "to" : "a"} ${dayName(r.to, en)}`;
    if (!r.key) return { days, hours: en ? "Closed" : "Cerrado", closed: true };
    const text = r.key.split(",").map((p) => {
      const [a, b] = p.split("-");
      return en ? `${shortTime(a!)} to ${shortTime(b!)}` : `${shortTime(a!)} a ${shortTime(b!)}`;
    }).join(en ? ", " : " y ");
    return { days, hours: text, closed: false };
  });
}

export type SpecialDateRow = { date: string; day: string; hours: string; closed: boolean };
/** «Sábado, 20 de diciembre» (con el año cuando no es el actual). */
export function specialDateLabel(isoDate: string, en: boolean, today = crNow().date) {
  const text = new Intl.DateTimeFormat(en ? "en-US" : "es-CR", {
    weekday: "long", day: "numeric", month: "long", timeZone: "UTC",
    ...(isoDate.slice(0, 4) === today.slice(0, 4) ? {} : { year: "numeric" as const }),
  }).format(new Date(`${isoDate}T12:00:00Z`));
  return text.charAt(0).toLocaleUpperCase(en ? "en-US" : "es-CR") + text.slice(1);
}
/** Días libres y horarios especiales de hoy en adelante, en orden de fecha. */
export function specialDateRows(hours: Pick<WorkHours, "closedDates" | "specialHours">, en: boolean, nowMs = Date.now()): SpecialDateRow[] {
  const today = crNow(nowMs).date;
  const closed = hours.closedDates.map((date) => ({ date, hours: en ? "Closed" : "No atiende", closed: true }));
  const open = (hours.specialHours ?? []).filter((s) => !hours.closedDates.includes(s.date))
    .map((s) => ({ date: s.date, hours: `${shortTime(s.start)} ${en ? "to" : "a"} ${shortTime(s.end)}`, closed: false }));
  return [...closed, ...open].filter((r) => r.date >= today).sort((a, b) => a.date.localeCompare(b.date))
    .map((r) => ({ ...r, day: specialDateLabel(r.date, en, today) }));
}

/** Atajos del editor. */
export const HALF_DAY = { start: "08:00", end: "12:00" } as const;
export const PRESET_WEEKDAYS: WorkBlock[] = [1, 2, 3, 4, 5].map((weekday) => ({ weekday, start: "08:00", end: "17:00" }));
export const PRESET_SATURDAY_MORNING: WorkBlock = { weekday: 6, start: "08:00", end: "12:00" };

const NOW_TERMS = ["ahora", "ahora mismo", "ahorita", "en este momento", "ya mismo", "now", "right now"];
const TODAY_TERMS = ["hoy", "today", "este dia", "this day"];
/**
 * Assistant (2026-11-29): «abogado que trabaje hoy» → "hoy"; «plomero disponible ahora en Heredia» → "ahora".
 * Whole words over accent-free lowercase text; «ahora» wins when both appear. «hoy en día» is not a time request.
 */
export function workFilterFromText(text: string): WorkFilter | null {
  const p = ` ${text.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9ñ]+/g, " ").trim()} `.replace(/ hoy en dia /g, " ");
  if (NOW_TERMS.some((term) => p.includes(` ${term} `))) return "ahora";
  if (TODAY_TERMS.some((term) => p.includes(` ${term} `))) return "hoy";
  return null;
}

/** Label of a professional without published hours, listed after the confirmed ones. */
export const unconfirmedHoursLabel = (en: boolean) => en ? "Hours not confirmed" : "Horario sin confirmar";

/** Assistant answer for «… que atienda hoy / ahora»: confirmed hours first, then the unconfirmed ones. */
export function workHoursAnswer(o: { en: boolean; filter: WorkFilter; confirmed: number; unconfirmed: number; service: string; place: string }): string {
  const { en, confirmed, unconfirmed, service, place } = o;
  const when = o.filter === "ahora" ? (en ? "now" : "ahora") : (en ? "today" : "hoy");
  if (confirmed === 0) {
    return en
      ? `None of the professionals for ${service} in ${place} has confirmed hours for ${when}. ${unconfirmed === 1 ? "This one has" : "These have"} hours not confirmed: ask before you go.`
      : `Ningún profesional de ${service} en ${place} tiene horario confirmado para ${when}. ${unconfirmed === 1 ? "Este aparece" : "Estos aparecen"} con horario sin confirmar: consulte antes de ir.`;
  }
  const after = unconfirmed > 0 ? (en ? `; after them, ${unconfirmed} with hours not confirmed` : `; después, ${unconfirmed} con horario sin confirmar`) : "";
  return en
    ? `${confirmed === 1 ? "1 professional" : `${confirmed} professionals`} for ${service} in ${place} ${confirmed === 1 ? "is" : "are"} available ${when}, with confirmed hours${after}.`
    : `${confirmed === 1 ? "1 profesional" : `${confirmed} profesionales`} de ${service} en ${place} ${confirmed === 1 ? "atiende" : "atienden"} ${when} con horario confirmado${after}.`;
}
