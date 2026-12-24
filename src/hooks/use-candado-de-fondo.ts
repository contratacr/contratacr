"use client";

import { useLayoutEffect } from "react";
import { lockBodyScroll } from "@/lib/body-scroll-lock";

/**
 * While `abierto`, nothing behind the window moves: not the page, not the app's <main>, not a list. Every window, sheet and
 * viewer that does not use `Modal` calls it (`Modal` already locks). With several open, the page is freed by the last one.
 * `media`: only where the window covers the page (a sheet of the phone that is a plain panel on a computer).
 */
export function useCandadoDeFondo(abierto: boolean, media?: string) {
  useLayoutEffect(() => {
    if (!abierto || (media && !window.matchMedia(media).matches)) return;
    return lockBodyScroll();
  }, [abierto, media]);
}

/** The same, drawn as the first thing inside a window that is only mounted while it is open. */
export function CandadoDeFondo({ media }: { media?: string }) {
  useCandadoDeFondo(true, media);
  return null;
}
