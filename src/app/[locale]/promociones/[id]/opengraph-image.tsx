import { dibujarTarjeta } from "@/lib/seo/tarjeta";
import { OG_TAMANO, OG_TIPO, fotoEntera } from "@/lib/seo/tarjeta-de-ficha";
import { claveDeTramo, rangoDePrefijo } from "@/lib/marketplace-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { publicationFromCopy } from "@/lib/marketplace/d1/boards";
import { getTranslations } from "next-intl/server";
import { idiomaDe } from "@/lib/prefijo-de-idioma";
import { formatOfferBeforePrice, formatOfferPrice, offerDiscountPercent, type ProfessionalOffer } from "@/lib/offers";
import { fotoDeServicio } from "@/lib/seo/foto-de-servicio";
import { quienPublica } from "@/lib/seo/quien-publica";
import { autorNoDisponible } from "@/lib/jobs/empleador";

export const size = OG_TAMANO;
export const contentType = OG_TIPO;
export const alt = "ContrataCR";
export const revalidate = 3600;

type Fila = ProfessionalOffer & Record<string, unknown>;
const COLUMNAS = "id, title, service_category_id, service_label, location_label, image_urls, price_now, price_before, price_unit, currency, valid_until, professionals!professional_offers_professional_id_fkey(business_name,is_banned,profiles(full_name,is_disabled))";

async function cargar(tramo: string): Promise<Fila | null> {
  const clave = claveDeTramo(tramo);
  if (!clave.id && !clave.prefijo) return null;
  const copia = await publicationFromCopy("promociones", tramo, { shared: true });
  if (copia) return copia.row as unknown as Fila;
  let consulta = createAdminClient().from("professional_offers").select(COLUMNAS).eq("status", "published");
  if (clave.id) consulta = consulta.eq("id", clave.id);
  else { const { desde, hasta } = rangoDePrefijo(clave.prefijo!); consulta = consulta.gte("id", desde).lte("id", hasta); }
  const { data } = await consulta.limit(1).maybeSingle();
  return autorNoDisponible(data as Fila | null) ? null : (data as unknown as Fila | null) ?? null;
}

export default async function Image({ params }: { params: Promise<{ locale: string; id: string }> }) {
  const { locale, id } = await params;
  const t = await getTranslations({ locale, namespace: "tarjetaSocial" });
  const fila = await cargar(id);
  // "A convenir" no va como precio; el descuento y la fecha, solo si de verdad los hay.
  const antes = fila ? formatOfferBeforePrice(fila, locale) : null, descuento = fila ? offerDiscountPercent(fila) : null;
  const vence = fila?.valid_until ? new Intl.DateTimeFormat(`${idiomaDe(locale)}-${idiomaDe(locale) === "en" ? "US" : "CR"}`, { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${fila.valid_until.slice(0, 10)}T12:00:00Z`)) : null;
  // La foto de una promoción casi siempre es un afiche con texto: va entera. Sin foto propia, la de su servicio.
  const afiche = await fotoEntera(fila?.image_urls?.[0]);
  return dibujarTarjeta({
    etiqueta: t("promocion"),
    titulo: fila?.title ?? t("promocionNoDisponible"),
    detalle: fila ? [quienPublica(fila) ?? fila.service_label, fila.location_label].filter(Boolean).join(" · ") : null,
    foto: afiche?.foto ?? await fotoDeServicio(fila?.service_category_id),
    ...(afiche ? { tipoDeFoto: "retrato" as const, proporcion: afiche.proporcion } : {}),
    precio: fila?.price_now && !/^(A convenir|Price negotiable)$/.test(formatOfferPrice(fila, locale)) ? formatOfferPrice(fila, locale) : null,
    precioAntes: descuento ? antes : null,
    datos: [descuento ? t("descuento", { n: descuento }) : null, vence ? t("vence", { fecha: vence }) : null],
  });
}
