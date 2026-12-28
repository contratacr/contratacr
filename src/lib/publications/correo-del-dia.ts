import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { conCorreoHoy, tomar, type Db } from "./registro";
import type { Regla } from "./reglas";
import { reglasEncendidas } from "./reglas-server";
import { diaCR } from "./ronda-reglas";

/** The rules of the round that write to somebody. */
const CON_CORREO: ReadonlySet<Regla> = new Set<Regla>(["proposals", "jobs", "expired", "messages", "whatsapp_backup"]);

/** The reminders that already existed (faltaron.ts, recordar-postulaciones.ts) count as the e-mail of the day, only while some rule of the round is on. Null: they go as always. */
export async function correoDelDia(ahora = Date.now()): Promise<{ yaHoy: ReadonlySet<string>; anotar: (persona: string, ref: string, que: "postulaciones" | "cotizacion") => Promise<void> } | null> {
  try {
    if (![...(await reglasEncendidas(true)).keys()].some((r) => CON_CORREO.has(r))) return null;
    const db = createAdminClient() as unknown as Db;
    return {
      yaHoy: await conCorreoHoy(db, ahora),
      anotar: async (persona, ref, que) => { await tomar(db, [{ rule: que === "postulaciones" ? "jobs" : "proposals", action: `recordatorio_${que}`, ref, episodio: diaCR(ahora), persona }], ahora, "correo").catch(() => {}); },
    };
  } catch { return null; }
}
