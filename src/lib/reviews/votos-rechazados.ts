import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { settleArea } from "@/lib/data-d1";
import { database } from "@/lib/data-d1/copy";
import { LED } from "@/lib/data-d1/tables";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";

// A vote or a reaction that was said to be saved, and that Supabase refused when it arrived (docs/infra/escrituras-d1.md, section 12). It is noted when it is refused
// (data-d1/first.ts), and the job of every minute tells whoever marked it, once. One that arrives leaves no note. The same for a change of a list of businesses (`list`).
const TANDA = 20, /** About six hours. */ INTENTOS = 16;
type Nota = { owner: string; kind: "place" | "pro" | "list"; review_id: string; k: string; at: number; tries: number };

/** Whose review it was. Null: the database did not say. */
async function deQuien(admin: SupabaseClient, n: Nota): Promise<{ nombre: string | null; link: string } | null> {
  if (n.kind === "list") {
    // One that never arrived has no name here.
    const { data, error } = await admin.from("dir_saved_lists").select("name").eq("id", n.review_id).eq("owner_id", n.owner).eq("status", "active").maybeSingle();
    return error ? null : { nombre: (data?.name as string | undefined) || null, link: "/listas" };
  }
  const pro = n.kind === "pro", nadie = { nombre: null, link: "/buscar" };
  const { data: r, error } = await admin.from(pro ? "reviews" : "dir_reviews").select(pro ? "professional_id" : "place_id").eq("id", n.review_id).maybeSingle();
  if (error) return null;
  const id = (r as unknown as Record<string, string> | null)?.[pro ? "professional_id" : "place_id"];
  if (!id) return nadie;
  const { data, error: otro } = await admin.from(pro ? "professionals" : "dir_places").select(pro ? "slug,business_name" : "slug,name").eq("id", id).maybeSingle();
  if (otro) return null;
  const x = data as unknown as { slug?: string | null; business_name?: string | null; name?: string | null } | null;
  if (!x?.slug) return nadie;
  return { nombre: (pro ? x.business_name : x.name) || null, link: pro ? `/profesionales/${x.slug}?tab=resenas#resenas` : `/negocios/${encodeURIComponent(x.slug)}#resenas` };
}

/** How many people were told. */
export async function contarVotosRechazados(admin: SupabaseClient, ahora = Date.now()): Promise<number> {
  const db = await database();
  if (!db) return 0;
  let contados = 0;
  const { results } = await db.prepare("select owner,kind,review_id,k,at,tries from refused_votes where next<=?1 order by at limit ?2").bind(ahora, TANDA).all<Nota>();
  for (const n of results) {
    const mia = await db.prepare("update refused_votes set tries=tries+1,next=?4+min(1800000,60000*(1<<min(tries,5))) where owner=?1 and kind=?2 and review_id=?3 and next<=?4").bind(n.owner, n.kind, n.review_id, ahora).run() as { meta?: { changes?: number } };
    if (!mia.meta?.changes || !await settleArea(n.kind === "list" ? "guardados" : "votos", [n.owner])) continue;
    const quitar = () => db.prepare("delete from refused_votes where owner=?1 and kind=?2 and review_id=?3").bind(n.owner, n.kind, n.review_id).run();
    // Marked again since then, and it arrived. The database says: the copy may be off, or behind.
    const [table, ...key] = JSON.parse(n.k) as [string, ...string[]], lista = n.kind === "list", columns = LED[lista ? "guardados" : "votos"]!.tables[table]!;
    let marca = admin.from(table).select(columns[0]!);
    columns.forEach((c, i) => { marca = marca.eq(c, key[i]!); });
    if (table === "dir_review_helpful_votes") marca = marca.eq("active", true);
    if (table === "dir_saved_lists") marca = marca.eq("owner_id", n.owner);
    if (table === "dir_saved_list_items") marca = marca.is("removed_at", null);
    const { data: esta, error } = await marca.limit(1);
    if (error) continue;
    if (!esta.length) {
      const de = await deQuien(admin, n);
      if (!de || !await avisarNoSeGuardo(admin, { que: lista ? "lista" : "voto", llave: `${lista ? "lista" : "voto"}:${n.kind}:${n.review_id}:${n.at}`, userId: n.owner, ...de })) {
        if (n.tries >= INTENTOS) await quitar();
        continue;
      }
      contados++;
    }
    await quitar();
  }
  return contados;
}
