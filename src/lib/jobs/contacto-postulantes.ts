import "server-only";
import { contactEnv, readAccounts } from "@/lib/contact/door";
import { createAdminClient } from "@/lib/supabase/admin";

export type ContactoPostulante = { correo?: string; whatsapp?: string };

/**
 * The e-mail and phone of who applied to the jobs of a client, by application: a client employer has no Mensajes with them, and the form says that they are shared.
 * `employerId`: the account in session; `jobIds`: its own jobs, as the caller has just read them. Who withdrew is not in it.
 */
export async function contactosDePostulantes(employerId: string, jobIds: string[]): Promise<Map<string, ContactoPostulante>> {
  const contactos = new Map<string, ContactoPostulante>(), db = createAdminClient();
  const { data } = await db.from("job_applications").select("id, applicant_id, status").in("job_id", jobIds).neq("status", "withdrawn");
  const envios = (data ?? []) as Array<{ id: string; applicant_id: string | null; status: string | null }>;
  const personas = [...new Set(envios.map((e) => e.applicant_id).filter((x): x is string => !!x))];
  if (!personas.length) return contactos;
  // The encrypted base first, when it is on (docs/infra/datos-de-contacto.md): it notes who receives each one. Whoever is not there, from Supabase.
  const kept = await readAccounts(await contactEnv(), { user: { id: employerId }, disabled: false, missing: false, enrolled: false, level: "aal1" },
    envios.map((e) => ({ by: "application" as const, owner: e.applicant_id ?? "", reader: employerId, state: e.status })));
  const porPersona = new Map<string, { email: string | null; phone: string | null }>(kept), faltan = personas.filter((id) => !kept.has(id));
  if (faltan.length) for (const p of (await db.from("profiles").select("id, email, phone").in("id", faltan)).data ?? []) porPersona.set(p.id as string, p as { email: string | null; phone: string | null });
  for (const envio of envios) {
    const p = porPersona.get(String(envio.applicant_id));
    if (!p) continue;
    const digitos = String(p.phone ?? "").replace(/\D/gu, "");
    contactos.set(envio.id, { correo: p.email || undefined, whatsapp: digitos.length === 8 ? `506${digitos}` : digitos.length > 8 ? digitos : undefined });
  }
  return contactos;
}
