"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { prepararTiempoReal } from "@/lib/supabase/realtime-auth";
import { watchTabInUse } from "@/lib/tab-in-use";

/** The header is mounted again on every screen: closing and opening the channel each time wrote to the database each time. */
const LINGER_MS = 5_000;
/** What was read just before joining may lack a change of that moment: the usual poll runs once more before slowing down. */
const TRUST_AFTER_MS = 65_000;

type Entry<T> = { listeners: Set<(change: T) => void>; live: () => boolean; retry: () => void; close: () => void; closing: ReturnType<typeof setTimeout> | null };

/**
 * One realtime channel per person and tab, however many components listen (docs/infra/supabase-io-budget.md 2.7 and 2.8).
 * It is open only while the tab is in use (tab-in-use.ts). When it opens again `reopened` tells the listeners to read once,
 * so nothing that arrived meanwhile is lost.
 */
export function sharedChannel<T>({ topic, listen, reopened }: {
  topic: (userId: string) => string;
  listen: (channel: RealtimeChannel, userId: string, tell: (change: T) => void) => RealtimeChannel;
  reopened: T;
}) {
  const entries = new Map<string, Entry<T>>();
  let openings = 0;

  function open(userId: string): Entry<T> {
    const supabase = createClient();
    const listeners = new Set<(change: T) => void>();
    const tell = (change: T) => { for (const listener of [...listeners]) listener(change); };
    let channel: RealtimeChannel | null = null;
    let joinedAt = 0;
    let joinedBefore = false;
    let opening = false;
    let closed = false;
    const connect = () => {
      if (channel || opening || closed) return;
      opening = true;
      void prepararTiempoReal(supabase, userId).then((ready) => {
        opening = false;
        if (!ready || channel || closed || !tab.inUse()) return;
        // A topic of its own per opening: the SDK reuses channels by topic, and one still closing rejects new callbacks.
        const own = listen(supabase.channel(`${topic(userId)}-${Date.now()}-${++openings}`), userId, tell);
        channel = own;
        joinedBefore = false;
        own.subscribe((status) => {
          if (channel !== own) return;
          joinedAt = status === "SUBSCRIBED" ? Date.now() : 0;
          if (!joinedAt) return;
          // Joined again after a lost connection: what arrived meanwhile has to be asked for.
          if (joinedBefore) tell(reopened);
          joinedBefore = true;
        });
      }).catch((error) => {
        opening = false;
        console.warn("[realtime] channel unavailable", error);
      });
    };
    const disconnect = () => {
      const old = channel;
      channel = null;
      joinedAt = 0;
      if (old) void supabase.removeChannel(old);
    };
    const tab = watchTabInUse((inUse) => {
      if (!inUse) { disconnect(); return; }
      connect();
      tell(reopened);
    });
    if (tab.inUse()) connect();
    return { listeners, live: () => joinedAt > 0 && Date.now() - joinedAt > TRUST_AFTER_MS, retry: () => { if (tab.inUse()) connect(); }, closing: null, close: () => { closed = true; tab.stop(); disconnect(); } };
  }

  return {
    subscribe(userId: string, listener: (change: T) => void): () => void {
      const entry = entries.get(userId) ?? open(userId);
      entries.set(userId, entry);
      if (entry.closing) { clearTimeout(entry.closing); entry.closing = null; }
      entry.listeners.add(listener);
      entry.retry(); // the session was not ready the first time
      return () => {
        entry.listeners.delete(listener);
        if (entry.listeners.size || entry.closing || entries.get(userId) !== entry) return;
        entry.closing = setTimeout(() => { entries.delete(userId); entry.close(); }, LINGER_MS);
      };
    },
    /** Changes are arriving by themselves: the safety poll can be slow. */
    live: (userId: string) => entries.get(userId)?.live() ?? false,
  };
}

/** How old shared data may be before it is asked again: the channel brings the changes, and without it the poll does. */
export const LIVE_FRESH_MS = 2 * 60_000;
export const POLL_FRESH_MS = 30_000;
