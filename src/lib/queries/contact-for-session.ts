import "server-only";
import { contactEnv, professionalContact } from "@/lib/contact/door";
import { createAdminClient } from "@/lib/supabase/admin";
import { knownPerson } from "@/lib/supabase/get-user";

export type ContactRow = { contact_email?: string | null; whatsapp?: string | null; call_phone?: string | null };
/** Contact data of a profile for a signed-in viewer; null for everybody else (no read at all without a session). */
export async function contactForSession(professionalId: string): Promise<ContactRow | null> {
  try {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    // getSession skips the check for anonymous visitors; the identity is confirmed before the server reads the columns.
    const { data: session } = await supabase.auth.getSession();
    if (!session.session || !(await knownPerson(supabase))) return null;
    // From the encrypted base when it is on and has it (docs/infra/datos-de-contacto.md).
    const kept = await professionalContact(await contactEnv(), professionalId);
    if (kept) return { contact_email: kept.email, whatsapp: kept.phone, call_phone: kept.call ?? null };
    const { data } = await createAdminClient()
      .from("professionals")
      .select("contact_email, whatsapp, call_phone")
      .eq("id", professionalId)
      .maybeSingle();
    return data as ContactRow | null;
  } catch {
    /* sin sesión o sin permiso: la ficha pública ya está completa */
    return null;
  }
}
