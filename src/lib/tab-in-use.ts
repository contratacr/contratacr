// Is somebody using this tab? (Supabase budget, 2026-12-22, docs/infra/supabase-io-budget.md 2.8). One open realtime channel
// makes the database look for changes almost every second, so a tab left on a desk kept it working all day. A tab is in use
// while it is visible and somebody touched it in the last ten minutes; any touch puts it back in use at once.
export const IDLE_AFTER_MS = 10 * 60_000;
const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll", "focus"] as const;

type Doc = Pick<Document, "visibilityState" | "addEventListener" | "removeEventListener">;
type Win = Pick<Window, "addEventListener" | "removeEventListener" | "setTimeout" | "clearTimeout">;

/** Calls `onChange` with every change. Answers the current state and how to stop. Browser objects are parameters for the tests. */
export function watchTabInUse(onChange: (inUse: boolean) => void, doc: Doc = document, win: Win = window, now: () => number = Date.now) {
  let lastTouch = now();
  let idle = false;
  let timer: number | null = null;
  const visible = () => doc.visibilityState !== "hidden";
  const current = () => visible() && !idle;
  let told = current();
  const tell = () => { const value = current(); if (value !== told) { told = value; onChange(value); } };
  const check = () => {
    const left = lastTouch + IDLE_AFTER_MS - now();
    if (left > 0) { timer = win.setTimeout(check, left); return; }
    timer = null;
    idle = true;
    tell();
  };
  const touch = () => {
    lastTouch = now();
    if (timer === null) timer = win.setTimeout(check, IDLE_AFTER_MS);
    if (idle) { idle = false; tell(); }
  };
  const visibility = () => { if (visible()) touch(); tell(); };
  timer = win.setTimeout(check, IDLE_AFTER_MS);
  for (const name of ACTIVITY) win.addEventListener(name, touch, { passive: true, capture: true });
  doc.addEventListener("visibilitychange", visibility);
  return {
    inUse: current,
    stop: () => {
      if (timer !== null) win.clearTimeout(timer);
      for (const name of ACTIVITY) win.removeEventListener(name, touch, { capture: true });
      doc.removeEventListener("visibilitychange", visibility);
    },
  };
}
