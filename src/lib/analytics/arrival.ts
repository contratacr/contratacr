import { esNavegadorAutomatizado } from "./trafico-automatizado";

// One more arrival for the day and the ad, without knowing whose: only the three utm_* values of the address travel.
// Nothing is kept on the device, so a reload or «back» is told apart by how the browser says it got here.
let counted = false;
export function countArrival(): void {
  if (counted || typeof window === "undefined") return;
  counted = true;
  try {
    const params = new URLSearchParams(window.location.search);
    const source = params.get("utm_source");
    if (!source || esNavegadorAutomatizado()) return;
    const how = (performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined)?.type;
    if (how === "reload" || how === "back_forward") return;
    const body = JSON.stringify({ source: source.slice(0, 80), campaign: (params.get("utm_campaign") ?? "").slice(0, 80), content: (params.get("utm_content") ?? "").slice(0, 80) });
    void fetch("/api/analytics/arrival", { method: "POST", headers: { "Content-Type": "application/json" }, body, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch { /* the count never affects the page */ }
}
