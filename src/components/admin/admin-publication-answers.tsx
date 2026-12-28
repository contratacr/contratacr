import { Link } from "@/i18n/navigation";
import type { PublicationAnswers } from "@/lib/admin/publication-answers";
import { enPalabras, SECCIONES, type CifrasDeSeccion, type SinContestar } from "@/lib/admin/publication-answers-tally";
import type { Seccion } from "@/lib/publications/asuntos";
import { LoadFailed } from "./load-failed";

const fmt = (n: number) => n.toLocaleString("es-CR"), fecha = (iso: string) => new Date(iso).toLocaleDateString("es-CR", { day: "numeric", month: "short", timeZone: "America/Costa_Rica" });
const SECCION: Record<Seccion, string> = { requests: "Solicitudes", jobs: "Empleos", offers: "Promociones" };
const TIPO: Record<SinContestar["tipo"], [string, string]> = { propuesta: ["propuesta", "propuestas"], postulacion: ["postulación", "postulaciones"], mensaje: ["conversación", "conversaciones"] };
const REGLA: Record<string, string> = {
  channel: "Mensajes si los dos usan la app", proposals: "Recordar propuestas sin contestar", jobs: "Preguntar si un empleo sigue disponible", expired: "Avisar al vencer", messages: "Recordar mensajes sin contestar",
  stale: "Cerrar solicitudes sin movimiento", closing_email: "Correo al cerrar o elegir a otro", whatsapp_backup: "WhatsApp a los 3 días",
};
const HECHO: Record<string, string> = {
  "proposals|sin_contestar": "Recordatorios de propuestas", "proposals|recordatorio_cotizacion": "Recordatorios de cotización", "jobs|recordatorio_postulaciones": "Recordatorios de postulaciones", "jobs|sigue_disponible": "Empleos preguntados", "jobs|pausado": "Empleos en pausa",
  "jobs|aviso_de_pausa": "Avisos de pausa", "jobs|confirmado": "Empleos confirmados por su dueño", "expired|vencido": "Avisos de publicación vencida", "messages|sin_contestar": "Recordatorios de mensajes", "stale|cerrada": "Solicitudes cerradas por inactividad", "whatsapp_backup|whatsapp_abierto": "Avisos de WhatsApp disponible",
};
const A_LA_VISTA = 10;
const sinDe = ({ sin, de }: { sin: number; de: number }) => (de ? `${fmt(sin)} de ${fmt(de)}` : "Sin datos");

function Cifras({ seccion, c }: { seccion: Seccion; c: CifrasDeSeccion }) {
  const filas: [string, string][] = [
    ["Publicadas", fmt(c.publicadas)], ["De esas, con algún contacto", fmt(c.conContacto)],
    ...(seccion === "requests" ? [["Propuestas", fmt(c.propuestas)] as [string, string]] : seccion === "jobs" ? [["Postulaciones", fmt(c.postulaciones)] as [string, string]] : []),
    ["Conversaciones por Mensajes", fmt(c.conversaciones)], ["Toques a WhatsApp", fmt(c.whatsapp)],
    ["Sin contestar a las 48 horas", sinDe(c.a48h)], ["Sin contestar a los 7 días", sinDe(c.a7d)], ["Tiempo típico hasta la primera respuesta", c.respuestaTipicaMs === null ? "Sin datos" : enPalabras(c.respuestaTipicaMs)],
  ];
  return (
    <div className="rounded-xl border border-[#e5e7eb] p-4" data-respuestas={seccion}>
      <h3 className="text-sm font-bold text-[#0f172a]">{SECCION[seccion]}</h3>
      <dl className="mt-2 divide-y divide-[#eef2f6]">
        {filas.map(([que, cuanto]) => <div key={que} className="flex items-baseline justify-between gap-3 py-1.5 text-sm"><dt className="min-w-0 break-words text-[#475569]">{que}</dt><dd className="shrink-0 text-right font-semibold tabular-nums text-[#0f172a]">{cuanto}</dd></div>)}
      </dl>
    </div>
  );
}

type Fila = { clave: string; titulo: string; ruta: string; detalle: string };
function Lista({ filas, vacio }: { filas: Fila[]; vacio: string }) {
  if (!filas.length) return <p className="text-sm text-[#64748b]">{vacio}</p>;
  const pintar = (algunas: Fila[]) => (
    <ul className="divide-y divide-[#eef2f6]">
      {algunas.map((f) => <li key={f.clave} className="py-2 text-sm"><Link href={f.ruta} prefetch={false} className="break-words font-semibold text-[#162543] hover:underline">{f.titulo}</Link><p className="text-xs text-[#64748b]">{f.detalle}</p></li>)}
    </ul>
  );
  return <>{pintar(filas.slice(0, A_LA_VISTA))}{filas.length > A_LA_VISTA && <details className="border-t border-[#eef2f6]"><summary className="min-h-11 cursor-pointer py-3 text-xs font-semibold text-[#008ce0]">Ver {fmt(filas.length - A_LA_VISTA)} más</summary>{pintar(filas.slice(A_LA_VISTA))}</details>}</>;
}

/** What happens after somebody writes in the three sections, last four weeks. A part that could not be read says so. */
export function AdminPublicationAnswers({ data }: { data: PublicationAnswers }) {
  const { secciones, pendientes, sinFecha, ronda } = data, h3 = "mb-2 text-sm font-bold text-[#0f172a]";
  return (
    <div className="space-y-6">
      {secciones ? <div className="grid gap-3 lg:grid-cols-3">{SECCIONES.map((s) => <Cifras key={s} seccion={s} c={secciones[s]} />)}</div> : <LoadFailed what="las cifras de estas secciones" />}
      <p className="text-xs leading-relaxed text-[#64748b]">Sin cuentas de administradores ni de prueba. Cuenta como respuesta el primer mensaje de quien publicó, o su decisión sobre la propuesta o la postulación. Lo que se contesta por WhatsApp no se puede ver, así que puede salir sin contestar. Los toques a WhatsApp son de quienes aceptaron las estadísticas.</p>
      <div data-sin-contestar>
        <h3 className={h3}>Sin contestar hoy{pendientes ? ` · ${fmt(pendientes.length)}` : ""}</h3>
        {pendientes ? <Lista vacio="Nada espera respuesta desde hace más de 48 horas." filas={pendientes.map((p) => ({ clave: `${p.ref}|${p.tipo}`, titulo: p.titulo, ruta: p.ruta, detalle: `${SECCION[p.seccion]} · ${fmt(p.cuantos)} ${TIPO[p.tipo][p.cuantos === 1 ? 0 : 1]} · desde el ${fecha(p.desde)}` }))} /> : <LoadFailed what="lo que está sin contestar" />}
      </div>
      <div data-sin-fecha>
        <h3 className={h3}>Publicadas sin fecha de cierre, de cuentas sin actividad{sinFecha ? ` · ${fmt(sinFecha.length)}` : ""}</h3>
        {sinFecha ? <Lista vacio="Ninguna." filas={sinFecha.map((p) => ({ clave: p.ref, titulo: p.titulo, ruta: p.ruta, detalle: `${SECCION[p.seccion]} · sin cambios desde el ${fecha(p.desde)}` }))} /> : <LoadFailed what="esta lista" />}
      </div>
      <div data-ronda>
        <h3 className={h3}>Recordatorios automáticos</h3>
        {!ronda ? <LoadFailed what="el registro de los recordatorios" /> : <>
          {!ronda.instalada && <p className="text-sm text-[#64748b]">Todavía no están instalados en esta base.</p>}
          {ronda.reglas.length > 0 && <ul className="divide-y divide-[#eef2f6]">{ronda.reglas.map((r) => <li key={r.regla} className="flex items-baseline justify-between gap-3 py-1.5 text-sm"><span className="min-w-0 break-words text-[#475569]">{REGLA[r.regla] ?? r.regla}</span><span className="shrink-0 font-semibold text-[#0f172a]">{r.desde ? `Desde el ${fecha(r.desde)}` : "Apagado"}</span></li>)}</ul>}
          {ronda.instalada && (ronda.hechos.length === 0 ? <p className="mt-3 text-sm text-[#64748b]">Nada enviado ni pausado en las últimas 4 semanas.</p> : <ul className="mt-3 divide-y divide-[#eef2f6]">
            {ronda.hechos.map((h) => <li key={`${h.regla}|${h.accion}`} className="py-1.5 text-sm"><p className="flex items-baseline justify-between gap-3"><span className="min-w-0 break-words text-[#475569]">{HECHO[`${h.regla}|${h.accion}`] ?? h.accion}</span><span className="shrink-0 font-semibold tabular-nums text-[#0f172a]">{fmt(h.correo + h.aviso + h.ninguno)}</span></p>{h.correo + h.aviso > 0 && <p className="text-xs text-[#64748b]">{fmt(h.correo)} por correo · {fmt(h.aviso)} solo en Notificaciones</p>}</li>)}
          </ul>)}
          {ronda.ultima && <p className="mt-2 text-xs text-[#64748b]">Último registro: {fecha(ronda.ultima)}</p>}
        </>}
      </div>
    </div>
  );
}
