"use client";
import { useSyncExternalStore, type ReactNode } from "react";
import { createPortal } from "react-dom";

const sinCambios = () => () => {};

/**
 * Draws a window (sheet, dialog, photo viewer) in <body>, outside the page. Drawn inside the page it is stuck in that
 * page's layer: in the app the content scrolls in a fixed <main>, so the header and the tab bar stayed bright on top of the
 * dimmed screen (owner 2026-12-23: only the window stands out). Every `fixed inset-0` window goes through here, `Modal` or
 * a Radix portal. React events still reach the component that opened it.
 */
export function AlCuerpo({ children }: { children: ReactNode }) {
  const enNavegador = useSyncExternalStore(sinCambios, () => true, () => false);
  return enNavegador ? createPortal(children, document.body) : null;
}
