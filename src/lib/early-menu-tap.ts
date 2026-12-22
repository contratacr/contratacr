/**
 * The ☰ tapped before the page answers. On a slow phone the page is painted seconds before React attaches its handlers,
 * and that first tap was lost: the menu never opened (QA 2026-12-22). A small inline script (root layout) remembers the
 * last tap on a menu button, and the navbar opens the menu once as soon as it can. A tap anywhere else forgets it, and an
 * old one is ignored, so the menu never opens by surprise.
 */
const MENU_BUTTONS = "[data-ccr-menu-burger],[data-ccr-brand-menu],[data-quick-nav-menu]";
const MAX_AGE_MS = 20_000;

type EarlyTap = { button: HTMLElement; at: number };
type TapWindow = { __ccrEarlyMenuTap?: EarlyTap | "ready" | null };

export const EARLY_MENU_TAP_SCRIPT = `(function(w,d){d.addEventListener("click",function(e){if(w.__ccrEarlyMenuTap==="ready")return;var b=e.target&&e.target.closest&&e.target.closest("${MENU_BUTTONS}");w.__ccrEarlyMenuTap=b?{button:b,at:Date.now()}:null},true)})(window,document)`;

/** Called once the navbar listens: from here on taps work by themselves. */
export function replayEarlyMenuTap(): void {
  const w = window as unknown as TapWindow;
  const tap = w.__ccrEarlyMenuTap;
  w.__ccrEarlyMenuTap = "ready";
  if (!tap || tap === "ready" || Date.now() - tap.at > MAX_AGE_MS) return;
  // After every effect of this commit: some screens mount two navbars, and React may already have answered the tap itself.
  window.setTimeout(() => {
    if (tap.button.isConnected && !document.querySelector(".ccr-menu-completo.ccr-menu-abierto")) tap.button.click();
  }, 0);
}
