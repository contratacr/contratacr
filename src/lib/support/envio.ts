import "server-only";
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { surelyNotSaved } from "@/lib/direct-chat/envio";
import type { AdjuntoDeSoporte } from "@/lib/support/adjuntos";

/**
 * A support case opened or answered with the key the device gave to the send: a second call gives back what the first one saved
 * (docs/infra/envio-una-vez.md, section 7). `null`: the database does not have the functions yet, and the route writes as always.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;
type SendError = { code?: string; message?: string; hint?: string };
type Answer<T> = { data: T | null; error: SendError | null };

const digest = (value: unknown) => createHash("sha256").update(JSON.stringify(value)).digest("hex");

async function once<T>(db: Db, name: string, args: Record<string, unknown>): Promise<Answer<T> | null> {
  const call = async (): Promise<Answer<T>> => {
    try { return (await db.rpc(name, args)) as Answer<T>; } catch (e) { return { data: null, error: { message: e instanceof Error ? e.message : "" } }; }
  };
  let r = await call();
  // Without an answer it may be saved: with the same key, asking again only says so.
  if (r.error && !surelyNotSaved(r.error)) r = await call();
  // Before migration 844.
  if (r.error && r.error.message?.includes(name) && (r.error.code === "PGRST202" || r.error.code === "42883")) return null;
  return r;
}

export type OpenedCase = { id: string; created_at?: string | null; case_number?: number | string | null };

/** What tells one case from another. The files count by what they hold: their name alone would mix two photos. */
export const caseDigest = (input: { subject: string; message: string; topic: string; files: { filename: string; content: Uint8Array }[] }) =>
  digest([input.subject, input.message, input.topic, input.files.map((f) => [f.filename, createHash("sha256").update(f.content).digest("hex")])]);

/** Without an account the key only counts together with the address and all that was written. */
export const guestOf = (input: { content: string; case: Record<string, unknown> & { email: string } }) => digest([input.case.email.toLowerCase(), input.case.name ?? null, input.content]);

export const openCaseOnce = (db: Db, input: { key: string; content: string; userId: string | null; reply: string; case: Record<string, unknown> & { email: string } }) =>
  once<{ replayed: boolean; case: OpenedCase }>(db, "support_open_once", {
    p_user: input.userId, p_guest: input.userId ? null : guestOf(input),
    p_send_key: input.key, p_content: input.content, p_case: input.case, p_reply: input.reply,
  });

export const openProCaseOnce = (db: Db, input: { key: string; actor: string; case: { subject: string; message: string; priority: string } }) =>
  once<Record<string, unknown>>(db, "support_open_pro_once", {
    p_actor: input.actor, p_send_key: input.key, p_content: digest([input.case.subject, input.case.message, input.case.priority]), p_input: input.case,
  });

/** For a text that no database can keep. */
export const INVALID_TEXT_MESSAGE = { es: "El texto tiene caracteres que no se pueden guardar. Escríbalo de nuevo e inténtelo otra vez.", en: "The text has characters that cannot be saved. Write it again and try once more." };

/** What is left written when a case is opened again without saying why. The same as in apply_case_states (925). */
export const REOPEN_TEXT = "El usuario solicitó reabrir el ticket: el problema continúa.";
/** What tells one answer from another. A retry uploads its files again: the same file has another path, so the path does not count. */
export const replyDigest = (body: string, files: AdjuntoDeSoporte[], reopen: boolean) => digest([body, files.map((f) => [f.name, f.type, f.size]), reopen]);

export type SavedReply = { replayed: boolean; message: { id: string; attachments?: AdjuntoDeSoporte[] | null } & Record<string, unknown>; status: string };

export const replyOnce = (db: Db, input: {
  key: string; ticketId: string; name: string | null; body: string; attachments?: AdjuntoDeSoporte[]; reopen?: boolean;
} & ({ side: "account"; sender: string } | { side: "guest"; email: string } | { side: "team"; sender: string; notice: { title: string; message: string; data: unknown } })) => {
  const files = input.attachments ?? [];
  return once<SavedReply>(db, "support_reply_once", {
    p_side: input.side, p_sender: input.side === "guest" ? null : input.sender, p_email: input.side === "guest" ? input.email : null,
    p_ticket: input.ticketId, p_send_key: input.key,
    p_content: replyDigest(input.body, files, input.reopen === true),
    p_name: input.name, p_body: input.body, p_attachments: files, p_reopen: input.reopen === true, p_notice: input.side === "team" ? input.notice : null,
  });
};
