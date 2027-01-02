import type { SupabaseClient } from "@supabase/supabase-js";
import { createAdminClient } from "@/lib/supabase/admin";

// A decision of the team while the publications, or who may publish, are saved in D1 (docs/infra/moderacion-en-d1.md). Only loaded with DATA_DOOR_D1=1, by the routes that moderate, which have
// already checked who it is with moderationAccess(). Three steps, and whatever stops them leaves the content hidden and the person restricted:
//  1. D1 marks it, and what is taken down stops being seen (moderation_begin).
//  2. Supabase saves the decision, with its reason and its line of history, by its number: once (moderate_content_once, with the session of whoever decides).
//  3. D1 ends it (moderation_finish). Only here is something published again.
// Doing the same again goes on with the number of the first time.

type Db = Pick<SupabaseClient, "rpc">;
export type Decision = { kind: string; id: string; action: string; reason: string; report?: string | null; days?: number; /** With `publication_state`. */ status?: string; actor?: string };
type Falla = { code?: string; message: string; hint?: string | null };
/** `status`: what the route answers, when it is not the "no" of always. */
export type Resultado = { data: unknown; error: (Falla & { status?: 409 | 503; aMedias?: boolean }) | null };
type Inicio = { base?: true; aqui: boolean; accion: string | null; estado: Record<string, unknown> | null };

const NO_SE_GUARDO = "No se guardó la decisión. Intente de nuevo.";
const A_MEDIAS = "La decisión quedó a medias. Mientras tanto, el contenido sigue oculto o la cuenta sigue restringida. Repita la misma acción para terminarla.";
const OTRA = "Hay otra decisión a medias sobre esto. Termínela primero en \"Reportes y moderación\".";
/** It looked at it and does not take it: a 4xx with its code, or a P0002 (there is no such thing), which its API answers with a 500. Without an answer, or with "try again", nobody knows. */
const seguro = (status: number, error: Falla) => !!error.code && (/^P000\d$/.test(error.code) || (status >= 400 && status < 500 && ![408, 425, 429].includes(status)));

/** `antes`: the way of always, for what D1 does not have. `db`: the session of whoever decides. */
export async function decidir(db: Db, p: Decision, antes: () => PromiseLike<{ data: unknown; error: Falla | null }>, sitio: Db = createAdminClient()): Promise<Resultado> {
  if (p.action === "warn") return antes();
  // Whole: whoever ends it later has to know what it was.
  const que = p.action === "publication_state" ? `state:${p.status}` : p.action === "restrict" ? `restrict:${p.days ?? 7}` : p.action;
  const i = await sitio.rpc("moderation_begin", { p_kind: p.kind, p_id: p.id, p_que: que, p_action_id: crypto.randomUUID() });
  if (i.error) {
    // Without 993 there is no such function: reviews are decided as always.
    if (p.kind === "review" && i.error.code === "PGRST202") return antes();
    if (i.error.message === "Another decision about this is halfway") return { data: null, error: { status: 409, aMedias: true, message: OTRA } };
    // It may have begun: the panel shows it, and doing it again goes on.
    return { data: null, error: seguro(i.status, i.error) ? i.error : { status: 503, message: NO_SE_GUARDO } };
  }
  const inicio = i.data as Inicio;
  if (inicio.base || !inicio.accion) return antes();
  // Asked again once: if only its answer was lost, the second does nothing.
  const termina = async (ok: boolean, mas: Record<string, unknown> = {}) => { const una = () => sitio.rpc("moderation_finish", { p_kind: p.kind, p_id: p.id, p_action_id: inicio.accion, p_ok: ok, ...mas }), r = await una(); return r.error ? una() : r; };
  const medias: Resultado = { data: null, error: { status: 503, aMedias: true, message: A_MEDIAS } };
  const s = await db.rpc("moderate_content_once", {
    p_action_id: inicio.accion, p_kind: p.kind, p_id: p.id, p_action: p.action, p_reason: p.reason, p_report: p.report ?? null, p_days: p.days ?? 7,
    p_state: inicio.aqui ? { ...inicio.estado, ...(p.status ? { nuevo: p.status } : {}) } : null,
  });
  if (s.error) {
    if (!seguro(s.status, s.error)) return medias;
    return (await termina(false)).error ? medias : { data: null, error: s.error };
  }
  const hecho = s.data as { auditId: string; hasta: string | null; previo: unknown };
  const fin = await termina(true, { p_hasta: hecho.hasta, p_estado: hecho.previo, p_actor: p.actor ?? null });
  return fin.error ? medias : { data: { ok: true, auditId: hecho.auditId }, error: null };
}

export type Foto = { id: string; decision: string; expected: string; reason: string | null; actor: string };
const HUELLA = async (texto: string) => {
  const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(texto))), h = Array.from(b.slice(0, 16), (x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
};

/** A photo of a review while the reviews are saved in D1: the permission of always, the decision there, and its line of history in Supabase, whose number is of that decision. Asking it again
 * writes the line that was left out. */
export async function decidirFoto(db: Db, p: Foto, antes: () => PromiseLike<{ data: unknown; error: Falla | null }>, sitio: Db = createAdminClient()): Promise<Resultado> {
  const puede = await db.rpc("admin_can_moderate");
  if (puede.error) return { data: null, error: { status: 503, message: NO_SE_GUARDO } };
  if (puede.data !== true) return { data: null, error: { code: "42501", message: "insufficient_privilege" } };
  const d = await sitio.rpc("review_photo_decide", { p_actor: p.actor, p_id: p.id, p_decision: p.decision, p_expected: p.expected, p_reason: p.reason });
  // Without 993 there is no such function: the reviews are where they always were.
  if (d.error) return d.error.code === "PGRST202" ? antes() : { data: null, error: seguro(d.status, d.error) ? d.error : { status: 503, message: NO_SE_GUARDO } };
  const hecho = d.data as { base?: true; status: string; before: string; at: string; reviewId: string; professionalId: string };
  if (hecho.base) return antes();
  const id = await HUELLA(`review-photo ${p.id} ${p.decision} ${new Date(hecho.at).toISOString()}`);
  const nota = () => db.rpc("review_photo_note", { p_action_id: id, p_review: hecho.reviewId, p_photo: p.id, p_decision: p.decision, p_before: hecho.before, p_after: hecho.status, p_reason: p.reason });
  let n = await nota();
  if (n.error) n = await nota();
  return n.error ? { data: null, error: { status: 503, aMedias: true, message: "La decisión quedó guardada sin su línea de historial. Repita la misma acción para anotarla." } } : { data: { status: hecho.status, professionalId: hecho.professionalId }, error: null };
}

export type AMedias = { kind: string; id: string; que: string; at: string };
/** What was left halfway, for the panel. */
export async function aMedias(sitio: Pick<SupabaseClient, "from"> = createAdminClient()): Promise<AMedias[]> {
  const { data, error } = await sitio.from("moderation_marks").select("kind,id,que,at").not("accion", "is", null).order("at").limit(50);
  if (error) throw new Error("moderation_marks");
  return (data ?? []) as AMedias[];
}
