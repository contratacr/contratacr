import { createTranslator, type AbstractIntlMessages } from "next-intl";
import { conIdioma, idiomaDeQuote, notaDelTotal, numeroCotizacion, type Quote, type QuoteLang } from "@/lib/quotes";
import { enlacePerfil } from "@/lib/profile-url";
import { renderQuotePdf } from "@/lib/quote-image";

const FECHA: Record<string, string> = { es: "es-CR", en: "en-US" };
/** Los textos del namespace "quotes". */
type Textos = (clave: string, valores?: Record<string, string>) => string;

async function textosEn(lang: QuoteLang): Promise<Textos> {
  // Only the browser makes this PDF. Said in the condition, the bundler leaves these texts out of the server pages, which already carry them once.
  const messages = typeof window === "undefined" ? null : lang === "en" ? await import("../../messages/en.json") : await import("../../messages/es.json");
  if (!messages) throw new Error("The quote PDF is made in the browser.");
  return createTranslator({ locale: lang, namespace: "quotes", messages: messages.default as unknown as AbstractIntlMessages }) as unknown as Textos;
}
/** El PDF de una cotización, el mismo desde Cotizaciones y desde la conversación. Sale en su idioma; si no lo dice, en el de quien lo pide (`deQuienMira`). */
export async function pdfDeCotizacion(quote: Quote, proName: string, proSlug: string | null | undefined, deQuienMira: string, suyos?: Textos): Promise<Blob | null> {
  const locale = idiomaDeQuote(quote, deQuienMira), t = suyos && locale === (deQuienMira === "en" ? "en" : "es") ? suyos : await textosEn(locale);
  quote = conIdioma(quote, locale);
  const fecha = quote.valid_until ? new Date(`${quote.valid_until}T12:00:00`).toLocaleDateString(FECHA[locale] ?? "es-CR", { day: "numeric", month: "long", year: "numeric" }) : null;
  // A paper that gets forwarded has to say when it was made.
  const emitida = quote.created_at ? new Date(quote.created_at).toLocaleDateString(FECHA[locale] ?? "es-CR", { day: "numeric", month: "long", year: "numeric", timeZone: "America/Costa_Rica" }) : "";
  return renderQuotePdf(quote, proName, {
    titulo: quote.quote_number ? t("imageTitleNumbered", { number: numeroCotizacion(quote) }) : t("imageTitle"), emitida,
    cliente: t("clientLabel"), vigente: fecha ? t("imageValidUntil", { date: fecha }) : "",
    subtotal: t("subtotal"), iva: t("tax"), total: t("total"),
    totalNota: notaDelTotal(quote, t), sinCosto: t("itemFree"),
    pie: t("imageFooter"), deQuien: t("publicFrom"), nota: t("noteLabel"), cedula: t("clientCedulaLabel"),
  }, fecha, proSlug ? enlacePerfil(proSlug) : "");
}
