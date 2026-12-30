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
      {/* In a narrow column the year goes below, so a long month ("Septiembre", "December") never breaks in two. */}
      <div className="flex flex-wrap gap-2 [&>*:nth-child(1)]:min-w-0 [&>*:nth-child(1)]:flex-[3_1_4.75rem] [&>*:nth-child(2)]:min-w-0 [&>*:nth-child(2)]:flex-[5_1_8.5rem] [&>*:nth-child(3)]:min-w-0 [&>*:nth-child(3)]:flex-[4_1_5.25rem]">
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
