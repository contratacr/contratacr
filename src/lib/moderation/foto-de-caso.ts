import type { createAdminClient } from "@/lib/supabase/admin";
import { casosConFoto, casosSinFoto } from "@/lib/moderation/foto-de-caso-reglas";

type Db = ReturnType<typeof createAdminClient>;

/** Staff already took this photo down: asking again only finishes what was left undone. */
export async function fotoYaRetirada(db: Db, id: string, url: unknown): Promise<boolean> {
  if (typeof url !== "string" || !url) return false;
  const { data } = await db.from("moderation_photo_holds").select("url").eq("professional_id", id).eq("url", url).eq("active", true).maybeSingle();
  return !!data;
}

/**
 * The public profile paints the success stories (`portfolio_items`), and `admin_portfolio_action` only edits the short photo list
 * (`portfolio_urls`). This takes the photo out of the stories too, or puts it back. False when it could not be saved.
 */
export async function moverFotoEnCasos(db: Db, id: string, url: string, volver: boolean): Promise<boolean> {
  const { data, error } = await db.from("professionals").select("portfolio_items").eq("id", id).maybeSingle();
  if (error || !data) return false;
  const antes = (data as { portfolio_items?: unknown }).portfolio_items;
  const despues = volver ? casosConFoto(antes, url) : casosSinFoto(antes, url);
  if (!despues) return true;
  const { error: fallo } = await db.from("professionals").update({ portfolio_items: despues } as never).eq("id", id);
  return !fallo;
}
