"use client";

import { useState } from "react";
import { useLocale } from "next-intl";
import { FileText } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Modal } from "@/components/ui/modal";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { GuidedQuestionsField, RequestPhotosField } from "@/components/projects/guided-request-fields";
import { missingGuidedAnswers, quoteWhatsAppText, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { trackInteraction } from "@/lib/analytics/interaction-events";
import { cn } from "@/lib/utils";

/**
 * "Solicitar cotización" en el perfil de un profesional (2026-11-30, con el directorio encendido = test).
 *
 * Las mismas preguntas guiadas del servicio que la solicitud pública, más fotos opcionales y "algo más". No se
 * publica: va SOLO a este profesional.
 *  - Si el profesional usa el app (o hay sesión y ya hay chat), llega a su bandeja de /mensajes como una tarjeta con
 *    "Enviar propuesta" (POST /api/projects con targetProfessionalId).
 *  - Si solo atiende por WhatsApp, las respuestas prellenan el mensaje (wa.me con texto) y la persona lo envía ella
 *    misma desde WhatsApp. No se envía nada solo, y el texto lleva solo lo que la persona eligió aquí (nunca cédula).
 *
 * El botón se dibuja al instante, sin consultar nada: el canal se decide al enviar, no al pintar.
 */
const COPY = {
  es: {
    boton: "Solicitar cotización",
    botonCorto: "Cotizar",
    titulo: "Solicitar cotización",
    subtitulo: (n: string) => `Conteste unas preguntas y ${n} le responde con precio y disponibilidad.`,
    algoMas: "¿Algo más?",
    opcional: "(opcional)",
    placeholder: "Medidas, marca del equipo, horario que le sirve...",
    enviar: "Enviar solicitud",
    whatsapp: "Seguir en WhatsApp",
    enviando: "Enviando",
    faltan: "Conteste las preguntas sobre el trabajo.",
    error: "No pudimos enviar la solicitud. Intente de nuevo.",
    notaApp: "Le llega a sus mensajes en ContrataCR. Su teléfono queda privado.",
    notaWhatsapp: "Si este profesional atiende por WhatsApp, abrimos WhatsApp con el mensaje listo. Usted decide si lo envía.",
    cancelar: "Cancelar",
  },
  en: {
    boton: "Request a quote",
    botonCorto: "Get a quote",
    titulo: "Request a quote",
    subtitulo: (n: string) => `Answer a few questions and ${n} replies with a price and availability.`,
    algoMas: "Anything else?",
    opcional: "(optional)",
    placeholder: "Measurements, appliance brand, times that suit you...",
    enviar: "Send request",
    whatsapp: "Continue on WhatsApp",
    enviando: "Sending",
    faltan: "Answer the questions about the job.",
    error: "We could not send the request. Try again.",
    notaApp: "It arrives in their ContrataCR messages. Your phone stays private.",
    notaWhatsapp: "If this professional works through WhatsApp, we open WhatsApp with the message ready. You decide whether to send it.",
    cancelar: "Cancel",
  },
} as const;

const EXTRA_MAX = 300;

export function SolicitarCotizacion({ professionalId, professionalName, saludo, categoryId, categoryName, isOwn = false, onSelfAction, className, corto = false }: {
  professionalId: string;
  professionalName: string;
  /** Nombre para saludar en WhatsApp (de pila, o el del negocio). */
  saludo?: string | null;
  categoryId: string;
  categoryName: string;
  isOwn?: boolean;
  onSelfAction?: () => void;
  className?: string;
  /** Half-width bar button (next to WhatsApp): the short label «Cotizar». */
  corto?: boolean;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const [abierto, setAbierto] = useState(false);
  return (
    <>
      <button
        type="button"
        data-solicitar-cotizacion
        onClick={() => { if (isOwn) { onSelfAction?.(); return; } setAbierto(true); }}
        className={cn("inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-[#009FD9] px-4 text-base font-bold text-white transition hover:bg-[#0089bb]", className)}
      >
        <FileText className="h-5 w-5 shrink-0" aria-hidden />
        <span className="break-words">{corto ? t.botonCorto : t.boton}</span>
      </button>
      {abierto && (
        <Formulario
          onClose={() => setAbierto(false)}
          professionalId={professionalId}
          professionalName={professionalName}
          saludo={saludo}
          categoryId={categoryId}
          categoryName={categoryName}
        />
      )}
    </>
  );
}

function Formulario({ onClose, professionalId, professionalName, saludo, categoryId, categoryName }: {
  onClose: () => void;
  professionalId: string;
  professionalName: string;
  saludo?: string | null;
  categoryId: string;
  categoryName: string;
}) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const router = useRouter();
  const { user } = useAuth();
  const [respuestas, setRespuestas] = useState<GuidedAnswers>({});
  const [faltan, setFaltan] = useState<string[]>([]);
  const [fotos, setFotos] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  /** ¿Este profesional recibe en el app? Solo con sesión; sin ella, WhatsApp (como el botón de contacto). */
  async function usaChat(): Promise<boolean> {
    if (!user) return false;
    try {
      const res = await fetch(`/api/direct-chat?conApp=${encodeURIComponent(professionalId)}`, { cache: "no-store" });
      const data = (await res.json().catch(() => ({}))) as { conApp?: Record<string, boolean> };
      return data.conApp?.[professionalId] === true;
    } catch { return false; }
  }

  async function enviar() {
    setError(null);
    const sin = missingGuidedAnswers(categoryId, respuestas);
    setFaltan(sin);
    if (sin.length > 0) { setError(t.faltan); return; }
    setEnviando(true);
    try {
      if (await usaChat()) {
        const res = await fetch("/api/projects", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ guided: true, targetProfessionalId: professionalId, categoryId, guidedAnswers: respuestas, description: extra.trim(), photoUrls: fotos }),
        });
        const data = (await res.json().catch(() => ({}))) as { conversationId?: string | null; id?: string; error?: string };
        if (!res.ok) { setError(data.error || t.error); return; }
        trackInteraction({ type: "service_request_created", professionalId, source: "profile", locale, categoryId, metadata: { channel: "app" } });
        router.push(data.conversationId ? `/mensajes?conversation=${encodeURIComponent(data.conversationId)}` : `/solicitudes/${data.id}`);
        return;
      }
      // WhatsApp: el mensaje prellenado. La persona lo envía desde WhatsApp.
      const texto = quoteWhatsAppText({ recipientName: saludo, serviceLabel: categoryName, categoryId, answers: respuestas, extra, locale });
      const res = await fetch("/api/contact/whatsapp-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ professionalId, professionalName, contextTitle: categoryName, initialMessage: texto, locale }),
      });
      const data = (await res.json().catch(() => ({}))) as { href?: string; error?: string };
      if (!res.ok || !data.href) { setError(data.error || t.error); return; }
      trackInteraction({ type: "whatsapp_click", professionalId, source: "profile", locale, categoryId, metadata: { intent: "quote_request" } });
      window.open(data.href, "_blank", "noopener,noreferrer");
      window.dispatchEvent(new CustomEvent("ccr:whatsapp-abierto"));
      onClose();
    } catch {
      setError(t.error);
    } finally {
      setEnviando(false);
    }
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={t.titulo}
      subtitle={t.subtitulo(professionalName)}
      size="lg"
      mobilePresentation="fullscreen"
      footer={(
        <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="outline" size="lg" onClick={onClose} className="hidden sm:inline-flex sm:px-6">{t.cancelar}</Button>
          <Button type="button" size="lg" className="h-12 w-full sm:w-auto sm:px-8" loading={enviando} disabled={enviando} onClick={() => void enviar()} data-cotizacion-enviar>
            {enviando ? t.enviando : t.enviar}
          </Button>
        </div>
      )}
    >
      <div className="flex flex-col gap-6" data-cotizacion-form>
        <GuidedQuestionsField categoryId={categoryId} value={respuestas} onChange={(next) => { setRespuestas(next); setFaltan((f) => f.filter((id) => !next[id])); }} missing={faltan} />
        {user && <RequestPhotosField value={fotos} onChange={setFotos} />}
        <label className="block">
          <span className="mb-1.5 block text-[15px] font-semibold text-[#162543]">{t.algoMas} <span className="font-normal text-[#68778d]">{t.opcional}</span></span>
          <textarea
            value={extra}
            onChange={(e) => setExtra(e.target.value.slice(0, EXTRA_MAX))}
            maxLength={EXTRA_MAX}
            placeholder={t.placeholder}
            className="min-h-[96px] w-full resize-none break-words rounded-xl border border-[#e5e7eb] bg-white px-4 py-3 text-[15px] text-[#162543] placeholder:text-[#68778d] focus:border-transparent focus:outline-none focus:ring-2 focus:ring-[#009FD9]"
          />
        </label>
        <p className="text-[13px] leading-relaxed text-[#52627a]">{user ? `${t.notaApp} ${t.notaWhatsapp}` : t.notaWhatsapp}</p>
        {error && <p role="alert" data-cotizacion-error className="rounded-xl border border-red-200 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-700">{error}</p>}
      </div>
    </Modal>
  );
}
