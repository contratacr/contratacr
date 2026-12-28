"use client";
import { useSyncExternalStore, type ReactNode } from "react";

// Branches that arrive with a later page of the infinite list (infinite-more.tsx) belong under a card of an earlier one
// (chain-branches.tsx): both are apart in the page, so they meet here, by the name of the list (chains.ts chainListId).
export type JoinedBranch = { key: string; row: ReactNode };
type Joined = { rows: readonly JoinedBranch[]; /** The list has no more pages. */ done: boolean };
const NONE: Joined = { rows: [], done: false };
const lists = new Map<string, Joined>();
const listeners = new Set<() => void>();

export function publishBranches(list: string, value: Joined | null) {
  if (value) lists.set(list, value);
  else if (!lists.delete(list)) return;
  for (const l of listeners) l();
}
const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
export const useJoinedBranches = (list: string | null): Joined =>
  useSyncExternalStore(subscribe, () => (list ? lists.get(list) ?? NONE : NONE), () => NONE);
