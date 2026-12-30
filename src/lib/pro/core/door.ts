import { createAdminClient } from "@/lib/supabase/admin";
import { AGAIN, MOVING, refused } from "./place-say";
import { accountAt, homeOf, livesThere, onItsWay } from "./place-today";
import { placeOf, WAITING } from "./routes";
<<<<<<< HEAD
import { inItsObject } from "./role-today";
import { coreAll, coreOn } from "./switch";
=======
import { coreOn } from "./switch";
import { proName } from "../moved";
>>>>>>> 2e0a24891acfd0b51317bc35a8403d9c7f486182

/** They ask the object by themselves (assistant-today.ts, work-tracking-today.ts); what is left in their hand is for the account and its settings. */
const BY_THEMSELVES = new Set(["/api/pro/assistant", "/api/pro/work-tracking"]);
type Db = ReturnType<typeof createAdminClient>;
/** The ones whose business is in its object: the same request does not ask it twice, and does not change its mind half way. */
const THERE = new WeakSet<object>();
/** Whether what this client reads and writes of a business is in its object. For the routes that have two ways of doing the same thing. */
export const inObject = (db: Db): boolean => coreAll() || (coreOn() && THERE.has(db));
/** Another face of the same client, so that nobody else that has it in hand takes it for one of an object. */
function there(db: Db): Db {
  const face = new Proxy(db, { get(target, name) { const value = Reflect.get(target, name, target) as unknown; return typeof value === "function" ? value.bind(target) : value; } }); THERE.add(face); return face;
}

/** With what a route of /api/pro reads and writes its business: the database or its object, each one where it is. With the switch off, the same client as always. */
export async function businessDb(today: Db, owner: string): Promise<Db> {
  if (!coreOn()) return today;
  const { businessDatabase, closedDatabase } = await import("./database"); if (coreAll()) return businessDatabase(today, owner);
  const at = await accountAt(owner); if (!at) return closedDatabase(today);
  const db = (await import("./database-mixed")).mixedDatabase(today, owner, at); if (livesThere(at.home)) THERE.add(db);
  return db;
}
/** The same, by the path that was asked; an answer when that route cannot work now with that business (routes.ts). */
export async function routeDb(today: Db, owner: string, req: Request): Promise<Db | Response> {
  if (!coreOn()) return today;
<<<<<<< HEAD
  const path = new URL(req.url).pathname.replace(/\/$/, ""), place = placeOf(path);
  if (place !== "object" && place !== "waits") return today;
  if (coreAll()) return BY_THEMSELVES.has(path) ? today : place === "waits" ? waiting(req) : businessDb(today, owner);
  const at = await accountAt(owner); if (!at) return refused(req, AGAIN);
  const writing = !["GET", "HEAD"].includes(req.method);
  if (place === "waits" && livesThere(at.home)) return waiting(req);
  if (writing && onItsWay(at.home)) return refused(req, MOVING, { code: "business_moving" });
  if (place === "waits") return (await import("./database-mixed")).keptDatabase(today, owner, at, writing);
  return BY_THEMSELVES.has(path) ? (livesThere(at.home) ? there(today) : today) : businessDb(today, owner);
=======
  const path = proName(new URL(req.url).pathname.replace(/\/$/, "")), place = placeOf(path);
  if (BY_THEMSELVES.has(path)) return today;
  return place === "waits" ? null : place === "object" ? businessDb(today, owner) : today;
>>>>>>> 2e0a24891acfd0b51317bc35a8403d9c7f486182
}
/** In a route that asks the object: for what it has that is not in it (the products of the catalogue). */
export const outside = (db: Db): Db => (coreOn() ? createAdminClient() : db);
export const waiting = (req: Request) => refused(req, WAITING);
/**
 * For what writes the rows of a business by itself, without an account or outside of /api/pro: only while that business is in the database and still. Null: it goes on.
 */
export async function onlyInBase(owner: string, req: Request): Promise<Response | null> {
  if (!coreOn()) return null;
  const home = await homeOf(owner); return !home ? refused(req, AGAIN) : home === "base" ? null : home === "object" ? waiting(req) : refused(req, MOVING, { code: "business_moving" });
}
export { inItsObject };
