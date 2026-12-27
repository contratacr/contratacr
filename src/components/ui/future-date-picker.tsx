"use client";

import { useLocale } from "next-intl";
import { SelectMenu } from "@/components/ui/select-menu";

const COPIA = {
  es: { months: ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"], day: "Día", month: "Mes", year: "Año", clear: "Quitar fecha" },
  en: { months: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], day: "Day", month: "Month", year: "Year", clear: "Clear date" },
} as const;

/** `label`: accessible name of the whole date. It also names a visually hidden text field with the same AAAA-MM-DD
 * value (as CrDateTimeField does), so keyboard-less tools and the e2e specs can type a date. */
export function FutureDatePicker({ value, onChange, yearsAhead = 3, yearsBack = 0, clearable = true, label }: { value: string; onChange: (value: string) => void; yearsAhead?: number; yearsBack?: number; clearable?: boolean; label?: string }) {
  const copia = COPIA[useLocale() === "en" ? "en" : "es"];
  const [year = "", month = "", day = ""] = value.split("-");
  const currentYear = new Date().getFullYear();
  const yearOptions = Array.from({ length: yearsAhead + yearsBack + 1 }, (_, index) => {
    const option = String(currentYear - yearsBack + index);
    return { value: option, label: option };
  });
  const monthOptions = copia.months.map((label, index) => ({ value: String(index + 1).padStart(2, "0"), label }));
  const daysInMonth = year && month ? new Date(Number(year), Number(month), 0).getDate() : 31;
  const dayOptions = Array.from({ length: daysInMonth }, (_, index) => {
    const option = String(index + 1).padStart(2, "0");
    return { value: option, label: String(index + 1) };
  });

  function update(nextDay: string, nextMonth: string, nextYear: string) {
    if (!nextDay || !nextMonth || !nextYear) {
      onChange([nextYear, nextMonth, nextDay].some(Boolean) ? `${nextYear}-${nextMonth}-${nextDay}` : "");
      return;
    }
    const maxDay = new Date(Number(nextYear), Number(nextMonth), 0).getDate();
    const safeDay = String(Math.min(Number(nextDay), maxDay)).padStart(2, "0");
    onChange(`${nextYear}-${nextMonth}-${safeDay}`);
  }

  return (
    <div>
      {label && <input aria-label={label} value={value} tabIndex={-1} autoComplete="off" onChange={(event) => { const next = event.target.value; if (!next || /^\d{4}-\d{2}-\d{2}$/.test(next)) onChange(next); }} className="sr-only" />}
      <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,5fr)_minmax(0,4fr)] gap-2">
        <SelectMenu value={day} onChange={(next) => update(next, month, year)} options={dayOptions} placeholder={copia.day} />
        <SelectMenu value={month} onChange={(next) => update(day, next, year)} options={monthOptions} placeholder={copia.month} />
        <SelectMenu value={year} onChange={(next) => update(day, month, next)} options={yearOptions} placeholder={copia.year} />
      </div>
      {clearable && /^\d{4}-\d{2}-\d{2}$/.test(value) && (
        <button type="button" onClick={() => onChange("")} className="mt-2 text-xs font-semibold text-[#64748b] hover:text-[#162543]">
          {copia.clear}
        </button>
      )}
    </div>
  );
}
