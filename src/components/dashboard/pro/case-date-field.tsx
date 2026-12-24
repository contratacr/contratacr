"use client";

import { useLocale } from "next-intl";
import { SelectMenu } from "@/components/ui/select-menu";

const MESES = {
  es: ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"],
  en: ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"],
} as const;

/** Month (0 = none) and year of a saved date such as "Mayo 2024" or "2024"; null when it was typed some other way. */
function leer(valor: string): { mes: number; anio: number } | null {
  const partes = /^(?:(\p{L}+)\s+(?:de\s+)?)?(\d{4})$/u.exec(valor.trim());
  if (!partes) return null;
  if (!partes[1]) return { mes: 0, anio: Number(partes[2]) };
  const nombre = partes[1].toLowerCase();
  const mes = (["es", "en"] as const).map((l) => MESES[l].findIndex((m) => m.toLowerCase() === nombre) + 1).find((n) => n > 0);
  return mes ? { mes, anio: Number(partes[2]) } : null;
}

/** When a success case was done: the year, and the month if they remember it. Saved as the text people read. */
export function CaseDateField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const en = useLocale() === "en";
  const meses = MESES[en ? "en" : "es"];
  const hoy = new Date();
  const este = hoy.getFullYear();
  const actual = leer(value);
  const poner = (mes: number, anio: number) => {
    if (!anio) { onChange(""); return; }
    // A finished job is never in the future.
    const valido = anio === este && mes > hoy.getMonth() + 1 ? 0 : mes;
    onChange(valido ? `${meses[valido - 1]} ${anio}` : String(anio));
  };
  const anios = Array.from({ length: 41 }, (_, i) => este - i);
  if (actual && !anios.includes(actual.anio)) anios.push(actual.anio);
  return (
    <div data-case-date>
      <div className="grid grid-cols-2 gap-2">
        <SelectMenu
          value={actual ? String(actual.mes) : ""}
          onChange={(v) => { const mes = Number(v); poner(mes, actual?.anio ?? (mes ? (mes > hoy.getMonth() + 1 ? este - 1 : este) : 0)); }}
          options={[{ value: "0", label: en ? "No month" : "Sin mes" }, ...meses.map((m, i) => ({ value: String(i + 1), label: m })).filter((_, i) => actual?.anio !== este || i <= hoy.getMonth())]}
          placeholder={en ? "Month" : "Mes"}
        />
        <SelectMenu
          value={actual ? String(actual.anio) : ""}
          onChange={(v) => poner(actual?.mes ?? 0, Number(v))}
          options={[{ value: "0", label: en ? "No date" : "Sin fecha" }, ...anios.map((a) => ({ value: String(a), label: String(a) }))]}
          placeholder={en ? "Year" : "Año"}
        />
      </div>
      {value.trim() && !actual && <p className="mt-1.5 break-words text-xs text-[#68778d]">{en ? "Now it says" : "Ahora dice"}: {value}</p>}
    </div>
  );
}
