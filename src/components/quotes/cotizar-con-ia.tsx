"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { ChevronRight, Loader2, Sparkles, Undo2, X } from "lucide-react";
import { VoiceButton, useVoiceSupport } from "@/components/directory/voice-button";
import { formatColones } from "@/lib/pricing";
import { LIMITE_COTIZACION_IA, MAX_DETALLE, MIN_DETALLE, type CotizacionIa } from "@/lib/quote-ai";
import { cn } from "@/lib/utils";

/**
 * «HACERLA CON IA» dentro del editor de cotizaciones (22-dic-2026): la persona
 * cuenta el trabajo, escrito o dictado, y se llena el mismo formulario. Un
 * precio que no dijo queda vacío y se le avisa. Si la IA no está, el texto no se
 * pierde y el formulario de abajo sigue igual. Se ve como la IA del currículum.
 */
const pastilla = "inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-bold transition-colors disabled:opacity-60";
type Fallo = "sesion" | "limite" | "no_disponible" | "respuesta" | "invalido" | "red";
const FALLOS: readonly Fallo[] = ["sesion", "limite", "no_disponible", "respuesta", "invalido"];

export function CotizarConIa({ abiertaAlInicio = false, alLlenar, alDeshacer, onOcupada }: {
  abiertaAlInicio?: boolean;
  alLlenar: (c: CotizacionIa) => void;
  alDeshacer: () => void;
  onOcupada?: (ocupada: boolean) => void;
}) {
  const t = useTranslations("quotes");
  const locale = useLocale();
  const conVoz = useVoiceSupport();
  const [abierta, setAbierta] = useState(abiertaAlInicio);
  const [detalle, setDetalle] = useState("");
  const [cargando, setCargando] = useState(false);
  const [fallo, setFallo] = useState<Fallo | null>(null);
  const [hecha, setHecha] = useState<CotizacionIa | null>(null);

  async function llenar() {
    setCargando(true); onOcupada?.(true); setFallo(null);
    try {
      const res = await fetch("/api/quotes/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ detalle }) });
      const d = await res.json().catch(() => null) as (CotizacionIa & { error?: string }) | null;
      if (!res.ok || !Array.isArray(d?.rows)) { setFallo(FALLOS.find((f) => f === d?.error) ?? "red"); return; }
      alLlenar(d); setHecha(d); setAbierta(false);
    } catch { setFallo("red"); } finally { setCargando(false); onOcupada?.(false); }
  }

  const sinPrecio = hecha?.rows.filter((r) => !r.unit_price).length ?? 0;
  if (hecha && !abierta) {
    return (
      <section role="status" className="grid gap-2 rounded-2xl border border-[#cfe7f3] bg-[#f2fafe] p-4 text-[13px] leading-5 text-[#334155]" data-testid="cotizacion-ia-hecha">
        <p className="flex items-center gap-2 text-[15px] font-black text-[#162543]"><Sparkles className="h-4 w-4 shrink-0 text-[#009FD9]" aria-hidden />{t("aiDoneTitle")}</p>
        {sinPrecio > 0 && <p className="font-semibold text-[#93370d]">{t("aiMissingPrices", { count: sinPrecio })}</p>}
        {hecha.sinUbicar.length > 0 && <p className="font-semibold text-[#93370d]">{t("aiUnplaced", { amounts: hecha.sinUbicar.map((n) => formatColones(n)).join(", ") })}</p>}
        {hecha.dolares && <p className="font-semibold text-[#93370d]">{t("aiDollars")}</p>}
        <p>{t("aiDoneBody")}</p>
        <div className="-ml-2.5 flex flex-wrap gap-1">
          <button type="button" onClick={() => setAbierta(true)} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-[#007fae] hover:bg-white">{t("aiEditText")}</button>
          <button type="button" onClick={() => { alDeshacer(); setHecha(null); setAbierta(true); }} className="inline-flex min-h-10 items-center gap-1.5 rounded-full px-2.5 text-[13px] font-semibold text-[#007fae] hover:bg-white"><Undo2 className="h-4 w-4" aria-hidden />{t("aiUndo")}</button>
        </div>
      </section>
    );
  }
  if (!abierta) {
    return (
      <button type="button" onClick={() => setAbierta(true)} data-testid="cotizacion-ia-abrir"
        className="flex w-full items-center gap-3 rounded-2xl border border-[#cfe7f3] bg-gradient-to-r from-[#f2fafe] to-white p-3.5 text-left transition-colors hover:border-[#009FD9]">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#009FD9] text-white"><Sparkles className="h-5 w-5" aria-hidden /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-[15px] font-black text-[#162543]">{t("aiCta")}</span>
          <span className="block text-[13px] leading-5 text-[#52627a]">{t("aiCtaHint")}</span>
        </span>
        <ChevronRight className="h-4 w-4 shrink-0 text-[#98a2b3]" aria-hidden />
      </button>
    );
  }
  const corto = detalle.trim().length < MIN_DETALLE;
  return (
    <section className="grid min-w-0 gap-3 rounded-2xl border border-[#cfe7f3] bg-white p-4 shadow-sm sm:p-5" data-testid="cotizacion-ia" aria-labelledby="cotizacion-ia-titulo">
      <div className="flex items-start gap-3">
        <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-[#009FD9] text-white"><Sparkles className="h-5 w-5" aria-hidden /></span>
        <div className="min-w-0 flex-1">
          <h3 id="cotizacion-ia-titulo" className="text-[15px] font-black text-[#162543]">{t("aiCta")}</h3>
          <p className="text-[13px] leading-5 text-[#52627a]">{conVoz ? t("aiIntroVoice") : t("aiIntro")}</p>
        </div>
        <button type="button" onClick={() => { setAbierta(false); setFallo(null); }} disabled={cargando} aria-label={t("close")} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-[#52627a] hover:bg-[#f2f4f7]"><X className="h-4 w-4" aria-hidden /></button>
      </div>
      <div className="relative">
        <textarea rows={4} maxLength={MAX_DETALLE} value={detalle} onChange={(e) => setDetalle(e.target.value)} disabled={cargando} aria-label={t("aiFieldLabel")} placeholder={t("aiPlaceholder")}
          className={cn("w-full resize-none rounded-xl border border-[#d7e1ea] bg-white px-3.5 py-2.5 text-[16px] leading-6 text-[#162543] outline-none placeholder:text-[#8f9aaa] focus:border-[#009FD9] focus:ring-2 focus:ring-[#009FD9]/15", conVoz && "pr-12")} />
        {!cargando && <VoiceButton barClassName="inset-x-2 bottom-2.5 top-auto rounded-[26px]" lang={locale} label={t("aiDictate")} onText={(texto) => setDetalle((d) => `${d.trim()}${d.trim() ? " " : ""}${texto}`.slice(0, MAX_DETALLE))} className="absolute bottom-3 right-1.5 grid h-10 w-10 place-items-center rounded-full text-[#007fae] hover:bg-[#eef6fb]" />}
      </div>
      {fallo && <p role="alert" className="rounded-xl bg-[#fffaeb] px-3 py-2.5 text-[13px] font-semibold leading-5 text-[#93370d]">{t(`aiError.${fallo}`, { limit: LIMITE_COTIZACION_IA })}</p>}
      <button type="button" disabled={corto || cargando} onClick={() => void llenar()} className={cn(pastilla, "w-full bg-[#009FD9] text-white hover:bg-[#0089bb] sm:w-auto sm:justify-self-end")} data-testid="cotizacion-ia-llenar">
        {cargando ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Sparkles className="h-4 w-4" aria-hidden />}{cargando ? t("aiWorking") : t("aiFill")}
      </button>
    </section>
  );
}
