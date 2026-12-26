"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { VOZ_MAX_MS } from "@/lib/direct-chat/voz";
import { AUDIO_DE_VOZ, COLA_MS, medidorDe, tipoDeGrabacion } from "@/lib/voz/grabador";
import { detenerLectura } from "@/lib/voz/leer-en-voz-alta";

/**
 * Dictado compartido por el asistente, la cotización, el CV (VoiceButton) y el chat directo. Graba con el micrófono y
 * /api/asistente/voz lo convierte en texto; el audio no se guarda. El texto va a onText al detener y nunca se envía solo;
 * con la flecha de la barra (`terminar(true)`) la persona pide enviarlo. Cada dictado abre su propio micrófono y lo suelta
 * al terminar: el reconocimiento del navegador, que se usaba antes, no oía el segundo dictado en iPhone.
 * `supported` es true en el servidor y en la hidratación: el micrófono viaja pintado en el HTML y la caja no cambia de ancho
 * al hidratar (medido 2026-12-23: aparecía 130–230 ms después y encogía la caja 44 px). La app de tienda sin permiso lo
 * esconde desde el servidor con `html.ccr-sin-mic` (layout); un navegador que no graba lo quita al hidratar.
 */
export type FallaDeDictado = "permiso" | "sin-microfono" | "sin-voz" | "sin-texto";
const noSubscribe = () => () => {};
export const useVoiceSupport = () => useSyncExternalStore(noSubscribe, () => tipoDeGrabacion() !== null, () => true);
const ESPERA_MS = 30_000;

type Sesion = { stream?: MediaStream; grabadora?: MediaRecorder; medidor?: ReturnType<typeof medidorDe>; trozos: Blob[]; desde: number; enviar: boolean; corte?: number; cola?: number; aborto: AbortController };
function soltar(s: Sesion) {
  window.clearTimeout(s.corte);
  window.clearTimeout(s.cola);
  s.stream?.getTracks().forEach((t) => t.stop());
  s.medidor?.cerrar();
  s.stream = s.medidor = undefined;
}

export function useDictado({ lang, onText, onFalla }: { lang: string; onText: (text: string, enviar: boolean) => void; onFalla?: (falla: FallaDeDictado) => void }) {
  const supported = useVoiceSupport();
  const [listening, setListening] = useState(false);
  const [terminando, setTerminando] = useState(false);
  // The dictation in progress. Whatever arrives late from another one (a permission, an answer) compares with it and is ignored.
  const actual = useRef<Sesion | null>(null);
  const cb = useRef({ onText, onFalla });
  useEffect(() => { cb.current = { onText, onFalla }; });

  const cerrar = useCallback((s: Sesion, falla?: FallaDeDictado) => {
    soltar(s);
    if (actual.current !== s) return;
    actual.current = null;
    setListening(false);
    setTerminando(false);
    if (falla) cb.current.onFalla?.(falla);
  }, []);

  const convertir = useCallback(async (s: Sesion, tipo: string) => {
    const ms = Date.now() - s.desde;
    soltar(s);
    if (actual.current !== s) return;
    const mime = (s.grabadora?.mimeType || tipo || "audio/webm").split(";")[0]!;
    if (ms < 500 || !s.trozos.length) return cerrar(s, "sin-voz");
    const reloj = window.setTimeout(() => s.aborto.abort(), ESPERA_MS);
    try {
      const datos = new FormData();
      datos.set("file", new Blob(s.trozos, { type: mime }), "dictado");
      datos.set("durationMs", String(Math.min(ms, VOZ_MAX_MS)));
      datos.set("lang", lang === "en" ? "en" : "es");
      const res = await fetch("/api/asistente/voz", { method: "POST", body: datos, signal: s.aborto.signal });
      const texto = res.ok ? ((await res.json()) as { text?: string }).text ?? "" : null;
      if (actual.current !== s) return;
      cerrar(s, texto === null ? "sin-texto" : texto ? undefined : "sin-voz");
      if (texto) cb.current.onText(texto, s.enviar);
    } catch { cerrar(s, "sin-texto"); } finally { window.clearTimeout(reloj); }
  }, [lang, cerrar]);

  const terminar = useCallback((conEnvio = false) => {
    const s = actual.current;
    if (!s || s.cola !== undefined || s.grabadora?.state !== "recording") return;
    s.enviar = conEnvio;
    setTerminando(true);
    // The end of the last word is still sounding when the finger lands.
    s.cola = window.setTimeout(() => { if (s.grabadora?.state === "recording") s.grabadora.stop(); }, COLA_MS);
  }, []);

  const start = useCallback(async () => {
    const tipo = tipoDeGrabacion();
    if (tipo === null || actual.current) return;
    // An answer being read aloud would be heard by the microphone.
    detenerLectura();
    const s: Sesion = { trozos: [], desde: Date.now(), enviar: false, aborto: new AbortController() };
    actual.current = s;
    try { s.stream = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_DE_VOZ }); }
    catch (e) {
      const nombre = (e as { name?: string })?.name;
      return cerrar(s, nombre === "NotAllowedError" || nombre === "SecurityError" ? "permiso" : "sin-microfono");
    }
    if (actual.current !== s) return soltar(s);
    try {
      const r = tipo ? new MediaRecorder(s.stream, { mimeType: tipo, audioBitsPerSecond: 32_000 }) : new MediaRecorder(s.stream);
      s.grabadora = r;
      r.ondataavailable = (ev) => { if (ev.data.size) s.trozos.push(ev.data); };
      r.onstop = () => { void convertir(s, tipo); };
      r.start(250);
    } catch { return cerrar(s, "sin-microfono"); }
    s.desde = Date.now();
    s.medidor = medidorDe(s.stream);
    s.corte = window.setTimeout(() => terminar(false), VOZ_MAX_MS);
    setListening(true);
  }, [cerrar, convertir, terminar]);

  const cancelar = useCallback(() => {
    const s = actual.current;
    if (!s) return;
    s.aborto.abort();
    cerrar(s);
    if (s.grabadora?.state === "recording") s.grabadora.stop();
  }, [cerrar]);
  /** 0 a 1 para las ondas: el volumen real del micrófono. */
  const nivel = useCallback(() => actual.current?.medidor?.nivel() ?? 0, []);
  useEffect(() => () => { const s = actual.current; actual.current = null; if (s) { s.aborto.abort(); soltar(s); } }, []);
  return { supported, listening, terminando, start, terminar, cancelar, nivel };
}
