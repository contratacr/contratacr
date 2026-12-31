import { fileBucket } from "@/lib/files";
import { businesses } from "@/lib/pro/core/client";
import { forgetPlace, placeNow } from "@/lib/pro/core/place-change";
import { onItsWay } from "@/lib/pro/core/place-today";
import { coreAll, coreOn, coreThere } from "@/lib/pro/core/switch";
import { businessesThatKnow, forgetInIndex } from "@/lib/pro/core/where-today";
import type { createAdminClient } from "@/lib/supabase/admin";

/** What a file is of, and its store. One that was still to go may say the store itself. */
const OF: Record<string, string> = { job: "pro-work-files", expense: "pro-expense-receipts", message: "pro-work-message-files", handover: "pro-work-delivery", lead: "pro-lead-files", request: "pro-lead-files", crew: "pro-team-task-files" }, STORES = [...new Set(Object.values(OF))];
const storeOf = (entity: string) => { const store = STORES.includes(entity) ? entity : OF[entity]; if (!store) throw new Error(`Files of ${entity}: it is not known where they are`); return store; };
type Business = { filesOf(all: { owner: string }): Promise<{ entity: string; key: string }[]>; accountDeleted(all: { owner: string; person: string }): Promise<void> };
/**
 * An account that is deleted, in "Administrar mi negocio" (docs/infra/negocio-en-objetos.md, section 9): its own business goes whole, with its files, and it leaves each one
 * where it worked, asked for something or was given something. Returns the same step for after the deletion, for what was written meanwhile. It throws when a business, or
 * the index that says which ones, does not answer: the deletion is tried again and nothing is said to be done. Nothing while the objects are not there.
 */
export async function olvidarNegocioPro(db: ReturnType<typeof createAdminClient>, userId: string): Promise<() => Promise<void>> {
  if (!coreThere()) return async () => {};
  const person = userId.toLowerCase(), marked = coreOn() && !coreAll(), forget = async () => {
    // On its way from one place to the other its rows would be left in one of the two: the deletion is tried again when it arrives.
    if (marked && onItsWay((await placeNow(person)).home)) throw new Error("The business is on its way");
    const all = businesses() as unknown as { idFromName(name: string): unknown; get(id: unknown): Business } | undefined, found = await businessesThatKnow(person);
    if (!all) throw new Error("The businesses are not there");
    // During the transfer (`pase`) nobody writes in them: without the index there is only their own.
    if (found === "lost" || (found === "none" && coreOn())) throw new Error("It is not known in which businesses the account is");
    const own = all.get(all.idFromName(person)), files = await own.filesOf({ owner: person });
    for (const bucket of STORES) {
      const keys = files.filter((f) => storeOf(f.entity) === bucket).map((f) => f.key);
      for (let n = 0; n < keys.length; n += 100) { const { error } = await fileBucket(db, bucket).remove(keys.slice(n, n + 100), { strict: true }); if (error) throw new Error(`Storage ${bucket}: ${error.message}`); }
    }
    await own.accountDeleted({ owner: person, person });
    for (const { owner } of found === "none" ? [] : found.rows) if (owner !== person) await all.get(all.idFromName(owner)).accountDeleted({ owner, person });
    await forgetInIndex(person);
    if (marked) await forgetPlace(person);
  };
  await forget();
  return () => forget().catch((error) => console.error("[account-deletion] businesses", error instanceof Error ? error.message : error));
}
