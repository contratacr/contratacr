"use client";

import { formatFullPersonName } from "@/lib/display-name";

import { useEffect } from "react";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { JobsManager, type ManagedJob } from "@/components/jobs/jobs-manager";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { PanelListSkeleton } from "@/components/ui/content-loading";

const SIN_EMPLEOS: ManagedJob[] = [];

// Caché de sesión: al volver a la sección se pinta lo último que se vio y la
// consulta se repite por detrás. Antes cada entrada arrancaba de cero y
// mostraba el esqueleto aunque no hubiera nada nuevo que cargar.
export function JobsPanel({ professionalId, onCount }: { professionalId: string; onCount?: (total: number) => void }) {
  const { data: jobs, loading, refresh } = useCachedResource<ManagedJob[]>(
    `dashboard:jobs:${professionalId}`,
    () => cargarEmpleos(professionalId),
    SIN_EMPLEOS,
    { invalidationDomain: "jobs" },
  );
  // El conteo sube al cambiador de «Mis publicaciones»: ahí dice cuántos hay
  // sin tener que entrar a cada vista.
  useEffect(() => { if (!loading) onCount?.(jobs.length); }, [jobs.length, loading, onCount]);
  if (loading) {
    return <PanelListSkeleton rows={2} withHeader withTabs />;
  }
  return <JobsManager initialJobs={jobs} professionalId={professionalId} embedded onRefresh={() => void refresh()} />;
}

async function cargarEmpleos(professionalId: string): Promise<ManagedJob[]> {
  // By the server (GET /api/jobs/posts?mine=1): the browser session reads named columns only, and the number of each
  // job is added there for its owner. Same rows and same order as before.
  void professionalId;
  const res = await fetch("/api/jobs/posts?mine=1", { cache: "no-store" }).catch(() => null);
  // A failed read shows the list empty, as the direct query did.
  const { jobs: data } = (res?.ok ? await res.json().catch(() => ({})) : {}) as { jobs?: Array<Record<string, unknown>> };
  return ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    title: repairVisibleText(String(row.title ?? "")),
    applications: ((row.job_applications ?? []) as Array<Record<string, unknown>>).map((application) => ({
      ...application,
      applicant_name: formatFullPersonName(repairVisibleText(
        (application.profiles as { full_name?: string } | null)?.full_name || "Postulante",
      )),
    })),
  })) as ManagedJob[];
}
