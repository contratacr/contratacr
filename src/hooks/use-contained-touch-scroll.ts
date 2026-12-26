"use client";

import { useEffect, type RefObject } from "react";

export function useContainedTouchScroll(
  scrollRef: RefObject<HTMLElement | null>,
  enabled = true,
) {
  useEffect(() => {
    if (!enabled) return;
    const scrollElement = scrollRef.current;
    if (!scrollElement) return;

    let startX = 0;
    let startY = 0;

    const onTouchStart = (event: TouchEvent) => {
      startX = event.touches[0]?.clientX ?? 0;
      startY = event.touches[0]?.clientY ?? 0;
    };

    const onTouchMove = (event: TouchEvent) => {
      const target = event.target;
      // A window opened on top keeps its own drags (body-scroll-lock.ts looks after them).
      const ventana = target instanceof Element ? target.closest('[role="dialog"], [aria-modal="true"], .app-modal-screen') : null;
      if (ventana && !ventana.contains(scrollElement)) return;
      // Sideways it is the iPhone's back swipe: cancelled here, the swipe did nothing in a short conversation.
      const touch = event.touches[0];
      if (touch && Math.abs(touch.clientX - startX) > Math.abs(touch.clientY - startY)) return;
      const startedInsideScroller = target instanceof Node && scrollElement.contains(target);

      if (!startedInsideScroller) {
        event.preventDefault();
        return;
      }

      const currentY = event.touches[0]?.clientY ?? startY;
      const deltaY = currentY - startY;
      const canScroll = scrollElement.scrollHeight > scrollElement.clientHeight + 1;

      if (!canScroll) {
        event.preventDefault();
        return;
      }

      const atTop = scrollElement.scrollTop <= 0;
      const atBottom = scrollElement.scrollTop + scrollElement.clientHeight >= scrollElement.scrollHeight - 1;

      if ((atTop && deltaY > 0) || (atBottom && deltaY < 0)) {
        event.preventDefault();
      }
    };

    document.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });

    return () => {
      document.removeEventListener("touchstart", onTouchStart, { capture: true });
      document.removeEventListener("touchmove", onTouchMove, { capture: true });
    };
  }, [enabled, scrollRef]);
}
