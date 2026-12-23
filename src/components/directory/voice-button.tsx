"use client";
import { useEffect, useRef } from "react";
import { Mic } from "lucide-react";
import { BarraDeVoz } from "@/components/voz/barra-de-voz";
import { useDictado, useVoiceSupport } from "@/hooks/use-dictado";
import { cn } from "@/lib/utils";

export { useVoiceSupport };

/**
 * Dictation for the assistant, the quote and the résumé (never the search box), on the shared useDictado hook. While it
 * listens, the shared bar covers the nearest `relative` parent: the text box and its buttons stay mounted underneath, so
 * the phone keyboard does not jump. The square puts the text in the box; only the arrow (`onSend`) sends it.
 */
export function VoiceButton({ lang, label, onText, onSend, className, barClassName, autoStart }: { lang: string; label: string; onText: (text: string) => void; onSend?: (text: string) => void; className?: string; barClassName?: string; autoStart?: boolean }) {
  const { supported, listening, terminando, start, terminar, cancelar, nivel } = useDictado({ lang, onText: (texto, enviar) => (enviar && onSend ? onSend(texto) : onText(texto)) });
  const started = useRef(false);
  useEffect(() => {
    if (autoStart && supported && !started.current) { started.current = true; start(); }
  }, [autoStart, supported, start]);
  if (!supported) return null;
  const en = lang === "en";
  return (
    <>
      <button type="button" data-voice-button aria-label={label} onClick={start}
        className={className ?? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]"}>
        <Mic className="h-5 w-5" aria-hidden />
      </button>
      {listening && (
        <div className={cn("absolute inset-0 z-10 flex items-end bg-white", barClassName)}>
          <BarraDeVoz nivel={nivel} ocupada={terminando} onCancelar={cancelar} onDetener={() => terminar(false)} onEnviar={onSend ? () => terminar(true) : undefined}
            textos={en ? { grupo: "Dictating", cancelar: "Cancel dictation", detener: "Stop and review the text", enviar: "Send" } : { grupo: "Dictando", cancelar: "Cancelar dictado", detener: "Detener y revisar el texto", enviar: "Enviar" }} />
        </div>
      )}
    </>
  );
}
