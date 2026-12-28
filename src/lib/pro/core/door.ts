import { createAdminClient } from "@/lib/supabase/admin";
import { placeOf } from "./routes";
import { coreOn } from "./switch";

/** They ask the object by themselves (assistant-today.ts, work-tracking-today.ts); what is left in their hand is for the account and its settings. */
const BY_THEMSELVES = new Set(["/api/pro/assistant", "/api/pro/work-tracking"]);
type Db = ReturnType<typeof createAdminClient>;
/** With what a route of /api/pro reads and writes its business. With the switch off, the same client as always. */
export const businessDb = async (today: Db, owner: string): Promise<Db> => (coreOn() ? (await import("./database")).businessDatabase(today, owner) : today);
/** The same, by the path that was asked; null when that route cannot work with the switch on (routes.ts). */
export async function routeDb(today: Db, owner: string, req: Request): Promise<Db | null> {
  if (!coreOn()) return today;
  const path = new URL(req.url).pathname.replace(/\/$/, ""), place = placeOf(path);
  if (BY_THEMSELVES.has(path)) return today;
  return place === "waits" ? null : place === "object" ? businessDb(today, owner) : today;
}
/** In a route that asks the object: for what it has that is not in it (the products of the catalogue). */
export const outside = (db: Db): Db => (coreOn() ? createAdminClient() : db);
export const waiting = () => Response.json({ error: "Esta parte no está disponible por ahora. Intente más tarde." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
