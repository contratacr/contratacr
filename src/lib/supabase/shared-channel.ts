"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/client";
import { prepararTiempoReal } from "@/lib/supabase/realtime-auth";
import { watchTabInUse } from "@/lib/tab-in-use";
import { areaEnCanal, escucharCanal, type EstadoDelCanal } from "@/lib/realtime/canal";
import type { Area, Senal } from "@/lib/realtime/senales";

/** The header is mounted again on every screen: closing and opening the channel each time wrote to the database each time. */
const LINGER_MS = 5_000;
/** What was read just before joining may lack a change of that moment: the usual poll runs once more before slowing down. */
const TRUST_AFTER_MS = 65_000;

type Entry<T> = { listeners: Set<(change: T) => void>; live: () => boolean; own: () => boolean; retry: () => void; close: () => void; closing: ReturnType<typeof setTimeout> | null };

/**
 * One realtime channel per person and tab, however many components listen (docs/infra/supabase-io-budget.md 2.7 and 2.8).
 * It is open only while the tab is in use (tab-in-use.ts). When it opens again `reopened` tells the listeners to read once,
 * so nothing that arrived meanwhile is lost.
 *
 * `own`: with its area switched on (docs/infra/tiempo-real-do.md) the changes come through the site's own WebSocket, and this
 * channel opens only while that one does not work.
 */
export function sharedChannel<T>({ topic, listen, reopened, own }: {
  topic: (userId: string) => string;
  listen: (channel: RealtimeChannel, userId: string, tell: (change: T) => void) => RealtimeChannel;
  reopened: T;
  own?: { area: Area; heard: (signal: Senal, userId: string, tell: (change: T) => void) => void };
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
    const viaOwn = own && areaEnCanal(own.area) ? own : null;
    let state: EstadoDelCanal | null = viaOwn && "espera";
    let ownSince = 0;
    const connect = () => {
      if (channel || opening || closed || (state && state !== "respaldo")) return;
      opening = true;
      void prepararTiempoReal(supabase, userId).then((ready) => {
        opening = false;
        if (!ready || channel || closed || !tab.inUse() || (state && state !== "respaldo")) return;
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
      if (!state || state === "respaldo") tell(reopened);
    });
    const stopOwn = viaOwn && escucharCanal(userId, {
      senal: (signal) => { if (signal.tema === viaOwn.area) viaOwn.heard(signal, userId, tell); },
      alDia: (first) => { if (!first) tell(reopened); },
      estado: (next) => {
        state = next;
        ownSince = next === "abierto" ? Date.now() : 0;
        if (next === "abierto") disconnect(); else if (next === "respaldo" && tab.inUse()) { connect(); tell(reopened); }
      },
    });
    if (tab.inUse()) connect();
    const trusted = (since: number) => since > 0 && Date.now() - since > TRUST_AFTER_MS;
    return { listeners, live: () => trusted(joinedAt) || trusted(ownSince), own: () => state === "abierto", retry: () => { if (tab.inUse()) connect(); }, closing: null, close: () => { closed = true; stopOwn?.(); tab.stop(); disconnect(); } };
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
    /** They arrive through the site's own WebSocket. */
    own: (userId: string) => entries.get(userId)?.own() ?? false,
  };
}

/** How old shared data may be before it is asked again: the channel brings the changes, and without it the poll does. */
export const LIVE_FRESH_MS = 2 * 60_000;
export const POLL_FRESH_MS = 30_000;
