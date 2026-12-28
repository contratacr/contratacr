import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { EMPLEADOR_CLIENTE_EMBED } from "@/lib/jobs/empleador";

// La migración 775 (empleos de clientes) se despacha a mano en cada ambiente,
// y el código puede publicarse antes. Mientras la columna no exista, las
// lecturas no piden la relación nueva: el tablero, las fichas y los paneles de
// los profesionales siguen funcionando igual que antes.
let ultima: { listo: boolean; en: number } | null = null;
const REINTENTO_MS = 30_000;

export async function empleosDeClientesDisponibles(): Promise<boolean> {
  if (ultima && (ultima.listo || Date.now() - ultima.en < REINTENTO_MS)) return ultima.listo;
  const { error } = await createAdminClient().from("job_posts").select("employer_profile_id").limit(0);
  ultima = { listo: !error, en: Date.now() };
  return ultima.listo;
}

/** «,employer_profiles!…(…)» para añadir a un select de job_posts, o vacío si la migración aún no está. */
export async function embedEmpleadorCliente(con?: /** Also whether their account is still open (autorNoDisponible). */ "cuenta"): Promise<string> {
  if (!(await empleosDeClientesDisponibles())) return "";
  return `,${con ? EMPLEADOR_CLIENTE_EMBED.replace(/\)$/, ",profiles(is_disabled))") : EMPLEADOR_CLIENTE_EMBED}`;
}
