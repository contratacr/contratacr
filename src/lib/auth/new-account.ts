const KEY = "ccr:new-professional-account";

/** Set right before the registration opens the panel; the panel says once that the account is ready. */
export function markNewAccount() {
  try { sessionStorage.setItem(KEY, "1"); } catch { /* the panel opens without the notice */ }
}
export function isNewAccount(): boolean {
  try { return typeof window !== "undefined" && sessionStorage.getItem(KEY) === "1"; } catch { return false; }
}
export function clearNewAccount() {
  try { sessionStorage.removeItem(KEY); } catch { /* nothing to clear */ }
}
