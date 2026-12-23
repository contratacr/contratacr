import { getCloudflareContext } from "@opennextjs/cloudflare";
import { contadorEnVivo, type EnlaceEnVivo } from "./anotar";
import type { EnVivo } from "./contador";

const ESPERA_MS = 1_500;

/** Totales del contador en vivo. Sin binding (local, vista previa), con error o si tarda: `disponible: false`, nunca 0. */
export async function leerEnVivo(): Promise<EnVivo> {
  let reloj: ReturnType<typeof setTimeout> | undefined;
  try {
    const { EN_VIVO } = getCloudflareContext().env as { EN_VIVO?: EnlaceEnVivo };
    if (!EN_VIVO) return { disponible: false };
    const vencido = new Promise<EnVivo>((resolve) => { reloj = setTimeout(() => resolve({ disponible: false }), ESPERA_MS); });
    return await Promise.race([contadorEnVivo(EN_VIVO).resumen(), vencido]);
  } catch {
    return { disponible: false };
  } finally {
    clearTimeout(reloj);
  }
}
