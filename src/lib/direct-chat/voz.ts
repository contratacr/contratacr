/**
 * Notas de voz del chat directo (migración 776). Reglas puras, sin imports, para que las pruebas de
 * tests/direct-chat/voz.test.mjs las carguen tal cual:
 *  - Solo audio de MediaRecorder: webm/ogg (opus) y mp4/aac (Safari en iOS). Se mira el tipo declarado Y los bytes.
 *  - 5 MB y 2 minutos como máximo.
 *  - Llave privada en R2: `<host de Supabase>/mensajes-voz/<conversación>/<uuid>.<ext>` (mismo bucket PLACE_PHOTOS, que no
 *    tiene URL pública; /api/fotos-lugar rechaza ese prefijo). Solo se sirve por /api/direct-chat/voz/<mensaje>.
 */
export const VOZ_MAX_BYTES = 5 * 1024 * 1024;
export const VOZ_MAX_MS = 120_000;
export const VOZ_PREFIJO = "mensajes-voz";

export type VozExt = "webm" | "ogg" | "m4a";
export type VozTipo = "audio/webm" | "audio/ogg" | "audio/mp4";
const TIPO_POR_EXT: Record<VozExt, VozTipo> = { webm: "audio/webm", ogg: "audio/ogg", m4a: "audio/mp4" };

/** Tipo declarado (con o sin `;codecs=`) → extensión permitida, o null. */
export function extDeTipo(mime: string): VozExt | null {
  const base = String(mime || "").split(";")[0].trim().toLowerCase();
  if (base === "audio/webm" || base === "video/webm") return "webm";
  if (base === "audio/ogg") return "ogg";
  if (base === "audio/mp4" || base === "audio/aac" || base === "audio/x-m4a" || base === "video/mp4") return "m4a";
  return null;
}
export const tipoDeExt = (ext: VozExt): VozTipo => TIPO_POR_EXT[ext];

/** Qué contenedor dicen los primeros bytes. */
export function extDeBytes(b: Uint8Array): VozExt | null {
  if (b.length >= 4 && b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return "webm";
  if (b.length >= 4 && b[0] === 0x4f && b[1] === 0x67 && b[2] === 0x67 && b[3] === 0x53) return "ogg";
  if (b.length >= 8 && b[4] === 0x66 && b[5] === 0x74 && b[6] === 0x79 && b[7] === 0x70) return "m4a";
  return null;
}

export type VozValidacion = { ok: true; ext: VozExt; tipo: VozTipo; durationMs: number } | { ok: false; error: string };

export function validarNotaDeVoz(input: { mime: string; size: number; bytes: Uint8Array; durationMs: unknown }): VozValidacion {
  if (!(input.size > 0)) return { ok: false, error: "La nota de voz está vacía." };
  if (input.size > VOZ_MAX_BYTES) return { ok: false, error: "La nota de voz debe pesar 5 MB o menos." };
  const declarada = extDeTipo(input.mime);
  if (!declarada) return { ok: false, error: "Formato de audio no permitido." };
  const real = extDeBytes(input.bytes);
  // webm y ogg comparten codec (opus) pero no contenedor: los bytes mandan sobre la etiqueta.
  if (!real || (declarada === "m4a") !== (real === "m4a")) return { ok: false, error: "El archivo no es una nota de voz válida." };
  const durationMs = duracionValida(input.durationMs);
  if (durationMs === null) return { ok: false, error: "La nota de voz debe durar entre 1 segundo y 2 minutos." };
  return { ok: true, ext: real, tipo: tipoDeExt(real), durationMs };
}

/** 1 s a 2 min (con 1,5 s de holgura por el corte automático), en ms enteros; null si no sirve. */
export function duracionValida(value: unknown): number | null {
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || n < 500 || n > VOZ_MAX_MS + 1500) return null;
  return Math.min(VOZ_MAX_MS, Math.max(1000, Math.round(n)));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HOST = /^[a-z0-9.-]+(?::\d+)?$/i;

export function llaveDeVoz(host: string, conversationId: string, id: string, ext: VozExt): string {
  if (!HOST.test(host) || !UUID.test(conversationId) || !UUID.test(id)) throw Error("llave de voz inválida");
  return `${host}/${VOZ_PREFIJO}/${conversationId}/${id}.${ext}`;
}

/** ¿La llave es una nota de voz de ESTA conversación (y de este proyecto)? Evita citar audios de otros chats. */
export function llaveEsDeLaConversacion(key: unknown, host: string, conversationId: string): key is string {
  if (typeof key !== "string" || !UUID.test(conversationId)) return false;
  const m = /^([^/]+)\/mensajes-voz\/([0-9a-f-]{36})\/([0-9a-f-]{36})\.(webm|ogg|m4a)$/i.exec(key);
  return !!m && m[1] === host && m[2].toLowerCase() === conversationId.toLowerCase() && UUID.test(m[3]);
}

export const extDeLlave = (key: string): VozExt => (key.endsWith(".ogg") ? "ogg" : key.endsWith(".m4a") ? "m4a" : "webm");

type Conversacion = { client_id: string; professional_profile_id: string; status?: string | null };
export const esParticipante = (c: Conversacion | null | undefined, userId: string | null | undefined) =>
  !!c && !!userId && (c.client_id === userId || c.professional_profile_id === userId);

/** Puede subir: participante y conversación no bloqueada. */
export const puedeSubirVoz = (c: Conversacion | null | undefined, userId: string | null | undefined) =>
  esParticipante(c, userId) && c!.status !== "blocked";

/** Puede escuchar: participante, nota no eliminada y no escondida «para mí». */
export function puedeEscucharVoz(
  c: Conversacion | null | undefined,
  m: { message_type?: string | null; voice_key?: string | null; deleted_at?: string | null; hidden_for?: string[] | null } | null | undefined,
  userId: string | null | undefined,
) {
  return esParticipante(c, userId) && !!m && m.message_type === "voz" && !!m.voice_key && !m.deleted_at && !(m.hidden_for ?? []).includes(userId!);
}

export function formatoDuracion(ms: number) {
  const s = Math.max(0, Math.round((Number(ms) || 0) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
export const vistaPreviaVoz = (ms: number, en = false) => `${en ? "Voice note" : "Nota de voz"} (${formatoDuracion(ms)})`;

/** Encabezado Range de UN tramo → {offset, length} dentro de `size`; null = sin Range; "invalido" = 416. */
export function leerRango(header: string | null | undefined, size: number): { offset: number; length: number } | null | "invalido" {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  if (!m || (m[1] === "" && m[2] === "") || size <= 0) return "invalido";
  let start: number, end: number;
  if (m[1] === "") { const sufijo = Number(m[2]); if (sufijo <= 0) return "invalido"; start = Math.max(0, size - sufijo); end = size - 1; }
  else { start = Number(m[1]); end = m[2] === "" ? size - 1 : Math.min(Number(m[2]), size - 1); }
  if (start >= size || end < start) return "invalido";
  return { offset: start, length: end - start + 1 };
}
