import { writeArea } from "@/lib/data-d1";
import { recordGrowthConversion } from "@/lib/analytics/growth-server";
import { after, NextRequest, NextResponse } from "next/server";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";
import { mensajeDeError } from "@/lib/api-errors";
import { respuestaDeFallo } from "@/lib/api-failure";
import { ownOffers } from "@/lib/marketplace/own-publications-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditUserAction } from "@/lib/audit/user-action";
import { MAX_MONEY_AMOUNT, MAX_OFFER_QUANTITY } from "@/lib/forms/numeric-validation";
import { OFFER_PRICE_UNITS, OFFER_TYPES, precioMinimoDePromocion, sanitizeOfferImages } from "@/lib/offers";
import { crTodayISO } from "@/lib/time-cr";
import { revalidatePath } from "next/cache";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { avisarPromocionNueva } from "@/lib/notifications/aviso-de-promocion";
import { refuseClosed } from "@/lib/session/closed";
import { contactEnv, correctPublication, forgetPublication } from "@/lib/contact/door";

const STATUSES = new Set(["draft", "published", "paused", "expired", "sold_out"]);
const CURRENCIES = new Set(["CRC", "USD"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

function revalidateOfferViews(id?: string | null) {
  for (const locale of ["es", "en"]) {
    for (const r of rutasDeCache(locale, `/promociones`)) revalidatePath(r);
    for (const r of rutasDeCache(locale, `/dashboard/profesional`)) revalidatePath(r);
    for (const r of rutasDeCache(locale, `/profesionales/[slug]`)) revalidatePath(r, "page");
    if (id) for (const r of rutasDeCache(locale, `/promociones/${id}`)) revalidatePath(r);
  }
}

function integer(value: unknown, minimum: number, maximum: number, nullable = false) {
  if (nullable && (value === null || value === "" || value === undefined)) return null;
  return typeof value === "number" && Number.isInteger(value) && value >= minimum && value <= maximum ? value : undefined;
}

/**
 * The promotions of the professional in session, for "Mis publicaciones" of the panel. The browser used to ask the
 * database itself; the number of each promotion is only readable by the server.
 */
export async function GET(req: NextRequest) {
  if (new URL(req.url).searchParams.get("mine") !== "1") return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no válida.", en: "Invalid request." }) }, { status: 400 });
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Su sesión expiró. Inicie sesión nuevamente.", en: "Your session expired. Sign in again." }) }, { status: 401 });
  const { data: professional, error } = await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (error) return respuestaDeFallo(req, "offers", error, { status: 503 });
  if (!professional) return NextResponse.json({ offers: [] }, { headers: { "Cache-Control": "no-store, private" } });
  try {
    return NextResponse.json({ offers: await ownOffers(supabase, professional.id, user.id) }, { headers: { "Cache-Control": "no-store, private" } });
  } catch (causa) {
    return respuestaDeFallo(req, "offers", causa, { status: 503 });
  }
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = await createClient();
    const user = await knownPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Su sesión expiró. Inicie sesión nuevamente.", en: "Your session expired. Sign in again." }) }, { status: 401 });
    const closed = await refuseClosed(user, req);
    if (closed) return closed;
    const limited = await enforceRateLimit(req, `offers-${user.id}`, 40, 3_600_000);
    if (limited) return limited;

    const professionalId = typeof body.professional_id === "string" ? body.professional_id : "";
    const { data: professional } = await supabase.from("professionals").select("id, is_banned").eq("id", professionalId).eq("profile_id", user.id).maybeSingle();
    if (!professional || professional.is_banned) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para publicar esta oferta.", en: "You do not have permission to publish this promotion." }) }, { status: 403 });

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const images = sanitizeOfferImages(Array.isArray(body.image_urls) ? body.image_urls.filter((value: unknown): value is string => typeof value === "string") : []);
    // 2026-12-21 (Isaac): price required again: «a convenir» doesn't say what the promotion is.
    const priceNow = integer(body.price_now, 1, MAX_MONEY_AMOUNT, true);
    const priceBefore = integer(body.price_before, 1, MAX_MONEY_AMOUNT, true);
    if (priceNow == null) return NextResponse.json({ error: mensajeDeError(req, { es: "Ingrese el precio de la promoción.", en: "Enter the promotion's price." }) }, { status: 400 });
    const quantity = integer(body.quantity_available, 1, MAX_OFFER_QUANTITY, true);
    const validUntil = body.valid_until == null ? null : typeof body.valid_until === "string" && ISO_DATE.test(body.valid_until) ? body.valid_until : undefined;
    const editingId = typeof body.id === "string" ? body.id : null;
    // 2026-12-30: ₡1 was typed to skip the price, and the promotion showed as «A convenir» again.
    if (typeof priceNow === "number" && priceNow < precioMinimoDePromocion(body.currency)) return NextResponse.json({ error: mensajeDeError(req, { es: "Ingrese el precio real de la promoción (mínimo ₡100).", en: "Enter the real promotion price (at least ₡100)." }) }, { status: 400 });

    if (title.length < 3 || title.length > 120 || description.length < 20 || description.length > 3000 || images.length < 1 || priceNow === undefined || priceBefore === undefined || quantity === undefined || validUntil === undefined || (validUntil && validUntil < crTodayISO())) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Revise la información de la oferta e inténtelo nuevamente.", en: "Check the promotion details and try again." }) }, { status: 400 });
    }
    if (priceBefore !== null && priceNow !== null && priceBefore < priceNow) return NextResponse.json({ error: mensajeDeError(req, { es: "El precio anterior debe ser mayor o igual al actual.", en: "The previous price must be equal to or higher than the current one." }) }, { status: 400 });
    if (!Object.hasOwn(OFFER_TYPES, body.offer_type) || !Object.hasOwn(OFFER_PRICE_UNITS, body.price_unit) || !CURRENCIES.has(body.currency) || !STATUSES.has(body.status)) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "La oferta contiene una opción no válida.", en: "The promotion contains an invalid option." }) }, { status: 400 });
    }

    const payload = {
      professional_id: professionalId,
      service_category_id: typeof body.service_category_id === "string" ? body.service_category_id : null,
      title,
      description,
      offer_type: body.offer_type,
      service_label: typeof body.service_label === "string" ? body.service_label.trim().slice(0, 160) : null,
      image_urls: images,
      price_now: priceNow,
      // Sin precio actual no hay «antes» que comparar.
      price_before: priceNow === null ? null : priceBefore,
      currency: body.currency,
      price_unit: body.price_unit,
      location_label: typeof body.location_label === "string" ? body.location_label.trim().slice(0, 200) || null : null,
      valid_until: validUntil,
      // El WhatsApp de ESTA promoción; nulo = el de la cuenta.
      contact_whatsapp: typeof body.contact_whatsapp === "string" ? body.contact_whatsapp.replace(/[^\d+]/gu, "").slice(0, 20) || null : null,
      quantity_available: quantity,
      status: body.status,
    };
    const guardar = (fila: Record<string, unknown>) => (editingId
      ? supabase.from("professional_offers").update(fila).eq("id", editingId).eq("professional_id", professionalId).select("id").maybeSingle()
      : supabase.from("professional_offers").insert(fila).select("id").single());
    // La columna llega con la migración 209; sin ella se guarda igual.
    let { data, error } = await writeArea("tableros", () => guardar(payload));
    const conNumero = !error;
    // PostgREST responde PGRST204 cuando la columna no está en su caché de
    // esquema y 42703 cuando no existe en la base: las dos valen.
    // Ante CUALQUIER error se reintenta sin la columna nueva, no solo ante los
    // códigos conocidos (42703, PGRST204): si producción responde otra cosa
    // —un permiso por columna, por ejemplo—, publicar no puede depender de
    // adivinar el mensaje. Si el error era otro, el reintento falla igual y se
    // informa abajo.
    if (error) {
      console.error("[publicar] primer intento falló; se reintenta sin contact_whatsapp", error.code, error.message);
      const { contact_whatsapp: _sinColumna, ...resto } = payload;
      void _sinColumna;
      ({ data, error } = await writeArea("tableros", () => guardar(resto)));
    }
    if (error || !data?.id) {
      console.error("[POST /api/offers] save failed", error);
      return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos guardar la oferta. Inténtelo nuevamente.", en: "We could not save the promotion. Try again." }) }, { status: 500 });
    }
    // A new one is brought by the copy of each minute (docs/infra/datos-de-contacto.md); a corrected number, at once.
    if (editingId && conNumero) await correctPublication(await contactEnv(), "offer", user.id, data.id, payload.contact_whatsapp);
    revalidateOfferViews(data.id);
    const metaConversion = payload.status === "published" && payload.offer_type === "service_offer" ? await recordGrowthConversion(req,"service_offer_published",data.id,user.id) : null;
    await invitarAResenaAhora(user.id);
    // Avisa a quien buscó o contactó ese servicio en la zona; una sola vez por promoción.
    if (payload.status === "published") {
      const offerId = data.id;
      after(() => avisarPromocionNueva({ offerId, professionalId, categoryId: payload.service_category_id, title }).catch((e) => console.error("[POST /api/offers] aviso de promoción", e)));
    }
    return NextResponse.json({ id: data.id, metaConversion });
  } catch (error) {
    console.error("[POST /api/offers] unexpected failure", error);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos publicar la oferta. Inténtelo nuevamente.", en: "We could not publish the promotion. Try again." }) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = typeof body.id === "string" ? body.id : "";
    const status = typeof body.status === "string" ? body.status : "";
    if (!id || !STATUSES.has(status)) return NextResponse.json({ error: mensajeDeError(req, { es: "Estado de oferta no válido.", en: "Invalid promotion status." }) }, { status: 400 });
    const supabase = await createClient();
    const user = await knownPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
    const closed = await refuseClosed(user, req);
    if (closed) return closed;
    const { data: offer } = await supabase.from("professional_offers").select("professional_id, offer_type, price_now, currency, valid_until, title, service_category_id, professionals!inner(profile_id, is_banned)").eq("id", id).maybeSingle();
    const owner = offer?.professionals as unknown as { profile_id?: string; is_banned?: boolean | null } | null;
    // A suspended professional may stop what is published, not publish it.
    if (!offer || owner?.profile_id !== user.id || (status === "published" && owner.is_banned)) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para modificar esta oferta.", en: "You do not have permission to change this promotion." }) }, { status: 403 });
    // Same rule as publishing: without a price it would come back as «A convenir» (2026-12-21). The code tells the screen to
    // open the editor.
    if (status === "published" && !(Number((offer as { price_now?: number | null }).price_now) >= precioMinimoDePromocion((offer as { currency?: string | null }).currency))) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Agregue el precio de la promoción para volver a publicarla.", en: "Add the promotion's price to publish it again." }), code: "price_required" }, { status: 400 });
    }
    // Volver a publicar una promoción con la vigencia ya pasada la dejaba
    // «publicada» y aun así fuera del tablero, que filtra por fecha: el botón
    // decía una cosa y pasaba otra. Al republicar se le quita la fecha de
    // vencimiento; el profesional puede ponerle otra al editarla.
    const vencida = typeof (offer as { valid_until?: string | null }).valid_until === "string"
      && String((offer as { valid_until?: string | null }).valid_until) < crTodayISO();
    const cambios: Record<string, unknown> = { status };
    if (status === "published" && vencida) cambios.valid_until = null;
    const { error } = await writeArea("tableros", () => supabase.from("professional_offers").update(cambios).eq("id", id).eq("professional_id", offer.professional_id));
    if (error) throw error;
    revalidateOfferViews(id);
    // Un borrador que se publica avisa igual que uno nuevo; si ya avisó, no repite.
    if (status === "published") {
      const o = offer as { professional_id: string; title?: string | null; service_category_id?: string | null };
      after(() => avisarPromocionNueva({ offerId: id, professionalId: o.professional_id, categoryId: o.service_category_id, title: o.title ?? "" }).catch((e) => console.error("[PATCH /api/offers] aviso de promoción", e)));
    }
    const metaConversion = status === "published" && offer.offer_type === "service_offer" ? await recordGrowthConversion(req,"service_offer_published",id,user.id) : null;
    return NextResponse.json({ ok: true, metaConversion });
  } catch (error) {
    console.error("[PATCH /api/offers] status update failed", error);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos actualizar la oferta.", en: "We could not update the promotion." }) }, { status: 500 });
  }
}

/**
 * Eliminar del todo. Solo lo que YA no está publicado: lo publicado primero se
 * detiene, para que nadie borre por accidente algo que la gente está viendo.
 * Se autoriza contra la fila y se borra con el cliente de servicio: el borrado
 * atado a RLS puede afectar cero filas sin avisar.
 */
export async function DELETE(req: NextRequest) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ error: mensajeDeError(req, { es: "Falta el id.", en: "The id is missing." }) }, { status: 400 });
    const supabase = await createClient();
    const user = await knownPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
    const closed = await refuseClosed(user, req);
    if (closed) return closed;
    const admin = createAdminClient();
    const { data: fila } = await admin.from("professional_offers").select("id, status, title, professionals!inner(profile_id)").eq("id", id).maybeSingle();
    if (!fila) return NextResponse.json({ ok: true });
    const owner = fila.professionals as unknown as { profile_id?: string } | null;
    if (owner?.profile_id !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para eliminar esta promoción.", en: "You do not have permission to delete this promotion." }) }, { status: 403 });
    if (fila.status === "published") return NextResponse.json({ error: mensajeDeError(req, { es: "Primero cierre la promoción; después la puede eliminar.", en: "Stop publishing it first; then you can delete it." }) }, { status: 409 });
    const { error } = await writeArea("tableros", () => admin.from("professional_offers").delete().eq("id", id));
    if (error) throw error;
    await forgetPublication(await contactEnv(), "offer", user.id, id).catch((e) => console.error("[contact] forget", e instanceof Error ? e.name : "failed"));
    await auditUserAction(admin, req, {
      actorUserId: user.id,
      actorRole: "professional",
      action: "offer.delete",
      entityTable: "professional_offers",
      entityId: id,
      entityOwnerUserId: user.id,
      beforeData: { status: fila.status, title: fila.title },
      afterData: { deleted: true },
    });
    revalidateOfferViews(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[DELETE professional_offers] failed", error);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos eliminar esta promoción. Inténtelo nuevamente.", en: "We could not delete this promotion. Try again." }) }, { status: 500 });
  }
}
