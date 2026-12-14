// A ContrataCR quote sent to someone who is not a saved Pro client (only name / phone / e-mail on the quote) had no
// client, so it could never be linked to an appointment (the agenda picks quotes by client). When the professional
// schedules it, the quote's contact becomes a client: an existing active client with the same e-mail or phone is
// reused, otherwise one is created with a stable id (the platform user's reservation id, or quote-<id>), so a retry
// or a second click never duplicates it. Pure: the route reads and writes.
export type QuoteContact = { id: string; client_id?: string | null; client_name?: string | null; client_phone?: string | null; client_email?: string | null };
export type ClientLite = { id: string; email: string; phone: string; archived: boolean };
export type NewClientRow = { id: string; name: string; email: string; phone: string; notes: string; archived: false };
export type QuoteClientPlan = { clientId: string; create: NewClientRow | null } | { error: "archived" };

const EMAIL = /^[^\s@]{1,64}@[^\s@]+\.[^\s@]{2,}$/;
export const quoteEmail = (value?: string | null) => { const v = (value ?? "").trim().toLowerCase(); return v.length <= 254 && EMAIL.test(v) ? v : ""; };
/** Last 8 digits (Costa Rica numbers with or without +506), or "" when there are fewer than 8. */
export const quotePhoneKey = (value?: string | null) => { const d = (value ?? "").replace(/\D/g, ""); return d.length >= 8 ? d.slice(-8) : ""; };
export const quoteClientId = (quote: QuoteContact) => (quote.client_id ? `reservation-${quote.client_id}` : `quote-${quote.id}`);

export function quoteClientPlan(quote: QuoteContact, clients: ClientLite[]): QuoteClientPlan {
  const id = quoteClientId(quote), email = quoteEmail(quote.client_email), phone = quotePhoneKey(quote.client_phone);
  const own = clients.find((c) => c.id === id);
  if (own) return own.archived ? { error: "archived" } : { clientId: own.id, create: null };
  const same = clients.find((c) => !c.archived && ((email && quoteEmail(c.email) === email) || (phone && quotePhoneKey(c.phone) === phone)));
  if (same) return { clientId: same.id, create: null };
  const name = (quote.client_name ?? "").trim().replace(/\s+/g, " ").slice(0, 160) || "Cliente";
  return { clientId: id, create: { id, name, email, phone: (quote.client_phone ?? "").trim().slice(0, 30), notes: "", archived: false } };
}
