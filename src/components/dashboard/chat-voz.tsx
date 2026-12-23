"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, Mic, Pause, Play, SendHorizontal, Speech, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { esAppNativa, useDictado } from "@/hooks/use-dictado";
import { formatoDuracion, VOZ_MAX_MS } from "@/lib/direct-chat/voz";
import { cn } from "@/lib/utils";
import { BarraDeVoz } from "@/components/voz/barra-de-voz";

/**
 * Chat directo: dictado (texto a la caja, nunca se envía solo) y notas de voz como WhatsApp.
 *  - Tocar el micrófono empieza a grabar en la barra de voz (X · ondas · reloj · cuadro · flecha). La flecha envía de una
 *    vez; el cuadro abre la vista previa: escuchar, descartar o enviar. Máximo 2 minutos (se detiene solo, sin enviar). Sin «mantener apretado»:
 *    el botón se reemplaza al grabar y perdería el gesto, y tocar funciona igual en teléfono y en PC.
 *  - El permiso del micrófono se pide solo al primer uso; si se niega, se explica cómo darlo.
 *  - Sin animaciones salvo el punto de «grabando», quieto con prefers-reduced-motion. Todo control mide 44 px.
 */

const TIPOS = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/aac"];
function tipoDeGrabacion(): string | null {
  if (typeof window === "undefined" || esAppNativa() || typeof window.MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  for (const t of TIPOS) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch { /* sigue */ } }
  return "";
}
const noSubscribe = () => () => {};
export const useGrabacionDisponible = () => useSyncExternalStore(noSubscribe, () => tipoDeGrabacion() !== null, () => false);

const BOTON = "relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition after:absolute after:-inset-1 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] disabled:opacity-45 active:scale-[.97]";

/** Botón de dictado («Dictar mensaje»). Solo aparece donde el navegador tiene SpeechRecognition. Mientras oye, la barra
 *  de voz cubre la fila entera (el padre es `relative`): el cuadro deja el texto en la caja y la flecha lo envía. */
export function DictadoChat({ lang, disabled, onText, onDenied }: { lang: string; disabled?: boolean; onText: (t: string, enviar: boolean) => void; onDenied: () => void }) {
  const t = useTranslations("chatVoz");
  const { supported, listening, terminando, start, terminar, cancelar, nivel } = useDictado({ lang, onText, onDenied });
  if (!supported) return null;
  return (
    <>
      <button type="button" data-chat-dictado onClick={start} disabled={disabled} aria-label={t("dictate")}
        className={cn(BOTON, "border border-[#d8e5ee] bg-[#f7fbfd] text-[#526277]")}>
        <Speech className="h-5 w-5" aria-hidden />
      </button>
      {listening && (
        <div className="absolute inset-0 z-10 flex items-end bg-white">
          <BarraDeVoz nivel={nivel} ocupada={terminando} onCancelar={cancelar} onDetener={() => terminar(false)} onEnviar={() => terminar(true)}
            textos={{ grupo: t("dictating"), cancelar: t("cancelDictation"), detener: t("stopDictation"), enviar: t("sendDictation") }} />
        </div>
      )}
    </>
  );
}

/** Volumen real del micrófono (0 a 1) mientras se graba. Sin Web Audio, las ondas quedan quietas y la grabación sigue. */
function medidorDe(stream: MediaStream): { nivel: () => number; cerrar: () => void } {
  try {
    const ac = new AudioContext();
    const analizador = ac.createAnalyser();
    analizador.fftSize = 512;
    ac.createMediaStreamSource(stream).connect(analizador);
    void ac.resume().catch(() => {});
    const datos = new Uint8Array(analizador.fftSize);
    return {
      nivel: () => {
        analizador.getByteTimeDomainData(datos);
        let suma = 0;
        for (const d of datos) suma += ((d - 128) / 128) ** 2;
        return Math.min(1, Math.sqrt(suma / datos.length) * 5);
      },
      cerrar: () => { void ac.close().catch(() => {}); },
    };
  } catch { return { nivel: () => 0, cerrar: () => {} }; }
}

type Estado =
  | { fase: "inactivo" }
  | { fase: "pidiendo" }
  | { fase: "grabando"; desde: number }
  | { fase: "vista"; blob: Blob; mime: string; ms: number; url: string }
  | { fase: "enviando"; blob: Blob; mime: string; ms: number; url: string };

/**
 * Micrófono de notas de voz. Inactivo es un solo botón (va en lugar de «Enviar» cuando la caja está vacía); grabando o
 * en vista previa ocupa la fila entera del compositor (onActiveChange avisa para esconder el resto).
 */
export function NotaDeVozComposer({ disabled, onSend, onError, onActiveChange }: {
  disabled?: boolean;
  onSend: (audio: Blob, mime: string, durationMs: number) => Promise<void>;
  onError: (mensaje: string) => void;
  onActiveChange?: (activo: boolean) => void;
}) {
  const t = useTranslations("chatVoz");
  const disponible = useGrabacionDisponible();
  const [estado, setEstado] = useState<Estado>({ fase: "inactivo" });
  const [ahora, setAhora] = useState(0);
  const recorder = useRef<MediaRecorder | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const trozos = useRef<Blob[]>([]);
  const cancelar = useRef(false);
  const enviarAlDetener = useRef(false);
  const medidor = useRef<ReturnType<typeof medidorDe> | null>(null);
  const nivel = useCallback(() => medidor.current?.nivel() ?? 0, []);
  const inicio = useRef(0);
  const activo = estado.fase !== "inactivo";
  useEffect(() => { onActiveChange?.(activo); }, [activo, onActiveChange]);

  const soltarMicrofono = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; medidor.current?.cerrar(); medidor.current = null; };
  const detener = useCallback((descartar: boolean, enviar = false) => {
    cancelar.current = descartar;
    enviarAlDetener.current = enviar;
    const r = recorder.current;
    if (r && r.state !== "inactive") { try { r.stop(); } catch { /* ya */ } } else soltarMicrofono();
  }, []);

  // Reloj de la grabación y corte a los 2 minutos.
  useEffect(() => {
    if (estado.fase !== "grabando") return;
    const tick = () => { const t = Date.now(); setAhora(t); if (t - estado.desde >= VOZ_MAX_MS) detener(false); };
    tick();
    const id = window.setInterval(tick, 250);
    return () => window.clearInterval(id);
  }, [estado, detener]);

  // Al salir de la pantalla: nada sigue grabando ni queda colgando.
  useEffect(() => () => { cancelar.current = true; try { recorder.current?.stop(); } catch { /* ya */ } soltarMicrofono(); }, []);
  // La URL de la vista previa se libera al descartar, al enviar bien o al salir (no al pasar a «enviando»: si falla, se vuelve a escuchar).
  const urlVista = useRef<string | null>(null);
  useEffect(() => { urlVista.current = estado.fase === "vista" || estado.fase === "enviando" ? estado.url : null; }, [estado]);
  useEffect(() => () => { if (urlVista.current) URL.revokeObjectURL(urlVista.current); }, []);

  /** Si falla, la nota queda en la vista previa para reintentar: nunca se pierde lo grabado. */
  async function enviarNota(nota: { blob: Blob; mime: string; ms: number; url: string }) {
    setEstado({ ...nota, fase: "enviando" });
    try { await onSend(nota.blob, nota.mime, nota.ms); URL.revokeObjectURL(nota.url); setEstado({ fase: "inactivo" }); }
    catch (err) { setEstado({ ...nota, fase: "vista" }); onError(err instanceof Error && err.message ? err.message : t("sendError")); }
  }

  async function empezar() {
    if (estado.fase !== "inactivo" || disabled) return;
    const tipo = tipoDeGrabacion();
    if (tipo === null) return;
    setEstado({ fase: "pidiendo" });
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch (e) {
      setEstado({ fase: "inactivo" });
      const nombre = (e as { name?: string })?.name;
      onError(nombre === "NotAllowedError" || nombre === "SecurityError"
        ? t("micDenied")
        : t("noMic"));
      return;
    }
    stream.current = s;
    trozos.current = [];
    cancelar.current = false;
    let r: MediaRecorder;
    try { r = tipo ? new MediaRecorder(s, { mimeType: tipo, audioBitsPerSecond: 32_000 }) : new MediaRecorder(s); }
    catch { soltarMicrofono(); setEstado({ fase: "inactivo" }); onError(t("cannotRecord")); return; }
    r.ondataavailable = (ev) => { if (ev.data.size) trozos.current.push(ev.data); };
    r.onstop = () => {
      soltarMicrofono();
      recorder.current = null;
      const ms = Math.min(VOZ_MAX_MS, Date.now() - inicio.current);
      const mime = (r.mimeType || tipo || "audio/webm").split(";")[0];
      if (cancelar.current || ms < 1000 || !trozos.current.length) {
        setEstado({ fase: "inactivo" });
        if (!cancelar.current && ms < 1000) onError(t("tooShort"));
        return;
      }
      const blob = new Blob(trozos.current, { type: mime });
      const nota = { blob, mime, ms, url: URL.createObjectURL(blob) };
      if (enviarAlDetener.current) void enviarNota(nota); else setEstado({ fase: "vista", ...nota });
    };
    recorder.current = r;
    inicio.current = Date.now();
    enviarAlDetener.current = false;
    medidor.current = medidorDe(s);
    r.start(250);
    setEstado({ fase: "grabando", desde: inicio.current });
  }



  if (!disponible) return null;

  if (estado.fase === "inactivo" || estado.fase === "pidiendo") {
    return (
      <button type="button" data-chat-nota-de-voz disabled={disabled || estado.fase === "pidiendo"}
        onClick={() => { void empezar(); }}
        aria-label={t("record")}
        className={cn(BOTON, "bg-[#009FD9] text-white disabled:bg-[#d8e4e9]")}>
        {estado.fase === "pidiendo" ? <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden /> : <Mic className="h-5 w-5" aria-hidden />}
      </button>
    );
  }

  if (estado.fase === "grabando") {
    const transcurrido = Math.max(0, ahora - estado.desde);
    return (
      <div data-chat-grabando className="flex w-full">
        <BarraDeVoz nivel={nivel} tiempo={formatoDuracion(transcurrido)} onCancelar={() => detener(true)} onDetener={() => detener(false)} onEnviar={() => detener(false, true)}
          textos={{ grupo: t("recording"), cancelar: t("cancelRecording"), detener: t("stopRecording"), enviar: t("send") }} />
      </div>
    );
  }

  const enviando = estado.fase === "enviando";
  return (
    <div data-chat-vista-previa className="flex w-full items-center gap-2" role="group" aria-label={t("preview")}>
      <button type="button" disabled={enviando} onClick={() => { if (estado.fase === "vista") URL.revokeObjectURL(estado.url); setEstado({ fase: "inactivo" }); }} aria-label={t("discard")}
        className={cn(BOTON, "text-[#526277] hover:text-red-600")}>
        <Trash2 className="h-5 w-5" aria-hidden />
      </button>
      <div className="min-w-0 flex-1 rounded-[20px] border border-[#d8e5ee] px-2 py-1">
        <ReproductorDeVoz src={estado.url} durationMs={estado.ms} />
      </div>
      <button type="button" data-chat-enviar-voz disabled={enviando} aria-label={t("send")}
        onClick={() => { if (estado.fase === "vista") void enviarNota({ blob: estado.blob, mime: estado.mime, ms: estado.ms, url: estado.url }); }}
        className={cn(BOTON, "bg-[#009FD9] text-white")}>
        {enviando ? <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden /> : <SendHorizontal className="h-5 w-5" aria-hidden />}
      </button>
    </div>
  );
}

const VELOCIDADES = [1, 1.5, 2] as const;

/** Reproductor de una nota de voz: reproducir/pausar, barra (se puede tocar para adelantar), duración y velocidad. */
export function ReproductorDeVoz({ src, durationMs, mine }: { src: string; durationMs: number; mine?: boolean }) {
  const t = useTranslations("chatVoz");
  const audio = useRef<HTMLAudioElement | null>(null);
  const [sonando, setSonando] = useState(false);
  const [pos, setPos] = useState(0);
  const [vel, setVel] = useState<(typeof VELOCIDADES)[number]>(1);
  const [cargando, setCargando] = useState(false);
  const [falla, setFalla] = useState(false);
  // MediaRecorder en Chrome deja duration = Infinity: la duración guardada manda.
  const total = durationMs / 1000;
  const fraccion = total > 0 ? Math.min(1, pos / total) : 0;
  const tono = mine ? "text-white" : "text-[#162543]";
  return (
    <div data-voice-note className={cn("flex min-w-[200px] items-center gap-2", tono)}>
      <audio ref={audio} src={src} preload="none"
        onPlay={() => setSonando(true)} onPause={() => setSonando(false)}
        onWaiting={() => setCargando(true)} onPlaying={() => { setCargando(false); setFalla(false); }}
        onEnded={() => { setSonando(false); setPos(0); }}
        onError={() => { setCargando(false); setSonando(false); setFalla(true); }}
        onTimeUpdate={(e) => setPos(e.currentTarget.currentTime)} />
      <button type="button" data-voice-play aria-label={sonando ? t("pause") : t("play")}
        onClick={() => { const a = audio.current; if (!a) return; if (a.paused) { a.playbackRate = vel; void a.play().catch(() => setFalla(true)); } else a.pause(); }}
        className={cn(BOTON, mine ? "bg-white/20" : "bg-[#e8f8ff] text-[#007bb0]")}>
        {cargando ? <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden /> : sonando ? <Pause className="h-5 w-5 fill-current" aria-hidden /> : <Play className="h-5 w-5 fill-current" aria-hidden />}
      </button>
      <div className="min-w-0 flex-1">
        <div role="slider" tabIndex={0} aria-label={t("position")}
          aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(pos)} aria-valuetext={`${formatoDuracion(pos * 1000)} / ${formatoDuracion(durationMs)}`}
          onClick={(e) => { const a = audio.current; if (!a || !total) return; const r = e.currentTarget.getBoundingClientRect(); const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total; a.currentTime = t; setPos(t); }}
          onKeyDown={(e) => { const a = audio.current; if (!a) return; const d = e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0; if (!d) return; e.preventDefault(); const t = Math.max(0, Math.min(total, a.currentTime + d)); a.currentTime = t; setPos(t); }}
          className="relative flex h-11 cursor-pointer items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]">
          <span className={cn("block h-1 w-full overflow-hidden rounded-full", mine ? "bg-white/35" : "bg-[#d8e5ee]")}>
            <span className={cn("block h-full w-full origin-left", mine ? "bg-white" : "bg-[#009FD9]")} style={{ transform: `scaleX(${fraccion})` }} />
          </span>
        </div>
        <span className={cn("-mt-2 block text-[11px] font-semibold tabular-nums", mine ? "text-white/85" : "text-[#526277]")}>
          {falla ? t("couldNotPlay") : sonando || pos > 0 ? formatoDuracion(pos * 1000) : formatoDuracion(durationMs)}
        </span>
      </div>
      <button type="button" data-voice-speed aria-label={t("speed", { v: vel })}
        onClick={() => { const i = VELOCIDADES.indexOf(vel); const n = VELOCIDADES[(i + 1) % VELOCIDADES.length]; setVel(n); if (audio.current) audio.current.playbackRate = n; }}
        className={cn("relative h-11 min-w-11 shrink-0 rounded-full px-2 text-xs font-extrabold tabular-nums", mine ? "text-white" : "text-[#007bb0]")}>
        {vel}x
      </button>
    </div>
  );
}
