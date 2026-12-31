import { askCore } from "./client";
import { folderNames, levelIn, type Db, type Given } from "./folders";
import { inItsObject } from "./role-today";
import { sessionToday } from "./session-today";

/** Whether whoever is signed in reaches all of that (pro_company_folder_gate). `null`: that business is in the database, and its function says it. It throws when it is not known. */
export async function mayOpen(db: Db, owner: string, folders: string[], files: string[], level: Given["level"]): Promise<boolean | null> {
  const there = await inItsObject(owner); if (there === null) throw new Error("It is not known where the business is"); if (!there) return null;
  if (!folders.length && !files.length) return false;
  const [r, all, of] = await Promise.all([askCore(sessionToday, { owner, command: "library.mine" }), folderNames(db, owner), files.length ? db.from("pro_company_files").select("id,folder_id").eq("owner_id", owner).in("id", files) : { data: [], error: null }]);
  if (!r.ok) { if (r.code === "42501" || r.code === "signed_out") return false; throw new Error("The business did not answer"); } if (of.error) throw new Error("files unavailable");
  const given = (r.value as { items: Given[] }).items, where = new Map((of.data as { id: string; folder_id: string | null }[]).map((f) => [f.id, f.folder_id]));
  return [...folders, ...files.map((f) => where.get(f) ?? null)].every((f) => { const mine = f === null ? null : levelIn(all, given, f); return mine === "edit" || (mine === "view" && level === "view"); });
}
