"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { useLocale } from "next-intl";
import { CheckCircle2, FileSignature } from "lucide-react";
import { useRouter } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { BotonDescargarCotizacion } from "@/components/quotes/quote-share";
import { withBar } from "@/components/layout/tap-feedback";
import { useAuth } from "@/hooks/use-auth";
import { cotizacionDesdeSolicitud, enviarCotizacionPorMensajes, type EnvioDeCotizacion } from "@/lib/projects/cotizar-solicitud";
import { avisarMomentoDeNotificacion } from "@/lib/push-moment";
import { pdfDeCotizacion } from "@/lib/quote-pdf";
import { agregarCotizacion } from "@/lib/quotes-store";
import { totalDeQuote, type Quote } from "@/lib/quotes";
import type { SolicitudVista } from "@/lib/projects/solicitud-view";
import type { BorradorDeCotizacion } from "@/components/quotes/quote-editor-modal";

// The editor only loads for whoever opens it.
const QuoteEditorModal = dynamic(() => import("@/components/quotes/quote-editor-modal").then((m) => m.QuoteEditorModal), { ssr: false });

const COPY = {
  es: {
    preparar: "Preparar cotización en PDF",
    ayuda: "Con los datos de la solicitud ya puestos: usted agrega los precios y la envía por Mensajes.",
    lista: "Su cotización está lista",
    listaTexto: 'Quedó guardada en Cotizaciones y el cliente también la ve en "Mis solicitudes".',
    enviar: "Enviar por Mensajes",
    enviada: "Le enviamos la cotización al cliente",
    enviadaTexto: "Está en la conversación de ustedes, con el PDF.",
    faltaPropuesta: "Para que el cliente pueda elegirle, envíe también su propuesta. Ya lleva el precio de la cotización.",
    propuesta: "Enviar propuesta",
    abrir: "Abrir conversación",
    error: "No pudimos enviar la cotización. Quedó guardada: intente de nuevo.",
  },
  en: {
    preparar: "Prepare a PDF quote",
    ayuda: "With the details of the request already filled in: you add the prices and send it in Messages.",
    lista: "Your quote is ready",
    listaTexto: 'It is saved in Quotes and the client can also see it in "My requests".',
    enviar: "Send in Messages",
    enviada: "We sent the quote to the client",
    enviadaTexto: "It is in your conversation, with the PDF.",
    faltaPropuesta: "Send your proposal too, so the client can choose you. It already has the price of the quote.",
    propuesta: "Send proposal",
    abrir: "Open conversation",
    error: "We could not send the quote. It is saved: try again.",
  },
} as const;

/** The quote of the tool that already exists, started from a request and sent as a PDF in the conversation of the two. `alProponer`: there is no proposal yet. */
export function CotizarSolicitud({ vista, professionalId, alProponer }: { vista: SolicitudVista; professionalId: string; alProponer?: (quote: Quote) => void }) {
  const locale = useLocale() === "en" ? "en" : "es";
  const t = COPY[locale];
  const router = useRouter();
  const { user } = useAuth();
  const [editor, setEditor] = useState<BorradorDeCotizacion | null>(null);
  const [quote, setQuote] = useState<Quote | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [enviada, setEnviada] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const envio = useRef<EnvioDeCotizacion | null>(null);
  // What is half written stays on this device, for this account and this request.
  const guardado = user?.id ? `ccr:cotizacion-solicitud:${user.id}:${vista.projectId}` : undefined;

  function abrir() {
    let previo: BorradorDeCotizacion | null = null;
    try { previo = (JSON.parse((guardado && window.localStorage.getItem(guardado)) || "null") as { datos?: BorradorDeCotizacion } | null)?.datos ?? null; } catch { /* starts from the request */ }
    setEditor(previo && Array.isArray(previo.rows) ? previo : cotizacionDesdeSolicitud(vista, locale));
  }
  async function enviar(q: Quote) {
    if (enviando) return;
    setEnviando(true); setError(null);
    envio.current ??= { llave: crypto.randomUUID() };
    try {
      const pdf = await pdfDeCotizacion(q, q.professional_name ?? "", null, locale);
      const hecho = pdf ? await enviarCotizacionPorMensajes({ quote: q, professionalId, projectId: vista.projectId, pdf, locale, envio: envio.current }) : { enviada: false, error: undefined };
      if (!hecho.enviada) { setError(hecho.error || t.error); return; }
      avisarMomentoDeNotificacion("mensaje");
      setEnviada(envio.current.conversationId ?? null);
    } catch { setError(t.error); } finally { setEnviando(false); }
  }

  const conversacion = enviada ? <Button type="button" variant="outline" size="lg" className="h-11 w-full" onClick={() => router.push(withBar(`/mensajes?conversation=${encodeURIComponent(enviada)}`))}>{t.abrir}</Button> : null;
  return (
    <div className="mt-6 border-t border-[#e5e7eb] pt-6" data-cotizar-solicitud={quote ? (enviada ? "enviada" : "lista") : ""}>
      {quote ? (
        <div role="status">
          <p className="flex items-start gap-2 break-words font-extrabold text-[#162543]"><CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[#166534]" aria-hidden />{enviada ? t.enviada : t.lista} · {totalDeQuote(quote)}</p>
          <p className="mt-1 text-sm text-[#52627a]">{enviada ? t.enviadaTexto : t.listaTexto}</p>
          {enviada && alProponer && <p className="mt-1 text-sm text-[#52627a]">{t.faltaPropuesta}</p>}
          {error && <p role="alert" className="mt-2 text-sm font-semibold text-red-600">{error}</p>}
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {enviada ? (
              <>
                {alProponer && <Button type="button" size="lg" className="h-11 w-full" onClick={() => alProponer(quote)} data-cotizar-proponer>{t.propuesta}</Button>}
                {conversacion}
              </>
            ) : (
              <>
                <Button type="button" size="lg" className="h-11 w-full" loading={enviando} disabled={enviando} onClick={() => void enviar(quote)} data-cotizar-enviar>{t.enviar}</Button>
                <BotonDescargarCotizacion quote={quote} proName={quote.professional_name ?? ""} className="h-11 w-full" />
              </>
            )}
          </div>
        </div>
      ) : (
        <>
          <Button type="button" variant="outline" size="lg" className="h-auto min-h-11 w-full whitespace-normal py-2 sm:w-auto" onClick={abrir} data-cotizar-preparar>
            <FileSignature className="h-4 w-4 shrink-0" aria-hidden /><span className="break-words">{t.preparar}</span>
          </Button>
          <p className="mt-2 text-sm text-[#52627a]">{t.ayuda}</p>
        </>
      )}
      {editor && (
        <QuoteEditorModal open inicial={editor} projectId={vista.projectId} defaultTitle={vista.title} guardarLocal={guardado} onClose={() => setEditor(null)}
          onSent={(q) => { agregarCotizacion(q); envio.current = null; setQuote(q); setEditor(null); }} />
      )}
    </div>
  );
}
