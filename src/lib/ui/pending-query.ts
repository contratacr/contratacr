"use client";
import { useEffect, useState } from "react";

const norm = (query: string) => { const p = new URLSearchParams(query); p.sort(); return p.toString(); };

/**
 * Filters mark at the tap, not when the server answers (owner 2026-12-10: «se buguea, está lento o no sale el check»).
 * `query` is what the person has asked for: the address of the page, or the one still loading. Each new tap builds on
 * it, so two quick taps never undo each other.
 */
export function usePendingQuery(current: string) {
  const [pending, setPending] = useState<string | null>(null);
  const arrived = pending != null && norm(pending) === norm(current);
  if (arrived) setPending(null);
  useEffect(() => {
    if (pending == null) return;
    // The page never answered (no network): show what is really applied.
    const t = window.setTimeout(() => setPending(null), 10000);
    return () => window.clearTimeout(t);
  }, [pending]);
  return { query: pending != null && !arrived ? pending : current, ask: setPending };
}
