import { fileBucket } from "@/lib/files";
import { attachmentUrl } from "@/lib/files/access";
import { scanUpload } from "@/lib/moderation/files";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSupportAdmin as getApiAdmin } from "@/lib/moderation/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { DOC_KINDS, IMAGE_KINDS, MIME_FOR, validateUpload } from "@/lib/upload-validation";
import { BUCKET_SOPORTE } from "@/lib/support/adjuntos";
import { sealedFirst } from "@/lib/contact/parts";
import { cleanImageUpload } from "@/lib/media/clean-image-upload";
import { mensajeDeError } from "@/lib/api-errors";

export const runtime = "nodejs";

const MAX_BYTES = 4 * 1024 * 1024;

function nombreSeguro(name: string) {
  const limpio = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
  return limpio || "archivo";
}

// POST /api/support/adjuntos — sube una foto o PDF a un ticket. Puede hacerlo
// quien abrió el ticket o el equipo (admin). El archivo queda privado; el
// mensaje lo referencia por su ruta al enviarse.
export async function POST(req: Request) {
  const rl = await enforceRateLimit(req, "support-attachment", 18, 60_000);
  if (rl) return rl;

  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión para adjuntar archivos.", en: "Sign in to attach files." }) }, { status: 401 });

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  const ticketId = String(formData?.get("ticketId") ?? "");
  if (!ticketId) return NextResponse.json({ error: "Ticket requerido." }, { status: 400 });
  if (!file) return NextResponse.json({ error: mensajeDeError(req, { es: "No se recibió ningún archivo.", en: "No file was received." }) }, { status: 400 });
  if (file.size <= 0) return NextResponse.json({ error: mensajeDeError(req, { es: "El archivo está vacío.", en: "The file is empty." }) }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: mensajeDeError(req, { es: "El archivo debe pesar 4 MB o menos.", en: "The file must be 4 MB or less." }) }, { status: 400 });

  const db = createAdminClient();
  const { data: ticket, error: unread } = await db.from("support_tickets").select("id, user_id").eq("id", ticketId).maybeSingle();
  // One that this account opened and Supabase does not have, or cannot say (docs/infra/soporte-primero-d1.md).
  const own = ticket ? ticket.user_id === user.id : sealedFirst("support") && await (await import("@/lib/support/soporte-primero")).ownsCase(user.id, ticketId, !!unread);
  if (!ticket && !own) return NextResponse.json({ error: mensajeDeError(req, { es: "Ticket no encontrado.", en: "Ticket not found." }) }, { status: 404 });
  if (!own && !(await getApiAdmin())) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Ticket no encontrado.", en: "Ticket not found." }) }, { status: 404 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const check = validateUpload(buffer, {
    allow: [...IMAGE_KINDS, ...DOC_KINDS],
    maxBytes: MAX_BYTES,
    allowLabel: "JPG, PNG, WEBP, AVIF, HEIC/HEIF, GIF o PDF",
  });
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });
  try { await scanUpload(buffer); } catch(e) { return NextResponse.json({error:e instanceof Error?e.message:"Análisis no disponible."},{status:422}); }
  const mime = MIME_FOR[check.kind];
  // Privacy: strip EXIF/GPS/XMP from images before storing (fail closed). PDFs untouched.
  const cleaned = cleanImageUpload(check.kind, buffer);
  if (!cleaned.ok) return NextResponse.json({ error: mensajeDeError(req, cleaned.text), code: cleaned.code }, { status: 400 });
  const clean = cleaned.bytes;

  const name = nombreSeguro(file.name);
  const path = `${ticketId}/${user.id}/${Date.now()}-${crypto.randomUUID()}-${name}`;
  const { error } = await fileBucket(db, BUCKET_SOPORTE).upload(path, clean, { contentType: mime, upsert: false });
  if (error) {
    // El detalle técnico (p. ej. «Bucket not found» si falta la migración 227)
    // va al registro; a la persona, un mensaje que entienda.
    console.error("[support/adjuntos] no se pudo subir", error.message);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo subir el archivo. Intente de nuevo en un momento.", en: "The file could not be uploaded. Try again in a moment." }) }, { status: 500 });
  }

  const propia = attachmentUrl(BUCKET_SOPORTE, path);
  const { data: firmado } = propia ? { data: null } : await fileBucket(db, BUCKET_SOPORTE).createSignedUrl(path, 60 * 60);
  return NextResponse.json({ attachment: { path, name, type: mime, size: file.size, url: propia ?? firmado?.signedUrl ?? null } });
}
