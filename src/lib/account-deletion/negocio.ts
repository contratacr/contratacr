import { fileBucket } from "@/lib/files";
import { businesses } from "@/lib/pro/core/client";
import { coreOn, coreThere } from "@/lib/pro/core/switch";
import { businessesThatKnow, forgetInIndex } from "@/lib/pro/core/where-today";
import type { createAdminClient } from "@/lib/supabase/admin";

type Business = { filesOf(all: { owner: string }): Promise<{ entity: string; key: string }[]>; accountDeleted(all: { owner: string; person: string }): Promise<void> };
/**
 * An account that is deleted, in "Administrar mi negocio" (docs/infra/negocio-en-objetos.md, section 9): its own business goes whole, with its files, and it leaves each one
 * where it worked, asked for something or was given something. Returns the same step for after the deletion, for what was written meanwhile. It throws when a business, or
 * the index that says which ones, does not answer: the deletion is tried again and nothing is said to be done. Nothing while the objects are not there.
 */
export async function olvidarNegocioPro(db: ReturnType<typeof createAdminClient>, userId: string): Promise<() => Promise<void>> {
  if (!coreThere()) return async () => {};
  const person = userId.toLowerCase(), forget = async () => {
    const all = businesses() as unknown as { idFromName(name: string): unknown; get(id: unknown): Business } | undefined, found = await businessesThatKnow(person);
    if (!all) throw new Error("The businesses are not there");
    // During the transfer (`pase`) nobody writes in them: without the index there is only their own.
    if (found === "lost" || (found === "none" && coreOn())) throw new Error("It is not known in which businesses the account is");
    const own = all.get(all.idFromName(person)), files = await own.filesOf({ owner: person });
    const storeOf = (entity: string) => (entity === "job" ? "pro-work-files" : entity === "expense" ? "pro-expense-receipts" : "pro-lead-files");
    for (const bucket of ["pro-work-files", "pro-lead-files", "pro-expense-receipts"]) {
      const keys = files.filter((f) => storeOf(f.entity) === bucket).map((f) => f.key);
      for (let n = 0; n < keys.length; n += 100) { const { error } = await fileBucket(db, bucket).remove(keys.slice(n, n + 100), { strict: true }); if (error) throw new Error(`Storage ${bucket}: ${error.message}`); }
    }
    await own.accountDeleted({ owner: person, person });
    for (const { owner } of found === "none" ? [] : found.rows) if (owner !== person) await all.get(all.idFromName(owner)).accountDeleted({ owner, person });
    await forgetInIndex(person);
  };
  await forget();
  return () => forget().catch((error) => console.error("[account-deletion] businesses", error instanceof Error ? error.message : error));
}
