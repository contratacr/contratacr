"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Mic } from "lucide-react";
import { BarraDeVoz } from "@/components/voz/barra-de-voz";
import { useDictado, useVoiceSupport, type FallaDeDictado } from "@/hooks/use-dictado";
import { cn } from "@/lib/utils";

export { useVoiceSupport };
const AVISO = { permiso: "dictationDenied", "sin-microfono": "noMic", "sin-voz": "dictationEmpty", "sin-texto": "dictationFailed" } as const satisfies Record<FallaDeDictado, string>;

/**
 * Dictation for the assistant, the quote and the résumé (never the search box), on the shared useDictado hook. While it
 * listens, the shared bar covers the nearest `relative` parent: the text box and its buttons stay mounted underneath, so
 * the phone keyboard does not jump. The square puts the text in the box; only the arrow (`onSend`) sends it.
 */
export function VoiceButton({ lang, label, onText, onSend, className, barClassName, autoStart }: { lang: string; label: string; onText: (text: string) => void; onSend?: (text: string) => void; className?: string; barClassName?: string; autoStart?: boolean }) {
  const t = useTranslations("chatVoz");
  const [falla, setFalla] = useState<FallaDeDictado | null>(null);
  const { supported, listening, terminando, start, terminar, cancelar, nivel } = useDictado({ lang, onFalla: setFalla, onText: (texto, enviar) => (enviar && onSend ? onSend(texto) : onText(texto)) });
  useEffect(() => {
    if (!falla) return;
    const id = window.setTimeout(() => setFalla(null), 6000);
    return () => window.clearTimeout(id);
  }, [falla]);
  const started = useRef(false);
  useEffect(() => {
    if (autoStart && supported && !started.current) { started.current = true; void start(); }
  }, [autoStart, supported, start]);
  if (!supported) return null;
  const en = lang === "en";
  return (
    <>
      <button type="button" data-voice-button aria-label={label} onClick={() => { setFalla(null); void start(); }}
        className={className ?? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]"}>
        <Mic className="h-5 w-5" aria-hidden />
      </button>
      {falla && <p role="alert" data-voz-aviso className="absolute inset-x-0 bottom-full z-10 mb-2 rounded-xl bg-[#162543] px-3.5 py-2.5 text-left text-[13px] font-semibold leading-snug text-white">{t(AVISO[falla])}</p>}
      {listening && (
        <div className={cn("absolute inset-0 z-10 flex items-end bg-white", barClassName)}>
          <BarraDeVoz nivel={nivel} ocupada={terminando} onCancelar={cancelar} onDetener={() => terminar(false)} onEnviar={onSend ? () => terminar(true) : undefined}
            textos={en ? { grupo: "Dictating", cancelar: "Cancel dictation", detener: "Stop and review the text", enviar: "Send" } : { grupo: "Dictando", cancelar: "Cancelar dictado", detener: "Detener y revisar el texto", enviar: "Enviar" }} />
        </div>
      )}
    </>
  );
}
