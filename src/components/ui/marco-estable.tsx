"use client";

import { Suspense, useState, type ReactNode } from "react";

/**
 * ONE SHAPE FOR THE LIFE OF THE SCREEN (owner 2026-12-23: clearing a filter dropped the open results sheet to half height).
 * A slow document is sent as frame + <Suspense>; a filter on that same screen is answered without them. To React those
 * are two different trees, so the first filter after a slow opening threw the whole screen away and built it again: the
 * sheet, the scroll, the map and the open groups went back to their start. The screen keeps the shape it opened with.
 */
export function MarcoEstable({ listo, marco, children }: { listo: boolean; marco: ReactNode; children: ReactNode }) {
  const [conMarco] = useState(!listo);
  return conMarco ? <Suspense fallback={marco}>{children}</Suspense> : children;
}
