"use client";

import { useLayoutEffect, useRef, type RefObject } from "react";
import { iniciarSeccionArriba } from "@/lib/ir-al-inicio";

/**
 * EVERY DRILL-DOWN STARTS AT THE TOP (owner 2026-12-21, app and web). A view that changes inside the same screen — a
 * group opening its categories, the next step of a form, another section of a panel — is a new screen for the person,
 * so it opens from its beginning, like a route change does (RouteScrollReset). Before, entering a group of Categorías
 * kept the height the list had been scrolled to.
 *
 * `key` names the view: each change after the first render goes to the top. Without `contenedor` it is the screen:
 * the window and every scroller of the page (irAlInicio: <main>, `[data-scroll-root]`), insisting against iOS inertia.
 * With `contenedor` (a dialog's own scrolling body) only that box moves: the page behind a dialog stays where it was.
 */
export function useScrollTopOnViewChange(key: string | number | null | undefined, contenedor?: RefObject<HTMLElement | null>) {
  const anterior = useRef(key);
  useLayoutEffect(() => {
    if (anterior.current === key) return;
    anterior.current = key;
    if (contenedor) contenedor.current?.scrollTo({ top: 0, left: 0, behavior: "instant" });
    else iniciarSeccionArriba();
  }, [key, contenedor]);
}
