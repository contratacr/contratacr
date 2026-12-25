import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { areaWrite, writeLed } from "@/lib/data-d1";
import type { Forgotten, LedChange } from "@/lib/data-d1/first";
import { createAdminClient } from "@/lib/supabase/admin";

// The writes of what a person saved (docs/infra/escrituras-d1.md). With FAVORITES_D1_WRITE off (the default) only `write` is made, as
// always. On, D1 saves it first and the rules that the database applies by itself are applied here or by the caller: the owner comes
// from the session, never from the request; the account was checked live, with its second factor.

export const guardadosMandanEnD1 = () => areaWrite("favoritos");

type Result = { error: { code?: string; message?: string } | null };
type Item = { tipo: string; id: string; snapshot: unknown };

/** What the database refuses in a card, which D1 would accept: a zero character or half of a pair (22P05, 22P02). */
const noCabe = (value: unknown) => /(?:^|[^\\])(?:\\\\)*\\u(?:0000|d[89a-f][0-9a-f]{2})/i.test(JSON.stringify(value));

async function cambiar(userId: string, change: LedChange, write: () => PromiseLike<Result>): Promise<Result> {
  if (guardadosMandanEnD1() && "put" in change) {
    if (change.put.some((row) => noCabe(row.snapshot))) return { error: { code: "22P05" } };
    if (change.table === "saved_professional_rows") {
      // The foreign key of the database: only a profile that exists.
      const ids = [...new Set(change.put.map((row) => String(row.professional_id).toLowerCase()))];
      const { data, error } = await createAdminClient().from("professionals").select("id").in("id", ids);
      if (error) return { error };
      if (data.length !== ids.length) return { error: { code: "23503" } };
    }
  }
  return writeLed<Result>("favoritos", userId, change, write);
}

/** Saves a promotion, a job or a request; if it was already saved, its card is that of today. */
export const guardarItem = (db: SupabaseClient, userId: string, item: Item) =>
  cambiar(userId, { table: "saved_item_rows", replace: true, put: [{ item_type: item.tipo, item_id: item.id, snapshot: item.snapshot }] }, () => db.from("saved_items").upsert(
    { user_id: userId, item_type: item.tipo, item_id: item.id, snapshot: item.snapshot },
    { onConflict: "user_id,item_type,item_id" },
  ));

/** Se agrega o se deja como está: la base nunca permitió a la persona cambiar una fila ya guardada. */
export const guardarProfesionales = (db: SupabaseClient, userId: string, profesionales: { id: string; snapshot: unknown }[]) =>
  cambiar(userId, { table: "saved_professional_rows", put: profesionales.map((p) => ({ professional_id: p.id, snapshot: p.snapshot })) }, () => db.from("saved_professionals").upsert(
    profesionales.map((p) => ({ client_id: userId, professional_id: p.id, snapshot: p.snapshot })),
    { onConflict: "client_id,professional_id", ignoreDuplicates: true },
  ));

export const quitarItem = (db: SupabaseClient, userId: string, item: { tipo: string; id: string }) =>
  cambiar(userId, { table: "saved_item_rows", del: [item.tipo, item.id] }, () => db.from("saved_items").delete().eq("user_id", userId).eq("item_type", item.tipo).eq("item_id", item.id));

export const quitarProfesional = (db: SupabaseClient, userId: string, id: string) =>
  cambiar(userId, { table: "saved_professional_rows", del: [id] }, () => db.from("saved_professionals").delete().eq("client_id", userId).eq("professional_id", id));

/**
 * An account that is deleted (account-deletion/process.ts): what it saved, and what others saved of what it published, leave D1 and
 * what D1 still had to send, so that nothing comes back later. Returns the same step for after the deletion, for what was saved
 * meanwhile. Nothing while the copy is off or D1 has never been first. Throws only if D1 is the one that knows and does not answer.
 */
export async function olvidarGuardados(db: SupabaseClient, userId: string): Promise<() => Promise<void>> {
  const nada = async () => {};
  if (process.env.FAVORITES_D1_SYNC !== "1") return nada;
  let known: Forgotten | undefined;
  const ids = async (): Promise<Forgotten> => {
    if (known) return known;
    const list = async (table: string, column: string, values: string[]) => {
      if (!values.length) return [];
      const { data, error } = await db.from(table).select("id").in(column, values);
      if (error) throw new Error(error.message);
      return (data as { id: string }[]).map((row) => row.id);
    };
    const pros = await list("professionals", "profile_id", [userId]);
    const [jobs, offers, projects] = await Promise.all([list("job_posts", "employer_id", pros), list("professional_offers", "professional_id", pros), list("projects", "client_id", [userId])]);
    // The deletion in the database takes the jobs and promotions out of the favourites of others (166); a request has no such rule.
    if (projects.length) {
      const { error } = await db.from("saved_items").delete().eq("item_type", "project").in("item_id", projects);
      if (error) throw new Error(error.message);
    }
    return known = [
      { table: "saved_item_rows", column: "user_id", values: [userId] }, { table: "saved_item_rows", column: "item_id", values: [...jobs, ...offers, ...projects] },
      { table: "saved_professional_rows", column: "client_id", values: [userId] }, { table: "saved_professional_rows", column: "professional_id", values: pros },
    ];
  };
  const { forgetFirst } = await import("@/lib/data-d1/copy");
  const olvidar = () => forgetFirst("favoritos", ids).catch((error) => {
    if (guardadosMandanEnD1()) throw error;
    console.warn("[account-deletion] saved items in D1", error instanceof Error ? error.message : error);
    return false;
  });
  return await olvidar() ? async () => { await olvidar().catch((error) => console.error("[account-deletion] saved items in D1", error instanceof Error ? error.message : error)); } : nada;
}
