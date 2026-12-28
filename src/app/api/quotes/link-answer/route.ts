import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mensajeDeError } from "@/lib/api-errors";
import { auditUserAction } from "@/lib/audit/user-action";
import { answerByLink, CODIGO_QUE_SE_CONTESTA, type AnswerReason } from "@/lib/quote-answers";
import { contarRespuesta } from "@/lib/quote-answers-notice";
import { enforceRateLimit, enforceRateLimitKey } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/security/write-guard";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Whoever has the link of a quote answers it (migration 950). There is no session to look at: the code of the link is the key, so it is long, its tries are
 * counted, and nothing said here is about the quote or about who it is for.
 */
const headers = { "Cache-Control": "no-store, private", "X-Robots-Tag": "noindex" };
const BODY = z.object({ code: z.string().toLowerCase().regex(CODIGO_QUE_SE_CONTESTA), action: z.enum(["accept", "decline"]), seen: z.string().min(1).max(120), name: z.string().max(300).nullish() }).strict();
const TEXTO: Record<Exclude<AnswerReason, "in_use">, { es: string; en: string }> = {
  not_found: { es: "No encontramos esta cotización. Pida el enlace de nuevo.", en: "We could not find this quote. Ask for the link again." },
  withdrawn: { es: "Esta cotización ya fue retirada.", en: "This quote was withdrawn." },
  answered: { es: "Esta cotización ya se respondió.", en: "This quote was already answered." },
  account: { es: "Esta cotización se responde desde su cuenta de ContrataCR.", en: "This quote is answered from your ContrataCR account." },
  expired: { es: "Esta cotización ya venció. Pida una nueva.", en: "This quote has expired. Ask for a new one." },
  changed: { es: "La cotización cambió. Revísela de nuevo antes de responder.", en: "The quote changed. Review it again before answering." },
  unavailable: { es: "Esta cotización ya no está disponible.", en: "This quote is no longer available." },
  name: { es: "Escriba su nombre.", en: "Enter your name." },
};

export async function POST(req: NextRequest) {
  if (!isSameOriginRequest(req)) return NextResponse.json({ error: mensajeDeError(req, { es: "Origen no autorizado", en: "Origin not allowed" }) }, { status: 403, headers });
  const limited = await enforceRateLimit(req, "quote-link-answer", 20, 600_000);
  if (limited) return limited;
  const no = (reason: Exclude<AnswerReason, "in_use">, status: number) => NextResponse.json({ error: mensajeDeError(req, TEXTO[reason]), reason }, { status, headers });
  const text = await req.text().catch(() => "");
  let raw: unknown = null;
  try { raw = text.length <= 4096 ? JSON.parse(text) : null; } catch { /* not JSON */ }
  const parsed = BODY.safeParse(raw);
  if (!parsed.success) return no("not_found", 404);
  const { code, action, seen } = parsed.data, name = parsed.data.name?.replace(/[\s\p{Cc}]+/gu, " ").trim() || null;
  const repeated = await enforceRateLimitKey(`quote-link-answer:${code}`, 10, 600_000, req);
  if (repeated) return repeated;
  const db = createAdminClient(), result = await answerByLink(db, { code, action, seen, name });
  if (!result) return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos guardar su respuesta. Inténtelo de nuevo.", en: "We could not save your answer. Please try again." }) }, { status: 503, headers });
  if (!result.ok) return no(result.reason === "in_use" ? "answered" : result.reason, result.reason === "not_found" ? 404 : result.reason === "name" ? 400 : 409);
  if (!result.repeated) {
    await auditUserAction(db, req, { actorUserId: null, actorRole: "guest", action: `quote.link_${action}`, entityTable: result.kind === "estimate" ? "pro_private_estimate_publications" : "quotes", entityId: result.id, entityOwnerUserId: result.owner });
  }
  // Also on a repeated tap: if the first one saved the answer and stopped there, its notice is given now. It is the same notice, once.
  contarRespuesta(db, result, name);
  return NextResponse.json({ answer: result.answer, at: result.at }, { headers });
}
