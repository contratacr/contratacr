import { withPromiseTimeout } from "@/lib/promise-timeout";
import { proName } from "@/lib/pro/moved";
import type { SessionClaims } from "./local-verify";

// What a token does not say, from a small copy in D1 (docs/infra/sesion-en-d1.md): whether the session is still open and the account
// active, its second factor, and whether it is of the team. Small and without imports of the other copies: the middleware loads it.
// It only ever says YES, like local-verify.ts: everything else (off, old, incomplete, D1 down, a session it does not know, a closed or
// blocked account, an administrator, a second factor that is missing) is null, and the caller asks the accounts server as always.

/** The copy is not believed when it is older than this: the longest that a change made outside of the site can go unseen. */
export const MAX_AGE_MS = 3 * 60_000;
/** After a change made on the site, that person is asked about in Supabase for this long. Above MAX_AGE_MS plus what the change takes. */
export const STOP_MS = 10 * 60_000;
const READ_TIMEOUT_MS = 800, REST_MS = 30_000, WRITE_TIMEOUT_MS = 1_500;

type Statement = { bind(...values: unknown[]): Statement; first<T>(): Promise<T | null> };
type Database = { prepare(sql: string): Statement; batch(statements: Statement[]): Promise<unknown> };
export type KnownState = { /** Never "admin": the team is always asked about in Supabase. */ role: string | null; enrolled: boolean; onboarded: boolean; /** `doors` in D1 (0063): whether personAtDoor may use this answer. */ doors: string | null };

/** Off unless both are "1". Going back without a deployment: `scope` in D1. */
export const sessionCopyOn = () => process.env.SESSIONS_D1_SYNC === "1" && process.env.SESSIONS_D1_READ === "1";

/** The database of the Worker, without the package of the adapter: the middleware would carry all of it (a test compares the name). */
function database(): Database | null {
  const context = (globalThis as Record<symbol, unknown>)[Symbol.for("__cloudflare-context__")] as { env?: { DATOS_D1?: Database } } | undefined;
  return context?.env?.DATOS_D1 ?? null;
}
// As sourceHost (directory/d1/sync.ts), which writes it in the copy: without the port.
const source = () => new URL(process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").hostname;

// One statement, one moment: the state of the copy, the account, its session and its stop are never of different times.
const QUESTION = `select a.role role,a.enrolled enrolled,a.onboarded onboarded,(select v from copy_state where area='sesiones' and k='doors') doors from session_rows s join session_accounts a on a.id=s.user_id
 where s.id=?1 and s.user_id=?2 and a.is_disabled=0 and a.blocked=0 and a.role in('client','professional') and (a.enrolled=0 or ?3='aal2')
 and not exists(select 1 from session_stops x where x.user_id=?2 and x.until>?4)
 and (select count(*) from copy_state c where c.area='sesiones' and ((c.k='schema' and c.v='1') or (c.k='source' and c.v=?5) or (c.k='complete' and c.v='1')
  or (c.k='hold' and c.v='0') or (c.k='scope' and c.v='all') or (c.k='fresh_at' and cast(c.v as integer)>=?6)))=6`;

let restUntil = 0;
/** Tests only. */
export const resetSessionCopy = () => { restUntil = 0; };

/** The state of the session of a token that was ALREADY verified (local-verify.ts). Null: ask the accounts server. */
export async function knownState(claims: SessionClaims | null): Promise<KnownState | null> {
  const now = Date.now();
  if (!claims?.session_id || !sessionCopyOn() || now < restUntil) return null;
  try {
    const db = database();
    if (!db) return null;
    const row = await withPromiseTimeout(db.prepare(QUESTION).bind(claims.session_id.toLowerCase(), claims.sub.toLowerCase(), claims.aal, now, source(), now - MAX_AGE_MS)
      .first<{ role: string; enrolled: number; onboarded: number; doors: string | null }>(), READ_TIMEOUT_MS, "session copy: read timeout");
    return row && { role: row.role, enrolled: row.enrolled === 1, onboarded: row.onboarded === 1, doors: row.doors ?? null };
  } catch (error) {
    // D1 failed a moment ago: nobody waits for it now.
    restUntil = now + REST_MS;
    console.warn("[session-copy] not used", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return null;
  }
}

/**
 * BEFORE closing or blocking an account, or closing its sessions: from now on this person is asked about in Supabase, on every device, until the
 * copy has the change. True: done, or nobody reads the copy. False: D1 did not confirm it, and a grave change must not go on.
 */
export async function askSupabaseAbout(userId: string): Promise<boolean> {
  if (process.env.SESSIONS_D1_SYNC !== "1" && process.env.SESSIONS_D1_READ !== "1") return true;
  const db = database();
  if (!db) return true; // no Worker: nobody reads the copy either
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const now = Date.now();
      await withPromiseTimeout(db.batch([
        db.prepare("insert into session_stops(user_id,until) values(?1,?2) on conflict(user_id) do update set until=max(until,excluded.until)").bind(userId.toLowerCase(), now + STOP_MS),
        db.prepare("delete from session_stops where until<?1").bind(now),
      ]), WRITE_TIMEOUT_MS, "session copy: write timeout");
      return true;
    } catch (error) {
      // Migration 0031 is not there: the question above fails too.
      if (error instanceof Error && /no such table/i.test(error.message)) return true;
      console.error("[session-copy] not marked", error instanceof Error ? error.message.slice(0, 160) : "failed");
    }
  }
  return false;
}

/** Pages and routes that always ask the accounts server, whatever the copy says: the team, the account and its keys, identity, claims, payments and Pro. */
const ALWAYS_LIVE = /^\/(?:api\/(?:admin|pro|account|auth|register|internal|webhooks|integrations|quotes|privacy|add-cedula|cedula|cedula-available|verify-identity|verification|reclamos|appeals|negocio\/crear|projects\/proposals)|admin|dashboard\/pro|dashboard\/subcontratista|eliminar-cuenta|reset-password|olvide-contrasena|verificacion-de-identidad|pagar|login|registro|onboarding|continuar-perfil|completar-perfil)(?:\/|$)|^\/api\/(?:lugar|marca)\/[^/]+\/reclamo(?:\/|$)/;
/** A route that was moved is judged by its name of always, as the other gates do (lib/pro/moved.ts). */
export const isAlwaysLivePath = (pathWithoutLocale: string) => ALWAYS_LIVE.test(proName(pathWithoutLocale));
