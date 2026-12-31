import { Link } from "@/i18n/navigation";
import type { BusinessAnalytics } from "@/lib/admin/business-analytics";

// Analítica › Negocios (2026-12-21): activity of the business directory pages, read from the aggregate counters the
// owners already see in «Mi negocio › Estadísticas». Same quiet style as the rest of Analítica; text wraps, never cut.

const fmt = (n: number) => n.toLocaleString("es-CR");

function Change({ now, prev }: { now: number; prev: number }) {
  const diff = now - prev;
  const tone = diff > 0 ? "bg-emerald-50 text-emerald-700" : diff < 0 ? "bg-red-50 text-red-600" : "bg-[#f1f5f9] text-[#64748b]";
  return <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-semibold tabular-nums ${tone}`} title={`Período anterior: ${fmt(prev)}`}>{diff === 0 ? "igual" : `${diff > 0 ? "+" : ""}${fmt(diff)}`}</span>;
}

function Card({ title, sub, children, action }: { title: string; sub?: string; children: React.ReactNode; action?: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-[#e5e7eb] bg-white p-4 sm:p-5">
      <div className="mb-4 flex flex-wrap items-start justify-between gap-3">
        <div><h2 className="text-sm font-bold text-[#0f172a]">{title}</h2>{sub && <p className="text-[11px] text-[#64748b]">{sub}</p>}</div>
        {action}
      </div>
      {children}
    </section>
  );
}

export function AdminBusinessAnalytics({ data }: { data: BusinessAnalytics }) {
  const periodLabel = data.label ?? `Últimos ${data.days} días`;
  const subPeriod = `${periodLabel} · comparado con ${data.days === 1 ? "el día anterior completo" : `los ${data.days} días anteriores`}`;
  const queueLink = <Link href="/admin/directorio" className="text-xs font-semibold text-[#008ce0] hover:underline">Ir a Negocios (directorio)</Link>;
  if (!data.available) {
    return <p role="alert" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">No se pudo consultar la actividad de los negocios. Los ceros no deben interpretarse como ausencia de actividad.</p>;
  }
  const contactTotals = data.totals.filter(t => t.metric !== "view");
  const views = data.totals.find(t => t.metric === "view");
  return (
    <div className="flex flex-col gap-5" data-admin-business-analytics>
      <p className="rounded-xl bg-sky-50 p-4 text-sm text-[#162543]">
        Actividad en las fichas de negocios (/negocios/…). Cada acción se cuenta una vez por dispositivo, negocio y día; no cuenta a los administradores del propio negocio. Son clics para abrir un contacto: no demuestran que se haya hecho la llamada o enviado el mensaje. {data.days === 30 ? "En «Todo el tiempo» esta vista muestra los últimos 30 días." : ""}
      </p>

      <Card title="Contactos a negocios" sub={subPeriod} action={queueLink}>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-4">
          <div className="rounded-xl border border-[#e5e7eb] bg-white p-3" title="Llamar, WhatsApp, sitio web, Cómo llegar, Pedir, Reservar y cotizaciones">
            <p className="min-h-8 text-xs font-medium leading-4 text-[#64748b]">Total de contactos</p>
            <div className="mt-1 flex items-end justify-between gap-2"><p className="text-3xl font-bold leading-none tabular-nums text-[#0f172a]">{fmt(data.contacts.now)}</p><Change {...data.contacts} /></div>
          </div>
          {views && (
            <div className="rounded-xl border border-[#e5e7eb] bg-white p-3">
              <p className="min-h-8 text-xs font-medium leading-4 text-[#64748b]">{views.label}</p>
              <div className="mt-1 flex items-end justify-between gap-2"><p className="text-3xl font-bold leading-none tabular-nums text-[#0f172a]">{fmt(views.now)}</p><Change now={views.now} prev={views.prev} /></div>
            </div>
          )}
          {contactTotals.map(t => (
            <div key={t.metric} className="rounded-xl border border-[#e5e7eb] bg-white p-3">
              <p className="min-h-8 text-xs font-medium leading-4 text-[#64748b]">{t.label}</p>
              <div className="mt-1 flex items-end justify-between gap-2"><p className="text-2xl font-bold leading-none tabular-nums text-[#0f172a]">{fmt(t.now)}</p><Change now={t.now} prev={t.prev} /></div>
            </div>
          ))}
        </div>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card title="Negocios con más contactos" sub={periodLabel}>
          {data.topPlaces.length === 0 ? <p className="text-sm text-[#64748b]">Todavía sin actividad en este período.</p> : (
            <ol className="divide-y divide-[#eef2f6]">
              {data.topPlaces.map(p => (
                <li key={p.slug} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <div className="min-w-0">
                    <a href={`/negocios/${p.slug}`} target="_blank" rel="noopener noreferrer" className="break-words font-semibold text-[#0f172a] underline underline-offset-2">{p.name}</a>
                    <p className="break-words text-xs text-[#64748b]">{p.section} · {fmt(p.views)} {p.views === 1 ? "visita" : "visitas"}</p>
                  </div>
                  <span className="shrink-0 font-semibold tabular-nums text-[#0f172a]">{fmt(p.contacts)}</span>
                </li>
              ))}
            </ol>
          )}
        </Card>
        <Card title="Contactos por sección" sub={periodLabel}>
          {data.bySection.length === 0 ? <p className="text-sm text-[#64748b]">Todavía sin contactos en este período.</p> : (
            <ul className="divide-y divide-[#eef2f6]">
              {data.bySection.map(s => (
                <li key={s.label} className="flex items-start justify-between gap-3 py-2 text-sm">
                  <span className="min-w-0 break-words text-[#334155]">{s.label}</span>
                  <span className="shrink-0 font-semibold tabular-nums text-[#0f172a]">{fmt(s.value)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card title="Fichas de negocios" sub={`Estado actual · reseñas y reclamos: ${periodLabel.toLowerCase()}`} action={queueLink}>
        <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {([
            ["Publicadas", data.places.published],
            ["Reclamadas por su dueño", data.places.claimed],
            ["Reclamo en trámite o en disputa", data.places.pendingClaim],
            ["Borradores (sin publicar)", data.places.draft],
            ["Ocultas", data.places.hidden],
            ["Cerradas definitivamente", data.places.closed],
            ["Reseñas nuevas", data.reviews],
            ["Reclamos iniciados", data.claims],
          ] as const).map(([label, value]) => (
            <div key={label} className="rounded-xl border border-[#e5e7eb] p-3">
              <dt className="text-xs font-medium leading-4 text-[#64748b]">{label}</dt>
              <dd className="mt-1 text-2xl font-bold tabular-nums text-[#0f172a]">{fmt(value)}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </div>
  );
}
