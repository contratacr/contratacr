"use client";
import { useEffect, useState } from "react";

/** How long the filters sheet takes to slide down; matches .ccr-sheet-panel in globals.css. */
export const SHEET_EXIT_MS = 240;

/** Keeps a sheet mounted while it slides out, whatever closed it. */
export function useSheetExit(open: boolean) {
  const [present, setPresent] = useState(open);
  if (open && !present) setPresent(true);
  useEffect(() => {
    if (open || !present) return;
    const t = window.setTimeout(() => setPresent(false), SHEET_EXIT_MS);
    return () => window.clearTimeout(t);
  }, [open, present]);
  return { mounted: open || present, closing: !open && present };
}
