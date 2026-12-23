import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { nombreDeArchivo, type Carta, type CvDocumento } from "@/lib/cv/documento";
import { normalizarCv } from "@/lib/cv/normalizar";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * EL PDF DE UN CURRÍCULUM O UNA CARTA PROPIOS (22-dic-2026), para descargarlo en
 * la conversación con el asistente. Es el mismo dibujo del panel. Solo responde
 * a la cuenta dueña: la fila se lee con su sesión (RLS) y a cualquier otra
 * persona le contesta 404, igual que si no existiera. Con ?datos=1 responde el
 * documento en lugar del PDF, para dibujarlo en la pantalla.
 */
const base = { "Cache-Control": "private, no-store, max-age=0", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, noarchive", "Referrer-Policy": "no-referrer" };
const fail = (status: number) => Response.json({ error: "Documento no disponible." }, { status, headers: base });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!UUID.test(id)) return fail(404);
  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return fail(401);
  const { data: fila, error } = await supabase.from("cv_documents").select("tipo, datos").eq("id", id).eq("user_id", user.id).maybeSingle();
  if (error) return fail(503);
  if (new URL(req.url).searchParams.has("datos")) return fila ? Response.json({ datos: fila.datos }, { headers: base }) : fail(404);
  const datos = fila?.datos as { cv?: Partial<CvDocumento>; carta?: Carta } | undefined;
  const cv = normalizarCv(datos?.cv);
  if (!fila || !cv || (fila.tipo === "carta" && !datos?.carta)) return fail(404);
  try {
    const [{ pdfDelCvEnBytes, pdfDeLaCartaEnBytes }, { jsPdfDelServidor }] = await Promise.all([import("@/lib/cv/pdf-documento"), import("@/lib/cv/jspdf-node")]);
    const crear = await jsPdfDelServidor();
    const bytes = fila.tipo === "cv" ? await pdfDelCvEnBytes(cv, crear) : await pdfDeLaCartaEnBytes(cv, datos!.carta as Carta, crear);
    const nombre = nombreDeArchivo(cv.nombre, fila.tipo === "cv" ? "CV" : "Carta", cv.idioma);
    return new Response(bytes, { headers: { ...base, "Content-Security-Policy": "sandbox; default-src 'none'; frame-ancestors 'none'", "Content-Type": "application/pdf", "Content-Length": String(bytes.byteLength), "Content-Disposition": `attachment; filename="${nombre}"` } });
  } catch {
    return fail(503);
  }
}
