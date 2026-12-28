/**
 * One reading at a time for the whole app. Pure state logic: the browser pieces come in from leer-en-voz-alta.ts.
 *
 * iPhone: sound may only start inside the tap, and the answer from the server arrives after it. So the tap itself plays a
 * silent clip on the one shared audio element and an empty phrase on the phone's voice; both stay allowed from then on.
 */
export type EstadoDeLectura = { id: string | null; fase: "quieto" | "esperando" | "leyendo" };
export type Respuesta = Blob | "rechazado" | null;
export type Piezas = {
  /** Inside the tap: leaves the audio element and the phone's voice allowed to sound later. */
  preparar(): void;
  /** Without it every answer is read with the phone's own voice, at once and inside the tap. */
  pedir?(texto: string, lang: "es" | "en"): Promise<Respuesta>;
  /** Plays the clip and returns how to stop it. `onFalla` only if it never started to sound. */
  sonar(audio: Blob, onFin: () => void, onFalla: () => void): () => void;
  /** Reads with the phone's own voice and returns how to stop it. */
  hablar(texto: string, lang: "es" | "en", onFin: () => void): () => void;
  ahora(): number;
  esperar(ms: number): Promise<void>;
};
export const ESPERA_SERVIDOR_MS = 4000;
/** After a refusal (daily total or limits) the phone's voice answers at once for a while, inside the tap. */
export const PAUSA_TRAS_RECHAZO_MS = 5 * 60_000;
const GUARDADOS = 12;
const QUIETO: EstadoDeLectura = { id: null, fase: "quieto" };

export function crearLector(p: Piezas) {
  let estado = QUIETO;
  let parar: (() => void) | null = null;
  let turno = 0;
  let sinServidorHasta = 0;
  // Also holds the request under way: tapping again joins it instead of paying for a second one.
  const audios = new Map<string, Blob | Promise<Respuesta>>();
  const oyentes = new Set<() => void>();
  const poner = (nuevo: EstadoDeLectura) => { estado = nuevo; oyentes.forEach((f) => f()); };

  function detener() {
    turno++;
    const alto = parar;
    parar = null;
    alto?.();
    if (estado !== QUIETO) poner(QUIETO);
  }

  function conseguir(clave: string, texto: string, lang: "es" | "en"): Promise<Respuesta> {
    const enCamino = audios.get(clave);
    if (enCamino) return Promise.resolve(enCamino);
    const pedido = p.pedir!(texto, lang).catch(() => null).then((r) => {
      audios.delete(clave);
      if (r === "rechazado") sinServidorHasta = p.ahora() + PAUSA_TRAS_RECHAZO_MS;
      else if (r) {
        audios.set(clave, r);
        for (const [vieja, valor] of audios) { if (audios.size <= GUARDADOS) break; if (!(valor instanceof Promise)) audios.delete(vieja); }
      }
      return r;
    });
    audios.set(clave, pedido);
    return pedido;
  }

  function tocar(id: string, texto: string, lang: "es" | "en") {
    const seguia = estado.id === id;
    detener();
    if (seguia || !texto) return;
    const mio = turno;
    const fin = () => { if (turno === mio) detener(); };
    const conTelefono = () => { if (turno !== mio) return; parar?.(); parar = null; poner({ id, fase: "leyendo" }); parar = p.hablar(texto, lang, fin); };
    const conAudio = (audio: Blob) => { poner({ id, fase: "leyendo" }); parar = p.sonar(audio, fin, conTelefono); };
    if (!p.pedir) return conTelefono();
    const clave = lang + ":" + texto;
    const listo = audios.get(clave);
    p.preparar();
    if (listo && !(listo instanceof Promise)) return conAudio(listo);
    if (!listo && p.ahora() < sinServidorHasta) return conTelefono();
    poner({ id, fase: "esperando" });
    // A clip that arrives late is kept for the next tap; this one already went on with the phone's voice.
    void Promise.race([conseguir(clave, texto, lang), p.esperar(ESPERA_SERVIDOR_MS).then(() => null)]).then((r) => {
      if (turno !== mio) return;
      if (r && r !== "rechazado") conAudio(r); else conTelefono();
    });
  }

  return {
    tocar, detener,
    estado: () => estado,
    suscribir: (f: () => void) => { oyentes.add(f); return () => { oyentes.delete(f); }; },
  };
}
