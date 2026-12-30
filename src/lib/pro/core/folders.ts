import type { createAdminClient } from "@/lib/supabase/admin";

// The folders of the library of a business, which stay in the database, and what somebody may do in each one by what they were given (folder-access.ts).

export type Db = Pick<ReturnType<typeof createAdminClient>, "from">;
type Folder = { name: string; parent: string | null; archived: boolean };
export type Folders = ReadonlyMap<string, Folder>;
export type Given = { folderId: string; level: "view" | "edit" };
const PAGE = 1000, DEEP = 12;

export async function folderNames(db: Db, owner: string): Promise<Folders> {
  const all = new Map<string, Folder>();
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await db.from("pro_company_folders").select("id,parent_id,name,archived").eq("owner_id", owner).order("id").range(from, from + PAGE - 1); if (error) throw new Error("folders unavailable");
    for (const f of data as { id: string; parent_id: string | null; name: string; archived: boolean }[]) all.set(f.id, { name: f.name, parent: f.parent_id, archived: f.archived }); if (data.length < PAGE) return all;
  }
}
/** What was given of a folder counts for the ones inside it (pro_company_folder_level). */
export function levelIn(folders: Folders, given: Given[], folder: string): Given["level"] | null {
  let best: Given["level"] | null = null, at: string | null = folder;
  for (let n = 0; at !== null && n < DEEP; n++) { const f = folders.get(at); if (!f) break; const g = given.find((x) => x.folderId === at); if (g?.level === "edit") return "edit"; best ??= g?.level ?? null; at = f.parent; }
  return best;
}
export const minesOf = (folders: Folders, given: Given[]) => given.flatMap(({ folderId, level }) => { const f = folders.get(folderId); return f && !f.archived ? [{ id: folderId, name: f.name, level, archived: false }] : []; }).sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase(), "es") || (a.id < b.id ? -1 : 1));
