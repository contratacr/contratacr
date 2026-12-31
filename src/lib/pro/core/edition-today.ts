import { createAdminClient } from "@/lib/supabase/admin";
import { businesses } from "./client";
import type { EditionNow } from "./core";
import { editionNow } from "./edition-now";
import { homeOf, livesThere, onItsWay } from "./place-today";
import { mayInBusiness } from "./role-today";
import { coreAll, coreOn } from "./switch";

/** Before it changes. `role`: whoever asks may not, by what they are in the object; the rows of the team that stayed behind may be old. */
export async function mayChooseEdition(db: ReturnType<typeof createAdminClient>, person: string, owner: string): Promise<"base" | "object" | "role" | "moving" | "unknown"> {
  if (!coreOn()) return "base"; const home = coreAll() ? "object" : await homeOf(owner); if (!home) return "unknown"; if (home === "base") return "base"; if (onItsWay(home)) return "moving";
  if (person === owner) return "object"; const may = await mayInBusiness(db, person, owner, "settings.write"); return may === "yes" ? "object" : may === "no" ? "role" : "unknown";
}
/** The object of a business that is there hears what the database says now. False: it did not answer, and it has to be said again. */
export async function tellEdition(owner: string): Promise<boolean> {
  const home = coreAll() ? "object" : await homeOf(owner); if (!home) return false; if (!livesThere(home)) return true;
  const all = businesses(); if (!all) return false;
  try { await (all.get(all.idFromName(owner)) as unknown as { edition(v: { owner: string; now: EditionNow }): Promise<boolean> }).edition({ owner, now: await editionNow(createAdminClient(), owner) }); return true; } catch { return false; }
}
