"use client";
import { useEffect, useRef } from "react";
import { Mic } from "lucide-react";
import { useDictado, useVoiceSupport } from "@/hooks/use-dictado";

export { useVoiceSupport };

/**
 * Dictation for the assistant (/asistente and the floating window, never the search box), on the shared useDictado hook
 * (also used by the direct chat). The text goes into the input; it is never sent on its own. Rendered only where the
 * browser has it. Recognition errors are silent.
 */
export function VoiceButton({ lang, label, onText, className, autoStart }: { lang: string; label: string; onText: (text: string) => void; className?: string; autoStart?: boolean }) {
  const { supported, listening, start, toggle } = useDictado({ lang, onText });
  const started = useRef(false);
  useEffect(() => {
    if (autoStart && supported && !started.current) { started.current = true; start(); }
  }, [autoStart, supported, start]);
  if (!supported) return null;
  return (
    <button type="button" data-voice-button aria-label={label} aria-pressed={listening} onClick={toggle}
      className={className ?? "inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[#162543] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]"}>
      <Mic className={`h-5 w-5 ${listening ? "text-[#009FD9] motion-safe:animate-pulse" : ""}`} aria-hidden />
    </button>
  );
}
