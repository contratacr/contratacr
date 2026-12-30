"use client";
import { straightDoubleQuotes } from "@/lib/display-quotes";

import { formatFullPersonName } from "@/lib/display-name";

import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { SUPPORT_CLOSE_REASONS } from "@/lib/support/close-reasons";
import { Headset, ArrowLeft, User, Shield, UserSearch, Loader2, Trash2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { AdminUserSearch } from "@/components/admin/admin-user-search";
import { supportTicketRef } from "@/lib/support-ticket";
import { AdjuntosDelMensaje, CompositorDeSoporte } from "@/components/support/compositor-de-soporte";
import { conservarEnlaces, type AdjuntoDeSoporte } from "@/lib/support/adjuntos";
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs";
import { useAdminAutoRefresh } from "@/hooks/use-admin-auto-refresh";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { useCerrarConAtras } from "@/hooks/use-cerrar-con-atras";
import { SUPPORT_MESSAGE_MAX_LENGTH } from "@/lib/text-limits";

type Ticket = {
  id: string;
  user_id?: string | null;
  name?: string | null;
  email: string;
  subject: string;
  topic?: string | null;
  message: string;
  status: string;
  case_number?: number | null;
  created_at: string;
  last_reply_at?: string | null;
  last_reply_role?: string | null;
  handled_by_name?: string | null;
  handled_at?: string | null;
};

type Message = {
  id: string;
  sender_role: "user" | "admin";
  sender_name?: string | null;
  body: string;
  created_at: string;
  attachments?: AdjuntoDeSoporte[] | null;
};

const STATUSES = [
  { id: "open", label: "Pendientes" },
  { id: "in_progress", label: "En proceso" },
  { id: "resolved", label: "Resueltos" },
] as const;

const STATUS_LABEL: Record<string, string> = {
  open: "Pendiente", in_progress: "En proceso", resolved: "Resuelto",
};
const STATUS_COLOR: Record<string, string> = {
  open: "bg-amber-100 text-amber-700",
  in_progress: "bg-blue-100 text-blue-700",
  resolved: "bg-emerald-100 text-emerald-700",
};

function fmt(d: string) {
  return new Date(d).toLocaleString("es-CR", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

type Counts = { open: number; in_progress: number; awaiting: number };

// Los motivos del formulario de soporte se guardan con su clave (support-form); aquí se leen igual que los eligió la persona.
const TOPIC_LABEL: Record<string, string> = {
  verification_appeal: "Apelación de verificación",
  verification_documents: "Documentos de verificación",
  service_suggestion: "Aclaración de servicio",
  pro: "Mi negocio",
  subject0: "Problema técnico en la plataforma",
  subject1: "Cuenta, inicio de sesión o datos",
  subject2: "Reportar usuario o contenido",
  subject3: "Perfil o verificación profesional",
  subject4: "Solicitudes, empleos o promociones",
  subject5: "Otro",
};

export function AdminSupport() {
  const [status, setStatus] = useState<string>("open");
  const [items, setItems] = useState<Ticket[]>([]);
  const [counts, setCounts] = useState<Counts>({ open: 0, in_progress: 0, awaiting: 0 });
  const [loading, setLoading] = useState(true);

  // Open thread
  const [openId, setOpenId] = useState<string | null>(null);
  const [ticket, setTicket] = useState<Ticket | null>(null);
  const [messages, setMessages] = useState<Message[]>([]);
  const [threadLoading, setThreadLoading] = useState(false);
  const { dialogNode, showMessage } = useAppDialog();
  const cerrarHilo = () => { setOpenId(null); setTicket(null); setMessages([]); };
  // The phone's back with a case open returns to the list, like «Volver a la lista».
  useCerrarConAtras(!!openId, cerrarHilo);

  const load = useCallback((s: string, silent = false) => {
    if (!silent) setLoading(true);
    fetch(`/api/admin/support?status=${s}`)
      .then((r) => r.json())
      .then(({ tickets, counts }) => { setItems(tickets ?? []); if (counts) setCounts(counts); })
      .finally(() => { if (!silent) setLoading(false); });
  }, []);

  useEffect(() => {
    if (!openId) queueMicrotask(() => load(status));
  }, [status, openId, load]);

  const openTicket = useCallback((id: string, silent = false) => {
    setOpenId(id);
    if (!silent) setThreadLoading(true);
    fetch(`/api/admin/support?id=${id}`)
      .then((r) => r.json())
      .then(({ ticket, messages }) => { setTicket(ticket); setMessages((previos) => conservarEnlaces(previos, messages ?? [])); })
      .finally(() => { if (!silent) setThreadLoading(false); });
  }, []);

  useAdminAutoRefresh(() => {
    if (openId) openTicket(openId, true);
    else load(status, true);
  }, [load, openId, openTicket, status]);

  // Deep-link: open a specific ticket on mount (e.g. ?ticket=<id> from the "Abrir"
  // link on a user's admin profile). Runs once so the admin can still go back to the
  // list afterwards. Works regardless of the status filter — the thread is fetched
  // directly by id, not from the filtered list.
  const searchParams = useSearchParams();
  const initialTicketId = searchParams.get("ticket");
  const didOpenInitial = useRef(false);
  useEffect(() => {
    if (initialTicketId && !didOpenInitial.current) {
      didOpenInitial.current = true;
      openTicket(initialTicketId);
    }
  }, [initialTicketId, openTicket]);

  async function sendReply(texto: string, adjuntos: AdjuntoDeSoporte[], llave: string): Promise<boolean | "otra-llave"> {
    if ((!texto && !adjuntos.length) || !openId) return false;
    const res = await fetch("/api/admin/support", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: openId, body: texto, sendKey: llave, attachments: adjuntos.map((a) => ({ path: a.path, name: a.name, type: a.type, size: a.size })) }),
    }).catch(() => null);
    if (res?.ok) { openTicket(openId); return true; }
    void showMessage({ title: "No se pudo enviar la respuesta", description: "Inténtelo de nuevo en unos segundos.", tone: "danger" });
    return res?.status === 409 ? "otra-llave" : false;
  }

  const [cerrando, setCerrando] = useState(false);
  const [cerrandoEnCurso, setCerrandoEnCurso] = useState(false);
  const [motivo, setMotivo] = useState("");
  const [notaCierre, setNotaCierre] = useState("");
  const [cierreError, setCierreError] = useState("");

  async function removeTicket() {
    if (!openId || !window.confirm("Esta eliminación es permanente: el caso y todos sus mensajes desaparecen. ¿Desea continuar?")) return;
    const res = await fetch(`/api/admin/support?id=${encodeURIComponent(openId)}`, { method: "DELETE" });
    if (!res.ok) {
      void showMessage({ title: "No se pudo eliminar el caso", description: "Inténtelo de nuevo en unos segundos.", tone: "danger" });
      return;
    }
    cerrarHilo();
    load(status);
  }

  // Cerrar pide motivo: ese texto es lo que la persona lee en su hilo. Los otros
  // cambios de estado son internos y siguen siendo directos.
  async function changeStatus(next: string) {
    if (!openId) return;
    if (next === "resolved" && ticket?.status !== "resolved") { setCerrando(true); return; }
    await fetch("/api/admin/support", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: openId, status: next }),
    });
    setTicket((t) => (t ? { ...t, status: next } : t));
  }

  async function cerrarCaso() {
    if (!openId || !motivo) return;
    setCerrandoEnCurso(true);
    const res = await fetch("/api/admin/support", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: openId, status: "resolved", reason: motivo, note: notaCierre }),
    });
    setCerrandoEnCurso(false);
    if (!res.ok) { const json = await res.json().catch(() => ({})); setCierreError(json.error || "No se pudo cerrar el caso."); return; }
    setCerrando(false);
    setMotivo("");
    setNotaCierre("");
    setCierreError("");
    setTicket((t) => (t ? { ...t, status: "resolved" } : t));
    openTicket(openId);
  }

  // ── Thread view ──
  if (openId) {
    return (
      <>
      <div>
        <button onClick={cerrarHilo} className="inline-flex items-center gap-1.5 text-sm text-[#374151] hover:text-[#0f172a] mb-4">
          <ArrowLeft className="h-4 w-4" /> Volver a la lista
        </button>

        {threadLoading || !ticket ? (
          <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#009FD9]" /></div>
        ) : (
          <div className="bg-white rounded-xl border border-[#e5e7eb] overflow-hidden">
            {/* Header */}
            <div className="px-5 py-4 border-b border-[#e5e7eb] flex items-start justify-between gap-3 flex-wrap">
              <div className="min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="rounded-full bg-[#f3f4f6] px-2 py-0.5 text-[11px] font-semibold text-[#6b7280]">
                    Caso {supportTicketRef(ticket.id, ticket.created_at, ticket.case_number)}
                  </span>
                  <p className="font-semibold text-[#162543]">{ticket.subject}</p>
                </div>
                <p className="text-xs text-[#68778d]">
                  {formatFullPersonName(ticket.name) || "Sin nombre"} · {ticket.email}{ticket.topic ? ` · ${TOPIC_LABEL[ticket.topic] ?? ticket.topic}` : ""}
                  <span className={`ml-1.5 inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${ticket.user_id ? "bg-[#dbeafe] text-[#1d4ed8]" : "bg-gray-100 text-gray-500"}`}>
                    {ticket.user_id ? "Registrado" : "Invitado"}
                  </span>
                </p>
                {ticket.handled_by_name && (
                  <p className="text-[11px] text-[#68778d] mt-0.5">Atendido por Soporte ContrataCR{ticket.handled_at ? ` · ${fmt(ticket.handled_at)}` : ""}</p>
                )}
                {ticket.user_id && (
                  <Link href={`/admin/usuarios/${ticket.user_id}`} className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-[#009FD9] hover:underline">
                    <UserSearch className="h-3.5 w-3.5" /> Ver perfil completo del usuario
                  </Link>
                )}
              </div>
              {/* Forward-only: open→en proceso→resuelto. No moving back to pendiente
                  (a resolved ticket reopens only when someone replies). */}
              <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void removeTicket()}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-lg px-3 text-xs font-semibold text-[#b91c1c] hover:bg-[#fef2f2]"
              >
                <Trash2 className="h-3.5 w-3.5" /> Eliminar caso
              </button>
              <select
                value={ticket.status}
                onChange={(e) => changeStatus(e.target.value)}
                className="rounded-lg border border-[#e5e7eb] bg-white text-sm px-2.5 py-1.5 font-medium text-[#374151]"
              >
                {(ticket.status === "open"
                  ? ["open", "in_progress", "resolved"]
                  : ticket.status === "in_progress"
                  ? ["in_progress", "resolved"]
                  : ["resolved"]
                ).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
              </select>
              </div>
            </div>

            {/* Cerrar con motivo: el texto elegido se publica en el hilo firmado
                por soporte, y sale por correo y campana como cualquier respuesta. */}
            {cerrando && (
              <div className="border-b border-[#e5e7eb] bg-white p-5">
                <p className="text-sm font-semibold text-[#0f172a]">¿Por qué se cierra este caso?</p>
                <p className="mt-1 text-xs text-[#6b7280]">La persona recibe este mensaje en su hilo. Responder ahí reabre el mismo caso.</p>
                <div className="mt-3 space-y-2">
                  {SUPPORT_CLOSE_REASONS.map((r) => (
                    <label key={r.id} className={`flex cursor-pointer gap-2.5 rounded-xl border p-3 text-left transition ${motivo === r.id ? "border-[#009FD9] bg-white shadow-sm" : "border-[#e5e7eb] bg-white hover:border-[#d7e1ea]"}`}>
                      <input type="radio" name="motivo-cierre" value={r.id} checked={motivo === r.id} onChange={() => { setMotivo(r.id); setCierreError(""); }} className="mt-0.5" />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-[#0f172a]">{r.label.es}</span>
                        <span className="mt-0.5 block text-xs leading-relaxed text-[#6b7280]">{r.message.es}</span>
                      </span>
                    </label>
                  ))}
                </div>
                <textarea
                  value={notaCierre}
                  onChange={(e) => setNotaCierre(e.target.value)}
                  rows={2}
                  maxLength={SUPPORT_MESSAGE_MAX_LENGTH}
                  placeholder="Nota adicional (opcional): se agrega debajo del mensaje."
                  className="mt-3 w-full rounded-xl border border-[#e5e7eb] bg-white p-3 text-sm text-[#374151] outline-none focus:border-[#009FD9]"
                />
                {cierreError && <p className="mt-2 text-xs font-semibold text-[#b91c1c]">{cierreError}</p>}
                <div className="mt-3 flex items-center gap-2">
                  <button type="button" onClick={() => void cerrarCaso()} disabled={!motivo || cerrandoEnCurso} className="inline-flex min-h-9 items-center rounded-lg bg-[#0f172a] px-3.5 text-sm font-semibold text-white disabled:opacity-50">
                    {cerrandoEnCurso ? "Cerrando…" : "Cerrar caso"}
                  </button>
                  <button type="button" onClick={() => { setCerrando(false); setCierreError(""); }} className="inline-flex min-h-9 items-center rounded-lg px-3 text-sm font-medium text-[#374151] hover:bg-[#f3f4f6]">
                    Cancelar
                  </button>
                </div>
              </div>
            )}

            {/* Thread */}
            <div className="p-5 flex flex-col gap-3 max-h-[460px] overflow-y-auto bg-white">
              {messages.map((m) => (
                <div key={m.id} className={`flex ${m.sender_role === "admin" ? "justify-end" : "justify-start"}`}>
                  <div className={`max-w-[80%] rounded-2xl px-4 py-2.5 ${m.sender_role === "admin" ? "bg-[#0f172a] text-white" : "bg-white border border-[#e5e7eb] text-[#374151]"}`}>
                    <div className="flex items-center gap-1.5 mb-1 text-[11px] opacity-70">
                      {m.sender_role === "admin" ? <Shield className="h-3 w-3" /> : <User className="h-3 w-3" />}
                      {m.sender_role === "admin" ? "Soporte ContrataCR" : (formatFullPersonName(m.sender_name) || "Usuario")} · {fmt(m.created_at)}
                    </div>
                    <AdjuntosDelMensaje adjuntos={m.attachments} propio={m.sender_role === "admin"} />
                    {m.body && <p className="text-sm leading-relaxed whitespace-pre-wrap">{straightDoubleQuotes(m.body)}</p>}
                  </div>
                </div>
              ))}
            </div>

            {/* Fuera del campo: en el teléfono la nota no cabía dentro y salía cortada. */}
            <p className="shrink-0 px-4 pb-1.5 pt-1 text-xs font-medium text-[#526277]">La respuesta también se envía por correo al usuario.</p>
            {/* La misma barra que ve la persona: clip, campo y enviar. */}
            <CompositorDeSoporte
              key={openId}
              ticketId={openId}
              placeholder="Escriba su respuesta"
              onEnviar={sendReply}
            />
          </div>
        )}
      </div>
      {dialogNode}
      </>
    );
  }

  // ── List view ──
  return (
    <div>
      <div className="flex items-center gap-2 mb-5">
        <Headset className="h-5 w-5 text-[#009FD9]" />
        <h1 className="text-xl font-bold text-[#162543]">Soporte</h1>
      </div>

      {/* Find any user (by name/cédula/correo) and jump to their full profile —
          handy while triaging a ticket. The section + filters below are unchanged. */}
      <div className="mb-4 max-w-md">
        <AdminUserSearch />
      </div>

      <AdminFilterTabs
        tabs={STATUSES}
        value={status}
        onChange={setStatus}
        counts={{ open: counts.open, in_progress: counts.awaiting, resolved: 0 }}
      />

      {loading ? (
        <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-[#009FD9]" /></div>
      ) : items.length === 0 ? (
        <div className="text-center py-16 text-[#68778d]">
          <Headset className="h-10 w-10 mx-auto mb-2 text-[#cbd5e1]" />
          <p className="text-sm">No hay tickets en esta vista.</p>
        </div>
      ) : (
        <div className="flex flex-col gap-2">
          {items.map((t) => (
            <button key={t.id} onClick={() => openTicket(t.id)} className="text-left bg-white rounded-xl border border-[#e5e7eb] p-4 hover:border-[#d7e1ea] hover:shadow-sm transition">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="rounded-full bg-[#f3f4f6] px-2 py-0.5 text-[11px] font-semibold text-[#6b7280]">
                      Caso {supportTicketRef(t.id, t.created_at, t.case_number)}
                    </span>
                    <p className="text-sm font-semibold text-[#162543]">{t.subject}</p>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${STATUS_COLOR[t.status] ?? "bg-gray-100 text-gray-600"}`}>{STATUS_LABEL[t.status] ?? t.status}</span>
                    <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${t.user_id ? "bg-[#dbeafe] text-[#1d4ed8]" : "bg-gray-100 text-gray-500"}`}>{t.user_id ? "Registrado" : "Invitado"}</span>
                    {t.last_reply_role === "user" && t.status !== "resolved" && (
                      <span className="flex items-center gap-1 text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#fee2e2] text-[#b91c1c]"><span className="h-1.5 w-1.5 rounded-full bg-[#b91c1c]" />Espera respuesta</span>
                    )}
                  </div>
                  <p className="text-xs text-[#68778d] break-words mt-0.5">{t.name || "Sin nombre"} · {t.email} · {fmt(t.last_reply_at || t.created_at)}</p>
                  <p className="text-sm text-[#6b7280] mt-1">{t.message}</p>
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
      {dialogNode}
    </div>
  );
}
