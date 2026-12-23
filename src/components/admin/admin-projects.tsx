"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronLeft, ChevronRight, ClipboardList, Loader2, Search, Trash2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs";
import { useAdminAutoRefresh } from "@/hooks/use-admin-auto-refresh";
import { useCachedResource } from "@/hooks/use-cached-resource";
import { cn, getInitials } from "@/lib/utils";
import { formatId } from "@/lib/cedula";
import { ProjectToJobButton } from "@/components/admin/admin-project-to-job";
import { EditPublicationButton, PublicationEditor, PublicationStatsLine } from "@/components/admin/admin-publication-tools";
import type { PublicationStats } from "@/lib/admin/publication-stats";

type AdminProject = {
  id: string;
  title: string;
  description: string | null;
  status: string;
  category_label: string | null;
  location_label: string | null;
  budget_min: number | null;
  budget_max: number | null;
  timeline: string | null;
  client_identity_status: string | null;
  created_at: string;
  updated_at: string | null;
  completed_at: string | null;
  work_done_at: string | null;
  archived_by_client: boolean;
  /** Falso solo en los publicados antes del tablero público: no salen ahí. */
  allow_direct_contact: boolean;
  moderationHidden?: boolean;
  for_someone_else: boolean;
  beneficiary_name: string | null;
  beneficiary_dob: string | null;
  stats?: PublicationStats;
  client: {
    id: string | null;
    name: string | null;
    email: string | null;
    cedula: string | null;
    avatar_url: string | null;
  };
  accepted_professional: {
    id: string;
    profile_id: string | null;
    name: string | null;
    email: string | null;
    avatar_url: string | null;
  } | null;
};

type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  pages: number;
};

const FILTERS = [
  { id: "all", label: "Todas" },
  { id: "open", label: "Abiertas" },
  { id: "in_progress", label: "En curso" },
  { id: "awaiting_confirmation", label: "Por confirmar" },
  { id: "completed", label: "Finalizadas" },
  { id: "cancelled", label: "Canceladas" },
] as const;

const STATUS_META: Record<string, { label: string; className: string }> = {
  open: { label: "Abierta", className: "border-[#bae6fd] bg-[#e0f2fe] text-[#0369a1]" },
  in_progress: { label: "En curso", className: "border-[#c7d2fe] bg-[#eef2ff] text-[#4338ca]" },
  awaiting_confirmation: { label: "Por confirmar", className: "border-[#bae6fd] bg-[#f0f9ff] text-[#0369a1]" },
  completed: { label: "Finalizada", className: "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d]" },
  cancelled: { label: "Cancelada", className: "border-[#e5e7eb] bg-[#f9fafb] text-[#6b7280]" },
};

function fmtDateTime(value: string | null | undefined) {
  if (!value) return "Sin fecha";
  return new Date(value).toLocaleString("es-CR", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).replace(".", "");
}

function statusMeta(status: string) {
  return STATUS_META[status] ?? { label: status, className: "border-[#e5e7eb] bg-[#f9fafb] text-[#6b7280]" };
}

function fmtBudget(project: AdminProject) {
  const min = project.budget_min;
  const max = project.budget_max;
  const fmt = (amount: number) => `₡${amount.toLocaleString("es-CR")}`;
  if (min && max) return `${fmt(min)} - ${fmt(max)}`;
  if (min) return `Desde ${fmt(min)}`;
  if (max) return `Hasta ${fmt(max)}`;
  return "A convenir";
}

// Al cliente no se le pide verificarse: la etiqueta sale solo si hay algo que
// decir. «Sin verificar» en todos los proyectos parecía una tarea pendiente.
function identityLabel(status: string | null) {
  if (status === "verified") return "Cliente verificado";
  if (status === "pending") return "Identidad pendiente";
  return null;
}

function identityClass(status: string | null) {
  if (status === "verified") return "bg-[#e0f2fe] text-[#0369a1]";
  if (status === "pending") return "bg-[#fff7ed] text-[#c2410c]";
  return "bg-[#f3f4f6] text-[#6b7280]";
}

function PersonLink({ id, name }: { id: string | null; name: string | null }) {
  if (!id) return <span className="font-semibold text-[#162543]">{name || "Sin cuenta"}</span>;
  return (
    <Link href={`/admin/usuarios/${id}`} className="font-semibold text-[#162543] transition hover:text-[#009FD9]">
      {name || "Sin nombre"}
    </Link>
  );
}

function Avatar({ name, src }: { name: string | null; src?: string | null }) {
  return (
    <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-bold ccr-caja-icono-plana">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" />
      ) : (
        getInitials(name || "?")
      )}
    </div>
  );
}

type Listing = { items: AdminProject[]; counts: Record<string, number>; pagination: Pagination };
const EMPTY_LISTING: Listing = { items: [], counts: {}, pagination: { page: 1, pageSize: 25, total: 0, pages: 1 } };

export function AdminProjects() {
  const [filter, setFilter] = useState<string>("all");
  const [q, setQ] = useState("");
  const [debouncedQ, setDebouncedQ] = useState("");
  const [page, setPage] = useState(1);
  // The listing for these filters lives in the shared cache: coming back to a
  // page already seen paints it at once and refreshes quietly.
  const listQuery = useMemo(() => {
    const params = new URLSearchParams({ filter, page: String(page), pageSize: "25" });
    if (debouncedQ) params.set("q", debouncedQ);
    return params.toString();
  }, [debouncedQ, filter, page]);
  const { data: listing, loading, refresh, setData: setListing } = useCachedResource<Listing>(
    `admin:projects:${listQuery}`,
    async () => {
      try {
        const res = await fetch(`/api/admin/projects?${listQuery}`, { cache: "no-store" });
        const data = await res.json();
        return {
          items: data.projects ?? [],
          counts: data.counts ?? {},
          pagination: data.pagination ?? { page, pageSize: 25, total: 0, pages: 1 },
        };
      } catch {
        return { items: [], counts: {}, pagination: { page, pageSize: 25, total: 0, pages: 1 } };
      }
    },
    EMPTY_LISTING,
  );
  const { items, counts, pagination } = listing;

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedQ(q.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [q]);

  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [publicandoId, setPublicandoId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  // Un proyecto abierto de antes del tablero no lo ve NADIE hoy: bajo la regla
  // vieja lo veían los profesionales de su oficio en «Oportunidades», y esa
  // pestaña ya no existe. Esto le devuelve audiencia, con el alcance mayor que
  // eso implica; por eso lo decide un administrador y queda en la bitácora.
  async function publicarEnTablero(id: string) {
    if (!window.confirm("El proyecto saldrá en el tablero público /solicitudes, donde lo ve cualquiera. ¿Continuar?")) return;
    setPublicandoId(id);
    try {
      const res = await fetch("/api/admin/projects", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, action: "publicar_en_tablero" }),
      });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No se pudo publicar.");
      setListing((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === id ? { ...item, allow_direct_contact: true } : item)),
      }));
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo publicar.");
    } finally {
      setPublicandoId(null);
    }
  }

  async function removeProject(id: string) {
    const reason=window.prompt("Motivo para retirar este proyecto de publicación (reversible):")?.trim();
    if(!reason || reason.length<5)return;
    setDeletingId(id);
    try {
      const res = await fetch("/api/admin/moderacion", { method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({kind:"project",id,action:"hide",reason}) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "No se pudo eliminar.");
      await refresh();
    } catch (error) {
      window.alert(error instanceof Error ? error.message : "No se pudo eliminar.");
    } finally {
      setDeletingId(null);
    }
  }

  const load = useCallback(async () => {
    await refresh();
  }, [refresh]);
  useAdminAutoRefresh(() => void load(), [load]);

  const filterCounts = useMemo(
    () => Object.fromEntries(FILTERS.map((tab) => [tab.id, counts[tab.id] ?? 0])),
    [counts],
  );

  function changeFilter(next: string) {
    setFilter(next);
    setPage(1);
  }

  const showingFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const showingTo = Math.min(pagination.total, pagination.page * pagination.pageSize);

  return (
    <div>
      <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="h-5 w-5 text-[#009FD9]" />
          <div>
            <h1 className="text-xl font-bold text-[#162543]">Proyectos</h1>
            <p className="mt-0.5 text-sm text-[#6b7280]">Proyectos publicados por clientes. Los profesionales los contactan por WhatsApp o llamada.</p>
          </div>
        </div>
        {!loading && (
          <span className="rounded-full bg-[#f3f4f6] px-3 py-1 text-xs font-semibold text-[#6b7280]">
            {pagination.total.toLocaleString("es-CR")} en esta vista
          </span>
        )}
      </div>

      <div className="mb-4 rounded-xl border border-[#e5e7eb] bg-white p-4">
        <label className="text-xs font-semibold text-[#6b7280]" htmlFor="admin-projects-search">
          Buscar proyecto
        </label>
        <div className="relative mt-2">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#68778d]" />
          <input
            id="admin-projects-search"
            value={q}
            onChange={(event) => setQ(event.target.value)}
            placeholder="Título, persona, cédula o ubicación"
            className="h-11 w-full rounded-xl border border-[#d7e1ea] bg-white pl-10 pr-3 text-sm text-[#162543] outline-none transition focus:border-[#009FD9] focus:ring-2 focus:ring-[#bfefff]"
          />
        </div>
        <p className="mt-2 text-xs text-[#68778d]">Busque por título, cliente, profesional, servicio, identificación o ubicación. Incluye proyectos activos, finalizados, cancelados y archivados.</p>
      </div>

      <AdminFilterTabs tabs={FILTERS} value={filter} onChange={changeFilter} counts={filterCounts} />

      <div className="overflow-hidden rounded-xl border border-[#e5e7eb] bg-white">
        {loading ? (
          <div className="flex justify-center py-16">
            <Loader2 className="h-7 w-7 animate-spin text-[#009FD9]" />
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center">
            <ClipboardList className="mx-auto mb-2 h-10 w-10 text-[#cbd5e1]" />
            <p className="text-sm text-[#6b7280]">No hay proyectos en esta vista.</p>
          </div>
        ) : (
          <ul className="divide-y divide-[#eef2f6]">
            {items.map((project) => {
              const meta = statusMeta(project.status);
              return (
                <li key={project.id} className="px-4 py-4 transition-colors hover:bg-[#f9fafb]">
                  <div className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(300px,0.8fr)]">
                    <div className="min-w-0">
                      <div className="flex min-w-0 items-start gap-3">
                        <Avatar name={project.client.name} src={project.client.avatar_url} />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <p className="min-w-0 break-words text-sm font-semibold text-[#162543]">{project.title}</p>
                            <span className={cn("shrink-0 rounded-md border px-2 py-1 text-xs font-semibold", meta.className)}>
                              {meta.label}
                            </span>
                            {identityLabel(project.client_identity_status) && (
                            <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold", identityClass(project.client_identity_status))}>
                              {identityLabel(project.client_identity_status)}
                            </span>
                            )}
                          </div>
                          <p className="mt-1 text-sm text-[#4b5563]">{project.description || "Sin descripción."}</p>
                          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[#6b7280]">
                            <span>{project.category_label || "Sin servicio"}</span>
                            <span>{project.location_label || "Sin ubicación"}</span>
                            <span>{fmtBudget(project)}</span>
                            {project.timeline && <span>{project.timeline}</span>}
                            {project.archived_by_client && <span>Archivada por cliente</span>}
                          </div>
                          {project.for_someone_else && (
                            <p className="mt-2 rounded-lg border border-[#e5e7eb] bg-white px-3 py-2 text-xs text-[#6b7280]">
                              Para otra persona: {project.beneficiary_name || "sin nombre"}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid gap-3 rounded-xl border border-[#eef2f6] bg-white p-3 text-sm sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#68778d]">Cliente</p>
                        <p className="mt-0.5 break-words"><PersonLink id={project.client.id} name={project.client.name} /></p>
                        <p className="mt-0.5 break-words text-xs text-[#6b7280]">{project.client.email || "Sin correo"}</p>
                        {project.client.cedula && <p className="mt-0.5 text-xs text-[#6b7280]">{formatId(project.client.cedula)}</p>}
                      </div>
                      <div className="min-w-0">
                        <p className="text-[11px] font-semibold uppercase tracking-wide text-[#68778d]">Contactos</p>
                        <PublicationStatsLine stats={project.stats} showPhone />
                        {project.accepted_professional ? (
                          <>
                            <p className="mt-1 break-words text-xs text-[#6b7280]">Aceptada:</p>
                            <p className="break-words text-xs">
                              <PersonLink id={project.accepted_professional.profile_id} name={project.accepted_professional.name} />
                            </p>
                          </>
                        ) : (
                          <p className="mt-1 text-xs text-[#68778d]">Sin profesional aceptado</p>
                        )}
                        <p className="mt-1 text-xs text-[#68778d]">Creada: {fmtDateTime(project.created_at)} · ID: {project.id.slice(0, 8)}</p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 sm:col-span-2 lg:col-span-1 xl:col-span-2">
                        {project.moderationHidden&&<p className="text-xs font-semibold text-red-800">Retirado por moderación</p>}
                        {!project.moderationHidden && <EditPublicationButton disabled={deletingId === project.id} onClick={() => setEditingId(editingId === project.id ? null : project.id)} />}
                        {project.status === "open" && !project.allow_direct_contact && !project.moderationHidden && (
                          <button
                            type="button"
                            disabled={publicandoId === project.id}
                            onClick={() => void publicarEnTablero(project.id)}
                            className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#007fae] hover:bg-[#eaf6fc] disabled:opacity-60"
                          >
                            {publicandoId === project.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                            Publicar en el tablero
                          </button>
                        )}
                        {project.status === "open" && !project.accepted_professional && !project.moderationHidden && <ProjectToJobButton projectId={project.id} onDone={() => void refresh()} />}
                        <button
                          type="button"
                          disabled={deletingId === project.id}
                          onClick={() => void removeProject(project.id)}
                          className="inline-flex h-8 items-center gap-1 rounded-lg px-2.5 text-xs font-semibold text-[#b91c1c] hover:bg-[#fef2f2] disabled:opacity-60"
                        >
                          {deletingId === project.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />} Retirar de publicación
                        </button>
                        <Link className="text-xs underline" href={`/admin/reportes?targetType=project&targetId=${project.id}`}>Historial y restauración</Link>
                      </div>
                    </div>
                  </div>
                  {editingId === project.id && (
                    <PublicationEditor
                      kind="project"
                      id={project.id}
                      title={project.title}
                      description={project.description ?? ""}
                      onCancel={() => setEditingId(null)}
                      onSaved={(value) => {
                        setEditingId(null);
                        setListing((current) => ({ ...current, items: current.items.map((item) => (item.id === project.id ? { ...item, ...value, updated_at: new Date().toISOString() } : item)) }));
                      }}
                    />
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {!loading && pagination.pages > 1 && (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 text-sm">
          <p className="text-[#6b7280]">
            Mostrando {showingFrom.toLocaleString("es-CR")}-{showingTo.toLocaleString("es-CR")} de {pagination.total.toLocaleString("es-CR")}
          </p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={pagination.page <= 1}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#d7e1ea] bg-white px-3 text-sm font-semibold text-[#374151] transition hover:bg-[#f9fafb] disabled:cursor-not-allowed disabled:opacity-50"
            >
              <ChevronLeft className="h-4 w-4" />
              Anterior
            </button>
            <span className="text-xs font-semibold text-[#6b7280]">
              Pagina {pagination.page} de {pagination.pages}
            </span>
            <button
              type="button"
              onClick={() => setPage((current) => Math.min(pagination.pages, current + 1))}
              disabled={pagination.page >= pagination.pages}
              className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-[#d7e1ea] bg-white px-3 text-sm font-semibold text-[#374151] transition hover:bg-[#f9fafb] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Siguiente
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
