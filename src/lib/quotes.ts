import {quoteValidUntil} from './quote-validity';
import { formatColones } from './pricing';
/** Cotizaciones: tipos y cálculo compartidos entre la API y la interfaz. */
/**
 * `currency` y `tax_unspecified` van en cada renglón, y solo cuando hacen falta: sin ellos la cotización es en colones y con el IVA
 * de `tax_mode`, como siempre. Una cotización va en una sola moneda. `lang` es el idioma del documento: sin él, el de quien lo mira.
 */
export type QuoteItem = { description: string; quantity: number; unit_price: number; currency?: "USD"; tax_unspecified?: true; lang?: QuoteLang };
export type QuoteLang = "es" | "en";
type ConItems = { items?: QuoteItem[] | null };
export const enDolaresQuote = (q: ConItems): boolean => !!q.items?.some((i) => i.currency === "USD");
/** El idioma en que se hizo el documento, o el que se le pasa si no lo dice. */
export const idiomaDeQuote = (q: ConItems, siNo: string): QuoteLang => q.items?.find((i) => i.lang)?.lang ?? (siNo === "en" ? "en" : "es");
/** La cotización con su idioma escrito: la que no lo dice toma el de quien la mira, y los montos salen con sus separadores. */
export const conIdioma = <T extends ConItems>(q: T, siNo: string): T => (q.items?.some((i) => i.lang) ? q : { ...q, items: q.items?.map((i) => ({ ...i, lang: idiomaDeQuote(q, siNo) })) });
/** Lo que va junto a la descripción. Con varias unidades dice el precio de cada una: "× 3" junto a ₡46.500 no dejaba claro si era por una o por todas. */
export const cantidadDeRenglon = (q: ConItems, it: Pick<QuoteItem, "quantity" | "unit_price">): string => {
  const n = idiomaDeQuote(q, "es") === "en" ? String(it.quantity) : String(it.quantity).replace(".", ",");
  return it.quantity === 1 || it.unit_price === 0 ? `× ${n}` : `${n} × ${dineroDeQuote(q, it.unit_price)}`;
};
/** Quien cotiza no dijo nada del IVA: el documento lo dice así, en vez de «sin IVA». */
export const ivaSinEspecificar = (q: ConItems & { tax_mode: string }): boolean => q.tax_mode === "exento" && !!q.items?.some((i) => i.tax_unspecified);
/** Un monto en la moneda de la cotización. Los dólares llevan centavos solo si los hay. */
export const totalDeQuote = (q: Quote): string => dineroDeQuote(q, desgloseQuote(q).total);
export function dineroDeQuote(q: ConItems, monto: number): string {
  return enDolaresQuote(q) ? `$${monto.toLocaleString("en-US", { minimumFractionDigits: Number.isInteger(monto) ? 0 : 2, maximumFractionDigits: 2 })}` : formatColones(Math.round(monto), idiomaDeQuote(q, "es"));
}
/** Lo que se lee a la derecha de un renglón. null = va sin costo (precio 0), y se dice así en vez de mostrar un cero. */
export function montoDeRenglon(q: ConItems, it: Pick<QuoteItem, "quantity" | "unit_price">): string | null {
  return it.unit_price === 0 ? null : dineroDeQuote(q, Math.round(it.quantity * it.unit_price * 100) / 100);
}
/** Lo que se dice debajo del total. Con el IVA dentro del precio no hay Subtotal: los renglones ya suman el total, y una base menor los contradecía. */
export function notaDelTotal(q: ConItems & Pick<Quote, "subtotal" | "tax_amount" | "total" | "tax_mode">, t: (clave: "totalTaxUnspecified" | "totalNoTax" | "totalTaxIncluded", valores?: Record<string, string>) => string): string {
  if (q.tax_mode === "incluido") return t("totalTaxIncluded", { amount: dineroDeQuote(q, desgloseQuote(q).iva) });
  return ivaSinEspecificar(q) ? t("totalTaxUnspecified") : q.tax_mode === "exento" ? t("totalNoTax") : "";
}
export type QuoteTaxMode = "incluido" | "mas_iva" | "exento";
type QuoteStatus = "sent" | "accepted" | "declined" | "withdrawn";

export type Quote = {
  id: string;
  professional_id: string;
  /** Null cuando la cotización va a alguien sin cuenta (nombre y WhatsApp). */
  client_id: string | null;
  client_name: string | null;
  client_phone: string | null;
  client_cedula: string | null;
  client_email: string | null;
  /** Código del enlace público: contratacr.com/cotizacion/<código>. */
  public_code: string;
  /** Consecutivo del profesional (1, 2, 3…): sale en el documento y en el nombre del archivo. */
  quote_number: number | null;
  project_id: string | null;
  proposal_id: string | null;
  /** Local Pro request context, returned only after recipient/owner authorization. */
  source_request_id?: string;
  updated_at?: string;
  title: string | null;
  items: QuoteItem[];
  tax_mode: QuoteTaxMode;
  subtotal: number;
  tax_amount: number;
  total: number;
  notes: string | null;
  valid_until: string | null;
  status: QuoteStatus;
  accepted_at: string | null;
  declined_at: string | null;
  deleted_at?: string | null;
  created_at: string;
  professional_name?: string | null;
  professional_full_name?: string | null;
  /** Foto o logo de quien cotiza: va en el PDF junto a su nombre. */
  professional_photo?: string | null;
  /** Without an account (migration 950): what was answered by its link or written down by the business. Undefined: it is not known, or this database does not keep it. */
  answer?: QuoteAnswer | null;
};

export type QuoteAnswer = { answer: "accepted" | "declined"; source: "link" | "business"; method: "whatsapp" | "phone" | "in_person" | "other" | null; name: string | null; at: string };

/** Alphabet of the code of the link, without letters that look alike. 20 of them: nobody guesses one. */
const ALFABETO_DEL_ENLACE = "abcdefghjkmnpqrstuvwxyz23456789";
export function codigoDeCotizacion(bytes: Uint8Array = crypto.getRandomValues(new Uint8Array(20))): string {
  if (bytes.length !== 20) throw new Error("20 random bytes");
  return Array.from(bytes, (b) => ALFABETO_DEL_ENLACE[b % ALFABETO_DEL_ENLACE.length]).join("");
}

/** De "sg-solutions-0003-k7m2xq9a" saca "k7m2xq9a": el código es lo último. */
export function codigoDeEnlace(tramo: string): string {
  const partes = String(tramo || "").toLowerCase().split("-").filter(Boolean);
  return partes[partes.length - 1] ?? "";
}

/** "0007" — el consecutivo como se lee en el documento. */
export function numeroCotizacion(quote: Pick<Quote, "quote_number">): string {
  return String(quote.quote_number ?? 0).padStart(4, "0");
}

/**
 * El nombre del archivo que le llega al cliente: "Cotizacion-SG-Solutions-0007.pdf".
 * En inglés, "Quote-SG-Solutions-0007.pdf". Se reconoce en la lista de descargas sin abrirlo, que es de lo que se trata.
 */
export function nombreArchivoCotizacion(quote: Pick<Quote, "quote_number" | "public_code">, proName: string, en = false): string {
  const marca = (proName || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
  const numero = quote.quote_number ? numeroCotizacion(quote) : quote.public_code.slice(0, 6);
  return [en ? "Quote" : "Cotizacion", marca, numero].filter(Boolean).join("-");
}

/**
 * Los tres montos como se leen: con el IVA ya dentro del precio, el subtotal es
 * la base (total menos IVA) para que las tres líneas SUMEN. Antes se mostraba
 * subtotal = total y parecía un error.
 */
export function desgloseQuote(quote: Pick<Quote, "subtotal" | "tax_amount" | "total" | "tax_mode"> & ConItems) {
  // Las columnas guardan enteros: en dólares los centavos salen de los renglones.
  if (enDolaresQuote(quote)) quote = { ...quote, ...quoteTotals(quote.items!, quote.tax_mode) };
  if (quote.tax_mode === "incluido") return { base: Math.round((quote.total - quote.tax_amount) * 100) / 100, iva: quote.tax_amount, total: quote.total };
  if (quote.tax_mode === "mas_iva") return { base: quote.subtotal, iva: quote.tax_amount, total: quote.total };
  return { base: quote.subtotal, iva: 0, total: quote.total };
}

/** Solo dígitos, con el 506 de Costa Rica si viene sin código de país. */
export function whatsappDigits(phone: string | null | undefined): string {
  const d = String(phone ?? "").replace(/\D/g, "");
  if (!d) return "";
  return d.length === 8 ? `506${d}` : d;
}

const IVA_RATE = 0.13;
export const QUOTE_MAX_ITEMS = 20;
/** Lo que cabe en la descripción de un renglón y en el nombre del cliente. */
export const QUOTE_MAX_DESCRIPTION = 300;
export const QUOTE_MAX_CLIENT = 120;
/** Lo que pasa del tope se corta entre palabras: "dos manos de pintura blanca en ba" llegaba así al cliente. */
export function hastaPalabra(texto: string, max: number): string {
  const t = texto.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const entero = t.slice(0, max + 1).lastIndexOf(" ");
  return t.slice(0, entero > max / 2 ? entero : max).replace(/[\s,;:.–-]+$/, "").replace(/\s+(?:de|del|en|con|y|e|o|a|la|el|los|las|para|por|and|of|in|with|the|for|to)$/i, "");
}
const QUOTE_MAX_AMOUNT = 222_222_222;

export function quoteTotals(items: QuoteItem[], taxMode: QuoteTaxMode) {
  const redondo = (n: number) => (enDolaresQuote({ items }) ? Math.round((n + Number.EPSILON) * 100) / 100 : Math.round(n));
  const subtotal = redondo(items.reduce((acc, it) => acc + Math.max(0, it.quantity) * Math.max(0, it.unit_price), 0));
  if (taxMode === "mas_iva") {
    const tax = redondo(subtotal * IVA_RATE);
    return { subtotal, tax_amount: tax, total: redondo(subtotal + tax) };
  }
  if (taxMode === "incluido") {
    const tax = redondo(subtotal - subtotal / (1 + IVA_RATE));
    return { subtotal, tax_amount: tax, total: subtotal };
  }
  return { subtotal, tax_amount: 0, total: subtotal };
}

/** Deja solo renglones válidos: texto, cantidad > 0 y precio entero >= 0. */
export function sanitizeQuoteItems(raw: unknown): QuoteItem[] {
  if (!Array.isArray(raw)) return [];
  const out: QuoteItem[] = [], usd = raw.some((i) => (i as QuoteItem | null)?.currency === "USD"), sinIva = raw.some((i) => (i as QuoteItem | null)?.tax_unspecified === true), lang = raw.map((i) => (i as QuoteItem | null)?.lang).find((l) => l === "es" || l === "en");
  for (const it of raw.slice(0, QUOTE_MAX_ITEMS)) {
    if (!it || typeof it !== "object") continue;
    const r = it as Record<string, unknown>;
    const description = hastaPalabra(String(r.description ?? ""), QUOTE_MAX_DESCRIPTION);
    const quantity = Math.min(9999, Math.max(0, Number(r.quantity)));
    const unit_price = Math.min(QUOTE_MAX_AMOUNT, Math.max(0, usd ? Math.round(Number(r.unit_price) * 100) / 100 : Math.round(Number(r.unit_price))));
    if (!description || !Number.isFinite(quantity) || quantity <= 0 || !Number.isFinite(unit_price)) continue;
    out.push({ description, quantity: Math.round(quantity * 100) / 100, unit_price, ...(usd ? { currency: "USD" as const } : {}), ...(sinIva ? { tax_unspecified: true as const } : {}), ...(lang ? { lang } : {}) });
  }
  return out;
}

export function isQuoteExpired(q: Pick<Quote, "valid_until" | "status">, now = Date.now()) {
  if (q.status !== "sent" || !q.valid_until) return false;
  return q.valid_until < quoteValidUntil(0, now);
}
