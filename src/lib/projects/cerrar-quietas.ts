import "server-only";
import { settleArea, writeArea } from "@/lib/data-d1";
import { avisar } from "@/lib/notifications/avisar";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";
import { reglaEncendida } from "@/lib/publications/reglas-server";
import { contarCierre } from "./contar-cierre";

export const AUTO_CLOSE_DAYS = 30;
type Fila = { id: string; client_id: string; title: string; status: string; created_at: string; updated_at: string | null };

export const sinMovimiento = (r: { status?: string; updated_at?: string | null; created_at?: string }, ahora = Date.now()) => r.status === "open" && new Date(r.updated_at ?? r.created_at ?? "").getTime() < ahora - AUTO_CLOSE_DAYS * 86_400_000;

/**
 * Open requests without activity for AUTO_CLOSE_DAYS are cancelled; the client can publish them again. Called by the round (rule `stale`) and, for what it
 * does not take, by the list of the client, as always. The key of the notice carries its last movement: two readings at once tell once, and if it is published
 * and closes again, they are told again. With the rule on, whoever sent a proposal stops waiting too. Gives the ones it closed.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function cerrarQuietas(admin: any, rows: Fila[], ahora = Date.now()): Promise<Fila[]> {
  const quietas = rows.filter((r) => sinMovimiento(r, ahora));
  if (quietas.length === 0 || !(await settleArea("solicitudes", quietas.map((r) => String(r.id))))) return [];
  // A proposal that arrived in that time is activity too. If it cannot be read, nothing is closed.
  const { data: recientes, error: errorRecientes } = await admin.from("proposals").select("project_id")
    .in("project_id", quietas.map((s) => s.id)).gte("created_at", new Date(ahora - AUTO_CLOSE_DAYS * 86_400_000).toISOString());
  if (errorRecientes) return [];
  const conPropuesta = new Set(((recientes ?? []) as { project_id: string }[]).map((p) => p.project_id));
  const stale = quietas.filter((r) => !conPropuesta.has(r.id));
  if (stale.length === 0) return [];
  const now = new Date(ahora).toISOString();
  // Only what is still open: chosen or closed meanwhile, it stays as the client left it.
  const { data: cambiadas, error } = await writeArea(["tableros", "solicitudes"], () => admin.from("projects").update({ status: "cancelled", updated_at: now }).in("id", stale.map((s) => s.id)).eq("status", "open").select("id")) as { data: { id: string }[] | null; error: { message: string } | null };
  if (error) { console.error("[cerrarQuietas]", error.message); return []; }
  const cerradas = stale.filter((r) => cambiadas?.some((c) => c.id === r.id)), avisaATodos = await reglaEncendida("stale");
  try {
    await avisar(admin, cerradas.map((r) => ({
      llave: `solicitud:${r.id}:sin-movimiento:${r.updated_at ?? r.created_at}`,
      user_id: r.client_id,
      type: "project_cancelled",
      title: "Cerramos su solicitud por inactividad",
      message: `"${r.title}" llevaba ${AUTO_CLOSE_DAYS} días sin movimiento. Si todavía la necesita, puede volver a publicarla con un toque.`,
      data: { link: "/dashboard/profesional?tab=sent_projects", project_id: r.id, project_title: r.title, project_action: "auto_closed" },
    })));
    if (avisaATodos) for (const r of cerradas) {
      const [{ data: propuestas }, { data: solicitud }] = await Promise.all([
        admin.from("proposals").select("professional_id").eq("project_id", r.id).in("status", ["pending", "accepted"]).is("withdrawn_at", null),
        admin.from("projects").select("target_professional_id").eq("id", r.id).maybeSingle(),
      ]);
      await contarCierre(admin, { id: r.id, title: r.title, revision: String(r.updated_at ?? r.created_at), porInactividad: true }, [...(propuestas ?? []).map((p: { professional_id: string }) => p.professional_id), solicitud?.target_professional_id], () => puedeVolverAAvisar(r.client_id, `solicitud-cerrada:${r.id}`));
    }
  } catch (e) {
    console.error("[cerrarQuietas] notify failed:", e);
  }
  return cerradas.map((r) => Object.assign(r, { status: "cancelled", updated_at: now }));
}
