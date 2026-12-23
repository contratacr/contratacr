/**
 * A filter, sort or zone changed the list in place (owner 2026-12-22): the old cards stayed with no sign until the new ones
 * arrived whole. `withPendingResults(href)` wraps the address given to router.replace; SearchResultsLayout answers by
 * dimming the cards that are there, which stay until the new ones replace them (never a page of skeletons). Another screen's address, or the same one, does nothing.
 */
export const RESULTS_PENDING = "ccr:results-pending";
export function withPendingResults(href: string): string {
  const to = new URL(href, window.location.href);
  const query = (u: { search: string }) => { const p = new URLSearchParams(u.search); p.sort(); return p.toString(); };
  if (to.pathname !== window.location.pathname || query(to) !== query(window.location)) window.dispatchEvent(new Event(RESULTS_PENDING));
  return href;
}
