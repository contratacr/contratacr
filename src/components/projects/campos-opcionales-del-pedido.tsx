"use client";

import { useLocale } from "next-intl";
import { espacioParaReferencia } from "@/lib/solicitudes/texto-del-pedido";

/** «A domicilio» en los servicios cuyas preguntas no lo preguntan. */
export function CasillaADomicilio({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  const en = useLocale() === "en";
  return (
    <label className="flex min-h-12 items-center gap-3 rounded-xl border border-[#d7e1ea] px-4 py-3 text-[15px] font-semibold text-[#162543]">
      <input type="checkbox" data-pedido-domicilio checked={value} onChange={(e) => onChange(e.target.checked)} className="h-5 w-5 shrink-0 accent-[#009FD9]" />
      <span>{en ? "I need it at my place" : "¿Lo necesita a domicilio?"} <span className="font-normal text-[#68778d]">{en ? "(optional)" : "(opcional)"}</span></span>
    </label>
  );
}

/** Barrio o punto conocido. Nunca la dirección exacta. Solo entra lo que cabe junto a la frase: nada se corta. */
export function CampoDeReferencia({ frase, aDomicilio, value, onChange }: { frase: string; aDomicilio: boolean; value: string; onChange: (v: string) => void }) {
  const locale = useLocale() === "en" ? "en" : "es";
  const en = locale === "en";
  const espacio = espacioParaReferencia(frase, aDomicilio, locale);
  return (
    <label className="block">
      <span className="mb-1.5 block text-[15px] font-semibold text-[#162543]">{en ? "Neighborhood or landmark" : "Barrio o punto conocido"} <span className="font-normal text-[#68778d]">{en ? "(optional)" : "(opcional)"}</span></span>
      <input
        type="text"
        data-pedido-referencia
        value={value}
        onChange={(e) => onChange(e.target.value.slice(0, Math.max(espacio, value.length - 1)))}
        maxLength={Math.max(espacio, value.length)}
        disabled={espacio === 0 && !value}
        placeholder={en ? "E.g. near the hospital" : "Ej.: cerca del hospital"}
        className="h-12 w-full rounded-xl border border-[#e5e7eb] bg-white px-4 text-base text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9] disabled:opacity-60"
      />
      <span className="mt-1.5 block text-[13px] leading-relaxed text-[#52627a]">{en ? "No exact address." : "No escriba la dirección exacta."}</span>
    </label>
  );
}
