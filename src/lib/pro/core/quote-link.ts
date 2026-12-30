import type { AnswerResult } from "../../quote-answers";
import type { CoreResult } from "./client";
import { ownerInCode } from "./quote-code";

// Which of the two shows and answers a quote of "Mi negocio" by its link (/cotizacion/<code>): the object, if the quote lives there, or the database of before, if it does
// not. Never both, so nobody says yes to an old version. It touches nothing: quote-link-today.ts brings the database and the object.

export type LinkedQuote = { publicationId: string; owner: string; version: number; status: string; seen: string; createdAt: string; answeredAt: string | null; open: boolean; content: unknown };
export type LinkAnswer = { code: string; action: "accept" | "decline"; seen: string; name: string | null };
/** Each one throws when it does not know. */
export type LinkSources = {
  on: boolean;
  /** pro_estimate_link_read and pro_estimate_link_answer. */
  read(code: string): Promise<LinkedQuote | null>;
  answer(input: LinkAnswer): Promise<AnswerResult>;
  /** Whose the link is, for one that was made in the database. */
  origin(code: string): Promise<string | null>;
  ask(owner: string, command: "quotes.page" | "quotes.link_answer", args: Record<string, unknown>): Promise<CoreResult>;
};
const NONE: AnswerResult = { ok: false, reason: "not_found" };

/** What the object says of a link; `before`, it does not live there; `null`, it is of nobody; `busy`, it is not known now, which is not the same. */
async function found(code: string, from: LinkSources): Promise<{ owner: string; quote: LinkedQuote } | "before" | "busy" | null> {
  const made = ownerInCode(code), owner = made ?? await from.origin(code); if (!owner) return null;
  const a = await from.ask(owner, "quotes.page", { code });
  // A business that was erased refuses, and there is nothing to show; one that did not answer may have something newer than the database.
  if (!a.ok) return a.code === "42501" || a.code === "22023" ? null : "busy";
  const { here, quote } = a.value as { here: boolean; quote: LinkedQuote | null };
  return here && quote ? { owner, quote } : made ? null : "before";
}
export async function linkedQuote(code: string, from: LinkSources): Promise<LinkedQuote | null | "busy"> {
  if (!from.on) return from.read(code).catch(() => null);
  try {
    const all = await found(code, from);
    return all === "before" ? await from.read(code) : all === null || all === "busy" ? all : all.quote;
  } catch { return "busy"; }
}
/** `null`: it could not be known, and it is to be tried again; the same answer twice is one. */
export async function answerLinked(input: LinkAnswer, from: LinkSources): Promise<AnswerResult | null> {
  try {
    if (!from.on) return await from.answer(input);
    const all = await found(input.code, from);
    if (all === "before") return await from.answer(input);
    if (all === null) return NONE;
    if (all === "busy") return null;
    const a = await from.ask(all.owner, "quotes.link_answer", { ...input });
    return a.ok ? (a.value as AnswerResult) : null;
  } catch { return null; }
}
