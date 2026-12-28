"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MessageCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useAppDialog } from "@/hooks/use-app-dialog";
import { totalDeQuote, whatsappDigits, type Quote, type QuoteAnswer } from "@/lib/quotes";

const FORMAS = ["whatsapp", "phone", "in_person", "other"] as const;
const FECHA: Record<string, string> = { es: "es-CR", en: "en-US" };
export type FormaDeAceptar = (typeof FORMAS)[number];

/** Cómo quedó, y quién lo dijo: el cliente en su enlace o el negocio. Lo del negocio se puede deshacer. */
export function RespuestaGuardada({ answer, busy, onUndo }: { answer: QuoteAnswer; busy: boolean; onUndo?: () => void }) {
  const t = useTranslations("quotes"), locale = useLocale();
  const { confirm, dialogNode } = useAppDialog();
  const date = new Date(answer.at).toLocaleDateString(FECHA[locale] ?? "es-CR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Costa_Rica" });
  const texto = answer.answer === "declined" ? t("ownDeclinedByLink", { date }) : answer.source === "business" ? t("ownByBusiness", { date, method: t(`ownMethod_${answer.method ?? "other"}`) }) : answer.name ? t("ownByLink", { name: answer.name, date }) : t("ownByLinkNoName", { date });
  return (
    <div data-cotizacion-respuesta-guardada={answer.source} className="flex w-full flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-2xl bg-[#f4f7fa] px-4 py-3 text-[14px] leading-6 text-[#162543]">
      <p className="min-w-0 flex-1 basis-56 break-words">{texto}</p>
      {answer.source === "business" && onUndo && <button type="button" disabled={busy} className="min-h-11 font-bold text-[#007fae] hover:underline disabled:opacity-50" onClick={async () => { if ((await confirm({ title: t("ownUndoTitle"), description: t("ownUndoBody"), confirmLabel: t("ownUndoConfirm") })).confirmed) onUndo(); }}>{t("ownUndo")}</button>}
      {dialogNode}
    </div>
  );
}

/** "El cliente aceptó", por teléfono, WhatsApp o en persona. Queda marcada como registrada por el negocio. */
export function RegistrarAceptacion({ total, busy, onSave }: { total: string; busy: boolean; /** true: se guardó. */ onSave: (method: FormaDeAceptar) => Promise<boolean> }) {
  const t = useTranslations("quotes");
  const [abierto, setAbierto] = useState(false), [forma, setForma] = useState<FormaDeAceptar>("whatsapp");
  return (
    <>
      <Button type="button" variant="outline" disabled={busy} data-cotizacion-el-cliente-acepto className="h-auto min-h-11 whitespace-normal" onClick={() => setAbierto(true)}>{t("ownAccepted")}</Button>
      {abierto && (
        <Modal open onClose={() => { if (!busy) setAbierto(false); }} title={t("ownAcceptTitle")} closeLabel={t("close")} size="sm" mobilePresentation="sheet-compact"
          footer={<Button type="button" loading={busy} disabled={busy} className="w-full sm:w-auto" onClick={() => void onSave(forma).then((ok) => { if (ok) setAbierto(false); })}>{t("ownSave")}</Button>}>
          <div className="space-y-4">
            <p className="text-[14px] leading-6 text-[#52627a]">{t("ownAcceptBody", { total })}</p>
            <fieldset disabled={busy}>
              <legend className="text-[14px] font-bold text-[#162543]">{t("ownHow")}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {FORMAS.map((f) => (
                  <label key={f} className="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-[#d7e1ea] bg-white px-4 text-[14px] font-semibold text-[#162543] has-[:checked]:border-[#009FD9] has-[:checked]:bg-[#eaf7fc] has-[:checked]:text-[#007aa0] has-[:focus-visible]:ring-2">
                    <input type="radio" name="forma-de-aceptar" value={f} checked={forma === f} onChange={() => setForma(f)} className="sr-only" />{t(`ownMethod_${f}`)}
                  </label>
                ))}
              </div>
            </fieldset>
          </div>
        </Modal>
      )}
    </>
  );
}

/** El enlace por WhatsApp, con el número del cliente si se sabe; sin él, WhatsApp pregunta a quién. */
export function EnlacePorWhatsApp({ code, phone, principal = false }: { code: string; phone?: string | null; principal?: boolean }) {
  const t = useTranslations("quotes"), en = useLocale() === "en";
  const link = `${typeof window === "undefined" ? "" : window.location.origin}${en ? "/en" : ""}/cotizacion/${code}`, numero = whatsappDigits(phone);
  return (
    <a data-cotizacion-enlace href={`https://wa.me/${numero.length >= 11 ? numero : ""}?text=${encodeURIComponent(t("linkMessage", { link }))}`} target="_blank" rel="noopener noreferrer"
      className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 py-2 text-center text-[14px] font-semibold ${principal ? "border-[#009FD9] bg-[#009FD9] text-white hover:bg-[#0089bb]" : "border-[#d7e1ea] bg-white text-[#162543] hover:bg-[#f6f9fb]"}`}>
      <MessageCircle aria-hidden className="h-4 w-4 shrink-0" />{t("linkSend")}
    </a>
  );
}

/**
 * Una cotización suelta, para quien la hizo: mandar el enlace, registrar que aceptaron o ver qué respondieron. Nada mientras la base no guarde
 * respuestas (`answer` sin definir) ni en las que el cliente responde desde su cuenta.
 */
export function RespuestaDelCliente({ quote, onChanged, conEnlace = true }: { quote: Quote; onChanged: (q: Quote) => void; conEnlace?: boolean }) {
  const t = useTranslations("quotes");
  const { showMessage, dialogNode } = useAppDialog();
  const [busy, setBusy] = useState(false);
  if (quote.answer === undefined || quote.client_id || quote.project_id) return null;
  async function guardar(action: "accept" | "undo", method?: FormaDeAceptar) {
    if (busy) return false;
    setBusy(true);
    try {
      const r = await fetch("/api/quotes/own-answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: quote.id, action, ...(method ? { method } : {}) }) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d.quote) { await showMessage({ title: t("ownErrorTitle"), description: d.error ?? t("ownRetry"), confirmLabel: t("close"), tone: "danger" }); return false; }
      onChanged({ ...quote, ...(d.quote as Partial<Quote>) });
      return true;
    } catch { await showMessage({ title: t("ownErrorTitle"), description: t("ownRetry"), confirmLabel: t("close"), tone: "danger" }); return false; }
    finally { setBusy(false); }
  }
  return (
    <div className="w-full space-y-2" data-cotizacion-respuesta-del-cliente>
      {quote.answer ? <RespuestaGuardada answer={quote.answer} busy={busy} onUndo={() => void guardar("undo")} />
        : quote.status === "sent" && <>
          {conEnlace && <p className="text-[13px] leading-5 text-[#52627a]">{t("linkHint")}</p>}
          <div className="flex flex-wrap gap-2">
            {conEnlace && <EnlacePorWhatsApp code={quote.public_code} phone={quote.client_phone} />}
            <RegistrarAceptacion total={totalDeQuote(quote)} busy={busy} onSave={(m) => guardar("accept", m)} />
          </div>
        </>}
      {dialogNode}
    </div>
  );
}
