"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { moverCarril, posicionDeCarril } from "@/lib/mover-carril";

/**
 * A horizontal row that slides. Owner 2026-11-26: the arrows sit on the title row, top right (not over the cards), on
 * phones and computers; each one dims at its end of the row.
 */
export function ScrollRow({ children, title, prevLabel, nextLabel, center = false, autoplay = 0, drift = false }: { children: ReactNode; title: ReactNode; prevLabel: string; nextLabel: string; /** Milliseconds between automatic one-card steps (0 = off). Pauses on touch, hover, focus, a hidden tab, off-screen and reduced motion. */ autoplay?: number; /** Phones: one card at a time, centred, with the neighbours peeking on both sides. */ center?: boolean; /** Slow continuous drift (~28 px/s) that loops. The caller renders its cards twice, the second copy with data-drift-copy, aria-hidden, tabIndex -1 and motion-reduce:hidden. Pauses on hover/touch/focus (back 3 s later), off-screen and a hidden tab; any manual scroll or arrow stops it for the page view; none with reduced motion. */ drift?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const [active, setActive] = useState(0);
  const paused = useRef(false);
  const resumeAt = useRef(0);
  // Drift is on from the first paint (no snap while it moves); it turns off for good on the first manual move. Reduced motion: never starts, and CSS keeps the snap.
  const [drifting, setDrifting] = useState(drift);
  const stopDrift = useRef(() => {});
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      const start = el.scrollLeft <= 4, end = el.scrollLeft + el.clientWidth >= el.scrollWidth - 4;
      // Same object when nothing changed: the drift scrolls every frame and must not re-render the row each time.
      setEdge((p) => (p.start === start && p.end === end ? p : { start, end }));
      if (!autoplay) return;
      const items = Array.from(el.children) as HTMLElement[];
      const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
      let best = 0;
      items.forEach((it, i) => { if (Math.abs(it.offsetLeft - pad - el.scrollLeft) < Math.abs(items[best]!.offsetLeft - pad - el.scrollLeft)) best = i; });
      setActive(el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 ? items.length - 1 : best);
    };
    sync();
    // Measured again whenever the row or its cards change size: measured only once, a row painted before its cards
    // (hidden while the page settles, fonts or photos still loading) read as "fits" and the arrows never came back.
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    for (const child of Array.from(el.children)) ro.observe(child);
    el.addEventListener("scroll", sync, { passive: true });
    window.addEventListener("resize", sync);
    return () => { ro.disconnect(); el.removeEventListener("scroll", sync); window.removeEventListener("resize", sync); };
  }, [autoplay]);
  // Owner 2026-11-27: each arrow tap moves exactly one card, aligned to the row's left edge, and never past the last card
  // (the target is clamped to the real scroll range, so the row never slides into empty space).
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    stopDrift.current();
    const items = Array.from(el.children) as HTMLElement[];
    if (!items.length) return;
    const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    const position = posicionDeCarril(el);
    const current = items.findIndex((it) => it.offsetLeft - pad >= position - 2);
    const from = current === -1 ? items.length - 1 : current;
    const target = items[Math.min(items.length - 1, Math.max(0, from + dir))]!;
    moverCarril(el, target.offsetLeft - pad);
  };
  useEffect(() => {
    const el = ref.current;
    if (!autoplay || !el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let visible = true;
    const io = new IntersectionObserver(([e]) => { visible = !!e?.isIntersecting; });
    io.observe(el);
    const pause = () => { paused.current = true; };
    const later = () => { paused.current = false; resumeAt.current = Date.now() + 6000; };
    const hold = ["pointerdown", "touchstart", "wheel", "focusin", "mouseenter"] as const;
    const free = ["pointerup", "touchend", "touchcancel", "focusout", "mouseleave"] as const;
    hold.forEach((n) => el.addEventListener(n, pause, { passive: true }));
    free.forEach((n) => el.addEventListener(n, later, { passive: true }));
    const timer = window.setInterval(() => {
      if (paused.current || !visible || document.hidden || Date.now() < resumeAt.current) return;
      if (el.scrollLeft + el.clientWidth >= el.scrollWidth - 4) el.scrollTo({ left: 0, behavior: "smooth" });
      else move(1);
    }, autoplay);
    return () => { window.clearInterval(timer); io.disconnect(); hold.forEach((n) => el.removeEventListener(n, pause)); free.forEach((n) => el.removeEventListener(n, later)); };
  }, [autoplay]);
  useEffect(() => {
    const el = ref.current;
    if (!drift || !el) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0, last = 0, pos = el.scrollLeft, on = true;
    const hold = { hover: false, touch: false, focus: false };
    const stop = () => { on = false; cancelAnimationFrame(raf); setDrifting(false); };
    stopDrift.current = stop;
    const tick = (t: number) => {
      const dt = last ? Math.min(t - last, 50) : 0;
      last = t;
      if (!hold.hover && !hold.touch && !hold.focus && !document.hidden && Date.now() >= resumeAt.current) {
        const copy = el.querySelector<HTMLElement>("[data-drift-copy]");
        const loop = copy ? copy.offsetLeft - (el.firstElementChild as HTMLElement).offsetLeft : 0;
        // Too few cards for a full loop within the scroll range (4 on a wide screen): stay still instead of hitting the end.
        if (loop <= el.scrollWidth - el.clientWidth) {
          pos += (dt * 28) / 1000;
          if (loop > 0 && pos >= loop) pos -= loop;
          el.scrollLeft = pos;
        }
      }
      raf = requestAnimationFrame(tick);
    };
    // A scroll that is not the drift's own (swipe, trackpad, keyboard, focus scrolling into view) hands the row to the person.
    const onScroll = () => { if (on && Math.abs(el.scrollLeft - pos) > 3) stop(); };
    const set = (k: keyof typeof hold, v: boolean) => () => { hold[k] = v; if (!v) resumeAt.current = Date.now() + 3000; };
    const ls: [string, () => void][] = [["pointerenter", set("hover", true)], ["pointerleave", set("hover", false)], ["pointerdown", set("touch", true)], ["pointerup", set("touch", false)], ["pointercancel", set("touch", false)], ["focusin", set("focus", true)], ["focusout", set("focus", false)], ["scroll", onScroll]];
    ls.forEach(([n, f]) => el.addEventListener(n, f, { passive: true }));
    const io = new IntersectionObserver(([e]) => { cancelAnimationFrame(raf); last = 0; if (on && e?.isIntersecting) raf = requestAnimationFrame(tick); });
    io.observe(el);
    return () => { on = false; cancelAnimationFrame(raf); io.disconnect(); ls.forEach(([n, f]) => el.removeEventListener(n, f)); };
  }, [drift]);
  const btn = "ccr-boton-tactil grid h-8 w-8 place-items-center rounded-full border border-[#dfe5ec] bg-white text-[#162543] transition active:scale-95 disabled:cursor-default disabled:opacity-35 sm:h-9 sm:w-9 sm:enabled:hover:bg-[#f3f6f9]";
  const scrollable = !(edge.start && edge.end);
  return (
    <div className="relative mx-auto max-w-6xl">
      <div className="relative mb-3 flex items-center px-4">
        <div className="min-w-0 flex-1">{title}</div>
        {scrollable && (
          <div className="absolute right-4 flex gap-1.5">
            <button type="button" aria-label={prevLabel} disabled={edge.start} onClick={() => move(-1)} className={btn}><ChevronLeft className="h-4 w-4" strokeWidth={2.4} /></button>
            <button type="button" aria-label={nextLabel} disabled={edge.end} onClick={() => move(1)} className={btn}><ChevronRight className="h-4 w-4" strokeWidth={2.4} /></button>
          </div>
        )}
      </div>
      <ul ref={ref} className={`relative flex ${drifting ? "motion-reduce:snap-x motion-reduce:snap-mandatory " : "snap-x snap-mandatory "}scroll-px-4 gap-3 overflow-x-auto px-4 -mb-4 -mt-2 pb-6 pt-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden${center ? " max-sm:scroll-px-0 max-sm:px-[11%] max-sm:[&>li]:w-full max-sm:[&>li]:max-w-none max-sm:[&>li]:snap-center" : ""}`}>{children}</ul>
      {autoplay > 0 && scrollable && (
        <div className="mt-1 flex justify-center gap-1.5" aria-hidden data-scroll-dots>
          {Array.from({ length: Array.isArray(children) ? children.length : 0 }).map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-[width,background-color] ${i === active ? "w-5 bg-[#009FD9]" : "w-1.5 bg-[#cfd9e3]"}`} />)}
        </div>
      )}
    </div>
  );
}
