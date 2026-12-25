import type { SupabaseClient } from "@supabase/supabase-js";
import { writeArea } from "@/lib/data-d1";

/**
 * Attach the GUEST tickets (no owner) written from this exact email to the account.
 *
 * The comparison is exact on purpose. `ilike` alone reads «_», «%» and «*» as wildcards, so juan_perez@… also received the
 * tickets of juan.perez@…. The pattern goes escaped and, before writing, each row is compared again here.
 */
export async function claimGuestTicketsByEmail(db: SupabaseClient, userId: string, email: string | null | undefined): Promise<void> {
  const correo = (email ?? "").trim();
  if (!correo) return;
  const { data } = await db.from("support_tickets").select("id, email").is("user_id", null).ilike("email", patronDeCorreoExacto(correo));
  const ids = ((data ?? []) as { id: string; email: string | null }[]).filter((fila) => mismoCorreo(fila.email, correo)).map((fila) => fila.id);
  if (!ids.length) return;
  await writeArea("soporte", () => db.from("support_tickets").update({ user_id: userId }).is("user_id", null).in("id", ids));
}

/** ILIKE pattern where the wildcards that can be part of an address stay literal. */
export function patronDeCorreoExacto(correo: string): string {
  return correo.replace(/[\\%_]/g, "\\$&");
}

export function mismoCorreo(a: string | null | undefined, b: string | null | undefined): boolean {
  return !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
}
