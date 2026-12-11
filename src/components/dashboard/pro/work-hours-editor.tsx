"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { CalendarDays, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionesAlPie } from "@/components/ui/acciones-al-pie";
import { Skeleton } from "@/components/ui/content-loading";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import {
  crNow, dayName, HALF_DAY, PRESET_SATURDAY_MORNING, PRESET_WEEKDAYS, shortTime, specialDateRows, workHoursInput,
  type SpecialHours, type WorkBlock,
} from "@/lib/work-hours";

/**
 * «Horario de atención» (Mi perfil → Horario de atención). Per-day ranges with presets, «Cerrado» per day and «Fechas
 * especiales» (a future date that is a day off or has other hours; without migration 740 only days off). It saves to the same schedule the Pro appointment calendar books from (/api/horario-de-atencion), so
 * what is shown in search is what a client can book. Loads once, with a skeleton of the final size.
 */
const api = "/api/horario-de-atencion";
const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
const MAX_PER_DAY = 3;
const field = "min-h-11 rounded-xl border border-[#d7e1ea] bg-white px-2.5 text-[15px] font-semibold text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]";

type State = { revision: number; weekly: WorkBlock[]; closedDates: string[]; specialHours: SpecialHours[]; specialAvailable: boolean };

export function WorkHoursEditor({ onSaved }: { onSaved?: () => void }) {
  const en = useLocale() === "en";
  const t = (es: string, english: string) => (en ? english : es);
  const [state, setState] = useState<State | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [loadError, setLoadError] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);
  const [newDay, setNewDay] = useState("");
  const [kind, setKind] = useState<"closed" | "hours">("closed");
  const [range, setRange] = useState<{ start: string; end: string }>(HALF_DAY);
  const [adding, setAdding] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const lock = useRef(false);
  const today = crNow().date;

  useEffect(() => {
    const c = new AbortController();
    fetch(api, { cache: "no-store", signal: c.signal })
      .then(async (r) => {
        const body = await r.json();
        if (!r.ok) throw new Error(String(r.status));
        if (c.signal.aborted) return;
        if (body.available === false) { setUnavailable(true); return; }
        setState({ revision: body.revision ?? 0, weekly: body.weekly ?? [], closedDates: body.closedDates ?? [], specialHours: body.specialHours ?? [], specialAvailable: body.specialAvailable === true });
        setLoadError(false);
      })
      .catch(() => { if (!c.signal.aborted) setLoadError(true); });
    return () => c.abort();
  }, [attempt]);

  if (unavailable) {
    return <p className="text-sm text-[#52627a]">{t("El horario de atención todavía no está disponible en esta versión.", "Working hours are not available in this version yet.")}</p>;
  }
  if (loadError) {
    return (
      <div role="alert" className="space-y-3 text-sm text-[#52627a]">
        <p>{t("No se pudo cargar su horario.", "Your hours could not be loaded.")}</p>
        <Button type="button" variant="secondary" onClick={() => { setLoadError(false); setAttempt((n) => n + 1); }}>{t("Reintentar", "Retry")}</Button>
      </div>
    );
  }
  if (!state) {
    return (
      <div data-work-hours-loading className="space-y-3" aria-busy="true">
        <Skeleton className="h-10 w-full rounded-xl" />
        {Array.from({ length: 7 }, (_, i) => <Skeleton key={i} className="h-14 w-full rounded-xl" />)}
      </div>
    );
  }

  const change = (next: Partial<State>) => { setState({ ...state, ...next }); setDirty(true); setMessage(null); };
  const dayBlocks = (weekday: number) => state.weekly.filter((b) => b.weekday === weekday);
  const setDay = (weekday: number, blocks: WorkBlock[]) =>
    change({ weekly: [...state.weekly.filter((b) => b.weekday !== weekday), ...blocks].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)) });
  const applyPreset = (blocks: WorkBlock[]) => {
    const days = new Set(blocks.map((b) => b.weekday));
    change({ weekly: [...state.weekly.filter((b) => !days.has(b.weekday)), ...blocks].sort((a, b) => a.weekday - b.weekday || a.start.localeCompare(b.start)) });
  };
  const futureClosed = state.closedDates.filter((d) => d >= today).sort();
  const futureSpecial = state.specialHours.filter((s) => s.date >= today);
  const dateRows = specialDateRows(state, en);
  const special = state.specialAvailable;
  const asHours = special && kind === "hours";
  const badRange = asHours && range.end <= range.start;
  const halfDay = range.start === HALF_DAY.start && range.end === HALF_DAY.end;
  // A date has one entry: adding it again replaces what it had.
  const canAdd = !!newDay && newDay >= today && !badRange && (asHours
    ? futureSpecial.length < 90 || futureSpecial.some((s) => s.date === newDay)
    : !futureClosed.includes(newDay) && futureClosed.length < 90);
  const addDate = () => {
    const closed = futureClosed.filter((d) => d !== newDay);
    const others = futureSpecial.filter((s) => s.date !== newDay);
    change({
      closedDates: asHours ? closed : [...closed, newDay].sort(),
      specialHours: asHours ? [...others, { date: newDay, ...range }].sort((a, b) => a.date.localeCompare(b.date)) : others,
    });
    setNewDay("");
    setAdding(false);
  };
  const removeDate = (d: string) => change({ closedDates: state.closedDates.filter((x) => x !== d), specialHours: state.specialHours.filter((s) => s.date !== d) });

  async function save() {
    if (!state || lock.current) return;
    const payload = {
      revision: state.revision, weekly: state.weekly, closedDates: state.closedDates.filter((d) => d >= today),
      ...(state.specialAvailable ? { specialHours: state.specialHours.filter((s) => s.date >= today) } : {}),
    };
    const parsed = workHoursInput.safeParse(payload);
    if (!parsed.success) {
      setMessage({ kind: "error", text: t("Revise los horarios: cada franja debe terminar después de empezar y no cruzarse con otra del mismo día.", "Check the hours: each range must end after it starts and not overlap another one on the same day.") });
      return;
    }
    lock.current = true;
    setSaving(true);
    setMessage(null);
    try {
      const r = await fetch(api, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed.data) });
      const body = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(typeof body.error === "string" ? body.error : "");
      setState({ revision: body.revision, weekly: body.weekly, closedDates: body.closedDates, specialHours: body.specialHours ?? [], specialAvailable: state.specialAvailable });
      setDirty(false);
      setMessage({ kind: "ok", text: t("Horario guardado. Ya se muestra en su perfil y en la búsqueda.", "Hours saved. They now show on your profile and in search.") });
      onSaved?.();
    } catch (error) {
      const text = error instanceof Error && error.message ? error.message : t("No se pudo guardar el horario. Intente de nuevo.", "Your hours could not be saved. Please try again.");
      setMessage({ kind: "error", text: en ? "Your hours could not be saved. Reopen the section and try again." : text });
    } finally {
      lock.current = false;
      setSaving(false);
    }
  }

  return (
    <form data-work-hours-editor className="space-y-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="text-sm text-[#52627a]">
        {t("Su horario aparece en su perfil y en la búsqueda, para quienes buscan quién atiende hoy o ahora. Si recibe citas, los clientes solo pueden reservar dentro de este horario.",
          "Your hours show on your profile and in search, for people looking for someone available today or now. If you take appointments, clients can only book within these hours.")}
      </p>
      <fieldset disabled={saving} className="space-y-5">
        {/* The two shortcuts side by side, same size: the days on top, the hours under them (owner 2026-12-11). */}
        <div className="grid grid-cols-2 gap-2">
          {([
            ["weekdays", PRESET_WEEKDAYS, t("Lunes a viernes", "Monday to Friday"), t("8 am a 5 pm", "8 am to 5 pm")],
            ["saturday", [PRESET_SATURDAY_MORNING], t("Sábados", "Saturdays"), t("8 am a 12 pm", "8 am to 12 pm")],
          ] as const).map(([key, blocks, title, hours]) => (
            <button key={key} type="button" data-preset={key} onClick={() => applyPreset([...blocks])}
              className="rounded-2xl border border-[#d7e1ea] bg-white px-2 py-2.5 text-center transition-colors hover:border-[#009FD9] hover:bg-[#f7fcff] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]">
              <span className="block text-sm font-bold text-[#162543]">{title}</span>
              <span className="block text-[13px] font-semibold text-[#52627a]">{hours}</span>
            </button>
          ))}
        </div>

        <ul className="divide-y divide-[#eef2f6] rounded-2xl border border-[#e5e7eb]">
          {[1, 2, 3, 4, 5, 6, 7].map((weekday) => {
            const blocks = dayBlocks(weekday);
            const open = blocks.length > 0;
            const name = dayName(weekday, en);
            const label = name.charAt(0).toLocaleUpperCase(en ? "en-US" : "es-CR") + name.slice(1);
            return (
              <li key={weekday} data-work-day={weekday} className="space-y-2 px-3 py-3">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[15px] font-bold text-[#162543]">{label}</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={open}
                    aria-label={`${label}: ${open ? t("atiende", "open") : t("cerrado", "closed")}`}
                    onClick={() => setDay(weekday, open ? [] : [{ weekday, start: "08:00", end: "17:00" }])}
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#52627a]"
                  >
                    <span>{open ? t("Atiende", "Open") : t("Cerrado", "Closed")}</span>
                    <ToggleSwitch checked={open} />
                  </button>
                </div>
                {blocks.map((b, i) => (
                  <div key={`${b.start}-${i}`} className="flex flex-wrap items-center gap-2">
                    <select aria-label={`${label}: ${t("desde", "from")}`} className={field} value={b.start}
                      onChange={(e) => setDay(weekday, blocks.map((x, j) => j === i ? { ...x, start: e.target.value } : x))}>
                      {QUARTERS.map((q) => <option key={q} value={q}>{shortTime(q)}</option>)}
                    </select>
                    <span className="text-sm text-[#52627a]">{t("a", "to")}</span>
                    <select aria-label={`${label}: ${t("hasta", "until")}`} className={field} value={b.end}
                      onChange={(e) => setDay(weekday, blocks.map((x, j) => j === i ? { ...x, end: e.target.value } : x))}>
                      {QUARTERS.slice(1).map((q) => <option key={q} value={q}>{shortTime(q)}</option>)}
                    </select>
                    {blocks.length > 1 && (
                      <button type="button" aria-label={`${t("Quitar franja", "Remove range")} ${shortTime(b.start)}`} onClick={() => setDay(weekday, blocks.filter((_, j) => j !== i))}
                        className="inline-flex h-11 w-11 items-center justify-center rounded-full text-[#52627a] hover:bg-[#f4f7fa]"><X className="h-4 w-4" aria-hidden /></button>
                    )}
                  </div>
                ))}
                {open && blocks.length < MAX_PER_DAY && state.weekly.length < 28 && (
                  <button type="button" onClick={() => {
                    const last = blocks[blocks.length - 1]!;
                    const start = last.end < "22:00" ? QUARTERS[Math.min(QUARTERS.indexOf(last.end) + 4, 92)]! : "22:00";
                    const end = QUARTERS[Math.min(QUARTERS.indexOf(start) + 8, 95)]!;
                    setDay(weekday, [...blocks, { weekday, start, end }]);
                  }} className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-[#007fae] hover:underline">
                    <Plus className="h-4 w-4" aria-hidden />{t("Agregar otra franja", "Add another range")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>

        {/* Special dates (owner 2026-12-11: «más ordenado, más estético»): the saved dates first, each with a calendar tile;
            one «Agregar fecha» button opens a small card with the date, what happens that day, the hours and its actions. */}
        <div data-special-dates className="space-y-3">
          <div className="space-y-1">
            <h3 className="text-[15px] font-bold text-[#162543]">{special ? t("Fechas especiales", "Special dates") : t("Días libres y feriados", "Days off and holidays")}</h3>
            <p className="text-sm text-[#52627a]">{special
              ? t("Un día en particular en que no atiende o atiende en otro horario. Solo cambia esa fecha.", "A particular day when you are off or keep different hours. Only that date changes.")
              : t("Esos días no aparece como disponible ni se pueden reservar citas.", "On those days you do not show as available and appointments cannot be booked.")}</p>
          </div>
          {dateRows.length > 0 && (
            <ul className="divide-y divide-[#eef2f6] overflow-hidden rounded-2xl border border-[#e5e7eb] bg-white">
              {dateRows.map((row) => {
                const d = new Date(`${row.date}T12:00:00Z`);
                const month = new Intl.DateTimeFormat(en ? "en-US" : "es-CR", { month: "short", timeZone: "UTC" }).format(d).replace(".", "");
                return (
                  <li key={row.date} data-closed-date={row.closed ? row.date : undefined} data-special-date={row.closed ? undefined : row.date} className="flex items-center gap-3 py-2.5 pl-3 pr-1">
                    <span aria-hidden="true" className="flex h-12 w-11 shrink-0 flex-col items-center justify-center overflow-hidden rounded-xl border border-[#d7e1ea] bg-white leading-none">
                      <span className="w-full bg-[#eaf6fc] py-0.5 text-center text-[10px] font-extrabold uppercase tracking-wide text-[#0083b0]">{month}</span>
                      <span className="flex flex-1 items-center text-[17px] font-extrabold text-[#162543]">{d.getUTCDate()}</span>
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-[15px] font-bold text-[#162543]">{row.day}</span>
                      <span className={`mt-0.5 inline-flex rounded-full px-2 py-0.5 text-[12.5px] font-bold ${row.closed ? "bg-[#f1f3f6] text-[#52627a]" : "bg-[#e8f6ee] text-[#0f7b3f]"}`}>{row.hours}</span>
                    </span>
                    <button type="button" aria-label={`${t("Quitar", "Remove")} ${row.date}`} onClick={() => removeDate(row.date)}
                      className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-[#52627a] hover:bg-[#f4f7fa]"><X className="h-4 w-4" aria-hidden /></button>
                  </li>
                );
              })}
            </ul>
          )}
          {!adding ? (
            <button type="button" data-special-add onClick={() => setAdding(true)}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#b9d3e3] bg-white text-[15px] font-bold text-[#007fae] transition-colors hover:bg-[#f7fcff]">
              <Plus className="h-4 w-4" aria-hidden />{special ? t("Agregar fecha especial", "Add special date") : t("Agregar día libre", "Add day off")}
            </button>
          ) : (
            <div data-special-form className="space-y-4 rounded-2xl border border-[#d7e1ea] bg-[#fbfdfe] p-4">
              <label className="block space-y-1.5">
                <span className="text-sm font-bold text-[#162543]">{t("Fecha", "Date")}</span>
                {/* An empty date field on iPhone is a blank box with an arrow: it says what to do. */}
                <span className="relative flex">
                  <input type="date" aria-label={special ? t("Fecha", "Date") : t("Día libre", "Day off")} min={today} value={newDay} onChange={(e) => setNewDay(e.target.value)}
                    onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the field still works without it */ } }}
                    className={`${field} w-full appearance-none ${newDay ? "" : "!text-transparent [&::-webkit-datetime-edit]:opacity-0"}`} />
                  {!newDay && (
                    <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center gap-2 text-[15px] font-semibold text-[#6b7280]">
                      <CalendarDays className="h-4 w-4" />{t("Elegir fecha", "Pick a date")}
                    </span>
                  )}
                </span>
              </label>
              {special && (
                <div className="space-y-1.5">
                  <span className="text-sm font-bold text-[#162543]">{t("Ese día", "On that day")}</span>
                  <div role="radiogroup" aria-label={t("Ese día", "On that day")} className="grid grid-cols-2 gap-1 rounded-2xl bg-[#eef2f6] p-1">
                    {([["closed", t("No atiendo", "Day off")], ["hours", t("Horario distinto", "Different hours")]] as const).map(([value, label]) => (
                      <button key={value} type="button" role="radio" aria-checked={kind === value} onClick={() => setKind(value)}
                        className={`min-h-10 rounded-xl px-2 text-center text-sm font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9] ${kind === value ? "bg-white text-[#162543] shadow-sm" : "text-[#52627a]"}`}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
              {asHours && (
                <div className="space-y-2">
                  <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
                    <select aria-label={t("Ese día desde", "That day from")} className={`${field} w-full`} value={range.start} onChange={(e) => setRange({ ...range, start: e.target.value })}>
                      {QUARTERS.map((q) => <option key={q} value={q}>{shortTime(q)}</option>)}
                    </select>
                    <span className="text-sm text-[#52627a]">{t("a", "to")}</span>
                    <select aria-label={t("Ese día hasta", "That day until")} className={`${field} w-full`} value={range.end} onChange={(e) => setRange({ ...range, end: e.target.value })}>
                      {QUARTERS.slice(1).map((q) => <option key={q} value={q}>{shortTime(q)}</option>)}
                    </select>
                  </div>
                  {badRange && <p role="alert" className="text-sm font-semibold text-red-700">{t("La hora final debe ser después de la inicial.", "The end time must be after the start time.")}</p>}
                  {!halfDay && (
                    <button type="button" onClick={() => setRange(HALF_DAY)} className="inline-flex min-h-9 items-center rounded-full border border-[#d7e1ea] bg-white px-3 text-sm font-semibold text-[#162543] hover:border-[#009FD9]">
                      {t("Medio día: 8 am a 12 pm", "Half day: 8 am to 12 pm")}
                    </button>
                  )}
                </div>
              )}
              <div className="grid grid-cols-2 gap-2">
                <Button type="button" variant="secondary" onClick={() => { setAdding(false); setNewDay(""); }}>{t("Cancelar", "Cancel")}</Button>
                <Button type="button" disabled={!canAdd} onClick={addDate}>{t("Agregar", "Add")}</Button>
              </div>
            </div>
          )}
        </div>
      </fieldset>

      {/* Saving stays pinned at the bottom on phones, like the other sections (owner 2026-12-11). */}
      <AccionesAlPie>
        {message && <p role={message.kind === "error" ? "alert" : "status"} className={`text-sm font-semibold ${message.kind === "error" ? "text-red-700" : "text-[#0f7b3f]"}`}>{message.text}</p>}
        <Button type="submit" className="max-sm:w-full sm:self-start" disabled={saving || !dirty}>{saving ? t("Guardando…", "Saving…") : t("Guardar horario", "Save hours")}</Button>
      </AccionesAlPie>
    </form>
  );
}
