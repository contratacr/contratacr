import { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
import { mensajeDeError } from "@/lib/api-errors";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { llaveDeVoz, puedeSubirVoz, validarNotaDeVoz, VOZ_MAX_BYTES } from "@/lib/direct-chat/voz";
import { bucketDeVoz, hostDelProyecto } from "@/lib/direct-chat/voz-r2";

// Subida de una nota de voz (Worker aux: cloudflare-worker.js AUX_PATH). Solo las dos partes de la conversación.
// Devuelve la llave; el mensaje se crea después con POST /api/direct-chat { voice: { key, durationMs } }.
export const runtime = "nodejs";

export async function POST(req: Request) {
  const rl = await enforceRateLimit(req, "direct-chat-voz", 12, 60_000);
  if (rl) return rl;
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user || (await cuentaCerrada(user))) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión para enviar notas de voz.", en: "Sign in to send voice notes." }) }, { status: 401 });
  const largo = Number(req.headers.get("content-length") ?? 0);
  if (largo > VOZ_MAX_BYTES + 64 * 1024) return NextResponse.json({ error: mensajeDeError(req, { es: "La nota de voz debe pesar 5 MB o menos.", en: "The voice note must be 5 MB or less." }) }, { status: 413 });

  const form = await req.formData().catch(() => null);
  const file = form?.get("file") as File | null;
  const conversationId = String(form?.get("conversationId") ?? "");
  if (!file || typeof file === "string") return NextResponse.json({ error: mensajeDeError(req, { es: "No se recibió el audio.", en: "No audio was received." }) }, { status: 400 });
  if (!/^[0-9a-f-]{36}$/i.test(conversationId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Conversación requerida.", en: "Conversation required." }) }, { status: 400 });

  const db = createAdminClient();
  const enVivo = () => db.from("direct_conversations")
    .select("id, client_id, professional_profile_id, status").eq("id", conversationId).maybeSingle();
  /** Lo que contesta Supabase a quien no puede subir aquí; null: sí puede. */
  const rechazo = async () => {
    const { data: conversation } = await enVivo();
    const c = conversation as { client_id: string; professional_profile_id: string; status?: string | null } | null;
    if (puedeSubirVoz(c, user.id)) return null;
    return NextResponse.json({ error: c?.status === "blocked" ? "Esta conversación está bloqueada." : "Conversación no encontrada." }, { status: c?.status === "blocked" ? 403 : 404 });
  };
  // De D1 cuando dice que sí, y se le pregunta otra vez ya guardada (docs/infra/mensajes-do.md, sección 20). Apagado por defecto.
  const copia = process.env.CHAT_CHECK_D1 === "1" ? await import("@/lib/direct-chat/archivo-copia") : null;
  const segunCopia = await copia?.puedeSubir(conversationId, user, enVivo) ?? false;
  const no = segunCopia ? null : await rechazo();
  if (no) return no;

  const bytes = new Uint8Array(await file.arrayBuffer());
  const check = validarNotaDeVoz({ mime: file.type, size: bytes.byteLength, bytes, durationMs: form?.get("durationMs") });
  if (!check.ok) return NextResponse.json({ error: check.error }, { status: 400 });

  const bucket = await bucketDeVoz();
  if (!bucket) return NextResponse.json({ error: mensajeDeError(req, { es: "Las notas de voz no están disponibles en este momento.", en: "Voice notes are not available right now." }) }, { status: 503 });
  const key = llaveDeVoz(hostDelProyecto(), conversationId, crypto.randomUUID(), check.ext);
  try {
    await bucket.put(key, bytes, { httpMetadata: { contentType: check.tipo } });
  } catch {
    return NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar la nota de voz.", en: "The voice note could not be saved." }) }, { status: 503 });
  }
  if (segunCopia && !await copia!.puedeSubir(conversationId, user, enVivo)) {
    const yaNo = await rechazo();
    if (yaNo) {
      await copia!.quitarSubido(async () => { await bucket.delete(key); return { error: null }; });
      return yaNo;
    }
  }
  return NextResponse.json({ voice: { key, durationMs: check.durationMs } });
}
