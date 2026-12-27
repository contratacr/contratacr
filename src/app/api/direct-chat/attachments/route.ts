import { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
import { fileBucket } from "@/lib/files";
import { attachmentUrl, CHAT_BUCKET as BUCKET } from "@/lib/files/access";
import { respuestaDeFallo } from "@/lib/api-failure";
import { scanUpload } from "@/lib/moderation/files";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { DOC_KINDS, IMAGE_KINDS, MIME_FOR, rechazoEnIngles, validateUpload } from "@/lib/upload-validation";
import { cleanImageUpload } from "@/lib/media/clean-image-upload";
import { mensajeDeError } from "@/lib/api-errors";

export const runtime = "nodejs";

const MAX_BYTES = 4 * 1024 * 1024;

type ConversationRow = {
  id: string;
  client_id: string;
  professional_profile_id: string;
  status?: string | null;
};

function participant(row: ConversationRow, userId: string) {
  return row.client_id === userId || row.professional_profile_id === userId;
}

function safeFileName(name: string) {
  const fallback = "archivo";
  const cleaned = name
    .normalize("NFKD")
    .replace(/[^\w.\-]+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 90);
  return cleaned || fallback;
}

export async function POST(req: Request) {
  const rl = await enforceRateLimit(req, "direct-chat-attachment", 18, 60_000);
  if (rl) return rl;

  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user || (await cuentaCerrada(user))) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión para adjuntar archivos.", en: "Sign in to attach files." }) }, { status: 401 });

  const formData = await req.formData().catch(() => null);
  const file = formData?.get("file") as File | null;
  const conversationId = String(formData?.get("conversationId") ?? "");
  if (!conversationId) return NextResponse.json({ error: mensajeDeError(req, { es: "Falta la conversación.", en: "The conversation is missing." }) }, { status: 400 });
  if (!file) return NextResponse.json({ error: mensajeDeError(req, { es: "No se recibió ningún archivo.", en: "No file was received." }) }, { status: 400 });
  if (file.size <= 0) return NextResponse.json({ error: mensajeDeError(req, { es: "El archivo está vacío.", en: "The file is empty." }) }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: mensajeDeError(req, { es: "El archivo debe pesar 4 MB o menos.", en: "The file must be 4 MB or less." }) }, { status: 400 });

  const db = createAdminClient();
  const enVivo = () => db
    .from("direct_conversations")
    .select("id, client_id, professional_profile_id, status")
    .eq("id", conversationId)
    .maybeSingle();
  /** What Supabase answers to whoever may not upload here; null: they may. */
  const rechazo = async () => {
    const { data: conversation, error: conversationError } = await enVivo();
    if (conversationError) return respuestaDeFallo(req, "direct-chat/attachments", conversationError);
    if (!conversation || !participant(conversation as ConversationRow, user.id)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación no encontrada.", en: "Conversation not found." }) }, { status: 404 });
    }
    if ((conversation as ConversationRow).status === "blocked") {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Esta conversación está bloqueada.", en: "This conversation is blocked." }) }, { status: 403 });
    }
    return null;
  };
  // From D1 when it says yes, and asked again once stored (docs/infra/mensajes-do.md, section 20). Off by default.
  const copia = process.env.CHAT_CHECK_D1 === "1" ? await import("@/lib/direct-chat/archivo-copia") : null;
  const segunCopia = await copia?.puedeSubir(conversationId, user, enVivo) ?? false;
  const no = segunCopia ? null : await rechazo();
  if (no) return no;

  const buffer = Buffer.from(await file.arrayBuffer());
  const check = validateUpload(buffer, {
    allow: [...IMAGE_KINDS, ...DOC_KINDS],
    maxBytes: MAX_BYTES,
    allowLabel: "JPG, PNG, WEBP, AVIF, HEIC/HEIF, GIF o PDF",
  });
  if (!check.ok) return NextResponse.json({ error: mensajeDeError(req, { es: check.error, en: rechazoEnIngles(check.motivo, MAX_BYTES, "JPG, PNG, WEBP, AVIF, HEIC/HEIF, GIF or PDF") }) }, { status: 400 });
  try { await scanUpload(buffer); } catch(e) { return NextResponse.json({error:e instanceof Error?e.message:"Análisis no disponible."},{status:422}); }
  const mime = MIME_FOR[check.kind];
  // Privacy: strip EXIF/GPS/XMP from images before storing (fail closed). PDFs untouched.
  const cleaned = cleanImageUpload(check.kind, buffer);
  if (!cleaned.ok) return NextResponse.json({ error: mensajeDeError(req, cleaned.text), code: cleaned.code }, { status: 400 });
  const clean = cleaned.bytes;

  const name = safeFileName(file.name);
  const path = `${conversationId}/${user.id}/${Date.now()}-${crypto.randomUUID()}-${name}`;
  const { error: uploadError } = await fileBucket(db, BUCKET).upload(path, clean, {
    contentType: mime,
    upsert: false,
  });
  if (uploadError) return respuestaDeFallo(req, "direct-chat/attachments", uploadError);
  if (segunCopia && !await copia!.puedeSubir(conversationId, user, enVivo)) {
    const yaNo = await rechazo();
    if (yaNo) {
      await copia!.quitarSubido(() => fileBucket(db, BUCKET).remove([path]));
      return yaNo;
    }
  }

  const own = attachmentUrl(BUCKET, path);
  const { data: signed } = own ? { data: null } : await fileBucket(db, BUCKET).createSignedUrl(path, 60 * 60);
  return NextResponse.json({
    attachment: {
      path,
      name,
      type: mime,
      size: file.size,
      url: own ?? signed?.signedUrl ?? null,
    },
  });
}
