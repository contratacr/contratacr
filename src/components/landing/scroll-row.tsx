"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";

/**
 * A horizontal row that slides. Owner 2026-11-26: the arrows sit on the title row, top right (not over the cards), on
 * phones and computers; each one dims at its end of the row.
 */
export function ScrollRow({ children, title, prevLabel, nextLabel, center = false, autoplay = 0 }: { children: ReactNode; title: ReactNode; prevLabel: string; nextLabel: string; /** Milliseconds between automatic one-card steps (0 = off). Pauses on touch, hover, focus, a hidden tab, off-screen and reduced motion. */ autoplay?: number; /** Phones: one card at a time, centred, with the neighbours peeking on both sides. */ center?: boolean }) {
  const ref = useRef<HTMLUListElement>(null);
  const [edge, setEdge] = useState({ start: true, end: false });
  const [active, setActive] = useState(0);
  const paused = useRef(false);
  const resumeAt = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const sync = () => {
      setEdge({ start: el.scrollLeft <= 4, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 4 });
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
  }, []);
  // Owner 2026-11-27: each arrow tap moves exactly one card, aligned to the row's left edge, and never past the last card
  // (the target is clamped to the real scroll range, so the row never slides into empty space).
  const move = (dir: 1 | -1) => {
    const el = ref.current;
    if (!el) return;
    const items = Array.from(el.children) as HTMLElement[];
    if (!items.length) return;
    const pad = parseFloat(getComputedStyle(el).paddingLeft) || 0;
    const max = el.scrollWidth - el.clientWidth;
    const current = items.findIndex((it) => it.offsetLeft - pad >= el.scrollLeft - 2);
    const from = current === -1 ? items.length - 1 : current;
    const target = items[Math.min(items.length - 1, Math.max(0, from + dir))]!;
    el.scrollTo({ left: Math.min(max, Math.max(0, target.offsetLeft - pad)), behavior: "smooth" });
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
    // eslint-disable-next-line react-hooks/exhaustive-deps -- move only reads refs
  }, [autoplay]);
  const btn = "grid h-8 w-8 place-items-center rounded-full border border-[#dfe5ec] bg-white text-[#162543] transition active:scale-95 disabled:cursor-default disabled:opacity-35 sm:h-9 sm:w-9 sm:enabled:hover:bg-[#f3f6f9]";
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
      <ul ref={ref} className={`relative flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden${center ? " max-sm:scroll-px-0 max-sm:px-[11%] max-sm:[&>li]:w-full max-sm:[&>li]:max-w-none max-sm:[&>li]:snap-center" : ""}`}>{children}</ul>
      {autoplay > 0 && scrollable && (
        <div className="mt-1 flex justify-center gap-1.5" aria-hidden data-scroll-dots>
          {Array.from({ length: Array.isArray(children) ? children.length : 0 }).map((_, i) => <span key={i} className={`h-1.5 rounded-full transition-all ${i === active ? "w-5 bg-[#009FD9]" : "w-1.5 bg-[#cfd9e3]"}`} />)}
        </div>
      )}
    </div>
  );
}
