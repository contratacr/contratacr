"use client";

import { useLayoutEffect, useSyncExternalStore } from "react";
import { TextoCruzado } from "@/components/search/texto-cruzado";
import type { MapProfessional } from "@/components/maps/search-map-panel";

/**
 * The part of /buscar that arrives late (owner 2026-12-21). The professionals paint at once; the businesses of the search
 * (the section's places, or the businesses mixed into a service) stream in after them because the directory database can
 * take seconds. When they arrive, their block mounts a registrar that hands what the already-painted frame shows about
 * them (map pins, card numbers, the counts and the headline) to the frame through this small store. `key` is the search
 * (SearchResultsLayout's resetKey): a value from another search is never read.
 */
export type LateResults = {
  search: string;
  mapData?: MapProfessional[];
  numbering?: Record<string, number>;
  countLabel?: string;
  resultsTotal?: number;
  headline?: string;
  /** Number of cards before the professionals the infinite list adds (the businesses that arrived). */
  rankOffset?: number;
  sinResultados?: boolean;
};

let actual: LateResults | null = null;
const oyentes = new Set<() => void>();
function suscribir(avisar: () => void) {
  oyentes.add(avisar);
  return () => { oyentes.delete(avisar); };
}

/** What arrived late for this search, or null while it has not (and always on the server). */
export function useLateResults(key: string | undefined): LateResults | null {
  return useSyncExternalStore(suscribir, () => (key && actual?.search === key ? actual : null), () => null);
}

/** Mounted inside the streamed block: hands its values to the frame in the same commit (before paint). */
export function LateResultsRegistrar(props: LateResults) {
  const firma = JSON.stringify(props);
  useLayoutEffect(() => {
    actual = JSON.parse(firma) as LateResults;
    oyentes.forEach((avisar) => avisar());
  }, [firma]);
  return null;
}

/**
 * The desktop headline («287 profesionales en Costa Rica»). While the businesses are on their way it says
 * what is already known («Restaurantes en Heredia»), the same line as the loading frame; the count joins it when it arrives.
 */
export function LateHeadline({ resultsKey, fallback, canal }: { resultsKey: string; fallback: string; canal: string }) {
  const late = useLateResults(resultsKey);
  return <TextoCruzado canal={canal} texto={late?.headline ?? fallback} />;
}
