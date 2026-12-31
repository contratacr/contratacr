// Contacts to professionals as the server writes them when it opens WhatsApp or shows the telephone
// (whatsapp_contact_followups). Unlike interaction_events they do not depend on the cookie choice (owner 2026-12-31).
// One row per person, professional and way of contact while its question is open. Nothing new is recorded.
import type { ContactEvent } from "@/lib/analytics/contact-segments";

export const SERVER_CONTACT_COLUMNS = "id, professional_id, client_id, anonymous_token_hash, contact_method, status, created_at";
export type ServerContactRow = { id: string; professional_id: string | null; client_id: string | null; anonymous_token_hash: string | null; contact_method: string | null; status: string | null; created_at: string };

export function serverContact(row: ServerContactRow): ContactEvent & { professional_id: string | null; visitor_hash: string | null; category_id: null } {
  const event_type = row.contact_method === "phone" ? "phone_click" : row.contact_method === "email" ? "email_click" : "whatsapp_click";
  return { event_type, source: "profile", professional_id: row.professional_id, viewer_user_id: row.client_id, visitor_hash: row.anonymous_token_hash, created_at: row.created_at, category_id: null, metadata: null };
}
