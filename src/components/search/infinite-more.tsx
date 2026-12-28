"use client";
import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ProfessionalCardSkeleton } from "@/components/search/professional-card-loading";
import { publishBranches, type JoinedBranch } from "@/lib/directory/chain-store";
import { claveDeRuta, regresoPorHistorial } from "@/lib/volver-por-historial";

// COMING BACK INSIDE THE APP: the batches already loaded are still there, so the list has its height at once and
// RouteScrollReset puts it back without grey rows. In memory only, the last few lists of this document.
type Loaded = { desde: string; chunks: ReactNode[]; next: string | null; rank: number; shown: number; points: unknown[]; openChains: Record<string, number>; joined: JoinedBranch[] };
const cargadas = new Map<string, Loaded>();
const MAX_LISTAS = 4;

/** The rows shown while the next page loads: the one skeleton of a result card (professional-card-loading.tsx). */
export function ResultSkeleton({ rows = 3 }: { rows?: number }) {
  return (
    <>
      {Array.from({ length: rows }, (_, i) => <li key={i} aria-hidden data-more-skeleton className="min-w-0 border-b-8 border-[#f1f4f7] lg:border-b-0"><ProfessionalCardSkeleton /></li>)}
    </>
  );
}

/**
 * Infinite results (owner 2026-11-26): when the end of the list comes into view, the next page is asked for and appended;
 * a skeleton shows meanwhile. `load(next, startRank)` returns the server-rendered cards and the following cursor and,
 * for place results, their map pins: those go to the results map (PlacesMap) as `ccr:places-map-add`.
 */
export function InfiniteMore({ initialNext, startRank, load, label, ready = [], list, openChains }: {
  /** Cards the first load already has beyond its first 20: shown 20 at a time before asking for more. */
  ready?: ReactNode[];
  initialNext: string | null;
  startRank: number;
  /** Name of this list and the chains that already have their «N sucursales» line, with their number: a branch of one of them
   * that comes with a later page goes under that line (chain-store.ts), never as a card of its own. */
  list?: string;
  openChains?: Record<string, number>;
  load: (next: string, startRank: number, openChains?: Record<string, number>) => Promise<{ items: ReactNode; next: string | null; count: number; points?: unknown[]; failed?: boolean; openChains?: Record<string, number>; joined?: JoinedBranch[] }>;
  label: string;
}) {
  // The same first page (its cursor and size), or the kept batches would not follow it.
  const desde = `${initialNext ?? ""}|${startRank}|${ready.length}`;
  const [vuelta] = useState(() => {
    const kept = regresoPorHistorial() ? cargadas.get(claveDeRuta()) : undefined;
    return kept?.desde === desde ? kept : undefined;
  });
  const [chunks, setChunks] = useState<ReactNode[]>(vuelta?.chunks ?? []);
  const [next, setNext] = useState(vuelta ? vuelta.next : initialNext);
  const [rank, setRank] = useState(vuelta?.rank ?? startRank);
  const points = useRef<unknown[]>(vuelta?.points ?? []);
  const chains = useRef<Record<string, number>>(vuelta?.openChains ?? openChains ?? {});
  const [joined, setJoined] = useState<JoinedBranch[]>(vuelta?.joined ?? []);
  // Before the paint: coming back, an open line has all its rows from the first frame.
  useLayoutEffect(() => {
    if (!list) return;
    publishBranches(list, { rows: joined, done: !next });
  }, [list, joined, next]);
  useLayoutEffect(() => (list ? () => publishBranches(list, null) : undefined), [list]);
  const [loading, setLoading] = useState(false);
  const [shown, setShown] = useState(vuelta?.shown ?? 0);
  // A batch that fails is asked again by itself (2 s, 5 s) and then with a button: it used to look like the end of the list.
  const [failures, setFailures] = useState(0);
  const t = useTranslations("search.pagination");
  useEffect(() => {
    if (!chunks.length && !shown) return;
    const ruta = claveDeRuta();
    cargadas.delete(ruta);
    cargadas.set(ruta, { desde, chunks, next, rank, shown, points: points.current, openChains: chains.current, joined });
    if (cargadas.size > MAX_LISTAS) cargadas.delete(cargadas.keys().next().value!);
  }, [desde, chunks, next, rank, shown, joined]);
  // Their pins, once the map of this screen is listening.
  useEffect(() => {
    if (!vuelta?.points.length) return;
    const id = window.setTimeout(() => window.dispatchEvent(new CustomEvent("ccr:places-map-add", { detail: { points: vuelta.points } })), 0);
    return () => window.clearTimeout(id);
  }, [vuelta]);
  const waiting = shown < ready.length;
  const sentinel = useRef<HTMLLIElement>(null);
  useEffect(() => {
    const el = sentinel.current;
    if (!el || (!next && !waiting) || failures) return;
    const root = el.closest<HTMLElement>(".ccr-search-sheet-scroll");
    const scrollable = root && getComputedStyle(root).overflowY !== "visible" ? root : null;
    const io = new IntersectionObserver((entries) => {
      if (!entries.some((e) => e.isIntersecting) || loading) return;
      if (waiting) { setShown((n) => n + 20); return; }
      if (!next) return;
      setLoading(true);
      load(next, rank, chains.current).then((r) => {
        if (r.failed) throw new Error("batch");
        setChunks((c) => [...c, r.items]);
        setRank((x) => x + r.count);
        if (r.openChains) chains.current = { ...chains.current, ...r.openChains };
        if (r.joined?.length) setJoined((j) => [...j, ...r.joined!]);
        setNext(r.next);
        if (r.points?.length) points.current = [...points.current, ...r.points];
        if (r.points?.length) window.dispatchEvent(new CustomEvent("ccr:places-map-add", { detail: { points: r.points } }));
      }).catch(() => setFailures((n) => n + 1)).finally(() => setLoading(false));
    }, { root: scrollable, rootMargin: "600px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [next, rank, loading, load, waiting, failures, shown]);
  const [retries, setRetries] = useState(0);
  useEffect(() => {
    if (!failures || retries >= 2) return;
    const id = window.setTimeout(() => { setRetries((n) => n + 1); setFailures(0); }, retries ? 5000 : 2000);
    return () => window.clearTimeout(id);
  }, [failures, retries]);
  return (
    <>
      {ready.slice(0, shown)}
      {chunks.map((c, i) => <ChunkFragment key={i}>{c}</ChunkFragment>)}
      {failures > 0 && retries >= 2 && (
        <li className="px-4 py-5 text-center">
          <button type="button" data-more-retry onClick={() => { setRetries(0); setFailures(0); }} className="inline-flex min-h-11 items-center rounded-full border border-[#d7e1ea] bg-white px-6 text-sm font-bold text-[#162543]">{t("retry")}</button>
        </li>
      )}
      {(next || waiting) && <li ref={sentinel} aria-hidden className="h-px" />}
      {loading && <ResultSkeleton />}
      {loading && <li className="sr-only" role="status">{label}</li>}
    </>
  );
}

function ChunkFragment({ children }: { children: ReactNode }) {
  return <>{children}</>;
}
