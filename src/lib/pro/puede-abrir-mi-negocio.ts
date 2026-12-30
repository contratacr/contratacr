import { PRO_ADMINS_ONLY, PRO_ENABLED } from "./enabled";

/**
 * Whether the menus of ContrataCR show «Mi negocio» to this account. The rule of the server (requirePro, admin-gate.ts) over what the layout
 * already read for the page: no query of its own. An administrator with its second factor always; a professional only where Pro is open to
 * everyone. It grants nothing: /dashboard/pro checks again, membership included.
 */
export function puedeAbrirMiNegocio(sesion: { isAdmin: boolean; required: boolean }, tieneFichaProfesional: boolean | null): boolean {
  if (!PRO_ENABLED || sesion.required) return false;
  return sesion.isAdmin || (!PRO_ADMINS_ONLY && tieneFichaProfesional === true);
}
