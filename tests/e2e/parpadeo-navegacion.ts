import type { Locator, Page, Request, Response } from "playwright/test";

// Flicker between screens, measured on every painted frame (owner rule "Carga inmediata y sin parpadeos", AGENTS.md).
// instant-load.ts watches ONE document while it opens; this watches a TRIP inside the app: a tap, the header arrow, the
// history or the tab bar. `medirViaje` runs the action and says what a person would have seen:
//   blankMs        nothing on screen (no text, no picture, no skeleton)
//   skeletonRuns   how many separate times a skeleton was shown; skeletonKinds: how many different ones
//   backToSkeleton content -> skeleton -> content on the destination
//   returned       texts of the destination that were seen, went away and came back
//   titles         what the header said, in order (one change per trip is right)
//   headerGoneMs / navGoneMs   the header or the tab bar missing while both ends of the trip have it
//   scrollJumpMs   the destination seen at another height before the final one
//   shift          layout shift after the destination's content was there (sum of LayoutShift values)
//   imagesAgainMs  a picture already seen in this session, blank or half transparent again
//   mapGoneMs      a results map with nothing drawn yet (src/lib/maps/foto-del-mapa.ts marks when it is)
//   requests       what was asked to the server (page payloads and data; not pictures or statistics)

type Frame = {
  t: number; path: string; title: string; header: boolean; nav: boolean; navTop: number; blank: boolean; skeleton: string; skeletonArea: number;
  texts: string[]; scroll: number; images: string[]; pending: boolean; mapGone: boolean;
};
export type Viaje = {
  ms: number; commitMs: number; reloaded: boolean; states: string; blankMs: number; skeletonMs: number; skeletonRuns: number; skeletonKinds: number; backToSkeleton: number;
  returned: string[]; titles: string[]; headerGoneMs: number; navGoneMs: number; scrollJumpMs: number; scrollJumpFrames: number; scrollFrom: number; scrollTo: number; shift: number; shiftSources: string[];
  imagesAgainMs: number; imagesAgain: string[]; imagesAgainFrames: number; mapGoneMs: number; mapGoneFrames: number; requests: string[];
};

type Sonda = { frames: Frame[]; shifts: { t: number; v: number; s: string[] }[]; t0: number; on: boolean; start: () => void; lastChange: number };

/** Installs the per-frame probe. Call it once per page, before the first `goto`. */
export async function instalarSonda(page: Page) {
  await page.addInitScript(() => {
    const w = window as unknown as { __viaje: Sonda };
    type SF = Frame;
    const seen = new Set<string>();
    const s: Sonda = { frames: [], shifts: [], t0: performance.now(), on: false, lastChange: 0, start() { s.frames = []; s.shifts = []; s.t0 = performance.now(); s.lastChange = s.t0; s.on = true; } };
    w.__viaje = s;
    const PULSE = ".ccr-skeleton-shimmer, .animate-pulse, [data-skeleton]";
    const describe = (n: Node | null) => {
      const e = (n?.nodeType === 1 ? n : n?.parentElement) as HTMLElement | null;
      if (!e) return "?";
      const cls = typeof e.className === "string" ? e.className.trim().split(/\s+/).slice(0, 3).join(".") : "";
      return `${e.tagName.toLowerCase()}${e.id ? "#" + e.id : ""}.${cls}:${(e.textContent ?? "").trim().slice(0, 24)}`;
    };
    try {
      new PerformanceObserver((list) => {
        for (const e of list.getEntries() as unknown as { startTime: number; value: number; sources?: { node: Node | null; previousRect: DOMRect; currentRect: DOMRect }[] }[]) {
          if (s.on) s.shifts.push({ t: e.startTime - s.t0, v: e.value, s: (e.sources ?? []).slice(0, 3).map((x) => `${describe(x.node)} ${Math.round(x.previousRect.y)}->${Math.round(x.currentRect.y)}`) });
        }
      }).observe({ type: "layout-shift", buffered: true });
    } catch { /* WebKit has no layout-shift entries */ }
    const opacityOf = (el: Element) => { let o = 1; for (let e: Element | null = el; e && e !== document.body; e = e.parentElement) o *= Number(getComputedStyle(e).opacity); return o; };
    const covered = (el: Element, x: number, y: number) => {
      const top = document.elementFromPoint(x, y);
      // While a view transition runs the root takes every point: it says nothing about what is covered.
      // Only the header and the tab bar are known to be in front.
      if (!top || top === document.documentElement || top === document.body) return !el.closest("header, [data-focused-header], [data-ccr-vt-cabecera], .ccr-native-bottom-nav") && (y < 60 || y > innerHeight - 60);
      return !(top === el || el.contains(top) || top.contains(el));
    };
    let lastBar = "";
    const read = (): SF => {
      // During a view transition the picture of the header is on screen and its element cannot be asked: the title stays.
      const moving = document.elementFromPoint(innerWidth / 2, 32) === document.documentElement;
      const H = innerHeight, W = innerWidth;
      const texts: string[] = [], bar: string[] = [], images: string[] = [], bones: string[] = [];
      let area = 0, anyImage = false;
      const visit = (el: Element, depth: number) => {
        if (texts.length > 160 || depth > 60) return;
        if (el.tagName === "SCRIPT" || el.tagName === "STYLE" || el.tagName === "NEXT-ROUTE-ANNOUNCER" || el.classList.contains("sr-only")) return;
        const st = getComputedStyle(el);
        if (st.display === "none" || Number(st.opacity) < 0.02) return;
        const r = el.getBoundingClientRect();
        const contents = st.display === "contents" || r.height === 0;
        if (!contents && (r.bottom <= 0 || r.top >= H || r.right <= 0 || r.left >= W) && el !== document.body && el.tagName !== "MAIN") return;
        if (st.visibility !== "hidden") {
          const x = Math.min(W - 1, Math.max(0, (Math.max(0, r.left) + Math.min(W, r.right)) / 2)), y = Math.min(H - 1, Math.max(0, (Math.max(0, r.top) + Math.min(H, r.bottom)) / 2));
          if (el.matches(PULSE) && r.width > 8 && r.height > 4) {
            // `ccr-delayed-loading` starts invisible: only what is painted counts.
            if (opacityOf(el) > 0.05 && !covered(el, x, y)) { area += Math.min(W, r.width) * Math.min(H, r.height); bones.push(`${Math.round(r.left)},${Math.round(r.top + scrollY)},${Math.round(r.width)},${Math.round(r.height)}`); }
            if (!el.childElementCount) return;
          }
          if (el.tagName === "IMG" && r.width >= 24 && r.height >= 24) {
            const img = el as HTMLImageElement, src = img.currentSrc || img.src;
            const painted = img.complete && img.naturalWidth > 0;
            const op = opacityOf(el);
            if (!covered(el, x, y)) {
              if (painted && op > 0.95) { anyImage = true; seen.add(src); }
              else if (seen.has(src) && img.getAttribute("data-img-failed") === null && !el.closest("[data-ccr-tapped]") && !document.querySelector(".ccr-tap-bar")) images.push(src.split("/").slice(-2).join("/").slice(-70));
            }
          }
          for (const n of el.childNodes) {
            if (n.nodeType !== 3) continue;
            const t = (n.nodeValue ?? "").trim();
            if (t.length < 2 || covered(el, x, y) || opacityOf(el) < 0.05) continue;
            if (el.closest(".ccr-native-bottom-nav")) continue;
            if (r.top < 64 && r.height < 64) bar.push(t.slice(0, 40)); else texts.push(t.slice(0, 60));
          }
        }
        for (const c of el.children) visit(c, depth + 1);
      };
      visit(document.body, 0);
      if (!moving) lastBar = bar.join(" | ");
      const nav = document.querySelector(".ccr-native-bottom-nav");
      const nr = nav?.getBoundingClientRect();
      const header = [...document.querySelectorAll("header, [data-focused-header], [data-ccr-vt-cabecera]")].some((h) => { const r = h.getBoundingClientRect(); return r.height > 20 && r.top > -10 && r.top < 40 && getComputedStyle(h).visibility !== "hidden"; });
      let scroll = window.scrollY;
      for (const e of document.querySelectorAll("main, .ccr-lista-tablero, .ccr-search-sheet-scroll, .ccr-tablero-marco > section")) if (e.scrollTop > scroll) scroll = e.scrollTop;
      return {
        t: performance.now() - s.t0, path: location.pathname + location.search, title: lastBar, header, nav: !!nr && nr.height > 0, navTop: Math.round(nr?.top ?? 0),
        blank: texts.length === 0 && !anyImage && bones.length === 0, skeleton: bones.slice(0, 12).join(";"), skeletonArea: area / (W * H), texts, scroll: Math.round(scroll), images,
        pending: !!document.querySelector("[data-search-pending]"),
        mapGone: [...document.querySelectorAll<HTMLElement>("[data-search-map] div[role=region], [data-places-map] div[role=region]")].some((m) => {
          const r = m.getBoundingClientRect();
          return r.height > 100 && r.width > 100 && r.top < H && r.bottom > 0 && !m.hasAttribute("data-mapa-pintado") && !m.querySelector("[data-mapa-foto]");
        }),
      };
    };
    let last = "";
    const tick = () => {
      if (s.on && document.body) {
        const f = read();
        const key = JSON.stringify([f.path, f.title, f.header, f.nav, f.navTop, f.blank, f.skeleton, f.texts, f.scroll, f.images]);
        if (key !== last) s.lastChange = performance.now();
        last = key;
        s.frames.push(f);
        if (s.frames.length > 1500) s.on = false;
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    // A full document load loses the page: what follows is a new document, measured from its first frame.
    if (sessionStorage.getItem("__viaje_on") === "1") { s.start(); s.t0 = 0; }
  });
}

const IGNORE = /\/api\/(usage|perf|freeze|analytics|attribution|meta|web-vitals|csp)|google|facebook|sentry|cloudflareinsights|clarity|\/_next\/static|\/_pro\/_next\/static|cdn-cgi|fonts\./;

/** Runs `accion` with the probe on and waits until the screen is still (600 ms without a change). */
export async function medirViaje(page: Page, accion: () => Promise<unknown>, { quieto = 700, limite = 20_000 } = {}): Promise<Viaje> {
  const requests: string[] = [];
  const onRequest = (r: Request) => {
    if (!["fetch", "xhr", "document"].includes(r.resourceType()) || IGNORE.test(r.url())) return;
    const u = new URL(r.url());
    if (u.protocol.startsWith("http")) requests.push(`${r.method()} ${u.searchParams.has("_rsc") ? "RSC " : ""}${u.pathname}${u.pathname.startsWith("/rest/") ? "?" + (u.searchParams.get("select") ?? "") : ""}${r.headers()["next-router-prefetch"] ? " (prefetch)" : ""}`);
  };
  const doc = await page.evaluate(() => performance.timeOrigin);
  const from = await page.evaluate(() => location.pathname + location.search);
  await page.evaluate(() => { sessionStorage.setItem("__viaje_on", "1"); (window as unknown as { __viaje: Sonda }).__viaje.start(); });
  const onResponse = (r: Response) => {
    const u = new URL(r.url());
    // Next answers a failed or foreign page payload with a full document load: the whole screen goes away.
    if (u.searchParams.has("_rsc") && (!r.ok() || !(r.headers()["content-type"] ?? "").startsWith("text/x-component"))) requests.push(`FAILED ${r.status()} ${r.headers()["content-type"] ?? ""} ${u.pathname}`);
  };
  page.on("request", onRequest);
  page.on("response", onResponse);
  const before = Date.now();
  await accion();
  let moved = false;
  while (Date.now() - before < limite) {
    await page.waitForTimeout(120);
    const st = await page.evaluate(() => { const s = (window as unknown as { __viaje?: Sonda }).__viaje; return s ? { still: performance.now() - s.lastChange, waiting: (s.frames[s.frames.length - 1]?.skeletonArea ?? 0) > 0.04, url: location.pathname + location.search } : null; }).catch(() => null);
    if (!st) continue;
    if (st.url !== from) moved = true;
    if ((moved || Date.now() - before > 10_000) && st.still > quieto && !st.waiting) break;
  }
  page.off("request", onRequest);
  page.off("response", onResponse);
  const raw = await page.evaluate(() => {
    sessionStorage.removeItem("__viaje_on");
    const s = (window as unknown as { __viaje: Sonda }).__viaje;
    s.on = false;
    return { frames: s.frames, shifts: s.shifts, doc: performance.timeOrigin };
  });
  return { ...resumir(raw.frames, raw.shifts, from), reloaded: raw.doc !== doc, requests };
}

function resumir(frames: Frame[], shifts: Sonda["shifts"], from: string): Omit<Viaje, "requests" | "reloaded"> {
  const first = frames[0], last = frames[frames.length - 1];
  if (!first || !last) throw new Error("The probe recorded no frames.");
  const dur = (i: number) => (frames[i + 1]?.t ?? frames[i].t + 16) - frames[i].t;
  const sum = (test: (f: Frame, i: number) => boolean) => Math.round(frames.reduce((a, f, i) => a + (test(f, i) ? dur(i) : 0), 0));
  const commit = frames.findIndex((f) => f.path !== from);
  const origin = new Set(first.texts);
  // The destination's own texts: on screen at the end and not on the screen that was left.
  const own = new Set(last.texts.filter((t) => !origin.has(t)));
  const ownCount = (f: Frame) => f.texts.reduce((a, t) => a + (own.has(t) ? 1 : 0), 0);
  const need = Math.max(1, Math.min(4, Math.ceil(own.size * 0.3)));
  // C: destination. o: the screen left. S: a skeleton covers something. B: nothing.
  const stateOf = (f: Frame) => (f.blank ? "B" : f.skeletonArea > 0.04 ? "S" : (own.size && ownCount(f) < need) || (commit > 0 && f.path === from) ? "o" : "C");
  const raw = frames.map(stateOf);
  const states = raw.filter((s, i) => s !== raw[i - 1]).join("");
  const arrived = raw.indexOf("C");
  // After the arrival: blank, or a skeleton where the screen's own content was. A block that loads for the first time under
  // content that stays is not a step back.
  let mas = 0, atras = 0;
  frames.forEach((f, i) => {
    if (arrived < 0 || i < arrived) return;
    const nuevo = raw[i] !== raw[i - 1];
    if (nuevo && (raw[i] === "B" || (raw[i] === "S" && ownCount(f) < mas * 0.7))) atras++;
    mas = Math.max(mas, ownCount(f));
  });
  const gone = new Set<string>(), returned = new Set<string>();
  let prev = new Set<string>();
  // Going away because the list moved is not flicker: only frames at the same height are compared.
  for (const f of frames) {
    const now = new Set(f.texts);
    for (const t of now) if (gone.has(t)) returned.add(t);
    for (const t of prev) if (!now.has(t) && own.has(t)) gone.add(t);
    if (f.scroll !== last.scroll) gone.clear();
    prev = now;
  }
  const titles: string[] = [];
  for (const f of frames) if (f.title !== titles[titles.length - 1]) titles.push(f.title);
  const runs = raw.filter((s, i) => s === "S" && raw[i - 1] !== "S").length;
  const kinds = new Set(frames.filter((f, i) => raw[i] === "S").map((f) => f.skeleton.split(";").slice(0, 4).join(";")));
  const jumped = (f: Frame, i: number) => arrived >= 0 && i >= arrived && Math.abs(f.scroll - last.scroll) > 8;
  const imagesAgain = new Set(frames.flatMap((f) => f.images));
  const arrivedAt = arrived < 0 ? Infinity : frames[arrived].t;
  const late = shifts.filter((x) => x.t > arrivedAt + 5);
  return {
    ms: Math.round(arrived < 0 ? last.t : arrivedAt), commitMs: Math.round(commit < 0 ? -1 : frames[commit].t), states,
    blankMs: sum((f) => f.blank), skeletonMs: sum((_, i) => raw[i] === "S"), skeletonRuns: runs, skeletonKinds: kinds.size,
    backToSkeleton: atras,
    returned: [...returned], titles,
    headerGoneMs: first.header && last.header ? sum((f) => !f.header) : 0, navGoneMs: first.nav && last.nav ? sum((f) => !f.nav) : 0,
    scrollJumpMs: sum(jumped), scrollJumpFrames: frames.filter(jumped).length, scrollFrom: first.scroll, scrollTo: last.scroll,
    shift: Math.round(late.reduce((a, x) => a + x.v, 0) * 10_000) / 10_000, shiftSources: late.filter((x) => x.v > 0.005).flatMap((x) => x.s).slice(0, 6),
    mapGoneMs: sum((f) => f.mapGone), mapGoneFrames: frames.filter((f) => f.mapGone).length, imagesAgainFrames: frames.filter((f) => f.images.length > 0).length,
    imagesAgainMs: sum((f) => f.images.length > 0), imagesAgain: [...imagesAgain].slice(0, 5),
  };
}

/** The app's shell in the browser: the server cookie, the finished welcome and the Capacitor bridge. */
export async function comoApp(page: Page, baseURL: string) {
  await page.context().addCookies([{ name: "ccr_platform", value: "native", url: baseURL }]);
  await page.addInitScript(() => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    const bridge = { isNativePlatform: () => true };
    Object.defineProperty(window, "Capacitor", { configurable: true, get: () => bridge, set: (value) => { Object.assign(bridge, value); bridge.isNativePlatform = () => true; } });
  });
}

/** The header arrow of the screen, whichever component draws it. */
export function flechaDeCabecera(page: Page): Locator {
  return page.locator('[data-native-back], [data-manager-back], [data-ccr-section-back], header a[aria-label^="Volver" i], header button[aria-label^="Volver" i], button[aria-label^="Volver" i], a[aria-label^="Volver" i]').filter({ visible: true }).first();
}

/** What a trip may never do. `vuelta`: coming back, where the screen was already loaded and nothing may load in view. */
export function faltas(v: Viaje, { vuelta = false } = {}): string[] {
  const f: string[] = [];
  if (v.reloaded) f.push("the document was loaded again");
  if (v.blankMs > 0) f.push(`blank for ${v.blankMs} ms`);
  if (v.backToSkeleton > 0) f.push(`content went back to a skeleton (${v.states})`);
  if (v.skeletonRuns > 1 || v.skeletonKinds > 1) f.push(`${v.skeletonRuns} skeletons, ${v.skeletonKinds} different`);
  if (v.returned.length > 0) f.push(`went away and came back: ${v.returned.slice(0, 4).join(", ")}`);
  if (v.titles.length > 2) f.push(`the header changed more than once: ${v.titles.join(" > ")}`);
  if (v.headerGoneMs > 0) f.push(`no header for ${v.headerGoneMs} ms`);
  if (v.navGoneMs > 0) f.push(`no tab bar for ${v.navGoneMs} ms`);
  // Going, one frame under the crossfade while the action bar of the new screen mounts; coming back, none.
  if (v.scrollJumpFrames > (vuelta ? 0 : 1)) f.push(`seen at another height for ${v.scrollJumpMs} ms`);
  if (v.shift > 0.02) f.push(`layout shift ${v.shift}: ${v.shiftSources.join("; ")}`);
  if (vuelta && v.skeletonMs > 0) f.push(`a skeleton for ${v.skeletonMs} ms on the way back`);
  // Frames and not time (a slow machine paints fewer): one or two may pass before a picture is decoded again.
  if (vuelta && v.imagesAgainFrames > 2) f.push(`pictures already seen were blank or fading for ${v.imagesAgainMs} ms: ${v.imagesAgain.join(", ")}`);
  if (vuelta && v.mapGoneFrames > 2) f.push(`the map was empty for ${v.mapGoneMs} ms`);
  return f;
}
