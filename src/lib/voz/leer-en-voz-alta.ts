import { crearLector, type Respuesta } from "@/lib/voz/lector";
import { LECTURA_CON_SERVIDOR, textoParaLeer } from "@/lib/voz/texto-para-leer";
import { vozDelTelefono } from "@/lib/voz/voz-del-telefono";

/** A tenth of a second of silence (8 kHz WAV). */
const SILENCIO = "data:audio/wav;base64,UklGRkYDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSIDAACA" + "gICA".repeat(267);
/** Longer than the wait of a tap: a clip that arrives late still serves the next one. */
const CORTE_MS = 20_000;
let elemento: HTMLAudioElement | null = null;
const habla = () => ("speechSynthesis" in window ? window.speechSynthesis : null);

async function pedir(text: string, lang: "es" | "en"): Promise<Respuesta> {
  const aborto = new AbortController();
  const reloj = window.setTimeout(() => aborto.abort(), CORTE_MS);
  try {
    const res = await fetch("/api/asistente/lectura", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text, lang }), signal: aborto.signal });
    if (res.status === 429 || res.status === 503) return "rechazado";
    if (!res.ok || !res.headers.get("content-type")?.startsWith("audio/")) return null;
    const audio = await res.blob();
    return audio.size ? audio : null;
  } catch { return null; } finally { window.clearTimeout(reloj); }
}

function sonar(clip: Blob, onFin: () => void, onFalla: () => void) {
  const audio = (elemento ??= new Audio());
  const url = URL.createObjectURL(clip);
  let suelto = false, empezo = false;
  const soltar = () => {
    if (suelto) return;
    suelto = true;
    audio.onended = audio.onerror = audio.onpause = null;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
    URL.revokeObjectURL(url);
  };
  const acabar = () => { if (suelto) return; soltar(); if (empezo) onFin(); else onFalla(); };
  audio.src = url;
  audio.onended = () => { empezo = true; acabar(); };
  audio.onerror = acabar;
  // A call or the lock screen paused it: the button goes back to "listen".
  audio.onpause = () => { if (empezo && !audio.ended) acabar(); };
  audio.play().then(() => { empezo = true; }, acabar);
  return soltar;
}

function hablar(texto: string, lang: "es" | "en", onFin: () => void) {
  const voz = habla();
  if (!voz) { onFin(); return () => {}; }
  const u = new SpeechSynthesisUtterance(texto);
  const elegida = vozDelTelefono(voz.getVoices(), lang);
  u.lang = elegida?.lang ?? (lang === "en" ? "en-US" : "es-MX");
  if (elegida) u.voice = elegida;
  u.onend = u.onerror = onFin;
  if (voz.speaking || voz.pending) voz.cancel();
  voz.speak(u);
  return () => { u.onend = u.onerror = null; voz.cancel(); };
}

// The browser loads its list of voices on the first request: asked here, it is ready by the first tap.
if (typeof window !== "undefined") habla()?.getVoices();

const lector = crearLector({
  preparar() {
    const audio = (elemento ??= new Audio());
    audio.src = SILENCIO;
    audio.play().catch(() => {});
    // Safari finishes an empty phrase at once, without a sound, and from then on lets the page speak outside a tap.
    try { habla()?.speak(new SpeechSynthesisUtterance("")); } catch { /* no voice on this phone */ }
  },
  pedir: LECTURA_CON_SERVIDOR ? pedir : undefined, sonar, hablar,
  ahora: () => Date.now(),
  esperar: (ms) => new Promise((listo) => { window.setTimeout(listo, ms); }),
});

export const estadoDeLectura = lector.estado;
export const suscribirLectura = lector.suscribir;
export const detenerLectura = lector.detener;
/** Call it straight from the tap. The same message again stops it. */
export const alternarLectura = (id: string, texto: string, lang: "es" | "en") => lector.tocar(id, textoParaLeer(texto, lang), lang);
