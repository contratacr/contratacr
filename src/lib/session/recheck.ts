/**
 * The browser side of /api/auth/session-recheck: call it and wait BEFORE signing out or changing the password or the second factor. Nothing while
 * the sessions are not in D1. Never throws and never holds the person back: without it, the change is seen when the copy has it.
 */
export async function recheckMySessions(): Promise<void> {
  if (typeof document === "undefined" || !document.querySelector?.('meta[name="ccr-sesion-d1"]')) return;
  try {
    await fetch("/api/auth/session-recheck", { method: "POST", cache: "no-store", keepalive: true, signal: AbortSignal.timeout(2_000) });
  } catch { /* the copy has it in a minute */ }
}
