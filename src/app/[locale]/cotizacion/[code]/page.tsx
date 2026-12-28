import { cache } from "react";
import type { Metadata } from "next";
import { headers } from "next/headers";
import { getTranslations } from "next-intl/server";
import { AppIntlProvider } from "@/components/app-intl-provider";
import { createAdminClient } from "@/lib/supabase/admin";
import { areaWasFirst } from "@/lib/data-d1";
import { enforceRateLimitKey } from "@/lib/rate-limit";
import { answersOf, CODIGO_DE_VERSION, CODIGO_QUE_SE_CONTESTA } from "@/lib/quote-answers";
import { quoteValidUntil } from "@/lib/quote-validity";
import { PRO_ENABLED } from "@/lib/pro/enabled";
import { PublicQuote, type EstadoDelEnlace, type PublicQuoteData } from "@/components/quotes/public-quote";
import { proDisplayName } from "@/lib/utils";
import { formatColones } from "@/lib/pricing";
import { openQuoteLink } from "@/lib/pro/core/quote-link-today";
import { enlacePerfil } from "@/lib/profile-url";
import { codigoDeEnlace, idiomaDeQuote, whatsappDigits, type Quote } from "@/lib/quotes";
import { getCategoryGroupId, getCategoryGroupLabel, getCategoryLabel } from "@/lib/data/categories";
import { autorNoDisponible } from "@/lib/jobs/empleador";

/**
 * La cotización que recibe el cliente por WhatsApp: contratacr.com/cotizacion/<código>, y la responde ahí mismo (SQL 950).
 * Se lee con la llave de servicio (el código es la llave) y no se indexa. Lo que va a la pantalla llega entero al teléfono de quien
 * abre el enlace: ni el teléfono del cliente, ni su correo, ni los identificadores salen de aquí.
 */
type Props = { params: Promise<{ locale: string; code: string }> };

export const dynamic = "force-dynamic";

// Bajo el nombre va lo que ES (misma regla que la cabecera del perfil): con un
// solo oficio, el oficio; con varios del mismo rubro, el rubro; si no, nada.
function oficioDe(professions: string[] | null | undefined, categoryId: string | null | undefined, locale: string) {
  const oficios = professions?.length ? professions : (categoryId ? [categoryId] : []);
  if (oficios.length === 1) return getCategoryLabel(oficios[0], locale);
  const grupos = new Set(oficios.map((id) => getCategoryGroupId(id)).filter(Boolean) as string[]);
  return grupos.size === 1 ? getCategoryGroupLabel([...grupos][0], locale) : "";
}

const PRO = "slug, business_name, whatsapp, is_banned, verification_status, category_id, professions, profiles(full_name, avatar_url, is_disabled)";
type Admin = ReturnType<typeof createAdminClient>;
type FilaPro = { slug: string | null; business_name: string | null; whatsapp: string | null; is_banned: boolean | null; verification_status: string | null; category_id: string | null; professions: string[] | null; profiles: unknown };

function proDelEnlace(pro: FilaPro | null, idioma: string, otroNombre = ""): PublicQuoteData["pro"] {
  const perfil = (pro?.profiles ?? null) as { full_name?: string | null; avatar_url?: string | null } | null;
  return {
    name: otroNombre || pro?.business_name?.trim() || proDisplayName(perfil?.full_name ?? ""),
    avatarUrl: perfil?.avatar_url ?? null,
    verified: pro?.verification_status === "verified",
    whatsapp: whatsappDigits(pro && !autorNoDisponible({ professionals: pro }) ? pro.whatsapp : null),
    profileUrl: pro?.slug ? enlacePerfil(pro.slug) : null,
    oficio: oficioDe(pro?.professions, pro?.category_id, idioma),
  };
}

/** Una vez por visita, aunque la pidan el título de la pestaña y la página. "limite": demasiadas seguidas desde el mismo lugar, o no se pudo saber ahora. */
const cargar = cache(async (tramo: string, locale: string): Promise<PublicQuoteData | "limite" | null> => {
  // El enlace es "sg-solutions-0003-k7m2xq9a"; la llave es lo último. Los
  // enlaces viejos, que eran solo el código, siguen funcionando.
  const code = codigoDeEnlace(tramo);
  if (!/^(?:[a-z0-9]{8,20}|[a-z0-9]{45})$/.test(code)) return null;
  const admin = createAdminClient(), h = await headers(), ip = h.get("cf-connecting-ip") || h.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";
  // Si el contador no responde, se lee igual: la llave no se adivina.
  const [limite, datos] = await Promise.all([enforceRateLimitKey(`quote-link-view:${ip}`, 60, 60_000), leer(admin, code, locale)]);
  return limite?.status === 429 ? "limite" : datos;
});

async function leer(admin: Admin, code: string, locale: string): Promise<PublicQuoteData | "limite" | null> {
  const { data: guardada } = await admin.from("quotes")
    .select("id, professional_id, client_id, client_name, quote_number, project_id, title, items, tax_mode, subtotal, tax_amount, total, notes, valid_until, status, accepted_at, declined_at, created_at, updated_at")
    .eq("public_code", code).is("deleted_at", null).maybeSingle();
  if (!guardada) return PRO_ENABLED && CODIGO_DE_VERSION.test(code) ? leerVersion(admin, code, locale) : null;
  // Retirada, respondida o borrada hace un momento: puede estar solo en D1 (docs/infra/estados-primero-d1.md).
  const q = areaWasFirst("estados") ? (await (await import("@/lib/account/estados-primero")).quotesNow([guardada], null))[0] : guardada;
  if (!q) return null;
  const suelta = q.status === "sent" && !q.client_id && !q.project_id && CODIGO_QUE_SE_CONTESTA.test(code);
  const [{ data: pro }, respuestas, opciones] = await Promise.all([
    admin.from("professionals").select(PRO).eq("id", q.professional_id).maybeSingle(),
    // Sin la 950 en esta base, la página solo se lee, como antes.
    suelta ? answersOf(admin, [q.id]) : null,
    // Con complementos por elegir se responde desde la cuenta.
    suelta && PRO_ENABLED ? admin.from("pro_quote_choices").select("quote_id").eq("quote_id", q.id).maybeSingle() : null,
  ]);
  const cerrada = !pro || autorNoDisponible({ professionals: pro });
  const estado: EstadoDelEnlace = q.status === "withdrawn" ? "withdrawn" : q.status !== "sent" ? q.status as "accepted" | "declined" : cerrada ? "unavailable"
    : q.valid_until && q.valid_until < quoteValidUntil(0) ? "expired" : respuestas && !opciones?.data ? "open" : "readonly";
  const datosPro = proDelEnlace(pro as FilaPro | null, idiomaDeQuote(q as unknown as Quote, locale));
  return {
    estado, code, seen: estado === "open" ? String(q.updated_at) : "", respondida: q.accepted_at ?? q.declined_at ?? null, pro: datosPro,
    quote: { title: q.title, client_name: q.client_name, quote_number: q.quote_number, items: q.items, tax_mode: q.tax_mode, subtotal: q.subtotal, tax_amount: q.tax_amount, total: q.total, notes: q.notes, valid_until: q.valid_until },
  };
}

type Version = { owner: string; status: string; seen: string; answeredAt: string | null; open: boolean; content: { title: string; currency: "CRC" | "USD"; validUntil: string | null; notes: string; issuerName: string; customerName: string; lines: { description: string; unit: string; qtyMilli: number; unitPriceCents: number; group?: string }[]; subtotalCents: number; discountCents: number; taxCents: number; totalCents: number } };
/** Una versión de una cotización de Mi negocio, compartida por enlace (SQL 950). */
async function leerVersion(admin: Admin, code: string, locale: string): Promise<PublicQuoteData | "limite" | null> {
  const v = await openQuoteLink<Version>(admin, code);
  if (v === "busy") return "limite";
  if (!v) return null;
  const { data: pro } = await admin.from("professionals").select(PRO).eq("profile_id", v.owner).maybeSingle();
  const c = v.content, en = locale === "en", vencida = !!c.validUntil && c.validUntil < quoteValidUntil(0);
  const dinero = (cents: number) => c.currency === "CRC" ? formatColones(Math.round(cents / 100), locale) : new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
  const numero = new Intl.NumberFormat(en ? "en-US" : "es-CR", { maximumFractionDigits: 3 });
  return {
    estado: v.status === "withdrawn" || v.status === "superseded" ? v.status : v.status === "accepted" || v.status === "declined" ? v.status : !v.open ? "unavailable" : vencida ? "expired" : v.status === "awaiting_claim" ? "open" : "readonly",
    code, seen: v.seen, respondida: v.answeredAt, pro: proDelEnlace(pro as FilaPro | null, locale, c.issuerName?.trim()),
    quote: { title: c.title, client_name: c.customerName, quote_number: null, items: [], tax_mode: "exento", subtotal: 0, tax_amount: 0, total: 0, notes: c.notes || null, valid_until: c.validUntil },
    version: {
      lineas: c.lines.map((l) => {
        // Cantidad por precio, redondeado como en el documento (calculatePrivateEstimate): las líneas suman el subtotal.
        const monto = Number((BigInt(l.qtyMilli) * BigInt(l.unitPriceCents) + BigInt(500)) / BigInt(1000));
        return { grupo: l.group ?? null, descripcion: l.description, cantidad: `${numero.format(l.qtyMilli / 1000)} ${l.unit} × ${dinero(l.unitPriceCents)}`, monto: l.unitPriceCents ? dinero(monto) : null };
      }),
      subtotal: c.discountCents || c.taxCents ? dinero(c.subtotalCents) : null, descuento: c.discountCents ? dinero(c.discountCents) : null, impuesto: c.taxCents ? dinero(c.taxCents) : null, total: dinero(c.totalCents),
    },
  };
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, code } = await params;
  const leidos = await cargar(code, locale), datos = leidos === "limite" ? null : leidos;
  const t = await getTranslations({ locale: datos ? idiomaDeQuote(datos.quote, locale) : locale, namespace: "quotes" });
  return {
    title: datos ? t("publicMetaTitle", { name: datos.pro.name }) : t("publicNotFound"),
    robots: { index: false, follow: false },
    // El enlace es la llave: no se le dice a ningún otro sitio.
    referrer: "same-origin",
  };
}

export default async function PublicQuotePage({ params }: Props) {
  const { locale, code } = await params;
  const leidos = await cargar(code, locale), datos = leidos === "limite" ? null : leidos;
  if (leidos === "limite") return <PublicQuote locale={locale} data={null} limite />;
  const idioma = datos ? idiomaDeQuote(datos.quote, locale) : locale;
  if (idioma === locale) return <PublicQuote locale={locale} data={datos} />;
  // The document keeps its own language: also the texts around it, whatever the address says.
  const { quotes, verificationBadge } = (idioma === "en" ? await import("../../../../../messages/en.json") : await import("../../../../../messages/es.json")).default;
  return <div lang={idioma}><AppIntlProvider locale={idioma} messages={{ quotes, verificationBadge }}><PublicQuote locale={idioma} data={datos} /></AppIntlProvider></div>;
}
