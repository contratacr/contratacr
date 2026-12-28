import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { encendidas, NINGUNA, type Encendidas, type Regla } from "./reglas";

// A page asks once a minute in each isolate, not once per visit. Whatever sends something or gives a number asks live (`enVivo`).
const MINUTO = 60_000;
let guardadas: { hasta: number; valor: Encendidas } | null = null;

/** Which rules are on. A failure, or a database without migration 936, is every rule off. */
export async function reglasEncendidas(enVivo = false): Promise<Encendidas> {
  if (!enVivo && guardadas && guardadas.hasta > Date.now()) return guardadas.valor;
  let valor = NINGUNA;
  try {
    const { data, error } = await createAdminClient({ timeoutMs: 1_500 }).from("publication_rules").select("rule, state, since");
    if (!error) valor = encendidas((data ?? []) as { rule: string; state: string; since: string | null }[]);
    else if (error.code !== "PGRST205" && error.code !== "42P01") console.warn("[reglas] not read:", error.code ?? error.message);
  } catch (error) { console.warn("[reglas] not read:", error instanceof Error ? error.message : "failed"); }
  guardadas = { hasta: Date.now() + MINUTO, valor };
  return valor;
}
export const reglaEncendida = async (regla: Regla, enVivo = false): Promise<boolean> => (await reglasEncendidas(enVivo)).has(regla);
