import { createHash } from "node:crypto";
import { queryArea } from "@/lib/data-d1";
import { EDAD_MS, dejarMarca } from "./sanciones-copia";

// Files that the team holds back (docs/infra/archivos-retenidos-d1.md): the only file that looks at their copy. Off unless HELD_FILES_D1_SYNC and
// HELD_FILES_D1_READ are 1, and `scope` in D1 is `all`.
//  · D1 only ever says "none of these is held back". One that is, a mark, a copy that is old or incomplete, or D1 with doubts: the database is asked, as always.
//  · It gives no permission: whoever calls has already checked who may see the conversation or the case.
//  · Before a file is held back, `marcarArchivo` leaves a mark: from then on the database decides about it, whether the copy knows it yet or not.

/** As in the view of 915. */
const cual = (bucket: string, path: string) => createHash("sha256").update(`${bucket}/${path}`).digest("hex");

/** True: none of them is held back. False: ask the database. */
export async function ningunoRetenido(bucket: string, paths: readonly string[]): Promise<boolean> {
  const ids = JSON.stringify([...new Set(paths)].map((path) => cual(bucket, path))), ahora = Date.now();
  const r = await queryArea("retenidos", "held files", [
    { sql: "select 1 from copy_state s where s.area='retenidos' and s.k='scope' and s.v='all' and exists(select 1 from copy_state f where f.area='retenidos' and f.k='fresh_at' and cast(f.v as integer)>=?1)", args: [ahora - EDAD_MS] },
    { sql: "select 1 from held_files where id in(select value from json_each(?1)) limit 1", args: [ids] },
    { sql: "select 1 from held_file_stops where id in(select value from json_each(?1)) and until>?2 limit 1", args: [ids, ahora] },
  ]);
  return !!r && r[0]?.length === 1 && r[1]?.length === 0 && r[2]?.length === 0;
}

/** BEFORE a file is held back or given back. False: D1 did not confirm it; the decision must not be saved as if it were already seen everywhere. */
export async function marcarArchivo(bucket: string, path: string): Promise<boolean> {
  if (process.env.HELD_FILES_D1_SYNC !== "1" && process.env.HELD_FILES_D1_READ !== "1") return true;
  return dejarMarca("held_file_stops", [cual(bucket, path)]);
}
