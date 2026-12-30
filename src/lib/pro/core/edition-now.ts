import type { createAdminClient } from "@/lib/supabase/admin";
import type { EditionNow } from "./core";

// What a business is (its edition) and which modules it has is decided in the database, where the menu, the inventory and the site look at it. The object has a copy, to judge what its
// team may do: when it changes, it is told (docs/infra/negocio-en-objetos.md, section 7).

type Db = Pick<ReturnType<typeof createAdminClient>, "from">;
export async function editionNow(db: Db, owner: string): Promise<EditionNow> {
  const [e, m] = await Promise.all([db.from("pro_workspace_editions").select("edition,tier,active,revision").eq("owner_id", owner).maybeSingle(), db.from("pro_workspace_modules").select("module,enabled,source,revision,updated_at").eq("owner_id", owner)]); if (e.error || m.error) throw new Error("edition unavailable");
  const modules = (m.data as { module: string; enabled: boolean; source: string; revision: number; updated_at: string }[]).map((r) => ({ module: r.module, enabled: r.enabled, source: r.source, revision: r.revision, updatedAt: Date.parse(r.updated_at) }));
  // Every change adds one to one of them, so a later one has more.
  return { edition: e.data?.edition ?? "servicios", tier: e.data?.tier ?? "basico", active: e.data?.active ?? true, seen: modules.reduce((n, r) => n + r.revision, e.data?.revision ?? 0), modules };
}
