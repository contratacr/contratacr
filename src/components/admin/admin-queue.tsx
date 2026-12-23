"use client";

import { formatFullPersonName } from "@/lib/display-name";

import { nombreDeSaludo } from "@/lib/nombres";

import { useEffect, useState, useCallback } from "react";
import { ChevronRight, Search, Loader2 } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getCategoryLabel } from "@/lib/data/categories";
import {
  VERIFICATION_STATUSES,
  verificationLabel,
  verificationPillClasses,
  type VerificationStatus,
} from "@/lib/verification";
import { formatId } from "@/lib/cedula";
import { getInitials } from "@/lib/utils";
import { Mail } from "lucide-react";
import { WhatsAppLogo } from "@/components/ui/whatsapp-logo";
import { AdminFilterTabs } from "@/components/admin/admin-filter-tabs";
import { useAdminAutoRefresh } from "@/hooks/use-admin-auto-refresh";

type IdentityBucket = "cedula" | "juridica" | "dimex" | "nite" | "manual";

type Row = {
  id: string;
  slug: string | null;
  detail_href?: string;
  role_label?: string;
  identity_type?: IdentityBucket;
  identity_type_label?: string;
  verification_status: VerificationStatus;
  whatsapp?: string | null;
  category_id: string | null;
  professions: string[] | null;
  created_at: string;
  last_contacted_at?: string | null;
  profiles: { full_name?: string; email?: string; cedula?: string; avatar_url?: string } | null;
};

// Exception-only by default: the owner reviews flagged cases, not everyone.
// Clean auto-verified pros are tucked behind "Verificados".
const IDENTITY_FILTERS: { id: IdentityBucket; label: string }[] = [
  { id: "cedula", label: "Nacional" },
  { id: "juridica", label: "Jurídica" },
  { id: "dimex", label: "DIMEX" },
  { id: "nite", label: "NITE" },
  { id: "manual", label: "Manual" },
];

const FILTERS: { value: string; label: string }[] = [
  { value: "pending", label: "Pendientes de revisión" },
  { value: "uncontacted", label: "Sin contactar por WhatsApp" },
  { value: "under_appeal", label: "Apelaciones (tickets)" },
  { value: "verified", label: "Verificados" },
  { value: "rejected", label: "Rechazados" },
  { value: "all", label: "Todos" },
];

function contactedAgo(iso?: string | null): string | null {
  if (!iso) return null;
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return "Contactado hoy";
  if (days === 1) return "Contactado ayer";
  if (days < 30) return `Contactado hace ${days} días`;
  const months = Math.floor(days / 30);
  return `Contactado hace ${months} ${months === 1 ? "mes" : "meses"}`;
}

// Identity evidence only: never ask for trade qualifications for this badge.
function verificationWhatsAppHref(row: Row) {
  const digits = String(row.whatsapp ?? "").replace(/\D/g, "");
  const phone = digits.length === 8 ? `506${digits}` : digits;
  const firstName = nombreDeSaludo(row.profiles?.full_name);
  const service = row.category_id ? getCategoryLabel(row.category_id) : "su servicio";
  const idLabel = row.identity_type_label && row.identity_type !== "manual" ? ` (${row.identity_type_label})` : "";
  const documents = row.identity_type === "juridica"
    ? "la personería jurídica vigente o una autorización que podamos validar, y una foto de la persona autorizada junto a su documento de identidad"
    : `una foto suya sosteniendo su identificación${idLabel} junto a su rostro, con los datos legibles`;
  const text = `Hola${firstName ? ` ${firstName}` : ""}, le escribimos de ContrataCR para revisar la identidad del perfil de ${service}. Necesitamos ${documents}. Puede adjuntar los documentos en https://contratacr.com/dashboard/profesional?tab=verificacion. ¡Gracias!`;
  return `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
}

export function AdminQueue() {
  const [status, setStatus] = useState<string>("pending");
  const [rows, setRows] = useState<Row[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [identityCounts, setIdentityCounts] = useState<Record<IdentityBucket, number>>({} as Record<IdentityBucket, number>);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [uncontacted, setUncontacted] = useState(0);
  const [outreachBusy, setOutreachBusy] = useState(false);
  const [outreachResult, setOutreachResult] = useState<string | null>(null);
  async function contactPending() {
    setOutreachBusy(true);
    setOutreachResult(null);
    try {
      const res = await fetch("/api/admin/providers/outreach", { method: "POST" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "No se pudo contactar.");
      setOutreachResult(`${data.pending} pendientes · ${data.notified} primeros avisos aceptados · ${data.reminded ?? 0} recordatorios aceptados · ${data.queued ?? 0} en cola · ${data.historicalHeld ?? 0} retenidos por historial anterior sin confirmar · ${data.failed ?? 0} envíos detenidos. Los pendientes se procesan automáticamente; el botón usa el mismo registro y no reinicia los avisos.`);
    } catch (error) {
      setOutreachResult(error instanceof Error ? error.message : "No se pudo contactar.");
    } finally {
      setOutreachBusy(false);
    }
  }

  async function markContacted(professionalId: string) {
    const stamp = new Date().toISOString();
    setRows((current) => current.map((row) => (row.id === professionalId ? { ...row, last_contacted_at: stamp } : row)));
    setUncontacted((current) => Math.max(0, current - 1));
    try {
      // keepalive: the click also opens WhatsApp, and a plain fetch would be
      // cancelled the moment the browser leaves or switches away from the page.
      await fetch("/api/admin/providers/contacted", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId }),
        keepalive: true,
      });
    } catch {
      // The message was already sent by hand; a failed log is not worth interrupting.
    }
  }

  const load = useCallback(async (s: string, silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await fetch(`/api/admin/providers?status=${s}`);
      const data = await res.json();
      setRows(data.providers ?? []);
      setCounts(data.counts ?? {});
      setIdentityCounts(data.identityCounts ?? {});
      setUncontacted(data.uncontacted ?? 0);
    } catch {
      setRows([]);
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => load(status));
  }, [status, load]);
  useAdminAutoRefresh(() => void load(status, true), [load, status]);

  const filtered = rows.filter((r) => {
    if (!q.trim()) return true;
    const hay = `${r.profiles?.full_name ?? ""} ${r.profiles?.email ?? ""} ${r.profiles?.cedula ?? ""}`.toLowerCase();
    return hay.includes(q.trim().toLowerCase());
  });
  const filterCounts = Object.fromEntries(
    FILTERS.map((f) => [
      f.value,
      f.value === "all"
        ? VERIFICATION_STATUSES.reduce((sum, s) => sum + (counts[s] ?? 0), 0)
        : f.value === "uncontacted"
          ? uncontacted
          : f.value === "pending"
            ? (counts.pending ?? 0) + (counts.under_appeal ?? 0)
            : counts[f.value] ?? 0,
    ]),
  );

  return (
    <div>
      <div className="flex items-center justify-between flex-wrap gap-3 mb-5">
        <h1 className="text-xl font-bold text-[#162543]">Verificación de identidad</h1>
        <Link href="/admin/identificaciones#pendientes" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#087ca3]">Revisar pendientes con Hacienda →</Link>
        <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void contactPending()}
          disabled={outreachBusy}
          title="Procesa los mismos avisos automáticos: primer correo y un recordatorio a los 30 días. Respeta el historial, la cola y los intervalos entre correos. Máximo 25 por pulsada."
          className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[#e5e7eb] bg-white px-3 text-xs font-semibold text-[#374151] hover:bg-[#f9fafb] disabled:opacity-60"
        >
          {outreachBusy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Mail className="h-4 w-4" />} Avisar por app y correo
        </button>
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[#68778d]" />
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            aria-label="Buscar por nombre, correo o cédula"
            placeholder="Nombre, correo o cédula"
            className="h-9 w-72 rounded-lg border border-[#e5e7eb] bg-white pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
          />
        </div>
        </div>
      </div>
      <p className="mb-4 text-sm leading-relaxed text-[#64748b]">Los avisos de verificación se procesan automáticamente. El historial anterior sin confirmar queda retenido para evitar repetir correos.</p>
      {outreachResult && <p className="mb-4 rounded-xl border border-[#bbf7d0] bg-[#f0fdf4] px-3 py-2 text-sm text-[#166534]">{outreachResult}</p>}

      <AdminFilterTabs tabs={FILTERS.map((f) => ({ id: f.value, label: f.label }))} value={status} onChange={setStatus} counts={filterCounts} />

      <p className="mb-2 text-xs font-semibold text-[#6b7280]">Total de cuentas por tipo de identificación (todos los estados)</p>
      <div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-5">
        {IDENTITY_FILTERS.map((item) => (
          <div key={item.id} className="rounded-xl border border-[#e5e7eb] bg-white px-3 py-2">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-[#6b7280]">{item.label}</p>
            <p className="mt-0.5 text-lg font-bold text-[#0A2540]">{identityCounts[item.id] ?? 0}</p>
          </div>
        ))}
      </div>

      <div className="bg-white rounded-xl border border-[#e5e7eb] overflow-hidden">
        {loading ? (
          <div className="py-16 flex justify-center">
            <Loader2 className="h-7 w-7 animate-spin text-[#009FD9]" />
          </div>
        ) : filtered.length === 0 ? (
          <div className="py-16 text-center text-sm text-[#6b7280]">No hay cuentas en esta vista.</div>
        ) : (
          <ul className="divide-y divide-[#eef2f6]">
            {filtered.map((r) => (
              <li key={r.id} className="flex items-center gap-3 pr-4 transition-colors hover:bg-[#f9fafb]">
                <Link
                  href={r.detail_href ?? `/admin/proveedores/${r.id}`}
                  className="flex min-w-0 flex-1 items-center gap-4 px-4 py-3"
                >
                  <div className="h-10 w-10 rounded-full font-semibold flex items-center justify-center overflow-hidden shrink-0 ccr-caja-icono-plana">
                    {r.profiles?.avatar_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={r.profiles.avatar_url} alt="" className="h-full w-full object-cover" />
                    ) : (
                      getInitials(r.profiles?.full_name ?? "?")
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium leading-snug text-[#162543] sm:break-words">
                      {formatFullPersonName(r.profiles?.full_name) || "Sin nombre"}
                    </p>
                    <p className="text-xs text-[#6b7280] sm:break-words">
                      {r.profiles?.cedula ? `${formatId(r.profiles.cedula)} · ` : ""}
                      {r.role_label ?? "Cuenta"}
                      {r.category_id ? ` · ${getCategoryLabel(r.category_id)}` : ""}
                    </p>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5">
                      {r.identity_type_label && (
                        <span className="inline-flex rounded-md bg-[#eef2f6] px-2 py-0.5 text-[11px] font-semibold text-[#374151]">{r.identity_type_label}</span>
                      )}
                      <span className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium sm:hidden ${verificationPillClasses(r.verification_status)}`}>
                        {verificationLabel(r.verification_status)}
                      </span>
                    </div>
                  </div>
                  <span
                    className={`hidden shrink-0 rounded-md border px-2 py-1 text-xs font-medium sm:inline-flex ${verificationPillClasses(
                      r.verification_status
                    )}`}
                  >
                    {verificationLabel(r.verification_status)}
                  </span>
                </Link>
                {r.whatsapp && (
                  <a
                    href={verificationWhatsAppHref(r)}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => void markContacted(r.id)}
                    aria-label="Escribir por WhatsApp para verificar"
                    title={contactedAgo(r.last_contacted_at) ?? "Escribir por WhatsApp para verificar"}
                    className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold ${
                      r.last_contacted_at
                        ? "border-[#e5e7eb] bg-white text-[#6b7280] hover:bg-[#f9fafb]"
                        : "border-[#bbf7d0] bg-[#f0fdf4] text-[#15803d] hover:bg-[#dcfce7]"
                    }`}
                  >
                    <WhatsAppLogo className="h-4 w-4" />
                    <span className="hidden md:inline">{contactedAgo(r.last_contacted_at) ?? "WhatsApp"}</span>
                  </a>
                )}
                <Link href={r.detail_href ?? `/admin/proveedores/${r.id}`} aria-label="Abrir" className="shrink-0 text-[#68778d] hover:text-[#0f172a]"><ChevronRight className="h-4 w-4" /></Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
