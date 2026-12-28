import type { AvisoPorCorreo } from "@/lib/notifications/aviso-por-correo";
import { reglaEncendida } from "./reglas-server";

/** Another one was chosen, or the request or the job closed: whoever waited and does not use the app also hears it by e-mail (rule `closing_email`). Never throws. */
export async function correoAlCerrar(aviso: AvisoPorCorreo): Promise<void> {
  try {
    if (!aviso.destinatarios.length || !(await reglaEncendida("closing_email"))) return;
    await (await import("@/lib/notifications/aviso-por-correo")).avisarPorCorreoSinApp(aviso);
  } catch (error) { console.error("[correo-al-cerrar]", error instanceof Error ? error.message : "failed"); }
}
