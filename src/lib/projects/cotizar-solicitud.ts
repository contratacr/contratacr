import type { BorradorDeCotizacion } from "@/components/quotes/quote-editor-modal";
import { enDolaresQuote, idiomaDeQuote, nombreArchivoCotizacion, numeroCotizacion, totalDeQuote, type Quote } from "@/lib/quotes";
import type { SolicitudVista } from "@/lib/projects/solicitud-view";

const COPY = {
  es: {
    segun: "Según su solicitud:",
    propuesta: (numero: string) => `Le envié la cotización${numero} en PDF por Mensajes, con el detalle del precio.`,
    mensaje: (numero: string, titulo: string | null, total: string) => `Le envío la cotización${numero}${titulo ? ` de "${titulo}"` : ""}. Total: ${total}.`,
  },
  en: {
    segun: "According to your request:",
    propuesta: (numero: string) => `I sent you quote${numero} as a PDF in Messages, with the details of the price.`,
    mensaje: (numero: string, titulo: string | null, total: string) => `Here is quote${numero}${titulo ? ` for "${titulo}"` : ""}. Total: ${total}.`,
  },
} as const;
const numeroDe = (quote: Quote) => (quote.quote_number ? ` ${numeroCotizacion(quote)}` : "");

/** The quote of a request with what it already says: what it is about and, in the note, what the client answered. The price is the professional's. */
export function cotizacionDesdeSolicitud(vista: Pick<SolicitudVista, "title" | "answers">, locale: "es" | "en"): BorradorDeCotizacion {
  const respuestas = vista.answers.map((r) => `${r.label.replace(/[:\s]+$/, "")}${/[?]$/.test(r.label.trim()) ? "" : ":"} ${r.value}`);
  // Whole lines only: a note cut in the middle of an answer would say something else.
  let notes = "";
  for (const linea of respuestas.length ? [COPY[locale].segun, ...respuestas] : []) if (notes.length + linea.length + 1 <= 900) notes += (notes ? "\n" : "") + linea;
  return { cedula: "", clientName: "", clientPhone: "", clientEmail: "", title: vista.title.slice(0, 120), rows: [{ description: vista.title.slice(0, 140), quantity: "1", unit_price: "" }], taxMode: "incluido", notes, validDays: 15 };
}

/** Where the proposal starts when the quote is ready: its total, only in whole colones, and a message that names it. */
export function propuestaConCotizacion(quote: Quote, locale: "es" | "en"): { precio: string; mensaje: string } {
  return {
    precio: !enDolaresQuote(quote) && quote.total > 0 ? String(Math.round(quote.total)) : "",
    mensaje: COPY[locale].propuesta(numeroDe(quote)),
  };
}

/** What is already done of a send: a retry goes on from there, and the same message never arrives twice. */
export type EnvioDeCotizacion = { llave: string; conversationId?: string; adjunto?: unknown };

/** The PDF, in the conversation of the two about this request. `enviada: false` keeps `envio` ready for another try. */
export async function enviarCotizacionPorMensajes({ quote, professionalId, projectId, pdf, locale, envio, pedir = fetch }: {
  quote: Quote; professionalId: string; projectId: string; pdf: Blob; locale: "es" | "en"; envio: EnvioDeCotizacion; pedir?: typeof fetch;
}): Promise<{ enviada: boolean; error?: string }> {
  const json = (body: unknown) => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const leer = async (res: Response) => ({ ok: res.ok, data: (await res.json().catch(() => ({}))) as { error?: string; conversationId?: string; attachment?: unknown; blocked?: boolean } });
  try {
    if (!envio.conversationId) {
      const { ok, data } = await leer(await pedir("/api/direct-chat", json({ professionalId, projectId, openConversation: true })));
      if (!ok || !data.conversationId) return { enviada: false, error: data.error };
      envio.conversationId = data.conversationId;
    }
    if (!envio.adjunto) {
      const form = new FormData();
      form.set("conversationId", envio.conversationId);
      form.set("file", new File([pdf], `${nombreArchivoCotizacion(quote, quote.professional_name ?? "", idiomaDeQuote(quote, locale) === "en")}.pdf`, { type: "application/pdf" }));
      const { ok, data } = await leer(await pedir("/api/direct-chat/attachments", { method: "POST", body: form }));
      if (!ok || !data.attachment) return { enviada: false, error: data.error };
      envio.adjunto = data.attachment;
    }
    const message = COPY[locale].mensaje(numeroDe(quote), quote.title, totalDeQuote(quote));
    const { ok, data } = await leer(await pedir("/api/direct-chat", json({ conversationId: envio.conversationId, message, attachmentUrls: [envio.adjunto], sendKey: envio.llave })));
    return ok ? { enviada: true } : { enviada: false, error: data.error };
  } catch { return { enviada: false }; }
}
