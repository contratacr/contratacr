import { getProfessionalDisplayName } from "@/lib/display-name";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

type Uno<T> = T | T[] | null | undefined;
const primero = <T,>(v: Uno<T>): T | null => (Array.isArray(v) ? v[0] : v) ?? null;

/** El nombre de quien publica un empleo o una promoción, el mismo que ya se ve en su tablero. Sin nombre, nada. */
export function quienPublica(fila: Record<string, unknown> | null): string | null {
  const pro = primero(fila?.professionals as Uno<{ business_name?: string | null; profiles?: Uno<{ full_name?: string | null }> }>);
  const cliente = primero(fila?.employer_profiles as Uno<{ display_name?: string | null }>);
  const nombre = pro ? getProfessionalDisplayName(primero(pro.profiles)?.full_name ?? "", pro.business_name).primaryDesktop : cliente?.display_name;
  return repairVisibleText(nombre ?? "").trim() || null;
}
