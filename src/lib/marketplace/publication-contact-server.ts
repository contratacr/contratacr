import "server-only";
import { contactEnv, publicationNumbers } from "@/lib/contact/door";
import { createAdminClient } from "@/lib/supabase/admin";

type Table = "professional_offers" | "job_posts";

/**
 * The WhatsApp number of each publication (migration 209), by id. Read with the service key because the browser roles
 * cannot select that column. The caller decides who receives it: the number itself only goes to the owner of the
 * publication; everybody else gets a flag ("has a number") or the link of /api/contact/whatsapp-link.
 * A failed read answers with no numbers: the owner's form then starts from the number of the account, as a new one does.
 * `owner`: the account in session, when all of them are its own. Then the encrypted base answers for those it has, when it is on (docs/infra/datos-de-contacto.md).
 */
export async function publicationContacts(table: Table, ids: readonly string[], owner?: string): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  let wanted = [...new Set(ids.filter(Boolean))];
  if (owner && wanted.length) {
    for (const [id, { phone }] of await publicationNumbers(await contactEnv(), table === "job_posts" ? "job" : "offer", owner, wanted)) if (phone?.trim()) found.set(id, phone.trim());
    wanted = wanted.filter((id) => !found.has(id));
  }
  for (let from = 0; from < wanted.length; from += 100) {
    const { data, error } = await createAdminClient().from(table).select("id, contact_whatsapp").in("id", wanted.slice(from, from + 100));
    if (error) { console.error("[publication-contact] read failed", table, error.code); continue; }
    for (const row of (data ?? []) as Array<{ id: string; contact_whatsapp?: string | null }>) {
      const number = String(row.contact_whatsapp ?? "").trim();
      if (number) found.set(row.id, number);
    }
  }
  return found;
}

/** Rows that `owner`, the account in session, is about to see or edit, each with its own number (null = the number of the account). */
export async function withOwnContact<T extends { id: string }>(table: Table, rows: T[], owner: string): Promise<Array<T & { contact_whatsapp: string | null }>> {
  if (!rows.length) return [];
  const numbers = await publicationContacts(table, rows.map((row) => row.id), owner);
  return rows.map((row) => ({ ...row, contact_whatsapp: numbers.get(row.id) ?? null }));
}
