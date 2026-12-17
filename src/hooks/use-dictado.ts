"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Dictado del navegador (Web Speech API), compartido por el asistente (VoiceButton) y el chat directo. El texto va a
 * onText; nunca se envía solo. No se graba ni se sube audio. es-CR primero y, si el navegador no lo tiene, es.
 * `supported` es false en el servidor y en el primer render del cliente, así no hay desajuste de hidratación.
 */
type Recognition = { lang: string; interimResults: boolean; maxAlternatives: number; start(): void; stop(): void; onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };
type RecognitionCtor = new () => Recognition;
const ctorOf = (): RecognitionCtor | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};
const noSubscribe = () => () => {};
// La app nativa todavía no declara el micrófono (iOS NSMicrophoneUsageDescription, Android RECORD_AUDIO): hasta la próxima
// versión de tienda no se ofrece ahí. Mismo criterio que isNativeAppRuntime (use-native-app.ts), sin importar Capacitor.
export const esAppNativa = () => typeof window !== "undefined" && (Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) || document.documentElement.classList.contains("ccr-native-app"));
export const useVoiceSupport = () => useSyncExternalStore(noSubscribe, () => ctorOf() !== null && !esAppNativa(), () => false);

export function useDictado({ lang, onText, onDenied }: { lang: string; onText: (text: string) => void; onDenied?: () => void }) {
  const supported = useVoiceSupport();
  const [listening, setListening] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const cb = useRef({ onText, onDenied });
  useEffect(() => { cb.current = { onText, onDenied }; });

  const start = useCallback(() => {
    const Ctor = ctorOf();
    if (!Ctor) return;
    const arrancar = (idioma: string, reintento: boolean) => {
      try {
        const r = new Ctor();
        r.lang = idioma;
        r.interimResults = false;
        r.maxAlternatives = 1;
        r.onresult = (e) => { const text = e.results[0]?.[0]?.transcript?.trim(); if (text) cb.current.onText(text); };
        r.onend = () => { if (rec.current === r) setListening(false); };
        r.onerror = (e) => {
          if (e?.error === "language-not-supported" && reintento) { rec.current = null; arrancar("es", false); return; }
          if (e?.error === "not-allowed" || e?.error === "service-not-allowed") cb.current.onDenied?.();
          setListening(false);
        };
        rec.current = r;
        setListening(true);
        r.start();
      } catch { setListening(false); }
    };
    arrancar(lang === "en" ? "en-US" : "es-CR", lang !== "en");
  }, [lang]);
  const stop = useCallback(() => { try { rec.current?.stop(); } catch { /* ya detenido */ } }, []);
  const toggle = useCallback(() => { if (listening) stop(); else start(); }, [listening, start, stop]);
  useEffect(() => () => { try { rec.current?.stop(); } catch { /* ya detenido */ } }, []);
  return { supported, listening, start, stop, toggle };
}
