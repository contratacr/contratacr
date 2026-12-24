/** The phone's recorder, shared by dictation (assistant, quote, résumé, Mensajes) and the voice notes of Mensajes. */
const TIPOS = ["audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus", "audio/mp4;codecs=mp4a.40.2", "audio/mp4", "audio/aac"];

// Las apps de tienda hasta la 1.0.13 no declaran el micrófono (iOS NSMicrophoneUsageDescription, Android RECORD_AUDIO) y en
// iPhone pedirlo cierra la app. Desde la 1.0.14 la app agrega «ContrataCRMic/1» a su user agent: solo ahí se ofrece. Mismo criterio que isNativeAppRuntime (use-native-app.ts), sin importar Capacitor.
export const esAppNativa = () => typeof window !== "undefined" && (Boolean((window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor?.isNativePlatform?.()) || document.documentElement.classList.contains("ccr-native-app"));

const CON_MICROFONO = /\bContrataCRMic\/\d/;
const appSinMicrofono = () => esAppNativa() && !CON_MICROFONO.test(navigator.userAgent);
/** The same rule read from the request, for the server: it marks <html> so the microphone is in the first paint or is not there at all. */
export const appSinMicrofonoSegun = (esApp: boolean, userAgent: string | null | undefined) => esApp && !CON_MICROFONO.test(userAgent ?? "");

/** One microphone set-up for dictation and voice notes: a single channel is all speech needs (plain values are preferences, never a reason to fail). */
export const AUDIO_DE_VOZ = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } as const satisfies MediaTrackConstraints;
/** People tap "stop" while the last syllable is still sounding: the recorder keeps listening this long after the tap. */
export const COLA_MS = 200;

/** null = this browser cannot record; "" = it records with its own default type. */
export function tipoDeGrabacion(): string | null {
  if (typeof window === "undefined" || appSinMicrofono() || typeof window.MediaRecorder === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;
  for (const t of TIPOS) { try { if (MediaRecorder.isTypeSupported(t)) return t; } catch { /* sigue */ } }
  return "";
}

/** Volumen real del micrófono (0 a 1) mientras se graba. Sin Web Audio, las ondas quedan quietas y la grabación sigue. */
export function medidorDe(stream: MediaStream): { nivel: () => number; cerrar: () => void } {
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
