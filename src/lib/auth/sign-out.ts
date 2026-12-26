import { recheckMySessions } from "@/lib/session/recheck";
import { createClient } from "@/lib/supabase/client";
import { clearStoredMode } from "@/hooks/use-mode";
import { rutaConIdioma } from "@/lib/prefijo-de-idioma";
import { clearProBrowserStorage } from "@/lib/pro/browser-storage-cleanup";
import { borrarHistorialAsistente } from "@/lib/directory/assistant-history";
import { borrarBorradorDeRegistro } from "@/lib/auth/registro-borrador";
import { borrarConversacionDeVisitante } from "@/lib/asistente/conversacion";
import { clearDashboardCache } from "@/lib/dashboard-prefetch-cache";
import { clearConversationsCache } from "@/lib/direct-chat/conversations-cache";

// Module-level flag, shared across the whole client bundle — the navbar AND every
// protected page import this same instance. It's set the INSTANT a sign-out begins
// so a page's "no user → /login" guard (which fires the moment `signOut` nulls the
// session, BEFORE the home redirect lands) is suppressed. Without it, logging out
// from the navbar account menu briefly FLASHES /login before redirecting to home.
let _signingOut = false;
const SIGN_OUT_PREP_TIMEOUT_MS = 2_500;

export type AccountSignOutDetail = {
  waitUntil(work: Promise<unknown>): void;
};

/** True while a sign-out is in flight — protected pages check this before bouncing
 *  an absent user to /login, so the logout goes STRAIGHT to home (no /login flash). */
export function isSigningOut() {
  return _signingOut;
}

export async function waitForAccountSignOutWork(
  dispatch: (detail: AccountSignOutDetail) => void,
  timeoutMs = SIGN_OUT_PREP_TIMEOUT_MS,
) {
  const pending: Promise<unknown>[] = [];
  dispatch({
    waitUntil(work) {
      pending.push(Promise.resolve(work));
    },
  });
  if (pending.length === 0) return;
  await Promise.race([
    Promise.allSettled(pending),
    new Promise((resolve) => setTimeout(resolve, timeoutMs)),
  ]);
}

/** Gives native integrations a bounded chance to revoke account-specific
 * credentials while the authenticated session is still valid. */
export async function prepareForAccountSignOut() {
  await waitForAccountSignOutWork((detail) => {
    window.dispatchEvent(new CustomEvent("contratacr:signing-out", { detail }));
  });
}

/** Sign out and go straight to the locale home. ONE flow (16-dic-2026):
 *  1. the «Cerrando sesión…» overlay goes up first (the `contratacr:signing-out`
 *     event, dispatched synchronously by `prepareForAccountSignOut`);
 *  2. account storage and the session caches are cleared;
 *  3. `signOut` (`scope: "local"`: the client session ends at once);
 *  4. ONE hard `location.replace` to "/" (logout isn't kept in history).
 *  The overlay is never shown again on the home page: the browser keeps the
 *  overlay frame until the home paints, so it appears once and lands on "/". */
export async function signOutToHome(locale: string, options?: { accountDeletion?: "completed" | "pending" }) {
  _signingOut = true;
  // Overlay first: the event fires inside this call, before any await.
  const preparing = prepareForAccountSignOut();
  clearStoredMode();
  // The directory assistant's conversations stay with the account that wrote them.
  borrarHistorialAsistente();
  borrarBorradorDeRegistro();
  borrarConversacionDeVisitante();
  // Pro drafts, unconfirmed-write journals and unsent upload bytes never outlive
  // the session on this device (bounded wait for the recovery databases).
  await Promise.all([clearProBrowserStorage(), preparing, recheckMySessions()]);
  clearDashboardCache();
  clearConversationsCache();
  try {
    await createClient().auth.signOut({ scope: "local" });
  } catch {
    /* even if the network call fails, the local session is cleared — go home anyway */
  }
  const query = options?.accountDeletion ? `?accountDeletion=${options.accountDeletion}` : "";
  // Straight to "/" (not /es, which 308s to / and loaded twice — 15-nov-2026).
  window.location.replace(`${rutaConIdioma(locale, "/")}${query}`);
}
