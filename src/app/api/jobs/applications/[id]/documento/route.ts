import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { quarantinedPaths } from "@/lib/moderation/files";
import { CV_BUCKET, CV_FILE_MAX } from "@/lib/cv/file-validation";
import type { Carta, CvDocumento } from "@/lib/cv/documento";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * EL CV Y LA CARTA DE UNA POSTULACIÓN (30-nov-2026). Solo para quien se
 * postuló y para el dueño del empleo; a cualquier otra persona le responde 404,
 * igual que si no existiera. Si se subió un archivo, se entrega ese; si se
 * eligió un documento del generador, se dibuja el PDF con su diseño, tal como
 * estaba al postularse (la copia que guardó la postulación).
 */
const base = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, noarchive", "Referrer-Policy": "no-referrer" };
const fail = (status: number) => Response.json({ error: "Documento no disponible." }, { status, headers: base });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizarCv(cv: Partial<CvDocumento> | undefined): CvDocumento | null {
  if (!cv || typeof cv !== "object" || typeof cv.nombre !== "string" || !cv.nombre.trim()) return null;
  const textos = ["titular", "ubicacion", "enlace", "resumen", "correo", "telefono"] as const;
  const listas = ["experiencia", "educacion", "habilidades", "idiomas", "certificaciones"] as const;
  const fijo = { ...cv } as Record<string, unknown>;
  for (const k of textos) if (typeof fijo[k] !== "string") fijo[k] = "";
  for (const k of listas) if (!Array.isArray(fijo[k])) fijo[k] = [];
  return { ...(fijo as unknown as CvDocumento), idioma: cv.idioma === "en" ? "en" : "es", sugeridas: [] };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const tipo = new URL(req.url).searchParams.get("tipo") === "carta" ? "carta" : "cv";
  if (!UUID.test(id)) return fail(404);
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return fail(401);
  // Con la sesión: la regla de lectura de la base (solo postulante y empleador)
  // decide si la fila existe para esta persona.
  const { data: app } = await supabase.from("job_applications")
    .select("id, status, cv_source, cv_snapshot, cv_file_path, cv_file_mime, letter_source, letter_snapshot, letter_file_path, letter_file_mime")
    .eq("id", id).maybeSingle();
  if (!app || app.status === "withdrawn") return fail(404);
  const fuente = tipo === "cv" ? app.cv_source : app.letter_source;
  const nombre = tipo === "cv" ? "CV" : "Carta";
  const disposicion = (ext: string) => `inline; filename="${nombre}.${ext}"`;
  const seguro = { ...base, "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'none'" };

  if (fuente === "upload") {
    const path = String((tipo === "cv" ? app.cv_file_path : app.letter_file_path) ?? "");
    const mime = String((tipo === "cv" ? app.cv_file_mime : app.letter_file_mime) ?? "");
    if (!path) return fail(404);
    const db = createAdminClient();
    if ((await quarantinedPaths(db, CV_BUCKET, [path])).has(path)) return fail(404);
    const { data, error } = await db.storage.from(CV_BUCKET).download(path);
    if (error || !data || data.size > CV_FILE_MAX) return fail(404);
    const pdf = mime === "application/pdf";
    return new Response(data, { headers: { ...seguro, "Content-Type": mime, "Content-Length": String(data.size), "Content-Disposition": pdf ? disposicion("pdf") : `attachment; filename="${nombre}.docx"` } });
  }
  if (fuente !== "builder") return fail(404);
  const datos = (tipo === "cv" ? app.cv_snapshot : app.letter_snapshot) as { cv?: Partial<CvDocumento>; carta?: Carta } | null;
  const cv = normalizarCv(datos?.cv);
  if (!cv || (tipo === "carta" && !datos?.carta)) return fail(404);
  try {
    const [{ pdfDelCvEnBytes, pdfDeLaCartaEnBytes }, { jsPdfDelServidor }] = await Promise.all([import("@/lib/cv/pdf-documento"), import("@/lib/cv/jspdf-node")]);
    const crear = await jsPdfDelServidor();
    const bytes = tipo === "cv" ? await pdfDelCvEnBytes(cv, crear) : await pdfDeLaCartaEnBytes(cv, datos!.carta as Carta, crear);
    return new Response(bytes, { headers: { ...seguro, "Content-Type": "application/pdf", "Content-Length": String(bytes.byteLength), "Content-Disposition": disposicion("pdf") } });
  } catch {
    return fail(503);
  }
}
