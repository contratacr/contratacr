import { expect, type Page } from "playwright/test";

// Instant load and no flicker (owner rule 2026-11-29, AGENTS.md "Carga inmediata y sin parpadeos",
// docs/qa/carga-inmediata-2026-11-29.md). Any spec can call expectInstantLoad(page, url) on a new page:
// - nothing that painted goes visible -> hidden -> visible again in the first WINDOW_MS (double load, remount, refetch);
// - a skeleton shows at most once (never skeleton -> content -> skeleton);
// - no empty state ("No hay...", "Sin resultados"...) appears and then disappears when the data arrives.
// The monitor also records when the home hero headline and photo are first ready (used by carga-inmediata.spec.ts).

export const WINDOW_MS = 5_000; // shorter than the first slide change (6 s), so rotation is not counted as flicker
export const HERO_IMAGE_BUDGET_MS = 3_000; // from the first response byte, production build
const EMPTY_STATE = /\b(no hay|sin resultados|no se encontr|todav[ií]a no hay|a[uú]n no hay|no tiene)\b/i;

export type InstantLoadMonitor = {
  heroTitleFirstOpacity: number | null;
  heroTitleFirstAt: number | null;
  heroImageReadyAt: number | null;
  heroImageSrc: string | null;
  flickers: string[];
  emptySeen: string[];
  emptyNow: string[];
  skeletonRuns: number;
  done: boolean;
};

/** Samples every frame for WINDOW_MS: hero title/photo readiness, visible -> hidden -> visible nodes, skeleton re-entry, empty states. */
export async function installInstantLoadMonitor(page: Page) {
  await page.addInitScript(({ windowMs, emptySource }) => {
    const empty = new RegExp(emptySource, "i");
    const m = { heroTitleFirstOpacity: null, heroTitleFirstAt: null, heroImageReadyAt: null, heroImageSrc: null, flickers: [], emptySeen: [], emptyNow: [], skeletonRuns: 0, done: false } as {
      heroTitleFirstOpacity: number | null; heroTitleFirstAt: number | null; heroImageReadyAt: number | null; heroImageSrc: string | null;
      flickers: string[]; emptySeen: string[]; emptyNow: string[]; skeletonRuns: number; done: boolean;
    };
    (window as unknown as { __carga: typeof m }).__carga = m;
    const shown = (el: Element) => {
      const r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1 || r.bottom < 0 || r.top > innerHeight * 1.5) return 0;
      let opacity = 1;
      for (let e: Element | null = el; e; e = e.parentElement) {
        const s = getComputedStyle(e);
        if (s.display === "none" || s.visibility === "hidden") return 0;
        opacity *= Number(s.opacity);
      }
      return opacity;
    };
    // state per content key: 0 never seen, 1 visible, 2 visible then gone
    const state = new Map<string, number>();
    let skeletonWas = false;
    let skeletonOff = false;
    const start = performance.now();
    const frame = () => {
      const now = performance.now() - start;
      const title = [...document.querySelectorAll("[data-titular-portada]")].find((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== "none");
      if (title && m.heroTitleFirstOpacity === null) { m.heroTitleFirstOpacity = shown(title); m.heroTitleFirstAt = now; }
      const hero = [...document.querySelectorAll<HTMLImageElement>("[data-home-hero-slides] img, .ccr-hero-foto img")].find((img) => shown(img) > 0.5);
      if (hero && m.heroImageReadyAt === null && hero.complete && hero.naturalWidth > 1) {
        // From the first response byte, so a slow server (TTFB) is not counted as a slow hero.
        const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
        m.heroImageReadyAt = performance.now() - (nav?.responseStart ?? 0);
        m.heroImageSrc = hero.currentSrc;
      }
      const keys = new Set<string>();
      for (const el of document.querySelectorAll("main h1, main h2, main h3, [data-titular-portada], main img")) {
        if (keys.size > 60) break;
        const key = el.tagName === "IMG" ? `img:${(el as HTMLImageElement).currentSrc || (el as HTMLImageElement).getAttribute("src") || ""}` : `${el.tagName}:${(el.textContent ?? "").trim().slice(0, 80)}`;
        if (key.length < 6 || shown(el) < 0.05) continue;
        keys.add(key);
      }
      for (const key of keys) {
        if (state.get(key) === 2) m.flickers.push(`${Math.round(now)}ms ${key}`);
        state.set(key, 1);
      }
      for (const [key, s] of state) if (s === 1 && !keys.has(key)) state.set(key, 2);
      const skeleton = [...document.querySelectorAll("main .animate-pulse, main [data-skeleton], main [aria-busy='true']")].some((e) => shown(e) > 0.05);
      if (skeleton && !skeletonWas && skeletonOff) m.skeletonRuns += 1;
      if (!skeleton && skeletonWas) skeletonOff = true;
      skeletonWas = skeleton;
      // The <main> the person sees. While a page streams in, React keeps the coming content in a hidden container
      // (<div hidden id="S:0">) until it swaps it in; innerText of a node that is not rendered is its raw textContent,
      // so reading that one reported text nobody could see (2026-11-29, Pro Local 46295692524 on the list pages).
      const main = [...document.querySelectorAll("main")].find((m) => m.getClientRects().length > 0 && !m.closest("[hidden]"));
      const text = main ? (main as HTMLElement).innerText : "";
      const match = text.match(empty);
      m.emptyNow = match ? [match[0]] : [];
      if (match && !m.emptySeen.includes(match[0])) m.emptySeen.push(match[0]);
      if (now < windowMs) requestAnimationFrame(frame); else m.done = true;
    };
    requestAnimationFrame(frame);
  }, { windowMs: WINDOW_MS, emptySource: EMPTY_STATE.source });
}

export async function readInstantLoadMonitor(page: Page): Promise<InstantLoadMonitor> {
  await expect.poll(() => page.evaluate(() => (window as unknown as { __carga?: { done: boolean } }).__carga?.done ?? false), { timeout: WINDOW_MS + 15_000 }).toBe(true);
  return page.evaluate(() => (window as unknown as { __carga: InstantLoadMonitor }).__carga);
}

/** Asserts the no-flicker contract on a monitor already read. */
export function expectNoFlicker(m: InstantLoadMonitor) {
  expect(m.flickers, "content went visible -> hidden -> visible").toEqual([]);
  expect(m.skeletonRuns, "a skeleton came back after the content").toBe(0);
  expect(m.emptySeen.filter((e) => !m.emptyNow.includes(e)), "an empty state flashed before the data").toEqual([]);
}

/** Opens `url` with the monitor and asserts the no-flicker contract. Returns the monitor for extra checks. */
export async function expectInstantLoad(page: Page, url: string): Promise<InstantLoadMonitor> {
  await installInstantLoadMonitor(page);
  await page.goto(url, { waitUntil: "commit" });
  const m = await readInstantLoadMonitor(page);
  expectNoFlicker(m);
  return m;
}
