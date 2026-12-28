"use client";
import { crTodayISO } from "@/lib/time-cr";
import {PRO_UI_ENABLED} from '@/lib/pro/enabled-client';
import { PromotionHistory } from "@/components/pro/promotion-history";

import { trackMetaConversion } from "@/lib/analytics/meta-pixel";

import { rutaEmpleo } from "@/lib/marketplace-url";
import { CardActionsMenu } from "@/components/dashboard/card-actions-menu";
import { AutoSaveHint, useAvisoDeGuardado } from "@/components/dashboard/auto-save-hint";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { usePathname } from "@/i18n/navigation";
import { useNativeApp } from "@/hooks/use-native-app";
import { ArrowLeft, BriefcaseBusiness, ChevronDown, Plus } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { invalidateAppData } from "@/lib/app-data-invalidation";
import type { JobPost } from "@/lib/jobs";
import { Button } from "@/components/ui/button";
import { PanelEmptyState, PanelFilterEmpty } from "@/components/ui/content-loading";
import { Modal } from "@/components/ui/modal";
import { SectionHeadline } from "@/components/dashboard/section-headline";
import { JobPostForm } from "@/components/jobs/job-post-form";
import { duenoDelFormulario } from "@/lib/jobs/empleador";
import { Postulantes, type Postulante } from "@/components/jobs/postulantes";
import { cn } from "@/lib/utils";
import { StatusFilterTabs, PUBLICACION_ESTADO_TABS, publicacionBucket, sinFiltros } from "@/components/dashboard/status-filter-tabs";
import { useLocale, useTranslations } from "next-intl";
import { employmentTypeLabel, marketplaceLocale, type MarketplaceLocale } from "@/lib/marketplace-copy";

type Application = Postulante;
export type ManagedJob = JobPost & { applications: Application[] };

const JOBS_MANAGER_COPY = {
  es: {
    applicationStates: { submitted: "Recibida", reviewing: "En revisión", shortlisted: "Preseleccionada", rejected: "Descartada", hired: "Contratada" },
    // UN ESTADO TIENE QUE DECIRSE ENTERO.
    // «Cerrado» a secas, junto al título de un empleo, no dice qué está
    // cerrado ni qué implica; «Vacante cerrada» sí. Y «Borrador» se fue: el
    // formulario publica SIEMPRE (nunca manda `draft`), así que era una
    // palabra para un estado que nadie podía crear. Si alguna fila vieja lo
    // trae, se lee como cerrada, que es lo que es: no se ve en público.
    back: "Volver al panel", title: "Mis empleos", subtitle: "Vacantes para cuando necesita contratar.", publish: "Publicar empleo",
    application: "postulación", applications: "postulaciones", view: "Ver empleo", edit: "Editar", more: "Más opciones",
    close: "Cerrar vacante", republish: "Volver a publicar", remove: "Eliminar", removeTitle: "¿Eliminar este empleo?", removeBody: (n: number) => `Se borra del todo y no se puede recuperar.${n ? ` También se ${n === 1 ? "borra la postulación que recibió, con su currículum y su carta" : `borran las ${n} postulaciones que recibió, con sus currículums y cartas`}. Les avisaremos a quienes siguen esperando respuesta.` : ""}`, removeCancel: "Cancelar", removeError: "No se pudo eliminar", applicationsTitle: "Postulaciones",
    received: "Postulación recibida", message: "Mensaje", viewCv: "Ver CV", viewPortfolio: "Ver su sitio o portafolio",
    noApplications: "Aún no hay postulaciones.", sinActivas: "No tiene empleos activos", sinCerradas: "No tiene empleos inactivos", emptyTitle: "Todavía no ha publicado empleos", emptyBody: "Publique su primera oportunidad laboral.",
    publishTitle: "Publicar empleo", publishSubtitle: "Describa la oportunidad con información clara y verificable.",
    editTitle: "Editar empleo", editSubtitle: "Actualice la información de esta publicación.",
  },
  en: {
    applicationStates: { submitted: "Received", reviewing: "In review", shortlisted: "Shortlisted", rejected: "Rejected", hired: "Hired" },
    back: "Back to dashboard", title: "My jobs", subtitle: "Openings for when you need to hire.", publish: "Post job",
    application: "application", applications: "applications", view: "View job", edit: "Edit", more: "More options",
    close: "Close opening", republish: "Publish again", remove: "Delete", removeTitle: "Delete this job?", removeBody: (n: number) => `It is removed for good and cannot be recovered.${n ? ` The ${n === 1 ? "application you received, with its resume and letter, is" : `${n} applications you received, with their resumes and letters, are`} deleted too. We will notify whoever is still waiting for an answer.` : ""}`, removeCancel: "Cancel", removeError: "Could not delete", applicationsTitle: "Applications",
    received: "Application received", message: "Message", viewCv: "View resume", viewPortfolio: "View their site or portfolio",
    noApplications: "There are no applications yet.", sinActivas: "You have no active jobs", sinCerradas: "You have no inactive jobs", emptyTitle: "You have not posted any jobs yet", emptyBody: "Post your first job opportunity.",
    publishTitle: "Post a job", publishSubtitle: "Describe the opportunity with clear, verifiable information.",
    editTitle: "Edit job", editSubtitle: "Update this job's information.",
  },
} satisfies Record<MarketplaceLocale, Record<string, unknown>>;

// UN color por significado, no un color por estado: azul de marca = está vivo
// ahora; gris = pasó o está en pausa; rojo = SOLO lo que salió mal (cancelado,
// no seleccionado). Un empleo cerrado suele ser el final feliz — pintarlo de
// rojo lo hacía leer como error, y con todo de colores el color deja de decir.

export function JobsManager({ initialJobs, embedded = false, backHref = "/dashboard/profesional?mode=offer&tab=jobs", professionalId, clientEmployer = null, onRefresh }: { initialJobs: ManagedJob[]; embedded?: boolean; backHref?: string; professionalId?: string; /** Un cliente administra sus empleos con su perfil de empleador (migración 775). */ clientEmployer?: { displayName: string; whatsapp: string } | null; onRefresh?: () => void }) {
  const nativeApp = useNativeApp();
  const locale = marketplaceLocale(useLocale());
  const copy = JOBS_MANAGER_COPY[locale];
  const router = useRouter();
  const searchParams = useSearchParams();
  const [jobs, setJobs] = useState(initialJobs);
  const [openId, setOpenId] = useState<string | null>(() => searchParams.get("job"));
  const [publishOpen, setPublishOpen] = useState(false);
  const [editingJob, setEditingJob] = useState<ManagedJob | null>(null);

  useEffect(() => {
    const jobId = searchParams.get("job");
    if (!jobId) return;
    const frame = requestAnimationFrame(() => setOpenId(jobId));
    return () => cancelAnimationFrame(frame);
  }, [searchParams]);

  // La etapa (Activos/Inactivos) viaja en la dirección para que «Ver» abra la
  // ficha y la flecha de atrás devuelva a ESTA lista, no a la de siempre.
  const [etapa, setEtapa] = useState(() => (searchParams.get("etapa") === "cerradas" ? "cerradas" : "activas"));
  const pathname = usePathname();
  const volverAqui = (() => {
    const params = new URLSearchParams(searchParams.toString());
    params.delete("job");
    params.set("etapa", etapa);
    return encodeURIComponent(`${pathname}?${params.toString()}`);
  })();
  // Con pocos elementos no hay etapas dibujadas: la lista sale entera.
  // Past its last day nobody sees it any more: it goes with the closed ones, where it can be published again.
  const estadoVisible = (item: JobPost) => item.status === "published" && !!item.application_deadline && String(item.application_deadline) < crTodayISO() ? "closed" : item.status;
  const visibles = sinFiltros(jobs.length) ? jobs : jobs.filter((item) => publicacionBucket(estadoVisible(item)) === etapa);
  // A status changed here must survive a server re-render that was started
  // before the change committed (quick pause → publish on a slow network);
  // the local status wins until the server snapshot agrees with it.
  const pendingStatus = useRef<Record<string, JobPost["status"]>>({});
  useEffect(() => {
    const frame = requestAnimationFrame(() => setJobs(initialJobs.map((item) => {
      const pending = pendingStatus.current[item.id];
      if (!pending) return item;
      if (item.status === pending) {
        delete pendingStatus.current[item.id];
        return item;
      }
      return { ...item, status: pending };
    })));
    return () => cancelAnimationFrame(frame);
  }, [initialJobs]);


  // Sin perfil profesional ni de empleador todavía (un cliente que aún no publica)
  // el formulario completo vive en su propia pantalla.
  const abrirPublicar = () => {
    if (professionalId || clientEmployer) setPublishOpen(true);
    else router.push("/empleos/publicar?from=panel");
  };
  const tCliente = useTranslations("empleosClientes");
  const { dialogNode, confirm, showMessage } = useAppDialog();
  const aviso = useAvisoDeGuardado();

  // Solo lo que ya no está publicado se puede eliminar, y se pregunta antes:
  // no hay forma de recuperarlo.
  async function eliminar({ id, applications }: ManagedJob) {
    // An application that was withdrawn no longer has anything to lose.
    const recibidas = (applications ?? []).filter((a) => a.status !== "withdrawn").length;
    const result = await confirm({ title: copy.removeTitle, description: copy.removeBody(recibidas), confirmLabel: copy.remove, cancelLabel: copy.removeCancel, tone: "danger" });
    if (!result.confirmed) return;
    let response!: Response;
    await aviso.correr(async () => { response = await fetch(`/api/jobs/posts?id=${encodeURIComponent(id)}`, { method: "DELETE" }); return response.ok; });
    if (!response.ok) {
      const data = await response.json().catch(() => null) as { error?: string } | null;
      await showMessage({ title: copy.removeError, description: data?.error ?? "" });
      return;
    }
    setJobs((current) => current.filter((fila) => fila.id !== id));
    invalidateAppData("jobs");
  }

  async function updateJobStatus(id: string, status: JobPost["status"]) {
    // Se guarda en el momento, así que se confirma a la vista (ver AutoSaveHint).
    await aviso.correr(async () => {
      const response = await fetch("/api/jobs/posts", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ id, status }) });
      if (response.ok) {
        const data = await response.json().catch(() => ({}));
        trackMetaConversion(data.metaConversion);
        // The one it really got: a client's job goes to review instead of being published.
        const real = (data.status ?? status) as JobPost["status"];
        pendingStatus.current[id] = real;
        setJobs((current) => current.map((job) => job.id === id ? { ...job, status: real, ...(data.deadlineCleared ? { application_deadline: null } : {}) } : job));
        invalidateAppData("jobs");
      }
      return response.ok;
    });
  }


  return (
    <div className={embedded ? "text-[#162543]" : "min-h-[calc(100vh-72px)] bg-white px-4 py-6 text-[#162543] sm:px-6 sm:py-10"}>
      <div className={embedded ? "w-full" : "mx-auto max-w-4xl"}>
        <div className="mb-5 flex flex-col gap-4">
          <div className="min-w-0">
            {!embedded && !nativeApp && (
              // Phones: the bar says «← title» (owner 2026-11-27); this arrow and title only from lg (h1 kept for readers).
              <div className="flex items-center gap-2 lg:mb-1.5">
                <Link href={backHref} aria-label={copy.back} data-manager-back className="hidden h-9 w-9 shrink-0 place-items-center rounded-lg text-[#162543] hover:bg-white lg:grid">
                  <ArrowLeft className="h-5 w-5" />
                </Link>
                <h1 className="text-2xl font-bold max-lg:sr-only">{copy.title}</h1>
              </div>
            )}
          </div>
          {/* Cabecera de la sección: el contexto a la izquierda y la acción a la
              derecha, la misma fila que en Mis proyectos y en Soporte. */}
          <SectionHeadline subtitulo={copy.subtitle}>
              {jobs.length > 0 && (<>
              <button type="button" onClick={abrirPublicar} className="hidden min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0089bb] sm:w-auto sm:px-6 lg:flex"><Plus className="h-4 w-4" />{copy.publish}</button>
              <Link href="/empleos/publicar?from=panel" className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-sm font-bold text-white transition-colors hover:bg-[#0089bb] sm:w-auto sm:px-6 lg:hidden max-sm:[&>svg]:hidden"><Plus className="h-4 w-4" />{copy.publish}</Link>
              </>)}
          </SectionHeadline>
        </div>
        {/* Filtro y lista en el mismo bloque y con la misma separación que en
            Mis proyectos: pegado a las tarjetas parecía parte de la primera.
            Las etapas siguen la misma regla: con pocos elementos no se dibujan
            y la lista sale entera. */}
        <div className="flex flex-col gap-3.5">
        <StatusFilterTabs
          tabs={PUBLICACION_ESTADO_TABS}
          masculino
          value={etapa}
          onChange={setEtapa}
          counts={{
            activas: jobs.filter((item) => publicacionBucket(estadoVisible(item)) === "activas").length,
            cerradas: jobs.filter((item) => publicacionBucket(estadoVisible(item)) === "cerradas").length,
          }}
          totalElementos={jobs.length}
        />
        <div className="flex flex-col gap-3.5">
          {visibles.map((job) => {
            const isOpen = openId === job.id;
            return (
              <article key={job.id} className="relative overflow-visible rounded-2xl border border-[#e5e7eb] bg-white shadow-sm">
                <button type="button" onClick={() => setOpenId(isOpen ? null : job.id)} aria-expanded={isOpen} className="flex min-h-24 w-full items-center gap-3 px-4 py-3 text-left sm:gap-4 sm:px-5">
                  {/* Empleos era la única de las tres listas del panel sin caja al
                      inicio: la fila arrancaba en el título y no se alineaba con
                      Mis proyectos ni con Mis promociones. */}
                  <div className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-full ccr-caja-icono !shadow-none sm:h-14 sm:w-14">
                    <BriefcaseBusiness className="h-5 w-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    {/* El estado como ANTETÍTULO, igual que en Postulaciones: en su
                        pastilla a la derecha obligaba a reservarle ancho fijo a TODAS
                        las tarjetas, tuviera la palabra corta o larga, y ese ancho se
                        lo quitaba al título. Arriba no compite con nada y se lee
                        primero, que es lo que uno busca al recorrer la lista. */}
                    {/* SIN ROTULO DE ESTADO. Decia «Vacante cerrada» o «Pausada»
                        encima del titulo, pero la tarjeta ya esta bajo la pestana
                        «Inactivos» y la unica accion de cierre es «Cerrar»: dos
                        palabras que repetian la pestana y distinguian estados que
                        ya no se eligen. */}
                    {job.status === "pending_review" && <p data-job-pending-review className="inline-flex rounded-full bg-[#fef3c7] px-2.5 py-0.5 text-[11px] font-bold text-[#92400e]">{tCliente("statusPendingReview")}</p>}
                    {job.status === "published" && estadoVisible(job) === "closed" && <p data-job-expired className="inline-flex rounded-full bg-[#f1f5f9] px-2.5 py-0.5 text-[11px] font-bold text-[#52627a]">{tCliente("deadlinePassed")}</p>}
                    <h2 className="mt-0.5 text-[15px] font-extrabold leading-tight text-[#162543] sm:text-base">{job.title}</h2>
                    {/* Sin la barrita: separaba el tipo de empleo del conteo de
                        postulaciones, y al irse el conteo quedó colgando sola. */}
                    <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs font-semibold text-[#65758c]">
                      <span className="break-words">{employmentTypeLabel(job.employment_type, locale)}</span>
                      {job.location_label && <><span className="text-[#cbd5e1]">·</span><span className="break-words">{job.location_label}</span></>}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <ChevronDown className={cn("h-5 w-5 text-[#6b7b90] transition", isOpen && "rotate-180")} />
                  </div>
                </button>
                {isOpen && (
                  <div className="px-4 pb-5 pt-3 sm:px-5">
                    {job.description && <p className="ccr-justificado mb-4 whitespace-pre-line break-words text-sm leading-6 text-[#52627a] [overflow-wrap:anywhere]">{job.description}</p>}
                    {job.status === "closed" && !!(job as { review_note?: string | null }).review_note && <p data-job-review-note className="mb-4 break-words rounded-xl bg-[#fff7ed] px-3.5 py-3 text-sm text-[#7c2d12]"><strong>{tCliente("notPublishedReason")}:</strong> {(job as { review_note?: string | null }).review_note}</p>}
                    {PRO_UI_ENABLED && <PromotionHistory key={job.id} contentType="job" contentId={job.id}/>}
                    {/* POSTULANTES (30-nov-2026): la postulación con CV, carta,
                        respuestas y nota vuelve, ahora con avisos en la campana
                        y por push y con la tarjeta en Mensajes. Va ANTES de la
                        fila de acciones: esa fila cierra la tarjeta en las tres
                        secciones (data-ccr-acciones, acciones-de-tarjeta.spec). */}
                    <div className="mb-5"><Postulantes applications={job.applications ?? []} resaltada={searchParams.get("postulante")} /></div>
                                        {/* EDITAR ES LA ACCIÓN DE ESTA FILA, y va en azul lleno:
                        «Ver» solo mira, el «···» guarda lo de cambiar de estado,
                        y editar es a lo que se viene cuando se abre una
                        publicación propia. La misma fila en las tres secciones. */}
                    <div data-job-actions={job.id} className="ccr-acciones-tarjeta relative grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_40px] gap-2">
                      <Link href={`${rutaEmpleo(job)}?from=${volverAqui}`} className="inline-flex min-h-10 w-full items-center justify-center rounded-full border border-[#d7e1ea] px-3 text-xs font-bold text-[#162543]">{copy.view}</Link>
                      <button type="button" onClick={() => setEditingJob(job)} className="hidden min-h-10 w-full items-center justify-center rounded-full bg-[#009FD9] px-3 text-xs font-bold text-white transition-colors hover:bg-[#0089bb] lg:inline-flex">{copy.edit}</button>
                      <Link href={`/empleos/${job.id}/editar?from=panel`} className="inline-flex min-h-10 w-full items-center justify-center rounded-full bg-[#009FD9] px-3 text-xs font-bold text-white transition-colors hover:bg-[#0089bb] lg:hidden">{copy.edit}</Link>
                      {/* EL MISMO «···» Y LAS MISMAS DOS OPCIONES QUE EN
                          PROMOCIONES Y PROYECTOS. «Pausar» se retira: hacia
                          exactamente lo mismo que «Cerrar vacante» —la saca del
                          tablero publico y la manda a «Inactivos», y las dos se
                          deshacen con «Volver a publicar»—, asi que eran dos
                          palabras para un solo resultado y habia que pensar
                          cual elegir. Lo unico que cambiaba era el rotulo que
                          veia el dueno en su propia tarjeta. */}
                      <CardActionsMenu
                        label={copy.more}
                        triggerClassName="h-10 w-10 border-[#d7e1ea]"
                        actions={job.status === "published"
                          ? [
                              { label: copy.close, destructive: true, onClick: () => updateJobStatus(job.id, "closed") },
                            ]
                          : job.status === "pending_review"
                          ? [
                              { label: copy.remove, destructive: true, onClick: () => void eliminar(job) },
                            ]
                          : [
                              { label: copy.republish, primary: true, onClick: () => updateJobStatus(job.id, "published") },
                              { label: copy.remove, destructive: true, onClick: () => void eliminar(job) },
                            ]}
                      />
                    </div>
                  </div>
                )}
              </article>
            );
          })}
          {jobs.length > 0 && visibles.length === 0 && (
            <PanelFilterEmpty icon={BriefcaseBusiness} title={etapa === "cerradas" ? copy.sinCerradas : copy.sinActivas} />
          )}
          {jobs.length === 0 && (
            // El MISMO vacío del resto del app, ya no una copia a mano.
            <PanelEmptyState
              icon={BriefcaseBusiness}
              title={copy.emptyTitle}
              description={copy.emptyBody}
              action={(<>
                <Button type="button" size="crear" onClick={abrirPublicar} className="hidden lg:inline-flex">{copy.publishTitle}</Button>
                <Button asChild size="crear" className="lg:hidden"><Link href="/empleos/publicar?from=panel">{copy.publishTitle}</Link></Button>
              </>)}
            />
          )}
        </div>
        </div>
      </div>
      {publishOpen && (professionalId || clientEmployer) && (
        <Modal historial={false} onClose={() => setPublishOpen(false)} title={copy.publishTitle} size="lg" bodyClassName="bg-white px-0 py-0">
          <JobPostForm onCancel={() => setPublishOpen(false)} professionalId={professionalId ?? null} clientEmployer={professionalId ? null : clientEmployer} presentation="modal" backHref={backHref} onSaved={(id, title) => { setPublishOpen(false); onRefresh?.(); router.push(`${rutaEmpleo({ id, title })}?from=panel`); }} />
        </Modal>
      )}
      {editingJob && (professionalId || clientEmployer) && (
        <Modal historial={false} onClose={() => setEditingJob(null)} title={copy.editTitle} size="lg" bodyClassName="bg-white px-0 py-0">
          <JobPostForm onCancel={() => setEditingJob(null)} key={editingJob.id} {...duenoDelFormulario(editingJob, professionalId, clientEmployer)} initialJob={editingJob} presentation="modal" backHref={backHref} onSaved={() => { setEditingJob(null); onRefresh?.(); router.refresh(); }} />
        </Modal>
      )}
      {dialogNode}
      <AutoSaveHint {...aviso.estado} />
    </div>
  );
}
