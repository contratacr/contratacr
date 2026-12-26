import type { SupabaseClient } from "@supabase/supabase-js";
import { avisar } from "@/lib/notifications/avisar";

/** A request that its client just closed. `revision`: when it had last changed before, so closing it again another day is told again. */
export type Cierre = { id: string; title: string; revision: string };

/** Whoever sent a proposal, or was asked directly, stops waiting. `profesionales`: their profiles. False: it could not be told. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function contarCierre(admin: SupabaseClient<any, any, any>, c: Cierre, profesionales: readonly (string | null | undefined)[], puede: () => Promise<boolean>): Promise<boolean> {
  const ids = [...new Set(profesionales.filter((x): x is string => !!x))];
  if (!ids.length) return true;
  const { data: pros, error } = await admin.from("professionals").select("profile_id").in("id", ids);
  if (error) return false;
  const filas = ((pros ?? []) as { profile_id: string | null }[]).filter((p) => p.profile_id).map((p) => ({
    llave: `solicitud:${c.id}:cerrada:${c.revision}`,
    user_id: p.profile_id!, type: "project_cancelled", title: "El cliente cerró la solicitud",
    message: `El cliente canceló la solicitud "${c.title}". Ya no está activa.`,
    data: { link: `/solicitudes/${c.id}`, project_id: c.id, project_title: c.title },
  }));
  return !filas.length || !(await puede()) || !(await avisar(admin, filas)).error;
}
