import type { SupabaseClient } from "@supabase/supabase-js";
import type { AnswerResult } from "@/lib/quote-answers";
import { answerLinked, linkedQuote, type LinkAnswer, type LinkedQuote, type LinkSources } from "./quote-link";
import { homeOf } from "./place-today";
import { coreAll, coreOn } from "./switch";

type Db = Pick<SupabaseClient, "from" | "rpc">;
/** With the switch off, one call to the database, as always; the rest is not even loaded. */
const today = (db: Db): LinkSources => ({
  on: coreOn(), mixed: !coreAll(), home: homeOf,
  async read(code) {
    const { data, error } = await db.rpc("pro_estimate_link_read", { p_code: code }); if (error) throw new Error("quote unavailable");
    return data as LinkedQuote | null;
  },
  async answer({ code, action, seen, name }) {
    const { data, error } = await db.rpc("pro_estimate_link_answer", { p_code: code, p_action: action, p_seen: seen, p_name: name }); if (error) throw new Error("quote unavailable");
    return data as AnswerResult;
  },
  async origin(code) {
    const link = await db.from("pro_estimate_links").select("publication_id").eq("public_code", code).maybeSingle(); if (link.error) throw new Error("quote unavailable");
    if (!link.data) return null;
    const version = await db.from("pro_private_estimate_publications").select("owner_id").eq("id", link.data.publication_id).maybeSingle(); if (version.error) throw new Error("quote unavailable");
    return (version.data?.owner_id as string | undefined) ?? null;
  },
  async ask(owner, command, args) {
    const [{ askCore }, { sessionToday }] = await Promise.all([import("./client"), import("./session-today")]);
    return askCore(sessionToday, { owner, command, args, id: crypto.randomUUID() }, { unsigned: true });
  },
});
/** What the page of the link of a quote of "Mi negocio" shows. */
export const openQuoteLink = async <T>(db: Db, code: string) => (await linkedQuote(code, today(db))) as T | null | "busy";
export const answerQuoteLink = (db: Db, input: LinkAnswer) => answerLinked(input, today(db));
