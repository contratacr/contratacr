import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { anunciarCambio } from "./hilo-objeto";
import { seguirEnvio } from "./objeto";
import type { Aviso } from "./sin-leer-copia";
import type { Conversada } from "./tras-enviar";

/**
 * The only way the application saves a direct message (docs/infra/envio-una-vez.md). With the key the device gave to the send,
 * a second call gives back the message of the first one. Without a key (pages and apps from before) it sends as always.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type Attachment = { path: string; name: string; type: string; size: number; url?: string | null };
type SendError = { conservar?: true; code?: string; message?: string; hint?: string | null };
export type SentMessage = { id: string; voice_key?: string | null } & Record<string, unknown>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const sendKey = (value: unknown): string | null => (typeof value === "string" && UUID.test(value) ? value.toLowerCase() : null);

/** The database does not have the function yet: the application may be published before migration 840. */
const notThereYet = (error: SendError) => /send_direct_message_once/.test(error.message ?? "") && (error.code === "PGRST202" || error.code === "42883");
/** The database answered that it did not save it. A timeout or a cut connection says nothing: the message may be there. */
export const surelyNotSaved = (error: SendError) => /^(PGRST\d+|[0-9A-Z]{5})$/.test(error.code ?? "");
export const keyOfAnotherMessage = (error: SendError | null) => error?.hint === "send_key_reused";

type SendInput = {
  conversationId: string; senderId: string; body: string; key?: string | null;
  attachments?: Attachment[]; voice?: { key: string; durationMs: number } | null;
  /** What tells this message from another one, when it is not its text (a card). */
  content?: unknown;
  /** Only a message of a conversation that the route has just read: its object may save it first. */
  primero?: { conversacion: Conversada & { last_message_at?: string | null }; responde: string | null; req: Request; /** What told the two that their number changes (sin-leer-copia.ts): the object gives it back. */ aviso?: Aviso; /** The conversation came from D1: before it is saved without the object, Supabase says whether it may be. */ enVivo?: () => Promise<boolean> };
};
type Sent = { message: SentMessage | null; replayed: boolean; error: SendError | null; /** The other person is told from there (buzon.ts), and what it answers to is already saved. */ porObjeto?: true; /** And copied to D1 from there. */ seCopia?: true };

/** What was written before in this conversation is not in Supabase yet: this one does not go ahead of it. The person tries again. */
const ESPERAN: Sent = { message: null, replayed: false, error: { message: "earlier messages are still waiting" } };

export async function sendDirectMessage(db: Db, input: SendInput): Promise<Sent> {
  const content = input.key ? digest(input) : undefined;
  // The object of the conversation gets the same send (docs/infra/mensajes-do.md). Off, nothing; on, nobody waits for it.
  const seen = seguirEnvio(db, { ...input, pedido: content, files: input.attachments, voiceMs: input.voice?.durationMs });
  // Loaded only with its variable: several routes carry this file.
  if (process.env.MENSAJES_DO_WRITE === "1") {
    const { guardarPrimeroEnObjeto, vaciar } = await import("@/lib/direct-chat/buzon");
    const { primero: p } = input, sent = p && input.key ? await guardarPrimeroEnObjeto(db, { ...p, persona: input.senderId, llave: input.key, pedido: content!, texto: input.body, ...(input.voice ? { lleva: { voz: input.voice } } : input.attachments?.length ? { lleva: { archivos: input.attachments } } : {}) }) : await vaciar(db, input.conversationId) ? null : ESPERAN;
    if (sent) {
      // Without Supabase nobody knows yet: for the shadow it is as a cut call.
      seen?.(sent.message?.envio ? { message: null, error: {} } : sent);
      return sent;
    }
  }
  if (input.primero?.enVivo && !await input.primero.enVivo()) { const no: Sent = { message: null, replayed: false, error: { code: "42501", message: "not theirs, or not open" } }; seen?.(no); return no; }
  // And what it keeps to be read again stops being given before this is saved.
  const done = await anunciarCambio(input.conversationId);
  try {
    const sent = await save(db, input, content);
    seen?.(sent);
    return sent;
  } finally { done(); }
}

/** A retry uploads its files again: the same file has another path, so the path does not count. */
const digest = (input: SendInput) => createHash("sha256").update(JSON.stringify(input.content ?? [input.body.trim(), (input.attachments ?? []).map((f) => [f.name, f.type, f.size]), input.voice?.durationMs ?? null])).digest("hex");

async function save(db: Db, input: SendInput, content?: string): Promise<Sent> {
  const files = input.attachments ?? [], voice = input.voice ?? null;
  if (input.key) {
    const { data, error } = await db.rpc("send_direct_message_once", {
      p_conversation_id: input.conversationId, p_sender_id: input.senderId, p_send_key: input.key, p_content: content,
      p_body: input.body, p_attachment_urls: files, p_voice_key: voice?.key ?? null, p_voice_duration_ms: voice?.durationMs ?? null,
    });
    if (!error) {
      const saved = data as { replayed?: boolean; message?: SentMessage | null } | null;
      return { message: saved?.message ?? null, replayed: saved?.replayed === true, error: null };
    }
    if (!notThereYet(error)) return { message: null, replayed: false, error };
  }
  const base = { p_conversation_id: input.conversationId, p_sender_id: input.senderId, p_body: input.body };
  // The attachments always go, also empty: with three arguments the call is ambiguous between the two versions of the function.
  let { data, error } = voice
    ? await db.rpc("send_direct_voice_message_atomic", { ...base, p_voice_key: voice.key, p_voice_duration_ms: voice.durationMs })
    : await db.rpc("send_direct_message_atomic", { ...base, p_attachment_urls: files });
  if (error && !voice && !files.length && error.message?.includes("p_attachment_urls")) ({ data, error } = await db.rpc("send_direct_message_atomic", base));
  return { message: ((Array.isArray(data) ? data[0] : data) as SentMessage | null) ?? null, replayed: false, error };
}
