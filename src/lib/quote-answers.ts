import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshAreas, settleArea } from "@/lib/data-d1";
import { PRO_ENABLED } from "@/lib/pro/enabled";
import type { QuoteAnswer } from "@/lib/quotes";

// What is answered to a quote without an account (migration 950): by its link, or written down by the business. Each quote is locked and checked in the
// database; here, what is said when 950 is not there yet. Who is told: quote-answers-notice.ts.
type Db = Pick<SupabaseClient, "from" | "rpc">;
export type AnswerReason = "not_found" | "withdrawn" | "answered" | "account" | "expired" | "changed" | "unavailable" | "name" | "in_use";
export type AnswerResult = { ok: true; repeated: boolean; at?: string; kind?: "quote" | "estimate"; id?: string; estimateId?: string; owner?: string; answer?: "accepted" | "declined"; title?: string | null; number?: number | null } | { ok: false; reason: AnswerReason };

/** The function or the table is not there: 950 was not applied to this database, or was taken away. */
export const sin950 = (error: { code?: string } | null | undefined) => !!error && ["42P01", "42883", "PGRST202", "PGRST205"].includes(error.code ?? "");
/** Links of before 950 have 12 characters; a shorter one, of the first ones, is read but not answered. The ones of 45 also say whose they are (src/lib/pro/core/quote-code.ts). */
export const CODIGO_QUE_SE_CONTESTA = /^(?:[a-z0-9]{12,20}|[a-z0-9]{45})$/;
/** Of a quote of "Mi negocio". */
export const CODIGO_DE_VERSION = /^(?:[a-z0-9]{20}|[a-z0-9]{45})$/;

/** The live answer of each of these quotes. Null: this database does not keep them (or did not say), and nothing about answering is offered. */
export async function answersOf(db: Db, ids: string[], column: "quote_id" | "publication_id" = "quote_id"): Promise<Map<string, QuoteAnswer> | null> {
  if (!ids.length) return new Map();
  const { data, error } = await db.from("quote_answers").select(`${column}, answer, source, method, name, at`).in(column, ids).is("undone_at", null);
  if (error) { if (!sin950(error)) console.error("[quote-answers]", error.code); return null; }
  return new Map(((data ?? []) as unknown as Array<Record<string, unknown>>).map((r) => [String(r[column]), { answer: r.answer, source: r.source, method: r.method ?? null, name: r.name ?? null, at: r.at } as QuoteAnswer]));
}

/** Answers the quote of a link. Null: it could not be known, and it is to be tried again. */
export async function answerByLink(db: Db, input: { code: string; action: "accept" | "decline"; seen: string; name: string | null }): Promise<AnswerResult | null> {
  const { code, action, seen, name } = input;
  const found = await db.from("quotes").select("id").eq("public_code", code).maybeSingle();
  if (found.error) return null;
  if (found.data) {
    if (Number.isNaN(Date.parse(seen))) return { ok: false, reason: "changed" };
    // What was done with it a moment ago (withdrawn, deleted) reaches Supabase first (docs/infra/estados-primero-d1.md).
    if (!await settleArea("estados", [found.data.id as string])) return null;
    const { data, error } = await db.rpc("quote_link_answer", { p_code: code, p_action: action, p_seen: seen, p_name: name });
    if (error) return null;
    if ((data as AnswerResult).ok) await refreshAreas("estados");
    return data as AnswerResult;
  }
  if (!PRO_ENABLED || !CODIGO_DE_VERSION.test(code)) return { ok: false, reason: "not_found" };
  return (await import("@/lib/pro/core/quote-link-today")).answerQuoteLink(db, input);
}
