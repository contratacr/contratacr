import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { mensajeDeError } from "@/lib/api-errors";
import { auditUserAction } from "@/lib/audit/user-action";
import { refreshAreas, settleArea } from "@/lib/data-d1";
import { sin950, type AnswerResult } from "@/lib/quote-answers";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/security/write-guard";
import { openAccount } from "@/lib/session/closed";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";

/** The business writes down that its client accepted by phone or WhatsApp, and takes it back (migration 950). Only its own quotes: the database compares the account. */
const BODY = z.object({ id: z.string().uuid(), action: z.enum(["accept", "undo"]), method: z.enum(["whatsapp", "phone", "in_person", "other"]).optional() }).strict();
const TEXTO = {
  not_found: { es: "Cotización no encontrada.", en: "Quote not found." }, answered: { es: "Esta cotización ya se cerró.", en: "This quote is already closed." },
  account: { es: "Esta cotización la responde el cliente desde su cuenta.", en: "The client answers this quote from their account." },
  in_use: { es: "Ya hay un trabajo o un cobro con esta cotización. Cancélelo antes de deshacer.", en: "A job or a charge already uses this quote. Cancel it before undoing." },
};

export async function POST(req: NextRequest) {
  const no = (texto: { es: string; en: string }, status: number) => NextResponse.json({ error: mensajeDeError(req, texto) }, { status, headers: { "Cache-Control": "no-store, private" } });
  if (!isSameOriginRequest(req)) return no({ es: "Origen no autorizado", en: "Origin not allowed" }, 403);
  const user = await safeGetUser(await createClient());
  if (!user) return no({ es: "Inicie sesión.", en: "Sign in." }, 401);
  const account = await openAccount<object>(user, req, "id");
  if (account.refused) return account.refused;
  const limited = await enforceRateLimit(req, `quotes-${user.id}`, 40, 3_600_000);
  if (limited) return limited;
  const parsed = BODY.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return no({ es: "Acción no válida.", en: "Invalid action." }, 400);
  const { action, method } = parsed.data, id = parsed.data.id.toLowerCase(), db = createAdminClient();
  const later = { es: "No pudimos guardar el cambio. Inténtelo de nuevo.", en: "We could not save the change. Please try again." };
  // What was done with it a moment ago reaches Supabase first (docs/infra/estados-primero-d1.md).
  if (!await settleArea("estados", [id])) return no(later, 503);
  const { data, error } = await db.rpc("quote_business_answer", { p_actor: user.id, p_quote: id, p_action: action, p_method: method ?? null });
  if (error) return no(sin950(error) ? { es: "Esto todavía no está disponible.", en: "This is not available yet." } : later, 503);
  const result = data as AnswerResult;
  if (!result.ok) { const reason = result.reason in TEXTO ? result.reason as keyof typeof TEXTO : "answered"; return no(TEXTO[reason], reason === "not_found" ? 404 : 409); }
  await refreshAreas("estados");
  if (!result.repeated) await auditUserAction(db, req, { actorUserId: user.id, actorRole: "professional", action: `quote.business_${action}`, entityTable: "quotes", entityId: id, entityOwnerUserId: user.id, afterData: { method: method ?? null } });
  const saved = await db.from("quotes").select("id, status, accepted_at, declined_at, updated_at").eq("id", id).maybeSingle();
  return NextResponse.json({ quote: { ...(saved.data ?? { id, status: action === "accept" ? "accepted" : "sent" }), answer: action === "accept" ? { answer: "accepted", source: "business", method: method ?? "other", name: null, at: result.at } : null } }, { headers: { "Cache-Control": "no-store, private" } });
}
