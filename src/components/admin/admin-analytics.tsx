"use client";
import { AdminCampaignAds } from "@/components/admin/admin-campaign-ads";
import type { CampaignAds } from "@/lib/admin/campaign-ads";
import { AdminMeasurement } from "./admin-measurement";
import { PERIODS, periodWindow } from "@/lib/admin/periods";
import { LoadFailed } from "./load-failed";
import type { MeasurementReport } from "@/lib/analytics/measurement-report";
import { createContext, useContext, useState } from "react";
import { AdminPublicationAnswers } from "./admin-publication-answers";
import type { PublicationAnswers } from "@/lib/admin/publication-answers";
import { AdminContactBreakdown } from "./admin-contact-breakdown";
import { formatFullPersonName } from "@/lib/display-name";
import { AdminActivityJourney } from "./admin-activity-journey";
import { AdminBusinessAnalytics } from "./admin-business-analytics";
import type { BusinessAnalytics } from "@/lib/admin/business-analytics";
import { ArrowDownRight, ArrowUpRight, Headset, MapPinned, Megaphone, MessagesSquare, Minus, Search, Smartphone, UserCheck, Users } from "lucide-react";
import { Link } from "@/i18n/navigation";
import type { AdminAcquisition, AdminReports, Count, ReportBlock, WeekCompare } from "@/lib/admin/reports";

// Analítica is meant to be scanned, not read: one big number per fact, a short
// label, and the comparison as a compact chip. Explanations live in `title`
// tooltips so the page stays quiet.

const fmt = (n: number) => n.toLocaleString("es-CR");

function pct(part: number, whole: number) {
  if (whole <= 0) return null;
  return Math.round((part / whole) * 100);
}

type AnalyticsView = "overview" | "contacts" | "businesses" | "acquisition" | "platforms" | "activity";
const AnalyticsViewContext = createContext<AnalyticsView>("overview");

function Section({ icon: Icon, title, sub, children, action, className, group = "overview" }: { group?: AnalyticsView; icon: typeof Users; title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode; className?: string }) {
  const active = useContext(AnalyticsViewContext);
  if (active !== group) return null;
  return (
    <section className={`rounded-2xl border border-[#e5e7eb] bg-white p-4 sm:p-5 ${className ?? ""}`}>
      <div className="mb-4 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[#f1f5f9] text-[#0f172a]"><Icon className="h-4 w-4" /></span>
          <div>
            <h2 className="text-sm font-bold text-[#0f172a]">{title}</h2>
            {sub && <p className="text-[11px] text-[#64748b]">{sub}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Delta({ data }: { data: WeekCompare }) {
  const diff = data.now - data.prev;
  const Icon = diff > 0 ? ArrowUpRight : diff < 0 ? ArrowDownRight : Minus;
  const tone = diff > 0 ? "bg-emerald-50 text-emerald-700" : diff < 0 ? "bg-red-50 text-red-600" : "bg-[#f1f5f9] text-[#64748b]";
  return (
    <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${tone}`} data-delta title={`Periodo anterior: ${fmt(data.prev)}`}>
      <Icon className="h-3 w-3" />
      {diff === 0 ? "igual" : `${diff > 0 ? "+" : ""}${fmt(diff)}`}
    </span>
  );
}

/** `failed`: the number could not be read. It says so; it is never painted as a zero. */
const CONSENT = "Solo quienes aceptaron cookies.";
function Kpi({ label, data, help, note, compare = true, failed = false }: { label: string; data: WeekCompare; help?: string; note?: string; compare?: boolean; failed?: boolean }) {
  return (
    <div className="rounded-xl border border-[#e5e7eb] bg-white p-3" title={help}>
      <p className="min-h-8 text-xs font-medium leading-4 text-[#64748b]">{label}</p>
      <div className="mt-1 flex items-end justify-between gap-2">
        {failed ? <p className="text-sm font-semibold text-amber-900">No pudimos cargar</p> : <>
          <p className="text-3xl font-bold leading-none tabular-nums text-[#0f172a]">{fmt(data.now)}</p>
          {compare && <Delta data={data} />}
        </>}
      </div>
      {note && <p className="mt-1 text-xs text-[#64748b]">{note}</p>}
    </div>
  );
}

function Funnel({ steps }: { steps: { label: string; value: number | null; prev?: number; help: string }[] }) {
  const max = Math.max(1, ...steps.map((s) => s.value ?? 0));
  return (
    <ol className="space-y-3">
      {steps.map((step) => {
        return (
          <li key={step.label} title={step.help}>
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-semibold text-[#0f172a]">{step.label}</span>
              <span className="flex shrink-0 items-center gap-2 tabular-nums">
                <span className={step.value === null ? "font-semibold text-amber-900" : "font-bold text-[#0f172a]"}>{step.value === null ? "No pudimos cargar" : fmt(step.value)}</span>
                {step.value !== null && step.prev !== undefined && <Delta data={{ now: step.value, prev: step.prev }} />}
              </span>
            </div>
            <div className="mt-1 h-2 w-full overflow-hidden rounded-full bg-[#f1f5f9]">
              <div className="h-full rounded-full bg-[#009FD9]" style={{ width: `${((step.value ?? 0) / max) * 100}%` }} />
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function Segmented({ parts }: { parts: { label: string; value: number; color: string }[] }) {
  const total = parts.reduce((a, p) => a + p.value, 0);
  if (total === 0) return <p className="text-sm text-[#64748b]">Sin datos</p>;
  return (
    <div>
      <div className="flex h-3 w-full overflow-hidden rounded-full bg-[#f1f5f9]">
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.label} style={{ width: `${(p.value / total) * 100}%`, backgroundColor: p.color }} title={`${p.label}: ${p.value}`} />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
        {parts.filter((p) => p.value > 0).map((p) => (
          <span key={p.label} className="inline-flex items-center gap-1.5 text-xs text-[#475569]">
            <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: p.color }} />
            {p.label} <span className="font-semibold text-[#0f172a]">{p.value}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function Ranked({ items, color }: { items: Count[]; color: string }) {
  if (items.length === 0) return <p className="text-sm text-[#64748b]">Sin datos</p>;
  const max = Math.max(1, ...items.map((i) => i.value));
  return (
    <div className="flex flex-col gap-2.5">
      {items.map((it) => (
        <div key={it.label}>
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="break-words text-[#334155]">{it.label}</span>
            <span className="shrink-0 font-semibold tabular-nums text-[#0f172a]">{fmt(it.value)}</span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-[#f1f5f9]">
            <div className="h-full rounded-full" style={{ width: `${(it.value / max) * 100}%`, backgroundColor: color }} />
          </div>
        </div>
      ))}
    </div>
  );
}

// One row per origin: professionals and clients it brought, last 30 days and
// all time. Campaign names come straight from utm_campaign.
function Acquisition({ data, label }: { data: AdminAcquisition; label: string }) {
  if (data.tracked === 0) {
    return <p className="text-sm text-[#64748b]">Sin datos de origen registrados. Las cuentas anteriores al seguimiento pueden no tener este dato.</p>;
  }
  const th = "pb-2 text-right text-[11px] font-semibold uppercase tracking-wide text-[#64748b]";
  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr>
              <th className="pb-2 text-left text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Origen</th>
              <th className={th} colSpan={2}>{label}</th>
              <th className={th} colSpan={2}>Total</th>
            </tr>
            <tr className="text-right text-[11px] text-[#64748b]">
              <th />
              <th className="pb-1 pl-2 font-medium">Prof.</th>
              <th className="pb-1 pl-2 font-medium">Clientes</th>
              <th className="pb-1 pl-2 font-medium">Prof.</th>
              <th className="pb-1 pl-2 font-medium">Clientes</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#eef2f6]">
            {data.rows.map((row) => (
              <tr key={row.key}>
                <td className="py-2 pr-3 font-semibold text-[#0f172a]">{row.label}</td>
                <td className="py-2 text-right tabular-nums text-[#0f172a]">{fmt(row.pros30)}</td>
                <td className="py-2 text-right tabular-nums text-[#0f172a]">{fmt(row.clients30)}</td>
                <td className="py-2 text-right tabular-nums text-[#64748b]">{fmt(row.pros)}</td>
                <td className="py-2 text-right tabular-nums text-[#64748b]">{fmt(row.clients)}</td>
              </tr>
            ))}
            {data.untracked > 0 && (
              <tr>
                <td className="py-2 pr-3 text-[#64748b]">Sin dato</td>
                <td className="py-2 text-right tabular-nums text-[#64748b]" colSpan={2}>{fmt(data.untracked30)}</td>
                <td className="py-2 text-right tabular-nums text-[#64748b]" colSpan={2}>{fmt(data.untracked)}</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {data.campaigns.length > 0 && (
        <div className="mt-4">
          <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Por campaña</p>
          <ul className="divide-y divide-[#eef2f6]">
            {data.campaigns.map((c) => (
              <li key={`${c.source}|${c.label}`} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0 break-words font-semibold text-[#0f172a]">{c.label} <span className="font-normal text-[#64748b]">· {c.source}</span></span>
                <span className="shrink-0 text-xs tabular-nums text-[#64748b]"><strong className="text-[#0f172a]">{c.pros}</strong> prof. · <strong className="text-[#0f172a]">{c.clients}</strong> clientes</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function runtimeActionLabel(action: string) {
  const labels: Record<string, string> = {
    profile_view: "Vistas de perfiles", search_performed: "Búsquedas", whatsapp_click: "Clics a WhatsApp · todas las secciones",
    phone_click: "Clics en llamar · todas las secciones", email_click: "Correos · todas las secciones", internal_message_sent: "Mensajes enviados",
    quote_created: "Cotizaciones enviadas", project_published: "Proyectos publicados",
    project_lead_whatsapp: "Contactos a proyectos por WhatsApp", project_lead_phone: "Clics en llamar de proyectos",
    project_view: "Visitas a proyectos", review_created: "Reseñas",
    favorite_add: "Favoritos guardados", favorite_remove: "Favoritos retirados", profile_share: "Perfiles compartidos",
    job_view: "Vistas de empleos", job_application_sent: "Postulaciones", offer_view: "Vistas de promociones",
    assistant_question: "Preguntas al asistente", identity_verified: "Identidades verificadas",
    campaign_click: "Llegadas desde campañas", contact_gate_shown: "Intentos de contacto",
    external_link_click: "Enlaces externos", service_contact: "Contactos únicos a servicios",
    professional_profile_published: "Perfiles profesionales publicados", professional_project_contact: "Contactos únicos a proyectos",
    service_offer_published: "Promociones publicadas", employer_job_published: "Empleos publicados",
    page_freeze: "Bloqueos de pantalla", availability_view: "Disponibilidad consultada",
  };
  if (action.startsWith("conversion_")) return `${labels[action.slice(11)] ?? action.slice(11).replaceAll("_", " ")} · conversiones registradas`;
  return labels[action] ?? action.replaceAll("_", " ");
}

export function AdminAnalytics({ data, measurement, business, answers, campaignAds }: { data: AdminReports; measurement?: MeasurementReport; business?: BusinessAnalytics; answers?: PublicationAnswers; campaignAds?: CampaignAds | null }) {
  const [active, setActive] = useState<AnalyticsView>("overview");
  const allTime = data.reportingPeriod === "all";
  const period = data.reportingPeriod === "week" || !data.reportingPeriod ? "7" : data.reportingPeriod;
  const periodLabel = periodWindow(period).label;
  const runtimeNote = period === "today" ? "Últimas 24 horas, no el día calendario; sin comparación." : "Sin comparación.";
  const { users, pros, support, insights } = data;
  const failed = (...blocks: ReportBlock[]) => blocks.some((block) => data.unavailable.includes(block));
  const measurementParts = measurement ? [measurement.operations, measurement.campaigns, measurement.consent] : [];
  const visits = (key: "visitors" | "sessions") => data.runtimeUsage ? fmt(data.runtimeUsage.rows.reduce((sum, row) => sum + Number(row[key] || 0), 0)) : null;
  const totalClass = (known: boolean) => known ? "mt-1 text-2xl font-extrabold tabular-nums text-[#162543]" : "mt-1 text-sm font-semibold text-amber-900";
  const week = insights.week;
  const gateSince = insights.gateSince ? new Date(insights.gateSince).toLocaleDateString("es-CR", { day: "numeric", month: "short" }) : null;
  const pendingTickets = support.byStatus.filter((s) => s.label !== "Resuelto").reduce((sum, s) => sum + s.value, 0);

  return (
    <AnalyticsViewContext.Provider value={active}>
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <h1 className="text-2xl font-bold text-[#0f172a]">Analítica</h1>
        <p className="text-xs text-[#64748b]">
          {failed("accounts") ? "No pudimos cargar el total de cuentas" : `${fmt(users.total)} cuentas · ${fmt(users.pros)} profesionales (${fmt(users.verifiedPros)} verificados) · ${fmt(users.clients)} clientes`}
        </p>
      </div>

      <div className="rounded-2xl border border-[#d5eaf3] bg-[#f0f9fc] p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div><p className="text-sm font-bold text-[#162543]">Período de análisis</p><p className="mt-1 text-xs text-[#475569]">Días de Costa Rica; «Hoy» se compara con ayer a la misma hora. El histórico incluye únicamente los datos registrados y conservados. No reconstruye actividad anterior al seguimiento.</p></div>
          <div className="flex flex-wrap items-center gap-2" data-testid="analytics-periods">{PERIODS.map(([id,label]) => <Link key={id} href={`/admin/analitica?period=${id}`} aria-current={period === id ? 'page' : undefined} className={`inline-flex min-h-11 items-center rounded-full px-4 py-2 text-sm font-semibold ${period === id ? 'bg-[#009FD9] text-white' : 'border border-[#c5d9e5] bg-white text-[#162543]'}`}>{label}</Link>)}<Link href="/admin/analitica?period=all" aria-current={allTime ? 'page' : undefined} className={`inline-flex min-h-11 items-center px-2 text-sm font-semibold underline ${allTime ? 'text-[#162543]' : 'text-[#0089bb]'}`}>Todo el tiempo</Link></div>
        </div>
      </div>
      <nav aria-label="Secciones de analítica" className="flex flex-wrap gap-2">{([['overview','Resumen'],['contacts','Contactos'],['businesses','Negocios'],['acquisition','Adquisición'],['platforms','Web y apps'],['activity','Actividad detallada']] as const).map(([id,label]) => <button key={id} type="button" aria-pressed={active===id} onClick={()=>setActive(id)} className={`min-h-11 rounded-xl px-4 py-2 text-sm font-semibold ${active===id ? 'bg-[#162543] text-white' : 'border border-[#e5e7eb] bg-white text-[#475569]'}`}>{label}</button>)}</nav>
      {(active === "overview" || active === "platforms") && <p className="rounded-xl bg-sky-50 p-4 text-sm text-[#162543]">Desde el 29 de octubre de 2026, la navegación y los eventos de uso requieren aceptar estadísticas. Una caída de estas métricas no demuestra una caída de usuarios. Los registros del servicio se muestran por separado en Contactos.</p>}
      {active === 'businesses' && (business?.available ? <AdminBusinessAnalytics data={business} /> : <LoadFailed what="la actividad de los negocios" />)}
      {active === 'activity' && (period === 'today' || period === 'yesterday') && <p className="text-sm text-[#475569]">La actividad detallada no se separa por día calendario: muestra las últimas 24 horas. Solo quienes aceptaron cookies.</p>}
      {active === 'activity' && <AdminActivityJourney initialDays={allTime ? "0" : period === "30" ? "30" : period === "7" ? "7" : "1"} key={period} />}
      {measurement && <Section icon={Megaphone} group="contacts" title="Resultados y medición" sub="Actividad real, permisos y señales publicitarias">
        {measurementParts.every((part) => part === null) ? <LoadFailed what="los resultados y la medición" /> : <>
          <AdminMeasurement data={measurement} />
          {measurementParts.includes(null) && <div className="mt-4"><LoadFailed what="una parte de esta sección" /></div>}
        </>}
      </Section>}
      <Section icon={Users} group="contacts" title="Contactos por tipo de publicación" sub="Clics de contacto · WhatsApp, llamadas y correo">
        {failed("activity") || !data.contactBreakdown ? <LoadFailed what="el desglose de contactos" /> : <>
          <AdminContactBreakdown data={data.contactBreakdown} label={periodLabel} />
          {data.contactBreakdown.declaredHires30 === null && <div className="mt-4"><LoadFailed what="las contrataciones declaradas" /></div>}
        </>}
      </Section>

      {answers && <Section icon={MessagesSquare} group="contacts" title="Respuestas en solicitudes, empleos y promociones" sub="Últimas 4 semanas · no cambia con el período">
        <AdminPublicationAnswers data={answers} />
      </Section>}

      <Section icon={Users} title={periodLabel} sub={allTime ? "Histórico disponible · sin comparación" : "Comparado con el periodo anterior equivalente"}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          <Kpi compare={!allTime} label={allTime ? "Profesionales registrados" : "Profesionales nuevos"} data={week.pros} failed={failed("accounts")} />
          <Kpi compare={!allTime} label={allTime ? "Clientes registrados" : "Clientes nuevos"} data={week.clients} failed={failed("accounts")} />
          <Kpi compare={!allTime} note={CONSENT} label="Búsquedas de profesionales" data={week.searches} failed={failed("activity")} help="Búsquedas en /buscar. Las búsquedas dentro de las secciones de negocios todavía no se registran" />
          <Kpi compare={!allTime} label="Contactos a profesionales" data={week.contacts} failed={failed("followups", "accounts")} note="Registro del servidor al abrir WhatsApp o ver el teléfono; no depende de las cookies." help="Contactos a servicios de profesionales; excluye empleos, negocios y cuentas administradoras. Los contactos a negocios están en la vista Negocios" />
          <Kpi compare={!allTime} label="Proyectos publicados" data={week.requests} failed={failed("projects")} help="Proyectos que publicaron los clientes en el tablero" />
          <Kpi compare={!allTime} note={CONSENT} label="Respuestas al tablero" data={week.projectLeads} failed={failed("activity")} help="Profesionales que le escribieron a un proyecto publicado" />
          <Kpi compare={!allTime} note={CONSENT} label="Cotizaciones" data={week.quotes} failed={failed("activity")} help="Cotizaciones que enviaron los profesionales" />
          <div className="rounded-2xl border border-[#d8e6ee] bg-white p-4"><p className="text-xs font-semibold text-[#64748b]">Visitantes totales</p><p className={totalClass(visits("visitors") !== null)}>{visits("visitors") ?? (period === "yesterday" ? "No disponible" : "No pudimos cargar")}</p><p className="mt-1 text-xs text-[#64748b]">{period === "yesterday" ? "Las visitas no se pueden separar por «Ayer»." : `${periodLabel}. ${runtimeNote} Cuenta dispositivos o navegadores, no personas. ${CONSENT}`}</p></div>
          <div className="rounded-2xl border border-[#d8e6ee] bg-white p-4"><p className="text-xs font-semibold text-[#64748b]">Sesiones totales</p><p className={totalClass(visits("sessions") !== null)}>{visits("sessions") ?? (period === "yesterday" ? "No disponible" : "No pudimos cargar")}</p><p className="mt-1 text-xs text-[#64748b]">{period === "yesterday" ? "Las sesiones no se pueden separar por «Ayer»." : `${periodLabel}. ${runtimeNote} Una sesión termina tras 30 minutos sin actividad. ${CONSENT}`}</p></div>
          <div className="rounded-2xl border border-[#d8e6ee] bg-white p-4"><p className="text-xs font-semibold text-[#64748b]">Contrataron tras contactar</p><p className={totalClass(!failed("followups"))}>{failed("followups") ? "No pudimos cargar" : fmt(data.insights.followups.hired)}</p>{!allTime && !failed("followups") && <Delta data={{ now: data.insights.followups.hired, prev: insights.previous?.hired ?? 0 }} />}<p className="mt-1 text-xs text-[#64748b]">{failed("followups") ? "Contactos con seguimiento." : <>De {fmt(data.insights.followups.asked)} seguimientos · {fmt(data.insights.followups.notHired)} no contrataron o cerraron el aviso · {fmt(data.insights.followups.noReply)} dicen que no les respondieron · {fmt(data.insights.followups.pending)} clientes todavía no contestan la pregunta.</>}</p></div>
        </div>
        {failed("accounts", "activity", "projects", "followups", "runtime") && <div className="mt-4"><LoadFailed what="algunas cifras de este resumen" /></div>}
      </Section>

      <Section icon={UserCheck} title="Profesionales que no responden" sub={`${periodLabel} · según los clientes que contestaron "No me respondió"`}>
        {failed("followups") ? <LoadFailed what="esta lista" /> : data.insights.silentPros.length === 0 ? <p className="text-sm text-[#64748b]">Ningún cliente ha reportado falta de respuesta en este periodo.</p> : (
          <ul className="divide-y divide-[#e8eef4]">
            {data.insights.silentPros.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
                {p.slug ? <Link href={`/profesionales/${p.slug}`} className="min-w-0 break-words font-semibold text-[#162543] hover:underline">{p.name}</Link> : <span className="min-w-0 break-words font-semibold text-[#162543]">{p.name}</span>}
                <span className="shrink-0 text-right text-[#64748b]">
                  {(p.noReply > 0 || !p.standing) && <span className="block">{fmt(p.noReply)} sin respuesta de {fmt(p.contacts)}</span>}
                  {p.standing && <span data-standing={p.standing.level} className={`block font-semibold ${p.standing.level === "paused" ? "text-[#b91c1c]" : "text-[#a15c07]"}`}>{p.standing.level === "paused" ? "Contacto en pausa" : "Baja en resultados"} · {fmt(p.standing.clients)} clientes en 60 días</span>}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Section>

      {campaignAds !== undefined && <Section icon={Megaphone} group="acquisition" title="Campañas y anuncios" sub={periodLabel}>
        {campaignAds === null ? <LoadFailed what="los resultados por anuncio" /> : <AdminCampaignAds data={campaignAds} />}
      </Section>}

      <Section icon={Megaphone} group="acquisition" title="Origen de las cuentas" sub={`${periodLabel} y todo el histórico`}>
        {failed("accounts") ? <LoadFailed what="el origen de las cuentas" /> : <Acquisition data={data.acquisition} label={periodLabel} />}
      </Section>

      <Section icon={Megaphone} group="acquisition" title="Cuentas y contactos por campaña" sub={periodLabel}>
        {!data.acquisition.outcomes ? <LoadFailed what="los resultados por campaña" /> : data.acquisition.outcomes.length === 0 ? <p className="text-sm text-[#64748b]">Sin cuentas ni contactos en este periodo.</p> : (
          <ul className="space-y-2" data-testid="campaign-outcomes">
            {data.acquisition.outcomes.map((c) => (
              <li key={c.key} className="rounded-xl border border-[#e5e7eb] p-3">
                <p className="break-words text-sm font-semibold text-[#162543]">{c.label}{c.source && <span className="font-normal text-[#64748b]"> · {c.source}</span>}</p>
                <dl className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">{([["Cuentas nuevas", c.accounts], ["WhatsApp", c.whatsapp], ["Llamadas", c.calls], ["Solicitudes", c.requests]] as const).map(([label, value]) => <div key={label}><dt className="text-xs text-[#64748b]">{label}</dt><dd className="text-lg font-bold tabular-nums text-[#162543]">{fmt(value)}</dd></div>)}</dl>
              </li>
            ))}
          </ul>
        )}
        <p className="mt-3 text-xs leading-relaxed text-[#64748b]">Los contactos y las solicitudes salen de lo que registra el servidor. La campaña es la que quedó guardada en la cuenta al registrarse; sin cuenta no hay origen. No demuestra que el anuncio causara el contacto.</p>
      </Section>

      {/* El canal dice «google» o «meta», pero no dice POR DÓNDE entraron. Eso
          es lo que contesta si las páginas por oficio —hay 784, una por oficio
          y provincia— están trayendo gente o si todo llega por la portada. El
          dato ya se guardaba; no se estaba mirando. */}
      {active === 'acquisition' && !failed("accounts") && <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section icon={Search} group="acquisition" title="Primera página de entrada" sub="Primera página de cada cuenta registrada · todo el histórico">
          {data.acquisition.landings.length
            ? <Ranked items={data.acquisition.landings} color="#009FD9" />
            : <p className="text-sm text-[#64748b]">Todavía sin datos.</p>}
        </Section>
        <Section icon={Megaphone} group="acquisition" title="Sitios de referencia" sub="El sitio que los mandó · todo el histórico">
          {data.acquisition.referrers.length
            ? <Ranked items={data.acquisition.referrers} color="#16a34a" />
            : <p className="text-sm text-[#64748b]">Llegaron directo, sin sitio que los refiriera.</p>}
        </Section>
      </div>}

      {active === 'overview' && <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Section icon={Search} title="Actividad de servicios de profesionales" sub={`${periodLabel} · conteos independientes`}>
          {failed("activity") ? <LoadFailed what="la actividad de servicios" /> : <>
          <Funnel steps={[
            { label: "Búsquedas (solo con cookies)", prev: allTime ? undefined : insights.previous?.searches, value: insights.funnel.searches, help: "Buscaron un servicio o profesional en /buscar" },
            { label: "Vistas de perfil (solo con cookies)", prev: allTime ? undefined : insights.previous?.profileViews, value: insights.funnel.profileViews, help: "Abrieron el perfil de un profesional" },
            { label: "Intentaron contactar (solo con cookies)", prev: allTime ? undefined : insights.previous?.contactAttempts, value: insights.funnel.contactAttempts, help: "Tocaron WhatsApp, llamar o correo — con cuenta o sin ella" },
            { label: "Abrieron un contacto", prev: allTime ? undefined : insights.previous?.contacts, value: insights.funnel.contacts, help: "Se abrió WhatsApp, llamada o correo. No demuestra envío de mensaje, respuesta ni contratación" },
            { label: "Proyectos publicados", prev: allTime ? undefined : insights.previous?.requests, value: failed("projects") ? null : insights.funnel.requests, help: "Publicaron un proyecto en el tablero" },
            { label: "Respuestas al tablero (solo con cookies)", prev: allTime ? undefined : insights.previous?.projectLeads, value: insights.funnel.projectLeads, help: "Profesionales que le escribieron a alguno de esos proyectos" },
          ]} />
          {insights.searchQuality.total > 0 && (
            <p className="mt-3 text-xs text-[#64748b]">
              <strong className={insights.searchQuality.empty > 0 ? "text-red-600" : "text-[#0f172a]"}>{pct(insights.searchQuality.empty, insights.searchQuality.total)}%</strong> de las búsquedas no encontraron profesionales
              <span className="text-[#64748b]"> ({fmt(insights.searchQuality.empty)} de {fmt(insights.searchQuality.total)}). Pudieron mostrar negocios: este conteo solo considera profesionales.</span>
            </p>
          )}
          {insights.searchQuality.topEmpty.length > 0 && (
            <div className="mt-3">
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Buscaron y no había profesionales</p>
              <ul className="divide-y divide-[#eef2f6]">
                {insights.searchQuality.topEmpty.map((row) => (
                  <li key={row.label} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                    <span className="min-w-0 break-words text-[#334155]">{row.label}</span>
                    <span className="shrink-0 font-semibold tabular-nums text-[#0f172a]">{fmt(row.count)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {gateSince && (
            <p className="mt-3 text-xs text-[#64748b]">
              Los intentos de contacto se registran desde el <strong className="text-[#0f172a]">{gateSince}</strong>. Los pasos no representan las mismas personas ni una tasa de contratación.
            </p>
          )}
          </>}
        </Section>

        <Section icon={MapPinned} title="Qué buscan vs. qué ofrecemos" sub={`Demanda: ${periodLabel.toLowerCase()} (búsquedas solo con cookies) · oferta actual`} action={<Link href="/admin/cobertura" className="text-xs font-semibold text-[#008ce0] hover:underline">Cobertura</Link>}>
          {failed("activity", "projects") ? <LoadFailed what="la demanda y la oferta" /> : insights.demand.length === 0 ? (
            <p className="text-sm text-[#64748b]">Sin datos</p>
          ) : (
            <ul className="divide-y divide-[#eef2f6]">
              {insights.demand.map((row) => (
                <li key={row.id} className="flex items-center justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <p className="break-words font-semibold text-[#0f172a]">{row.label}</p>
                    <p className="text-[11px] text-[#64748b]">{row.searches} búsquedas · {row.projects} proyectos</p>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-sm tabular-nums text-[#0f172a]"><strong>{row.supply}</strong> <span className="text-xs text-[#64748b]">prof.</span></p>
                    <p className={`text-[11px] font-semibold ${row.gap ? "text-red-600" : "text-emerald-600"}`}>{row.gap ? "Revisar oferta" : "Oferta registrada"}</p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Section>
      </div>}

      {(active === 'overview' || active === 'platforms') && <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <Section icon={Smartphone} group="platforms" title="Uso de web y apps" sub={`${periodLabel} · ${runtimeNote} ${CONSENT}`} className="lg:col-span-3">
          {!data.runtimeUsage ? (period === "yesterday" ? <p className="text-sm text-[#64748b]">El uso de web y apps no se puede separar por «Ayer».</p> : <LoadFailed what="el uso de web y apps" />) : <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {data.runtimeUsage.rows.filter(row => ["web_desktop", "web_mobile", "android", "ios"].includes(row.runtime) || row.sessions > 0 || row.visitors > 0 || row.registrations > 0 || Object.keys(row.actions).length > 0).map(row => (
                <div key={row.runtime} className="rounded-xl border border-[#e5e7eb] p-4" data-testid={`analytics-runtime-${row.runtime}`}>
                  <h3 className="mb-3 text-sm font-bold">{{ web_desktop: "Web en computadora", web_mobile: "Web móvil", web: "Web sin dispositivo identificado", android: "App Android", ios: "App iOS", native_unknown: "App móvil sin sistema identificado", unknown: "Sin plataforma identificada" }[row.runtime] ?? row.runtime}</h3>
                  <dl className="grid grid-cols-2 gap-x-4 gap-y-3 text-xs">
                    {[["Visitantes", row.visitors], ["Usuarios con cuenta", row.users], ["Sesiones", row.sessions], ["Accesos con cuenta", row.accesses], ["Pantallas vistas", row.screens], ["Registros nuevos", row.registrations], ...(["android", "ios", "native_unknown"].includes(row.runtime) ? [["Primeros usos detectados", row.first_uses]] : [])].map(([label, value]) => <div key={label}><dt className="text-[#64748b]">{label}</dt><dd className="mt-1 text-xl font-bold tabular-nums">{fmt(Number(value))}</dd></div>)}
                  </dl>
                  <details className="mt-4 border-t border-[#e5e7eb] pt-3">
                    <summary className="min-h-11 cursor-pointer py-2 text-xs font-semibold text-[#009dca]">Ver acciones y pantallas</summary>
                    <ul className="space-y-2 text-xs">{Object.entries(row.actions).map(([action, count]) => <li key={action} className="flex justify-between gap-3"><span>{runtimeActionLabel(action)}</span><strong>{fmt(count)}</strong></li>)}</ul>
                    {row.recent_accounts.length > 0 && <><p className="mb-2 mt-4 font-semibold text-xs">Cuentas con actividad reciente</p><ul className="space-y-2 text-xs">{row.recent_accounts.map(account => <li key={account.id} className="flex justify-between gap-3"><Link href={`/admin/usuarios/${account.id}`} className="min-w-0 break-words font-semibold text-[#009dca]">{formatFullPersonName(account.full_name) || "Usuario"}</Link><span className="shrink-0 text-[#64748b]">{new Date(account.last_seen).toLocaleDateString("es-CR", { timeZone: "America/Costa_Rica" })} · {fmt(account.sessions)} ses.</span></li>)}</ul></>}
                    {row.top_screens.length > 0 && <><p className="mb-2 mt-4 font-semibold text-xs">Pantallas más visitadas</p><ul className="space-y-2 text-xs">{row.top_screens.map(screen => <li key={`${screen.path}:${screen.tab}`} className="flex justify-between gap-3"><span className="min-w-0 break-all">{screen.path}{screen.tab ? ` · ${screen.tab}` : ""}</span><strong>{fmt(screen.views)}</strong></li>)}</ul></>}
                  </details>
                </div>
              ))}
            </div>
            <p className="mt-4 text-xs leading-relaxed text-[#64748b]">Web móvil incluye celulares y tabletas. Los accesos agregados a inicio desde el navegador cuentan como web, según el dispositivo. App Android y App iOS corresponden a las aplicaciones nativas; App iOS incluye iPhone y iPad. Las sesiones terminan tras 30 minutos sin actividad. Visitantes cuenta dispositivos/navegadores; usuarios con cuenta cuenta personas identificadas en cada plataforma. Una persona puede usar varias plataformas. Primer uso detectado no equivale a descarga: las descargas se consultan en las tiendas. La medición nueva empieza {data.runtimeUsage.since ? new Date(data.runtimeUsage.since).toLocaleDateString("es-CR", { timeZone: "America/Costa_Rica" }) : "al activar el seguimiento"}; el histórico sin plataforma o dispositivo se conserva por separado.</p>
          </>}
        </Section>

        <Section icon={UserCheck} title="Profesionales" sub={failed("accounts") ? "Estado actual" : `Estado actual · ${fmt(pros.total)} registrados · ${fmt(pros.withServices)} con servicios publicados`}>
          {failed("accounts") ? <LoadFailed what="los profesionales" /> : <>
          <Segmented parts={[
            { label: "Verificados", value: pros.verified, color: "#16a34a" },
            { label: "Pendientes", value: pros.pending, color: "#f59e0b" },
            { label: "Sin verificar", value: pros.unverified, color: "#94a3b8" },
            { label: "Rechazados", value: pros.rejected, color: "#ef4444" },
          ]} />
          <p className="mb-2 mt-4 text-[11px] font-semibold uppercase tracking-wide text-[#64748b]">Por provincia</p>
          <Ranked items={pros.byProvince} color="#16a34a" />
          </>}
        </Section>

        <Section icon={Headset} title="Soporte" sub={failed("support") ? "Estado actual" : `Estado actual · ${fmt(pendingTickets)} sin resolver`} action={<Link href="/admin/soporte" className="text-xs font-semibold text-[#008ce0] hover:underline">Soporte</Link>}>
          {failed("support") ? <LoadFailed what="los tickets de soporte" /> : <Ranked items={support.byStatus} color="#7c3aed" />}
        </Section>
      </div>}
    </div>
    </AnalyticsViewContext.Provider>
  );
}
