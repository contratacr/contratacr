// QUIEN PUBLICA UN EMPLEO: un profesional (job_posts.employer_id) o un cliente
// con perfil de empleador (job_posts.employer_profile_id, migración 775).
// Este archivo no importa nada para que las pruebas lo puedan transpilar solo.

/** Relación de PostgREST hacia el perfil de empleador de un cliente. */
export const EMPLEADOR_CLIENTE_EMBED = "employer_profiles!job_posts_employer_profile_id_fkey(id,profile_id,display_name,location_label)";

export const EMPLEADOR_NOMBRE_LIMITES: [number, number] = [2, 120];

type Uno<T> = T | T[] | null | undefined;
export function primero<T>(valor: Uno<T>): T | null {
  return (Array.isArray(valor) ? valor[0] : valor) ?? null;
}

export type FilaConEmpleador = {
  employer_id?: string | null;
  employer_profile_id?: string | null;
  professionals?: Uno<{ profile_id?: string | null }>;
  employer_profiles?: Uno<{ profile_id?: string | null; display_name?: string | null }>;
};

type ConAutor = { professionals?: unknown; employer_profiles?: unknown } | null | undefined;
type Cuenta = Uno<{ is_disabled?: boolean | null }>;
/**
 * Whoever published a job or a promotion has their account suspended or closed: it is not listed and its contact is not given. A closed account opens
 * again when its owner signs in, and with it everything comes back: the publication itself is not touched (docs/infra/tableros-d1.md).
 * The row brings `professionals(is_banned,profiles(is_disabled))` and, in a job, `employer_profiles(profiles(is_disabled))` (embedEmpleadorCliente with "cuenta").
 */
export function autorNoDisponible(fila: object | null | undefined): boolean {
  return !!primero((fila as ConAutor)?.professionals as Uno<{ is_banned?: boolean | null }>)?.is_banned || cuentaDelAutorCerrada(fila);
}
/** Only closed: its old link says that it is no longer available. */
export function cuentaDelAutorCerrada(fila: object | null | undefined): boolean {
  return [(fila as ConAutor)?.professionals, (fila as ConAutor)?.employer_profiles].some((autor) => !!primero(primero(autor as Uno<{ profiles?: Cuenta }>)?.profiles)?.is_disabled);
}

/** La cuenta (profiles.id) dueña del empleo, sea profesional o cliente. */
export function duenoDeEmpleo(fila: FilaConEmpleador | null | undefined): { profileId: string | null; tipo: "profesional" | "cliente" | null } {
  const pro = primero(fila?.professionals);
  if (pro?.profile_id) return { profileId: pro.profile_id, tipo: "profesional" };
  const cliente = primero(fila?.employer_profiles);
  if (cliente?.profile_id) return { profileId: cliente.profile_id, tipo: "cliente" };
  return { profileId: null, tipo: null };
}

/** With which of its two owners an account edits a job: the one that published it (a client that later became a professional has both). */
export function duenoDelFormulario<C>(job: { employer_profile_id?: string | null }, professionalId: string | null | undefined, clientEmployer: C | null | undefined): { professionalId: string | null; clientEmployer: C | null } {
  return job.employer_profile_id ? { professionalId: null, clientEmployer: clientEmployer ?? null } : { professionalId: professionalId ?? null, clientEmployer: null };
}

/** Where whoever published a job administers it: a professional in their panel, which also shows what they published before as a client; a client on their own page. */
export const rutaAdministrarEmpleo = (jobId: string, professionalId: string | null | undefined) =>
  professionalId ? `/dashboard/profesional?mode=offer&tab=jobs&job=${jobId}` : `/empleos/mis-empleos?job=${jobId}`;

export const ESTADOS_EMPLEO = ["draft", "published", "paused", "closed", "pending_review"] as const;
export type EstadoEmpleo = (typeof ESTADOS_EMPLEO)[number];

/**
 * El estado que de verdad se guarda. Un profesional guarda lo que pide. Un
 * cliente no se publica solo: lo nuevo, lo que aún no aprobó un administrador
 * y lo que sigue en revisión quedan en `pending_review`. Un empleo ya
 * aprobado puede pausarse y volver a publicarse (si cambia el texto, la base
 * lo devuelve a revisión). La base lo exige también con el disparador 775.
 */
export function estadoDeGuardado(input: { esCliente: boolean; pedido: string; anterior?: { status: string; approved_at: string | null } | null }): EstadoEmpleo {
  const pedido = (ESTADOS_EMPLEO as readonly string[]).includes(input.pedido) ? (input.pedido as EstadoEmpleo) : "closed";
  if (!input.esCliente) return pedido;
  if (pedido !== "published") return pedido;
  const previo = input.anterior;
  if (!previo || !previo.approved_at || previo.status === "pending_review") return "pending_review";
  return "published";
}

/** Un empleo de cliente nuevo sale como `draft` o `pending_review`, nada más. */
export function estadoNuevoDeCliente(pedido: string): "draft" | "pending_review" {
  return pedido === "draft" ? "draft" : "pending_review";
}

export function limpiarNombreEmpleador(valor: unknown): string | null {
  const texto = typeof valor === "string" ? valor.replace(/\s+/g, " ").trim() : "";
  return texto.length >= EMPLEADOR_NOMBRE_LIMITES[0] && texto.length <= EMPLEADOR_NOMBRE_LIMITES[1] ? texto : null;
}
export const limpiarWhatsapp = (valor: unknown) => (typeof valor === "string" ? valor.replace(/[^\d+]/gu, "").slice(0, 20) || null : null);
