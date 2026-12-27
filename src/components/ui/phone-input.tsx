"use client";

import { useId, useMemo, useState } from "react";
import { useLocale } from "next-intl";
import { cn } from "@/lib/utils";
import { EtiquetaObligatoria, EtiquetaOpcional } from "@/components/ui/etiqueta-campo";

// One consistent phone field. The country selector drives the dial code and the
// exact national digit length. The stored value is ALWAYS the full number with
// its country code (e.g. CR "50688887777"). Flags render as images because
// regional-indicator emoji don't display in <select> on Windows.
type Country = { code: string; iso: string; name: string; len: number };

const COUNTRIES: Country[] = [
  { code: "506", iso: "cr", name: "Costa Rica", len: 8 },
  { code: "1",   iso: "us", name: "Estados Unidos / Canadá", len: 10 },
  { code: "52",  iso: "mx", name: "México", len: 10 },
  { code: "57",  iso: "co", name: "Colombia", len: 10 },
  { code: "34",  iso: "es", name: "España", len: 9 },
  { code: "86",  iso: "cn", name: "China", len: 11 },
  { code: "55",  iso: "br", name: "Brasil", len: 11 },
  { code: "54",  iso: "ar", name: "Argentina", len: 10 },
  { code: "507", iso: "pa", name: "Panamá", len: 8 },
  { code: "505", iso: "ni", name: "Nicaragua", len: 8 },
  { code: "502", iso: "gt", name: "Guatemala", len: 8 },
  { code: "504", iso: "hn", name: "Honduras", len: 8 },
  { code: "503", iso: "sv", name: "El Salvador", len: 8 },
  { code: "51",  iso: "pe", name: "Perú", len: 9 },
  { code: "56",  iso: "cl", name: "Chile", len: 9 },
  { code: "593", iso: "ec", name: "Ecuador", len: 9 },
  { code: "598", iso: "uy", name: "Uruguay", len: 8 },
  { code: "595", iso: "py", name: "Paraguay", len: 9 },
  { code: "591", iso: "bo", name: "Bolivia", len: 8 },
  { code: "39",  iso: "it", name: "Italia", len: 10 },
  { code: "33",  iso: "fr", name: "Francia", len: 9 },
  { code: "49",  iso: "de", name: "Alemania", len: 11 },
  { code: "44",  iso: "gb", name: "Reino Unido", len: 10 },
];

// Longest dial codes first so prefix detection isn't greedy (506 before 50/5).
const CODES_BY_LEN = [...COUNTRIES].sort((a, b) => b.code.length - a.code.length);

function detect(value: string): { country: Country; national: string } {
  const clean = (value ?? "").replace(/\D/g, "");
  if (!clean) return { country: COUNTRIES[0], national: "" };
  // Legacy Costa Rica numbers were stored as 8 national digits (no code).
  if (clean.length <= 8 && !clean.startsWith("506")) return { country: COUNTRIES[0], national: clean };
  const match = CODES_BY_LEN.find((c) => clean.startsWith(c.code));
  if (match) return { country: match, national: clean.slice(match.code.length) };
  return { country: COUNTRIES[0], national: clean };
}

/** True when the value has exactly the national digit count for its country. */
export function isPhoneComplete(value: string): boolean {
  const { country, national } = detect(value);
  return national.length === country.len;
}

/** True when the value carries an ACTUAL number (≥1 national digit). A bare dial code
 *  ("506") or empty string is NOT a phone — so a cleared phone reads as "no phone"
 *  everywhere, including legacy rows saved as a bare country code before the
 *  clear-emits-empty fix (sprint 307). */
export function hasPhoneNumber(value: string): boolean {
  return detect(value).national.length > 0;
}

interface PhoneInputProps {
  value: string;
  onChange: (digits: string) => void;
  label?: React.ReactNode;
  error?: string;
  required?: boolean;
  optional?: boolean;
  id?: string;
  className?: string;
  /** Only to force one; without it the field speaks the language of the page. */
  language?: string;
}

function formatCRNational(digits: string): string {
  const d = digits.slice(0, 8);
  return d.length > 4 ? `${d.slice(0, 4)}-${d.slice(4)}` : d;
}

export function PhoneInput({ value, onChange, label, error, required, optional, id, className, language: fixedLanguage }: PhoneInputProps) {
  const locale = useLocale();
  const language = fixedLanguage ?? locale;
  // Sin id propio la etiqueta no apuntaba al campo y el número quedaba sin nombre.
  const idPropio = useId();
  const idCampo = id ?? idPropio;
  // Initialise the selected country from the value once; selection is then
  // driven by internal state so picking a country always "sticks".
  const [code, setCode] = useState(() => detect(value).country.code);
  const country = COUNTRIES.find((c) => c.code === code) ?? COUNTRIES[0];
  const names = useMemo(() => language === "en" ? new Intl.DisplayNames(["en"], {type: "region"}) : null, [language]);
  const countryName = (item: Country) => names ? item.iso === "us" ? "United States / Canada" : names.of(item.iso.toUpperCase()) || item.name : item.name;

  // National digits for the *currently selected* country.
  const national = useMemo(() => {
    const clean = (value ?? "").replace(/\D/g, "");
    if (clean.startsWith(code)) return clean.slice(code.length);
    if (code === "506" && clean.length <= 8) return clean; // legacy CR
    return "";
  }, [value, code]);

  const isCR = country.code === "506";
  const complete = national.length === country.len;

  // Emit the FULL number (code + national digits) — but emit a truly EMPTY string when
  // there are no national digits, so clearing the field clears the stored value. Emitting
  // a bare country code ("506") would read as a non-empty phone and a "deleted" phone would
  // never actually clear (it'd persist as "506" and the booking flow would skip re-asking).
  function emit(codeVal: string, nationalDigits: string) {
    onChange(nationalDigits ? `${codeVal}${nationalDigits}` : "");
  }

  function changeCountry(newCode: string) {
    const next = COUNTRIES.find((c) => c.code === newCode) ?? COUNTRIES[0];
    setCode(newCode);
    emit(next.code, national.slice(0, next.len));
  }

  function changeNational(raw: string) {
    const digits = raw.replace(/\D/g, "").slice(0, country.len);
    emit(code, digits);
  }

  return (
    <div className={className}>
      {label && (
        <label htmlFor={idCampo} className="text-sm font-medium text-[#374151] block mb-1.5">
          {/* «(opcional)» estaba escrito a mano en español, así que en inglés
              también decía «(opcional)». Ahora sale del componente compartido. */}
          {required ? <EtiquetaObligatoria>{label}</EtiquetaObligatoria>
            : optional ? <EtiquetaOpcional>{label}</EtiquetaOpcional>
            : label}
        </label>
      )}
      {/* One unified field: the prefix + input share a single border and the
          focus ring highlights the whole control together (no mismatched ring). */}
      <div
        className={cn(
          "flex items-stretch h-11 rounded-xl border bg-white overflow-hidden transition",
          "focus-within:ring-2 focus-within:ring-[#009FD9] focus-within:border-transparent",
          error ? "border-red-400" : "border-[#e5e7eb]"
        )}
      >
        <div className="relative flex items-center gap-1.5 bg-white px-2.5 border-r border-[#e5e7eb] shrink-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={`https://flagcdn.com/24x18/${country.iso}.png`}
            srcSet={`https://flagcdn.com/48x36/${country.iso}.png 2x`}
            width={22}
            height={16}
            alt={countryName(country)}
            className="rounded-[2px] shrink-0 h-4 w-[22px] object-cover"
          />
          <span className="text-sm font-medium text-[#374151] leading-none whitespace-nowrap">+{country.code}</span>
          <select
            value={code}
            onChange={(e) => changeCountry(e.target.value)}
            aria-label={language === "en" ? "Country" : "País"}
            className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
          >
            {COUNTRIES.map((c) => (
              <option key={c.iso} value={c.code}>{countryName(c)} (+{c.code})</option>
            ))}
          </select>
        </div>
        <input
          id={idCampo}
          type="tel"
          inputMode="numeric"
          value={isCR ? formatCRNational(national) : national}
          onChange={(e) => changeNational(e.target.value)}
          // El asterisco es un símbolo: quien oye la pantalla necesita que el
          // CAMPO diga que es obligatorio. En todo el app no había un solo
          // `aria-required`.
          aria-label={language === "en" && typeof label === "string" ? label : undefined}
          aria-required={required || undefined}
          aria-invalid={!!error}
          className="flex-1 min-w-0 h-full px-3 bg-transparent border-0 text-sm text-[#162543] placeholder:text-[#68778d] focus:outline-none focus:ring-0"
        />
      </div>
      {/* Live length hint — enforces exactly N digits for the selected country. */}
      {national.length > 0 && !complete && (
        <p className="text-xs text-amber-600 mt-1">
          {language === "en" ? `${countryName(country)} uses ${country.len} digits (${national.length}/${country.len}).` : `${country.name} usa ${country.len} dígitos (${national.length}/${country.len}).`}
        </p>
      )}
      {/* data-campo-con-error: a form that publishes takes the person to it; without it the button seemed to do nothing (2026-12-27). */}
      {error && <p data-campo-con-error="" className="text-xs text-red-500 mt-1">{error}</p>}
    </div>
  );
}
