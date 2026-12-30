import type { SupabaseClient } from "@supabase/supabase-js";
import { sealedFirst } from "@/lib/contact/parts";
import { quarantinedPaths } from "@/lib/moderation/files";
import { switchesOf } from "./mirror";

// Who may read a private attachment. Asked on EVERY request of the file routes, with the same rules as the screens that
// list the messages (/api/direct-chat, /api/support, /api/admin/*). A database failure throws: never served in doubt.

export const CHAT_BUCKET = "direct-message-attachments";
export const SUPPORT_BUCKET = "support-attachments";

const ID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const PATH = new RegExp(`^(${ID})/(${ID})/([^/\\\\\\p{Cc}]{1,200})$`, "iu");
/** `<conversation or ticket>/<who uploaded it>/<name>`; null for anything else. */
export function attachmentPath(path: unknown) {
  const m = typeof path === "string" ? PATH.exec(path) : null;
  return m && m[3] !== "." && m[3] !== ".." ? { path: m[0], owner: m[1], uploader: m[2] } : null;
}

/** The site's own address of an attachment, or null when it still goes with Supabase's signed link. */
export function attachmentUrl(bucket: typeof CHAT_BUCKET | typeof SUPPORT_BUCKET, path: string, guestTicket?: string): string | null {
  if (!switchesOf({ FILES_R2_READ: process.env.FILES_R2_READ }, bucket).read || !attachmentPath(path)) return null;
  const route = guestTicket ? `/api/support/guest/${guestTicket}/archivo` : bucket === CHAT_BUCKET ? "/api/archivos/chat" : "/api/archivos/soporte";
  return `${route}?ruta=${encodeURIComponent(path)}`;
}

type Db = Pick<SupabaseClient, "from">;
const rowsOf = <T,>({ data, error }: { data: unknown; error: { message: string } | null }): T[] => {
  if (error) throw new Error("access check unavailable");
  return (data ?? []) as T[];
};
/** The team does not hold it back. */
export const archivoLibre = async (db: Db, bucket: string, path: string) => !(await quarantinedPaths(db as SupabaseClient, bucket, [path])).has(path);

/** The two people of the conversation, while they keep it; never a message deleted or hidden for this person. */
export async function mayReadChatFile(db: Db, person: string, raw: unknown): Promise<boolean> {
  const file = attachmentPath(raw);
  if (!file) return false;
  const [c] = rowsOf<{ client_id: string; professional_profile_id: string; client_deleted_at?: string | null; professional_deleted_at?: string | null }>(
    await db.from("direct_conversations").select("client_id, professional_profile_id, client_deleted_at, professional_deleted_at").eq("id", file.owner).limit(1));
  if (!c || (c.client_id !== person && c.professional_profile_id !== person)) return false;
  if (c.client_id === person ? c.client_deleted_at : c.professional_deleted_at) return false;
  const messages = rowsOf<{ deleted_at: string | null; hidden_for: string[] | null }>(
    await db.from("direct_messages").select("deleted_at, hidden_for").eq("conversation_id", file.owner).eq("sender_id", file.uploader)
      .contains("attachment_urls", JSON.stringify([{ path: file.path }])).limit(5));
  // Just uploaded and not sent yet: only whoever uploaded it.
  const visible = messages.length ? messages.some((m) => !m.deleted_at && !(m.hidden_for ?? []).includes(person)) : file.uploader === person;
  return visible && archivoLibre(db, CHAT_BUCKET, file.path);
}

export type SupportReader =
  | { person: string; support: () => Promise<boolean>; identity: () => Promise<boolean> }
  /** A case opened from the link sent by e-mail; its cookie was already checked for this ticket. */
  | { guestOf: string };

/** The person of the ticket, the support team, the identity team (documents of a verification only) or that ticket's guest. */
export async function mayReadSupportFile(db: Db, reader: SupportReader, raw: unknown): Promise<boolean> {
  const file = attachmentPath(raw);
  if (!file) return false;
  if ("guestOf" in reader && reader.guestOf.toLowerCase() !== file.owner.toLowerCase()) return false;
  const [ticket] = rowsOf<{ user_id: string | null; topic: string | null }>(await db.from("support_tickets").select("user_id, topic").eq("id", file.owner).limit(1));
  // A case that was opened while Supabase was failing waits in the encrypted base (docs/infra/soporte-primero-d1.md), which this Worker does not have. Who uploaded the
  // file is in its path, written by the route that checked whose the case is: that person sees it, and nobody else until the case arrives.
  if (!ticket) return "person" in reader && sealedFirst("support") && file.uploader === reader.person && archivoLibre(db, SUPPORT_BUCKET, file.path);
  const messages = rowsOf<{ sender_role: string }>(
    await db.from("support_ticket_messages").select("sender_role").eq("ticket_id", file.owner).contains("attachments", JSON.stringify([{ path: file.path }])).limit(5));
  const sent = messages.length > 0;
  const allowed = "guestOf" in reader ? sent
    : (ticket.user_id === reader.person && (sent || file.uploader === reader.person))
      || await reader.support()
      || (["verification_documents", "verification_appeal"].includes(ticket.topic ?? "") && messages.some((m) => m.sender_role === "user") && await reader.identity());
  return allowed && archivoLibre(db, SUPPORT_BUCKET, file.path);
}
