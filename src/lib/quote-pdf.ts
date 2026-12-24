import { createTranslator, type AbstractIntlMessages } from "next-intl";
import { idiomaDeQuote, ivaSinEspecificar, numeroCotizacion, type Quote, type QuoteLang } from "@/lib/quotes";
import { enlacePerfil } from "@/lib/profile-url";
import { renderQuotePdf } from "@/lib/quote-image";

const FECHA: Record<string, string> = { es: "es-CR", en: "en-US" };
/** Los textos del namespace "quotes". */
type Textos = (clave: string, valores?: Record<string, string>) => string;

async function textosEn(lang: QuoteLang): Promise<Textos> {
  const messages = lang === "en" ? await import("../../messages/en.json") : await import("../../messages/es.json");
  return createTranslator({ locale: lang, namespace: "quotes", messages: messages.default as unknown as AbstractIntlMessages }) as unknown as Textos;
}
/** El PDF de una cotización, el mismo desde Cotizaciones y desde la conversación. Sale en su idioma; si no lo dice, en el de quien lo pide (`deQuienMira`). */
export async function pdfDeCotizacion(quote: Quote, proName: string, proSlug: string | null | undefined, deQuienMira: string, suyos?: Textos): Promise<Blob | null> {
  const locale = idiomaDeQuote(quote, deQuienMira), t = suyos && locale === (deQuienMira === "en" ? "en" : "es") ? suyos : await textosEn(locale);
  const fecha = quote.valid_until ? new Date(`${quote.valid_until}T12:00:00`).toLocaleDateString(FECHA[locale] ?? "es-CR", { day: "numeric", month: "long" }) : null;
  return renderQuotePdf(quote, proName, {
    titulo: quote.quote_number ? t("imageTitleNumbered", { number: numeroCotizacion(quote) }) : t("imageTitle"),
    cliente: t("clientLabel"), vigente: fecha ? t("imageValidUntil", { date: fecha }) : "",
    subtotal: t("subtotal"), iva: t("tax"), total: t("total"),
    totalNota: ivaSinEspecificar(quote) ? t("totalTaxUnspecified") : quote.tax_mode === "exento" ? t("totalNoTax") : "",
    pie: t("imageFooter"), deQuien: t("publicFrom"), nota: t("noteLabel"), cedula: t("clientCedulaLabel"),
  }, fecha, proSlug ? enlacePerfil(proSlug) : "");
}
