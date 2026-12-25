import { areaRead, queryArea } from "@/lib/data-d1";
import { liveSession } from "@/lib/session/gateway";
import { ownFail, ownJson } from "@/lib/session/own-rows";
import { createClient } from "@/lib/supabase/server";

// Whom a person contacted, from its copy in D1 (docs/infra/seguimientos-d1.md). Off unless FOLLOWUPS_D1_SYNC and FOLLOWUPS_D1_READ are 1.
// Every answer may be null: the caller then asks the database, as before. The copy has no permissions of its own: every query carries the
// account, taken from the session and checked live, or the hash of the cookie of this browser. Only for showing: what decides a write
// (answering, a review, no-response-server.ts) asks the database.
// Server only.

/** Without a limit the API of the database cuts by its own setting: a longer list is left to it. */
const MAX = 1000;
const OPEN = "status in('contacted','hire_intent')";
/** A moment as the copy keeps it. */
export const momentoDeLaCopia = (iso: string) => iso.replace(/\.?0*Z$/, "+00:00");

export const seguimientosEnCopia = () => areaRead("seguimientos");

/** Who is asking while the copy is read: the account, or null for a visitor. A closed account and a missing second factor get nothing.
 * `escribe`: before a contact that D1 saves first; neither does an account that no longer exists. */
export async function personaDelSeguimiento(req: Request, { escribe = false } = {}): Promise<{ userId: string | null } | Response> {
  const session = await liveSession(await createClient()).catch(() => undefined);
  if (session === undefined) return ownFail(503, undefined, req);
  if (!session) return { userId: null };
  if (session.disabled || (escribe && session.missing)) return ownFail(401, "Inicie sesión.", req);
  if ((session.role === "admin" || session.enrolled) && session.level !== "aal2") return ownJson({ error: "Complete la verificación en dos pasos.", code: "MFA_REQUIRED" }, 403);
  return { userId: session.user.id };
}

export type Pendiente = { followUp: Record<string, unknown> | null; count: number; /** This browser contacted somebody before it had this account. */ porReclamar: boolean };
/** The question that is due for this account, or for this browser when it has none. `hash`: that of its cookie, null without it. */
export async function seguimientoPendiente(who: { userId: string | null; hash: string | null }, now: string, since: string): Promise<Pendiente | null> {
  if (!who.userId && !who.hash) return null;
  const mine = who.userId ? "client_id=?1" : "client_id is null and visitor_hash=?1";
  const rows = await queryArea("seguimientos", "pendiente", [
    { sql: `select id,professional_id,professional_name,service_name,contact_method,status,contacted_at,count(*) over() n from contact_followup_rows where ${mine} and ${OPEN} and follow_up_at<=?2 and contacted_at>=?3 order by contacted_at desc limit 1`, args: [who.userId ?? who.hash, momentoDeLaCopia(now), momentoDeLaCopia(since)] },
    { sql: "select 1 from contact_followup_rows where client_id is null and visitor_hash=?1 limit 1", args: [who.userId ? who.hash : null] },
  ]);
  if (!rows) return null;
  const { n = 0, ...followUp } = rows[0]![0] ?? {};
  return { followUp: rows[0]!.length ? followUp : null, count: Number(n), porReclamar: rows[1]!.length > 0 };
}

/** Everybody this account contacted. */
export async function contactosDe(userId: string): Promise<{ professional_id: string; contacted_at: string }[] | null> {
  const rows = (await queryArea("seguimientos", "contactos", [{ sql: `select professional_id,contacted_at from contact_followup_rows where client_id=?1 limit ${MAX + 1}`, args: [userId] }]))?.[0];
  return rows && rows.length <= MAX ? (rows as { professional_id: string; contacted_at: string }[]) : null;
}
