"use client";
import { useEffect, useState } from "react";
import { useSiteFeatures } from "@/components/site-features";
import { esLaPantallaDelAsistente } from "@/lib/asistente/eventos";

/**
 * Instant answer to a tap on any internal link (owner 2026-12-10: «muy lento clickear la categoría y que reaccione»).
 * Some pages wait for their data before the first byte, so nothing changed for a couple of seconds. The tapped link is
 * marked at once (data-ccr-tapped, globals.css) and a thin bar runs at the top until the address changes. Directory on
 * only. It never blocks or replaces the navigation.
 */
export const NAVIGATING = "ccr:navigating";

/**
 * Turns the bar on for a screen change made by code instead of a tap on a link. It returns the destination, so it wraps
 * the call: `router.push(withBar(href))`, `window.location.assign(withBar(href))`. Nothing shows when the destination is
 * this same screen or another site (the bar would run with nothing arriving). The event carries the destination: a search
 * also gets its loading frame at once (SearchPendingScreen).
 */
export function withBar(href: string): string {
  if (typeof window !== "undefined") {
    const to = new URL(href, window.location.href);
    if (to.origin === window.location.origin && to.pathname + to.search !== window.location.pathname + window.location.search) window.dispatchEvent(new CustomEvent(NAVIGATING, { detail: { href: to.href } }));
  }
  return href;
}

export function TapFeedback() {
  const on = useSiteFeatures().directorySections.length > 0;
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!on) return;
    let tapped: HTMLElement | null = null;
    let timer = 0;
    const stop = () => {
      window.clearInterval(timer);
      tapped?.removeAttribute("data-ccr-tapped");
      tapped = null;
      setBusy(false);
    };
    /** Shows the bar for a screen change that is not a tap on a link (the card over the map). */
    const run = () => {
      stop();
      const from = window.location.href;
      const started = Date.now();
      setBusy(true);
      timer = window.setInterval(() => { if (window.location.href !== from || Date.now() - started > 8000) stop(); }, 100);
    };
    const onClick = (e: MouseEvent) => {
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as HTMLElement | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download")) return;
      // Filters are not a trip to another screen: they only tick (owner 2026-12-10: no shrinking or bar).
      if (a.hasAttribute("data-chip") || a.hasAttribute("data-en-su-lugar") || a.closest("[data-filter-group]")) return;
      // A link that opens something here instead of travelling (the app's Profesionales tab opens the search panel): no
      // address change would ever turn the bar off. preventDefault is no sign of it: every <Link> calls it.
      if (a.hasAttribute("data-no-tap-bar")) return;
      // A map pin without a mouse opens its mini-card; the card starts the bar itself when it travels (places-map.tsx).
      if (a.classList.contains("ccr-pin") && !window.matchMedia("(hover: hover)").matches) return;
      const to = new URL(a.href, window.location.href);
      // Only another screen of this site: not a phone/WhatsApp link, not an anchor or the same page.
      if (to.origin !== window.location.origin || to.pathname.startsWith("/api/")) return;
      if (to.pathname + to.search === window.location.pathname + window.location.search) return;
      // On a computer a link to the assistant opens its window here (asistente/lanzador.tsx): nothing travels.
      if (esLaPantallaDelAsistente(to.pathname) && window.matchMedia("(min-width: 1024px)").matches) return;
      stop();
      const from = window.location.href;
      const started = Date.now();
      // A name split in two links (InlineIdentityName: the text and its last word with the seal) answers as ONE name:
      // the whole name dims, never only the half that was pressed (owner 2026-12-16).
      tapped = (a.closest("[data-identity-name-text]") as HTMLElement | null) ?? a;
      tapped.setAttribute("data-ccr-tapped", "");
      setBusy(true);
      timer = window.setInterval(() => { if (window.location.href !== from || Date.now() - started > 8000) stop(); }, 100);
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("pageshow", stop);
    window.addEventListener(NAVIGATING, run);
    return () => { document.removeEventListener("click", onClick, true); window.removeEventListener("pageshow", stop); window.removeEventListener(NAVIGATING, run); stop(); };
  }, [on]);
  return busy ? <div className="ccr-tap-bar" aria-hidden="true" /> : null;
}
