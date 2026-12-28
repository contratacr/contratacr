"use client";

import { useEffect, useMemo } from "react";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { OffersManager } from "@/components/offers/offers-manager";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import type { ProfessionalOffer } from "@/lib/offers";
import { getAllCategories, getCategoryLabel } from "@/lib/data/categories";
import { useLocale } from "next-intl";
import { LoadFailed } from "@/components/error/load-failed";
import { PanelListSkeleton } from "@/components/ui/content-loading";

const SIN_OFERTAS: ProfessionalOffer[] = [];

// Caché de sesión: al volver a la sección se pinta lo último que se vio y la
// consulta se repite por detrás, igual que en Empleos. Antes cada entrada
// arrancaba de cero y mostraba el esqueleto aunque no hubiera nada nuevo.
export function OffersPanel({ professionalId, onCount }: { professionalId: string; onCount?: (total: number) => void }) {
  const locale = useLocale();
  const { data: offers, loading, failed, refresh } = useCachedResource<ProfessionalOffer[]>(
    `dashboard:offers:${professionalId}`,
    () => cargarOfertas(professionalId),
    SIN_OFERTAS,
    { invalidationDomain: "offers" },
  );
  const serviceOptions = useMemo(() => getAllCategories().map((category) => ({ value: category.id, label: getCategoryLabel(category.id, locale) })), [locale]);
  // El conteo sube al cambiador de «Mis publicaciones».
  useEffect(() => { if (!loading) onCount?.(offers.length); }, [offers.length, loading, onCount]);
  if (failed) return <LoadFailed />;
  if (loading) {
    return <PanelListSkeleton rows={2} />;
  }
  return <OffersManager initialOffers={offers} professionalId={professionalId} serviceOptions={serviceOptions} embedded onRefresh={() => void refresh()} />;
}

async function cargarOfertas(professionalId: string): Promise<ProfessionalOffer[]> {
  // By the server (GET /api/offers?mine=1): the browser session reads named columns only, and the number of each
  // promotion is added there for its owner. Same rows and same order as before.
  void professionalId;
  const res = await fetch("/api/offers?mine=1", { cache: "no-store" });
  // A failed read is told, never shown as an empty list.
  if (!res.ok) throw new Error(`offers ${res.status}`);
  const { offers: data } = await res.json() as { offers?: Array<Record<string, unknown>> };
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    title: repairVisibleText(String(row.title ?? "")),
    description: repairVisibleText(String(row.description ?? "")),
    image_urls: Array.isArray(row.image_urls) ? row.image_urls : [],
  })) as ProfessionalOffer[];
}
