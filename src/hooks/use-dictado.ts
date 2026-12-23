"use client";
import { unirDictado } from "@/lib/voz/unir-dictado";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

/**
 * Dictado del navegador (Web Speech API), compartido por el asistente (VoiceButton) y el chat directo. El texto va a
 * onText al detener y nunca se envía solo; con la flecha de la barra (`terminar(true)`) la persona pide enviarlo.
 * No se graba ni se sube audio, así que `nivel` no es el volumen: sube cuando el navegador oye voz o entiende palabras. es-CR primero y, si el navegador no lo tiene, es.
 * `supported` es false en el servidor y en el primer render del cliente, así no hay desajuste de hidratación.
 */
type Resultado = ArrayLike<{ transcript: string }>;
type Recognition = { lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number; start(): void; stop(): void; abort(): void; onresult: ((e: { results: ArrayLike<Resultado> }) => void) | null; onspeechstart: (() => void) | null; onspeechend: (() => void) | null; onend: (() => void) | null; onerror: ((e: { error?: string }) => void) | null };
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

/** Sin respuesta del navegador después de detener, se entrega lo que ya había entendido. */
const ESPERA_FINAL_MS = 1500;

export function useDictado({ lang, onText, onDenied }: { lang: string; onText: (text: string, enviar: boolean) => void; onDenied?: () => void }) {
  const supported = useVoiceSupport();
  const [listening, setListening] = useState(false);
  const [terminando, setTerminando] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const texto = useRef("");
  const enviar = useRef(false);
  const voz = useRef({ hablando: false, ultima: 0 });
  const espera = useRef<number | undefined>(undefined);
  const cb = useRef({ onText, onDenied });
  useEffect(() => { cb.current = { onText, onDenied }; });

  /** Cierra una sola vez; con `entregar`, el texto entendido va a la caja. */
  const cerrar = useCallback((entregar: boolean) => {
    window.clearTimeout(espera.current);
    if (!rec.current) return;
    rec.current = null;
    setListening(false);
    setTerminando(false);
    const final = texto.current;
    if (entregar && final) cb.current.onText(final, enviar.current);
  }, []);

  const start = useCallback(() => {
    const Ctor = ctorOf();
    if (!Ctor || rec.current) return;
    texto.current = "";
    enviar.current = false;
    voz.current = { hablando: false, ultima: 0 };
    const arrancar = (idioma: string, reintento: boolean) => {
      try {
        const r = new Ctor();
        r.lang = idioma;
        r.interimResults = true;
        r.continuous = true;
        r.maxAlternatives = 1;
        r.onspeechstart = () => { voz.current.hablando = true; };
        r.onspeechend = () => { voz.current.hablando = false; };
        r.onresult = (e) => {
          if (rec.current !== r) return;
          texto.current = unirDictado(Array.from(e.results, (x) => x[0]?.transcript ?? ""));
          voz.current.ultima = Date.now();
        };
        r.onend = () => { if (rec.current === r) cerrar(true); };
        r.onerror = (e) => {
          if (rec.current !== r) return;
          if (e?.error === "language-not-supported" && reintento) { arrancar("es", false); return; }
          if (e?.error === "not-allowed" || e?.error === "service-not-allowed") cb.current.onDenied?.();
          // Un corte (red, silencio) no manda nada por su cuenta: lo entendido queda en la caja para revisarlo.
          enviar.current = false;
          cerrar(true);
        };
        rec.current = r;
        setListening(true);
        r.start();
      } catch { cerrar(false); }
    };
    arrancar(lang === "en" ? "en-US" : "es-CR", lang !== "en");
  }, [lang, cerrar]);

  const terminar = useCallback((conEnvio = false) => {
    if (!rec.current) return;
    enviar.current = conEnvio;
    setTerminando(true);
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => { const r = rec.current; cerrar(true); try { r?.abort(); } catch { /* ya detenido */ } }, ESPERA_FINAL_MS);
    try { rec.current.stop(); } catch { cerrar(true); }
  }, [cerrar]);
  const cancelar = useCallback(() => { const r = rec.current; cerrar(false); try { r?.abort(); } catch { /* ya detenido */ } }, [cerrar]);
  /** 0 a 1 para las ondas: casi quieto en silencio, vivo mientras se oye voz. */
  const nivel = useCallback(() => (voz.current.hablando || Date.now() - voz.current.ultima < 600 ? 0.3 + Math.random() * 0.7 : 0.04), []);
  useEffect(() => () => { window.clearTimeout(espera.current); const r = rec.current; rec.current = null; try { r?.abort(); } catch { /* ya detenido */ } }, []);
  return { supported, listening, terminando, start, terminar, cancelar, nivel };
}
