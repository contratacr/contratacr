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
  /** Which skeleton came back (2026-12-01): every frame where a skeleton turns on after one was gone, with what it is. */
  skeletonEvents: SkeletonEvent[];
  /** The returns that cover the SAME area as an earlier skeleton (the real "loaded twice"); the rest are new sections. */
  skeletonSameArea: string[];
  done: boolean;
};

/** One skeleton element as recorded: a readable selector, its section and where it is on the page. */
export type SkeletonItem = { sel: string; area: string; kind: "skeleton" | "busy-button" | "busy-region"; rect: [number, number, number, number] };
export type SkeletonEvent = { at: number; items: SkeletonItem[] };

/** Samples every frame for WINDOW_MS: hero title/photo readiness, visible -> hidden -> visible nodes, skeleton re-entry, empty states. */
export async function installInstantLoadMonitor(page: Page) {
  await page.addInitScript(({ windowMs, emptySource }) => {
    const empty = new RegExp(emptySource, "i");
    type Item = { sel: string; area: string; kind: "skeleton" | "busy-button" | "busy-region"; rect: [number, number, number, number] };
    const m = { heroTitleFirstOpacity: null, heroTitleFirstAt: null, heroImageReadyAt: null, heroImageSrc: null, flickers: [], emptySeen: [], emptyNow: [], skeletonRuns: 0, skeletonEvents: [], skeletonSameArea: [], done: false } as {
      heroTitleFirstOpacity: number | null; heroTitleFirstAt: number | null; heroImageReadyAt: number | null; heroImageSrc: string | null;
      flickers: string[]; emptySeen: string[]; emptyNow: string[]; skeletonRuns: number; skeletonEvents: { at: number; items: Item[] }[]; skeletonSameArea: string[]; done: boolean;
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
    // Attribution: a readable name for a skeleton element and for the section it sits in, plus its page rectangle.
    const name = (el: Element) => {
      const tag = el.tagName.toLowerCase();
      const attrs = ["data-skeleton", "data-pro-workspace", "data-pro-section-content", "data-testid", "role"].filter((a) => el.hasAttribute(a)).map((a) => `[${a}${el.getAttribute(a) ? `=${el.getAttribute(a)!.slice(0, 30)}` : ""}]`).join("");
      const label = el.getAttribute("aria-label");
      const cls = typeof el.className === "string" ? el.className.trim().split(/\s+/).filter((c) => !/[:[\]]/.test(c)).slice(0, 3).join(".") : "";
      return `${tag}${el.id ? "#" + el.id : ""}${attrs}${label ? `[aria-label="${label.slice(0, 40)}"]` : ""}${cls ? "." + cls : ""}`;
    };
    const areaOf = (el: Element) => {
      // The nearest ancestor that names a section: a data-* marker, an aria-label, an id, or a section/article heading.
      for (let e = el.parentElement; e && e.tagName !== "MAIN"; e = e.parentElement) {
        const marker = [...e.attributes].find((a) => a.name.startsWith("data-") && !["data-state", "data-slot", "data-orientation", "data-side", "data-align"].includes(a.name));
        if (marker || e.id || e.getAttribute("aria-label")) return name(e);
        if (/^(SECTION|ARTICLE)$/.test(e.tagName)) { const h = e.querySelector("h1,h2,h3"); return `${e.tagName.toLowerCase()}${h ? ` «${(h.textContent ?? "").trim().slice(0, 40)}»` : ""}`; }
      }
      return "main";
    };
    const itemOf = (el: Element): Item => {
      const r = el.getBoundingClientRect();
      const busy = el.matches("[aria-busy='true']") && !el.matches(".animate-pulse, [data-skeleton]") && !el.querySelector(".animate-pulse, [data-skeleton]");
      return { sel: name(el), area: areaOf(el), kind: busy ? (el.tagName === "BUTTON" ? "busy-button" : "busy-region") : "skeleton", rect: [Math.round(r.left + scrollX), Math.round(r.top + scrollY), Math.round(r.width), Math.round(r.height)] };
    };
    const overlap = (a: Item["rect"], b: Item["rect"]) => {
      const w = Math.min(a[0] + a[2], b[0] + b[2]) - Math.max(a[0], b[0]), h = Math.min(a[1] + a[3], b[1] + b[3]) - Math.max(a[1], b[1]);
      return w > 0 && h > 0 && w * h >= 0.5 * Math.min(a[2] * a[3], b[2] * b[3]);
    };
    // Skeletons seen in earlier episodes (cleared when the page had none for a frame).
    const before: Item[] = [];
    let current: Item[] = [];
    const start = performance.now();
    const frame = () => {
      const now = performance.now() - start;
      // Directory on (owner 2026-12-15) the home has no visible headline: the first search word is what paints over the photo.
      const title = [...document.querySelectorAll("[data-titular-portada], [data-hero-slide-word]")].find((e) => e.getBoundingClientRect().height > 0 && getComputedStyle(e).display !== "none");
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
      const showing = [...document.querySelectorAll("main .animate-pulse, main [data-skeleton], main [aria-busy='true']")].filter((e) => shown(e) > 0.05);
      const skeleton = showing.length > 0;
      if (skeleton) {
        // Outermost matches only (a skeleton block is many pulsing bars), at most 6 per frame.
        const roots = showing.filter((e) => !showing.some((o) => o !== e && o.contains(e))).slice(0, 6).map(itemOf);
        if (!skeletonWas && skeletonOff) {
          m.skeletonRuns += 1;
          if (m.skeletonEvents.length < 12) m.skeletonEvents.push({ at: Math.round(now), items: roots });
          for (const r of roots) {
            const prev = before.find((b) => overlap(b.rect, r.rect));
            if (prev && m.skeletonSameArea.length < 12) m.skeletonSameArea.push(`${Math.round(now)}ms ${r.area} > ${r.sel} (${r.kind}) again where ${prev.area} > ${prev.sel} was`);
          }
        } else if (!skeletonOff && m.skeletonEvents.length === 0) m.skeletonEvents.push({ at: Math.round(now), items: roots });
        for (const r of roots) if (current.length < 24 && !current.some((c) => c.sel === r.sel && c.rect.join() === r.rect.join())) current.push(r);
      }
      if (!skeleton && skeletonWas) { skeletonOff = true; before.push(...current); current = []; }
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
