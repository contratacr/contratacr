import type { SupabaseClient } from "@supabase/supabase-js";
import { asentarPostulacionesDe } from "@/lib/jobs/asentar";
import { isObject, isUuid, ownDbFail, ownFail, ownJson, ownReader, ownWriter } from "@/lib/session/own-rows";

export const dynamic = "force-dynamic";

/**
 * MIS CURRÍCULUMS Y CARTAS (`cv_documents`), solo del dueño.
 *
 * GET: todos. PUT {documentos:[{id,tipo,titulo,datos}]}: crea o actualiza.
 * PATCH {publico: id | null}: el que se abre en /profesionales/<perfil>/cv.
 * DELETE {id}. Uno solo, con su PDF: ./[id].
 */
const invalida = (req: Request) => ownFail(400, "Solicitud inválida.", req);
/** Una postulación recién enviada lleva el documento como está: hasta que llegue, no cambia (docs/infra/empleos-d1.md, sección 11). */
const enCamino = (req: Request) => ownFail(503, "No se pudo guardar. Intente de nuevo.", req);
type Documento = { id: string; tipo: "cv" | "carta"; titulo: string; datos: Record<string, unknown> };
const esDocumento = (v: unknown): v is Documento =>
  isObject(v) && isUuid(v.id) && (v.tipo === "cv" || v.tipo === "carta") && typeof v.titulo === "string" && isObject(v.datos);

export async function GET(req: Request) {
  const mio = await ownReader({ req });
  if (mio instanceof Response) return mio;
  const { data, error } = await mio.db.from("cv_documents").select("id,tipo,titulo,datos,updated_at,publico")
    .eq("user_id", mio.userId).order("updated_at", { ascending: false }).limit(40);
  return error ? ownDbFail(error, req) : ownJson({ items: data });
}

/** Lo propio se actualiza; lo que no existe se crea; un id de otra persona no se toca y se rechaza. */
async function guardar(db: SupabaseClient, userId: string, d: Documento): Promise<{ code?: string; message?: string } | null> {
  const campos = { tipo: d.tipo, titulo: d.titulo.slice(0, 120), datos: d.datos };
  const actualizar = () => db.from("cv_documents").update(campos).eq("id", d.id).eq("user_id", userId).select("id");
  const primera = await actualizar();
  if (primera.error || primera.data.length) return primera.error;
  const nueva = await db.from("cv_documents").insert({ id: d.id, user_id: userId, ...campos });
  if (nueva.error?.code !== "23505") return nueva.error;
  // Ya existe: o se creó en este mismo momento desde otra pestaña, o es de otra persona.
  const segunda = await actualizar();
  return segunda.error ?? (segunda.data.length ? null : nueva.error);
}

export async function PUT(req: Request) {
  const mio = await ownWriter(req, "cv-documentos", { maxBytes: 1_500_000 });
  if (mio instanceof Response) return mio;
  const { documentos } = mio.body;
  if (!Array.isArray(documentos) || !documentos.length || documentos.length > 40 || !documentos.every(esDocumento)) return invalida(req);
  if (!await asentarPostulacionesDe(mio.userId)) return enCamino(req);
  const errores = await Promise.all(documentos.map((d) => guardar(mio.db, mio.userId, d)));
  const error = errores.find(Boolean);
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "cv-documentos");
  if (mio instanceof Response) return mio;
  const { publico } = mio.body;
  if (publico !== null && !isUuid(publico)) return invalida(req);
  // La función usa la persona de la sesión y contesta falso si el documento no es suyo o no es un currículum.
  const { data, error } = await mio.db.rpc("set_public_cv_document", { p_id: publico });
  if (error) return ownDbFail(error, req);
  return data === true ? ownJson({ ok: true }) : ownFail(404, "Documento no disponible.", req);
}

export async function DELETE(req: Request) {
  const mio = await ownWriter(req, "cv-documentos");
  if (mio instanceof Response) return mio;
  if (!isUuid(mio.body.id)) return invalida(req);
  if (!await asentarPostulacionesDe(mio.userId)) return enCamino(req);
  const { error } = await mio.db.from("cv_documents").delete().eq("id", mio.body.id).eq("user_id", mio.userId);
  return error ? ownDbFail(error, req) : ownJson({ ok: true });
}
