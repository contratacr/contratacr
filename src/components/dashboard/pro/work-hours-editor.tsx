"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale } from "next-intl";
import { CalendarDays, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AccionesAlPie } from "@/components/ui/acciones-al-pie";
import { Skeleton } from "@/components/ui/content-loading";
import { ToggleSwitch } from "@/components/ui/toggle-switch";
import {
  crNow, dayName, PRESET_SATURDAY_MORNING, PRESET_WEEKDAYS, shortTime, workHoursInput,
  type WorkBlock,
} from "@/lib/work-hours";

/**
 * «Horario de atención» (Mi perfil → Horario de atención). Per-day ranges with presets, «Cerrado» per day and days
 * off/holidays. It saves to the same schedule the Pro appointment calendar books from (/api/horario-de-atencion), so
 * what is shown in search is what a client can book. Loads once, with a skeleton of the final size.
 */
const api = "/api/horario-de-atencion";
const QUARTERS = Array.from({ length: 96 }, (_, i) => `${String(Math.floor(i / 4)).padStart(2, "0")}:${String((i % 4) * 15).padStart(2, "0")}`);
const MAX_PER_DAY = 3;
const field = "min-h-11 rounded-xl border border-[#d7e1ea] bg-white px-2.5 text-[15px] font-semibold text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]";

type State = { revision: number; weekly: WorkBlock[]; closedDates: string[] };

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
        setState({ revision: body.revision ?? 0, weekly: body.weekly ?? [], closedDates: body.closedDates ?? [] });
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

  async function save() {
    if (!state || lock.current) return;
    const payload = { revision: state.revision, weekly: state.weekly, closedDates: state.closedDates.filter((d) => d >= today) };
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
      setState({ revision: body.revision, weekly: body.weekly, closedDates: body.closedDates });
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

        <div className="space-y-2">
          <h3 className="text-[15px] font-bold text-[#162543]">{t("Días libres y feriados", "Days off and holidays")}</h3>
          <p className="text-sm text-[#52627a]">{t("Esos días no aparece como disponible ni se pueden reservar citas.", "On those days you do not show as available and appointments cannot be booked.")}</p>
          <div className="flex flex-wrap items-center gap-2">
            {/* An empty date field on iPhone is a blank box with an arrow (owner 2026-12-11): it says what to do. */}
            <span className="relative inline-flex">
              <input type="date" aria-label={t("Día libre", "Day off")} min={today} value={newDay} onChange={(e) => setNewDay(e.target.value)}
                onClick={(e) => { try { e.currentTarget.showPicker?.(); } catch { /* the field still works without it */ } }}
                className={`${field} w-48 appearance-none ${newDay ? "" : "!text-transparent [&::-webkit-datetime-edit]:opacity-0"}`} />
              {!newDay && (
                <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-3 flex items-center gap-2 text-[15px] font-semibold text-[#6b7280]">
                  <CalendarDays className="h-4 w-4" />{t("Elegir fecha", "Pick a date")}
                </span>
              )}
            </span>
            <Button type="button" variant="secondary" disabled={!newDay || newDay < today || futureClosed.includes(newDay) || futureClosed.length >= 90}
              onClick={() => { change({ closedDates: [...state.closedDates.filter((d) => d >= today), newDay].sort() }); setNewDay(""); }}>
              {t("Agregar día libre", "Add day off")}
            </Button>
          </div>
          {futureClosed.length > 0 && (
            <ul className="flex flex-wrap gap-2">
              {futureClosed.map((d) => (
                <li key={d} data-closed-date={d} className="inline-flex items-center gap-1 rounded-full border border-[#d7e1ea] bg-white py-1 pl-3 pr-1 text-sm font-semibold text-[#162543]">
                  {new Intl.DateTimeFormat(en ? "en-US" : "es-CR", { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${d}T12:00:00Z`))}
                  <button type="button" aria-label={`${t("Quitar", "Remove")} ${d}`} onClick={() => change({ closedDates: state.closedDates.filter((x) => x !== d) })}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full hover:bg-[#f4f7fa]"><X className="h-3.5 w-3.5" aria-hidden /></button>
                </li>
              ))}
            </ul>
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
