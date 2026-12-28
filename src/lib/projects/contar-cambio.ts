import type { SupabaseClient } from "@supabase/supabase-js";
import { avisar } from "@/lib/notifications/avisar";

/** What the client did with a request that already had proposals. `cuando`: the moment it was saved, so another change is told again. */
export type CambioDeSolicitud = { id: string; title: string; que: "editada" | "reabierta"; cuando: string };

const DICE = {
  editada: { title: "El cliente cambió la solicitud", message: (t: string) => `El cliente cambió los datos de "${t}". Revise si su propuesta sigue igual.` },
  reabierta: { title: "La solicitud está abierta otra vez", message: (t: string) => `El cliente volvió a publicar "${t}". Su propuesta sigue esperando respuesta.` },
} as const;

/** Whoever has a proposal waiting for an answer hears it. `puede`: the daily limit, asked only when there is somebody to tell. False: it could not be told. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function contarCambio(admin: SupabaseClient<any, any, any>, c: CambioDeSolicitud, puede: () => Promise<boolean>): Promise<boolean> {
  try {
    const { data: propuestas, error } = await admin.from("proposals").select("professional_id").eq("project_id", c.id).eq("status", "pending").is("withdrawn_at", null);
    if (error) return false;
    const ids = [...new Set(((propuestas ?? []) as { professional_id: string }[]).map((p) => p.professional_id))];
    if (!ids.length) return true;
    const { data: pros, error: sinLeer } = await admin.from("professionals").select("profile_id").in("id", ids);
    if (sinLeer) return false;
    const filas = ((pros ?? []) as { profile_id: string | null }[]).filter((p) => p.profile_id).map((p) => ({
      llave: `solicitud:${c.id}:${c.que}:${c.cuando}`,
      user_id: p.profile_id!, type: "new_project", title: DICE[c.que].title, message: DICE[c.que].message(c.title),
      data: { link: `/solicitudes/${c.id}`, project_id: c.id, project_title: c.title, project_action: c.que },
    }));
    return !filas.length || !(await puede()) || !(await avisar(admin, filas)).error;
  } catch (e) {
    console.error("[projects] change not told", e instanceof Error ? e.message.slice(0, 160) : "failed");
    return false;
  }
}
