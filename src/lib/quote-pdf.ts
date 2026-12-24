import { ivaSinEspecificar, numeroCotizacion, type Quote } from "@/lib/quotes";
import { enlacePerfil } from "@/lib/profile-url";
import { renderQuotePdf } from "@/lib/quote-image";

const FECHA: Record<string, string> = { es: "es-CR", en: "en-US" };
/** Los textos del namespace "quotes". */
type Textos = (clave: string, valores?: Record<string, string>) => string;

/** El PDF de una cotización, el mismo desde Cotizaciones y desde la conversación con el asistente. */
export function pdfDeCotizacion(quote: Quote, proName: string, proSlug: string | null | undefined, locale: string, t: Textos): Promise<Blob | null> {
  const fecha = quote.valid_until ? new Date(`${quote.valid_until}T12:00:00`).toLocaleDateString(FECHA[locale] ?? "es-CR", { day: "numeric", month: "long" }) : null;
  return renderQuotePdf(quote, proName, {
    titulo: quote.quote_number ? t("imageTitleNumbered", { number: numeroCotizacion(quote) }) : t("imageTitle"),
    cliente: t("clientLabel"), vigente: fecha ? t("imageValidUntil", { date: fecha }) : "",
    subtotal: t("subtotal"), iva: t("tax"), total: t("total"),
    totalNota: ivaSinEspecificar(quote) ? t("totalTaxUnspecified") : quote.tax_mode === "exento" ? t("totalNoTax") : "",
    pie: t("imageFooter"), deQuien: t("publicFrom"), nota: t("noteLabel"), cedula: t("clientCedulaLabel"),
  }, fecha, proSlug ? enlacePerfil(proSlug) : "");
}
