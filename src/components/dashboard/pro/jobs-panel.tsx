"use client";

import { formatFullPersonName } from "@/lib/display-name";

import { useEffect } from "react";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { JobsManager, type ManagedJob } from "@/components/jobs/jobs-manager";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { LoadFailed } from "@/components/error/load-failed";
import { PanelListSkeleton } from "@/components/ui/content-loading";

type MisEmpleos = { jobs: ManagedJob[]; /** What they published as a client, before having a professional profile. */ clientEmployer: { displayName: string; whatsapp: string } | null };
const SIN_EMPLEOS: MisEmpleos = { jobs: [], clientEmployer: null };

// Caché de sesión: al volver a la sección se pinta lo último que se vio y la
// consulta se repite por detrás. Antes cada entrada arrancaba de cero y
// mostraba el esqueleto aunque no hubiera nada nuevo que cargar.
export function JobsPanel({ professionalId, onCount }: { professionalId: string; onCount?: (total: number) => void }) {
  const { data: { jobs, clientEmployer }, loading, failed, refresh } = useCachedResource<MisEmpleos>(
    `dashboard:my-jobs:${professionalId}`,
    () => cargarEmpleos(professionalId),
    SIN_EMPLEOS,
    { invalidationDomain: "jobs" },
  );
  // El conteo sube al cambiador de «Mis publicaciones»: ahí dice cuántos hay
  // sin tener que entrar a cada vista.
  useEffect(() => { if (!loading) onCount?.(jobs.length); }, [jobs.length, loading, onCount]);
  if (failed) return <LoadFailed />;
  if (loading) {
    return <PanelListSkeleton rows={2} withHeader withTabs />;
  }
  return <JobsManager initialJobs={jobs} professionalId={professionalId} clientEmployer={clientEmployer} embedded onRefresh={() => void refresh()} />;
}

async function cargarEmpleos(professionalId: string): Promise<MisEmpleos> {
  // By the server (GET /api/jobs/posts?mine=1): the browser session reads named columns only, and the number of each
  // job is added there for its owner. Same rows and same order as before.
  void professionalId;
  const res = await fetch("/api/jobs/posts?mine=1", { cache: "no-store" });
  // A failed read is told, never shown as an empty list.
  if (!res.ok) throw new Error(`jobs ${res.status}`);
  const { jobs: data, clientEmployer } = await res.json() as { jobs?: Array<Record<string, unknown>>; clientEmployer?: MisEmpleos["clientEmployer"] };
  const jobs = ((data ?? []) as Array<Record<string, unknown>>).map((row) => ({
    ...row,
    title: repairVisibleText(String(row.title ?? "")),
    applications: ((row.job_applications ?? []) as Array<Record<string, unknown>>).map((application) => ({
      ...application,
      applicant_name: formatFullPersonName(repairVisibleText(
        (application.profiles as { full_name?: string } | null)?.full_name || "Postulante",
      )),
    })),
  })) as ManagedJob[];
  return { jobs, clientEmployer: clientEmployer ?? null };
}
