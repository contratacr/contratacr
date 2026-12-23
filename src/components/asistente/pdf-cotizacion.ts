import { createTranslator, type AbstractIntlMessages } from "next-intl";
import { pdfDeCotizacion } from "@/lib/quote-pdf";
import type { Quote } from "@/lib/quotes";

/** El PDF de una cotización ya guardada, con el dibujo de Cotizaciones. El servidor solo la entrega a su cuenta. */
export async function pdfDeCotizacionGuardada(datos: unknown, lang: "es" | "en"): Promise<Blob> {
  const id = String((datos as { id?: unknown } | null)?.id ?? "");
  const [res, messages] = await Promise.all([
    fetch(`/api/quotes?id=${encodeURIComponent(id)}`, { credentials: "same-origin", cache: "no-store" }),
    lang === "en" ? import("../../../messages/en.json") : import("../../../messages/es.json"),
  ]);
  const quote = res.ok ? ((await res.json()) as { quotes?: (Quote & { professional_slug?: string | null })[] }).quotes?.[0] : undefined;
  if (!quote || quote.id !== id) throw new Error("cotizacion");
  const t = createTranslator({ locale: lang, namespace: "quotes", messages: messages.default as unknown as AbstractIntlMessages }) as unknown as Parameters<typeof pdfDeCotizacion>[4];
  const blob = await pdfDeCotizacion(quote, quote.professional_name ?? "", quote.professional_slug, lang, t);
  if (!blob) throw new Error("pdf");
  return blob;
}
