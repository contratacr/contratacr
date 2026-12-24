"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { Loader2, Mic, Pause, Play, SendHorizontal, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { AUDIO_DE_VOZ, COLA_MS, medidorDe, tipoDeGrabacion } from "@/lib/voz/grabador";
import { formatoDuracion, VOZ_MAX_MS } from "@/lib/direct-chat/voz";
import { cn } from "@/lib/utils";
import { BarraDeVoz } from "@/components/voz/barra-de-voz";

/**
 * Chat directo: notas de voz como WhatsApp. Un solo micrófono: el dictado que había al lado se quitó (dueño 2026-12-23).
 *  - Tocar el micrófono empieza a grabar en la barra de voz (X · ondas · reloj · cuadro · flecha). La flecha envía de una
 *    vez; el cuadro abre la vista previa: escuchar, descartar o enviar. Máximo 2 minutos (se detiene solo, sin enviar). Sin «mantener apretado»:
 *    el botón se reemplaza al grabar y perdería el gesto, y tocar funciona igual en teléfono y en PC.
 *  - El permiso del micrófono se pide solo al primer uso; si se niega, se explica cómo darlo.
 *  - Sin animaciones salvo el punto de «grabando», quieto con prefers-reduced-motion. Todo control mide 44 px.
 */

const noSubscribe = () => () => {};
export const useGrabacionDisponible = () => useSyncExternalStore(noSubscribe, () => tipoDeGrabacion() !== null, () => false);

const BOTON = "relative grid h-10 w-10 shrink-0 place-items-center rounded-full transition after:absolute after:-inset-1 after:content-[''] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9] disabled:opacity-45 active:scale-[.97]";

/** Over the composer row (its `relative` parent), 2 px wider on each side to cover the focus ring of the box: same place, same 48 px. */
const SOBRE_LA_FILA = "absolute -inset-0.5 z-10 flex items-center bg-white p-0.5";

type Estado =
  | { fase: "inactivo" }
  | { fase: "pidiendo" }
  | { fase: "grabando"; desde: number }
  | { fase: "vista"; blob: Blob; mime: string; ms: number; url: string }
  | { fase: "enviando"; blob: Blob; mime: string; ms: number; url: string };

/**
 * Micrófono de notas de voz. Es un solo botón (va en lugar de «Enviar» cuando la caja está vacía); grabando o en vista
 * previa, la barra cubre la fila entera del compositor sin desmontarla (onActiveChange avisa para que la fila no cambie debajo).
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
  const pidiendo = useRef(false);
  const vivo = useRef(true);
  const cola = useRef<number | undefined>(undefined);
  const [deteniendo, setDeteniendo] = useState(false);
  const activo = estado.fase === "grabando" || estado.fase === "vista" || estado.fase === "enviando";
  useEffect(() => { onActiveChange?.(activo); }, [activo, onActiveChange]);

  const soltarMicrofono = () => { stream.current?.getTracks().forEach((t) => t.stop()); stream.current = null; medidor.current?.cerrar(); medidor.current = null; };
  const detener = useCallback((descartar: boolean, enviar = false) => {
    cancelar.current = descartar;
    enviarAlDetener.current = enviar;
    const r = recorder.current;
    window.clearTimeout(cola.current);
    const parar = () => { if (r && r.state !== "inactive") { try { r.stop(); } catch { /* ya */ } } else soltarMicrofono(); };
    // Kept: the end of the last word is still sounding when the finger lands. Discarded: at once.
    if (descartar || !r || r.state === "inactive") return parar();
    setDeteniendo(true);
    cola.current = window.setTimeout(parar, COLA_MS);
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
  useEffect(() => { vivo.current = true; return () => { vivo.current = false; }; }, []);
  useEffect(() => () => { cancelar.current = true; window.clearTimeout(cola.current); try { recorder.current?.stop(); } catch { /* ya */ } soltarMicrofono(); }, []);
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
    if (estado.fase !== "inactivo" || disabled || pidiendo.current) return;
    const tipo = tipoDeGrabacion();
    if (tipo === null) return;
    pidiendo.current = true;
    setEstado({ fase: "pidiendo" });
    let s: MediaStream;
    try {
      s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_DE_VOZ });
    } catch (e) {
      pidiendo.current = false;
      setEstado({ fase: "inactivo" });
      const nombre = (e as { name?: string })?.name;
      onError(nombre === "NotAllowedError" || nombre === "SecurityError"
        ? t("micDenied")
        : t("noMic"));
      return;
    }
    pidiendo.current = false;
    // The person wrote meanwhile and the microphone left the row: nothing is recorded.
    if (!vivo.current) { s.getTracks().forEach((pista) => pista.stop()); return; }
    stream.current = s;
    trozos.current = [];
    cancelar.current = false;
    let r: MediaRecorder;
    try { r = tipo ? new MediaRecorder(s, { mimeType: tipo, audioBitsPerSecond: 32_000 }) : new MediaRecorder(s); }
    catch { soltarMicrofono(); setEstado({ fase: "inactivo" }); onError(t("cannotRecord")); return; }
    r.ondataavailable = (ev) => { if (ev.data.size) trozos.current.push(ev.data); };
    r.onstop = () => {
      setDeteniendo(false);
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

  // Nothing in the row changes place (measured 2026-12-23: the box and the clip used to leave while the permission was
  // asked, the microphone jumped to the left turning grey with a spinner, and the row lost 8 px for a quarter of a second).
  // The microphone keeps its place and its look while the phone answers; the bar and the preview are painted OVER the row,
  // with the row's own height, so the messages above never move.
  const enviando = estado.fase === "enviando";
  return (
    <>
      <button type="button" data-chat-nota-de-voz disabled={disabled} aria-busy={estado.fase === "pidiendo" || undefined}
        onClick={() => { void empezar(); }}
        aria-label={t("record")}
        className={cn(BOTON, "bg-[#009FD9] text-white disabled:bg-[#d8e4e9]")}>
        <Mic className="h-5 w-5" aria-hidden />
      </button>
      {estado.fase === "grabando" && (
        <div data-chat-grabando className={SOBRE_LA_FILA}>
          <BarraDeVoz nivel={nivel} tiempo={formatoDuracion(Math.max(0, ahora - estado.desde))} ocupada={deteniendo} onCancelar={() => detener(true)} onDetener={() => detener(false)} onEnviar={() => detener(false, true)}
            textos={{ grupo: t("recording"), cancelar: t("cancelRecording"), detener: t("stopRecording"), enviar: t("send") }} />
        </div>
      )}
      {(estado.fase === "vista" || estado.fase === "enviando") && (
        <div data-chat-vista-previa className={cn(SOBRE_LA_FILA, "gap-2")} role="group" aria-label={t("preview")}>
          <button type="button" disabled={enviando} onClick={() => { if (estado.fase === "vista") URL.revokeObjectURL(estado.url); setEstado({ fase: "inactivo" }); }} aria-label={t("discard")}
            className={cn(BOTON, "text-[#526277] hover:text-red-600")}>
            <Trash2 className="h-5 w-5" aria-hidden />
          </button>
          <div className="flex min-h-12 min-w-0 flex-1 items-center rounded-[24px] border border-[#d8e5ee] px-1">
            <ReproductorDeVoz src={estado.url} durationMs={estado.ms} compacto />
          </div>
          <button type="button" data-chat-enviar-voz disabled={enviando} aria-label={t("send")}
            onClick={() => { if (estado.fase === "vista") void enviarNota({ blob: estado.blob, mime: estado.mime, ms: estado.ms, url: estado.url }); }}
            className={cn(BOTON, "bg-[#009FD9] text-white")}>
            {enviando ? <Loader2 className="h-5 w-5 motion-safe:animate-spin" aria-hidden /> : <SendHorizontal className="h-5 w-5" aria-hidden />}
          </button>
        </div>
      )}
    </>
  );
}

const VELOCIDADES = [1, 1.5, 2] as const;

/**
 * Reproductor de una nota de voz: reproducir/pausar, barra (se puede tocar para adelantar), duración y velocidad.
 * `compacto` (la vista previa antes de enviar): todo en una línea de 40 px, con el tiempo al lado de la barra, para caber en
 * la fila del compositor sin cambiarle la altura.
 */
export function ReproductorDeVoz({ src, durationMs, mine, compacto }: { src: string; durationMs: number; mine?: boolean; compacto?: boolean }) {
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
    <div data-voice-note className={cn("flex items-center", compacto ? "min-w-0 flex-1 gap-1.5" : "min-w-[200px] gap-2", tono)}>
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
      <div className={cn("min-w-0 flex-1", compacto && "flex items-center gap-2")}>
        <div role="slider" tabIndex={0} aria-label={t("position")}
          aria-valuemin={0} aria-valuemax={Math.round(total)} aria-valuenow={Math.round(pos)} aria-valuetext={`${formatoDuracion(pos * 1000)} / ${formatoDuracion(durationMs)}`}
          onClick={(e) => { const a = audio.current; if (!a || !total) return; const r = e.currentTarget.getBoundingClientRect(); const t = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width)) * total; a.currentTime = t; setPos(t); }}
          onKeyDown={(e) => { const a = audio.current; if (!a) return; const d = e.key === "ArrowRight" ? 5 : e.key === "ArrowLeft" ? -5 : 0; if (!d) return; e.preventDefault(); const t = Math.max(0, Math.min(total, a.currentTime + d)); a.currentTime = t; setPos(t); }}
          className={cn("relative flex cursor-pointer items-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#009FD9]", compacto ? "h-10 min-w-0 flex-1" : "h-11")}>
          <span className={cn("block h-1 w-full overflow-hidden rounded-full", mine ? "bg-white/35" : "bg-[#d8e5ee]")}>
            <span className={cn("block h-full w-full origin-left", mine ? "bg-white" : "bg-[#009FD9]")} style={{ transform: `scaleX(${fraccion})` }} />
          </span>
        </div>
        <span className={cn("text-[11px] font-semibold tabular-nums", compacto ? "shrink-0 leading-4" : "-mt-2 block", mine ? "text-white/85" : "text-[#526277]")}>
          {falla ? t("couldNotPlay") : sonando || pos > 0 ? formatoDuracion(pos * 1000) : formatoDuracion(durationMs)}
        </span>
      </div>
      <button type="button" data-voice-speed aria-label={t("speed", { v: vel })}
        onClick={() => { const i = VELOCIDADES.indexOf(vel); const n = VELOCIDADES[(i + 1) % VELOCIDADES.length]; setVel(n); if (audio.current) audio.current.playbackRate = n; }}
        className={cn("relative shrink-0 rounded-full px-2 text-xs font-extrabold tabular-nums", compacto ? "h-10 min-w-10 after:absolute after:-inset-1 after:content-['']" : "h-11 min-w-11", mine ? "text-white" : "text-[#007bb0]")}>
        {vel}x
      </button>
    </div>
  );
}
