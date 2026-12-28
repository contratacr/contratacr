"use client";

import { CandadoDeFondo } from "@/hooks/use-candado-de-fondo";
import { useEffect, useState } from "react";
import { usePasosConAtras } from "@/hooks/use-cerrar-con-atras";
import { createPortal } from "react-dom";
import { useTranslations } from "next-intl";
import { X, Flag, AlertCircle, ShieldAlert } from "lucide-react";
import { SuccessIcon } from "@/components/ui/success-icon";
import { createClient } from "@/lib/supabase/client";
import { REPORT_DETAIL_MAX_LENGTH, REPORT_DETAIL_MIN_LENGTH } from "@/lib/text-limits";

interface ReportProfileModalProps {
  professionalName: string;
  professionalSlug: string;
  targetType?: "professional"|"project"|"job"|"offer"|"review";
  targetId?: string;
  /** Qué se reporta, cuando no es el perfil: «Empleo "Técnico de redes" (id)». */
  contexto?: string;
  /** Título propio del modal, para un empleo o una oferta. */
  titulo?: string;
  /** Con esto, el reporte ofrece «También bloquear a este usuario» (6-oct-2026):
   *  reportar y bloquear suelen ir juntos, y Apple pide las dos cosas a mano. */
  bloqueo?: { profileId?: string; professionalId?: string; slug?: string; projectId?: string; jobId?: string; onBloqueado?: () => void };
  /** Reason key selected when it opens (e.g. «outdated» for «Sugerir un cambio»). */
  motivoInicial?: string;
  onClose: () => void;
}

// "Suplantación de identidad" is the real-world protection layer against an
// impostor who entered a real cédula+name (the padrón cannot prove physical
// identity). It routes to a HIGH-PRIORITY admin moderation ticket (item 10a).
// `reason` state holds the KEY; `es` is the canonical Spanish sent to the API so
// the (Spanish-only) admin record stays consistent regardless of UI locale.
const IMPERSONATION = "impersonation";
const REASON_DEFS: { key: string; es: string }[] = [
  { key: "impersonation", es: "Suplantación de identidad (se hace pasar por otra persona)" },
  { key: "outdated", es: "Información incorrecta o desactualizada" },
  { key: "falseInfo", es: "Información falsa o engañosa" },
  { key: "scam", es: "Estafa o fraude" },
  { key: "inappropriate", es: "Contenido inapropiado" },
  { key: "notReal", es: "No es un profesional real" },
  { key: "other", es: "Otro" },
];

export function ReportProfileModal({ professionalName, professionalSlug, targetType,targetId, contexto, titulo, bloqueo, motivoInicial, onClose }: ReportProfileModalProps) {
  const t = useTranslations("report");
  const tBloqueo = useTranslations("bloqueo");
  const [reason, setReason] = useState(motivoInicial ?? "");
  const [tambienBloquear, setTambienBloquear] = useState(false);
  const [bloqueado, setBloqueado] = useState(false);
  const [detail, setDetail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // El detalle es obligatorio (también lo exige el servidor): un mínimo corto
  // para no frenar a quien vio una estafa, pero que deje algo que revisar.
  const detalleLargo = detail.trim().length;
  const detalleSuficiente = detalleLargo >= REPORT_DETAIL_MIN_LENGTH;

  // Al cerrar el «Reporte enviado», si además bloqueó, la pantalla reacciona
  // (la ficha pasa a «Bloqueaste a este usuario»; un tablero vuelve atrás).
  // Back closes the window instead of leaving the page with it open. After a block the screen may move to another page
  // (a board goes back to its list): the entry of this window leaves first, or that step back would cancel the move.
  const soltar = usePasosConAtras({ camino: [0], alVolver: () => cerrar() });
  function cerrar() {
    if (!bloqueado) { onClose(); return; }
    soltar(() => { bloqueo?.onBloqueado?.(); onClose(); });
  }
  useEffect(() => {
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", handler);
    return () => document.removeEventListener("keydown", handler);
  }, [onClose]);

  async function handleSubmit() {
    if (!reason) { setError(t("errNoReason")); return; }
    if (!detalleSuficiente) { setError(t("errDetail", { min: REPORT_DETAIL_MIN_LENGTH })); return; }
    setSubmitting(true);
    setError(null);
    try {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      // Send the canonical Spanish reason to the admin record (locale-independent).
      const reasonEs = REASON_DEFS.find((r) => r.key === reason)?.es ?? reason;
      const res = await fetch("/api/report", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          professionalName,
          professionalSlug,
          targetType,targetId,
          reason: `${contexto ? `${contexto} — ` : ""}${reasonEs} — ${detail.trim()}`,
          detail: detail.trim(),
          reporterEmail: user?.email ?? null,
        }),
      });
      if (!res.ok) {
        const json = await res.json().catch(() => ({}));
        setError(json.error ?? t("errSend"));
        return;
      }
      if (bloqueo && tambienBloquear && user) {
        const b = await fetch("/api/block", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ profileId: bloqueo.profileId, professionalId: bloqueo.professionalId, slug: bloqueo.slug, projectId: bloqueo.projectId, jobId: bloqueo.jobId, reason: reasonEs }) });
        if (b.ok) {
          window.dispatchEvent(new CustomEvent("ccr:usuario-bloqueado"));
          setBloqueado(true);
        }
      }
      setSent(true);
    } catch {
      setError(t("errConnection"));
    } finally {
      setSubmitting(false);
    }
  }

  // Va colgado del body: abierto desde el "..." de una cabecera fija quedaba
  // atrapado en esa capa y no se veía.
  if (typeof document === "undefined") return null;

  if (sent) {
    // Enviado: tarjeta centrada (6-oct-2026). El aviso corto no es una hoja.
    return createPortal(
      <div className="app-modal-screen app-centered-modal-screen fixed inset-0 z-[1500] flex items-center justify-center bg-black/50 p-4" onClick={cerrar}><CandadoDeFondo />
        <div className="app-centered-modal relative w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-2xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-labelledby="reporte-enviado-titulo">
          <SuccessIcon size={56} className="mx-auto" />
          <p id="reporte-enviado-titulo" className="mt-4 text-lg font-semibold text-[#162543]">{t("sentTitle")}</p>
          <p className="mt-1.5 text-sm leading-relaxed text-[#6b7280]">{t("sentBody")}</p>
          <button
            onClick={cerrar}
            className="mt-5 w-full rounded-xl bg-[#009FD9] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-[#0089bb]"
          >
            {t("ok")}
          </button>
        </div>
      </div>,
      document.body,
    );
  }

  return createPortal(
    <div className="app-modal-screen app-sheet-compact-screen fixed inset-0 z-[1500] flex items-end justify-center bg-black/50 sm:items-center sm:px-4" onClick={cerrar}><CandadoDeFondo />
      <div
        className="app-bottom-sheet app-sheet-compact relative max-h-[92vh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-white shadow-2xl sm:max-w-[440px] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-6 pt-6 pb-4 border-b border-[#e5e7eb]">
          <div className="flex items-center gap-2.5">
            <Flag className="h-5 w-5 shrink-0 text-red-500" />
            <div>
              <h2 className="text-base font-bold text-[#162543]">{titulo ?? t("title")}</h2>
              <p className="text-xs text-[#6b7280]">{professionalName}</p>
            </div>
          </div>
          <button onClick={cerrar} className="rounded-full p-1.5 text-[#68778d] hover:bg-[#f3f4f6] hover:text-[#374151] transition-colors">
            <X className="h-5 w-5" />
          </button>
        </div>

        {sent ? (
          <div className="flex flex-col items-center gap-3 px-6 py-10 text-center">
            <SuccessIcon size={56} />
            <p className="text-lg font-semibold text-[#162543]">{t("sentTitle")}</p>
            <p className="text-sm text-[#6b7280]">
              {t("sentBody")}
            </p>
            <button
              onClick={cerrar}
              className="mt-2 rounded-xl bg-[#009FD9] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#0089bb] transition-colors"
            >
              {t("ok")}
            </button>
          </div>
        ) : (
          <div className="px-6 py-5 flex flex-col gap-4">
            <div className="flex items-start gap-2 rounded-xl bg-white border border-[#e5e7eb] px-3.5 py-3">
              <ShieldAlert className="h-4 w-4 text-[#009FD9] shrink-0 mt-0.5" />
              <p className="text-xs text-[#6b7280]">
                {t("confidential")}
              </p>
            </div>

            <div>
              <p className="text-sm font-medium text-[#374151] mb-2">{t("reasonLabel")}</p>
              <div className="flex flex-col gap-1.5">
                {REASON_DEFS.map((r) => (
                  <label key={r.key} className="flex items-center gap-2.5 cursor-pointer text-sm text-[#374151]">
                    <input
                      type="radio"
                      name="report-reason"
                      checked={reason === r.key}
                      onChange={() => { setReason(r.key); setError(null); }}
                      className="accent-[#009FD9] h-4 w-4"
                    />
                    {t(`reasons.${r.key}` as Parameters<typeof t>[0])}
                  </label>
                ))}
              </div>
            </div>

            {reason === IMPERSONATION && (
              <div className="flex items-start gap-2 rounded-xl bg-[#fffbeb] border border-[#fde68a] px-3.5 py-3 text-xs text-[#92400e]">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <span>
                  {t.rich("impersonationWarning", { b: (c) => <strong>{c}</strong> })}
                </span>
              </div>
            )}

            <div>
              <label htmlFor="report-detail" className="text-sm font-medium text-[#374151] block mb-1.5">
                {t("detail")}
              </label>
              <textarea
                id="report-detail"
                value={detail}
                onChange={(e) => { setDetail(e.target.value); setError(null); }}
                rows={3}
                required
                minLength={REPORT_DETAIL_MIN_LENGTH}
                maxLength={REPORT_DETAIL_MAX_LENGTH}
                aria-describedby="report-detail-hint"
                placeholder={t("detailPlaceholder")}
                className="w-full resize-none rounded-xl border border-[#e5e7eb] bg-white px-3.5 py-3 text-sm text-[#162543] placeholder:text-[#68778d] focus:border-[#009FD9] focus:outline-none focus:ring-2 focus:ring-[#009FD9]/20 transition"
              />
              <p id="report-detail-hint" className={`mt-1 text-xs ${detalleSuficiente ? "text-[#6b7280]" : "text-[#92400e]"}`}>
                {detalleSuficiente ? t("detailOk") : t("detailHint", { min: REPORT_DETAIL_MIN_LENGTH, count: detalleLargo })}
              </p>
            </div>

            {bloqueo && (
              <label className="flex cursor-pointer items-start gap-2.5 text-sm text-[#374151]">
                <input type="checkbox" checked={tambienBloquear} onChange={(e) => setTambienBloquear(e.target.checked)} className="mt-0.5 h-4 w-4 accent-[#009FD9]" />
                <span>
                  {tBloqueo("tambien")}
                  <span className="block text-xs text-[#6b7280]">{tBloqueo("tambienTexto")}</span>
                </span>
              </label>
            )}

            {error && (
              <div className="flex items-center gap-2 rounded-lg bg-red-50 border border-red-200 px-3 py-2.5 text-sm text-red-600">
                <AlertCircle className="h-4 w-4 shrink-0" />
                {error}
              </div>
            )}

            <button
              onClick={handleSubmit}
              disabled={submitting || !reason || !detalleSuficiente}
              className="w-full rounded-xl bg-red-500 px-4 py-3 text-sm font-semibold text-white transition hover:bg-red-600 disabled:opacity-60"
            >
              {submitting ? t("sending") : t("submit")}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
