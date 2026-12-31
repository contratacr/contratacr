type LinkWindow = Window & { __ccrAppLinkPending?: string; __ccrLaunchHandled?: boolean };

export function appLinkPathname(path: string) {
  return path.split(/[?#]/)[0].replace(/^\/es(?=\/|$)/, "").replace(/\/+$/, "") || "/";
}

/** Keep the document covered even if a native splash timer has elapsed. */
export function setAppLinkPending(path?: string) {
  const state = window as LinkWindow;
  if (path) state.__ccrAppLinkPending = path;
  else delete state.__ccrAppLinkPending;
  document.documentElement.classList.toggle("ccr-app-link-pending", Boolean(path));
  window.dispatchEvent(new Event("ccr-app-link-pending"));
}

// Runs after native detection in <head>, before streaming or hydration can
// reveal the configured start page. A new document must resolve its launch URL
// even when WKWebView restores session data from a previous process.
// A page opened from another page of the site is not a launch: the app was already open, so there is no launch link to wait for.
// Covering those too flashed the logo on every full page load (owner 2026-12-23).
// A page reached by going back or forward keeps the referrer it was first written with, often none, and «Volver a ContrataCR» flashed
// the logo (owner 2026-12-31). It is not covered, but it still asks for the launch link: the web view may be restoring an old process.
export const APP_LINK_PREPAINT = `if(document.documentElement.classList.contains("ccr-native-app")){var v=window.performance&&performance.getEntriesByType&&performance.getEntriesByType("navigation")[0];if(document.referrer.indexOf(location.origin+"/")===0)window.__ccrLaunchHandled=true;else if(v&&v.type==="back_forward"&&history.length>1)window.__ccrLaunchQuiet=true;else{window.__ccrAppLinkPending="resolving-launch";document.documentElement.classList.add("ccr-app-link-pending")}}`;
export const APP_LINK_COVER_CSS = `#ccr-app-link-cover{display:none}html.ccr-app-link-pending #ccr-app-link-cover{display:flex;position:fixed;inset:0;z-index:2147483647;flex-direction:column;align-items:center;justify-content:center;background:#f4f7fa;color:#162543}html.ccr-app-link-pending body{overflow:hidden}`;
