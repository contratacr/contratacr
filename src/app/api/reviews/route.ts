import { respuestaDeFallo } from "@/lib/api-failure";
import { nombreDeSaludo } from "@/lib/nombres";
import { NextRequest, NextResponse } from "next/server";
import { idiomaDeLaPeticion, mensajeDeError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { readingPerson } from "@/lib/session/gateway";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditUserAction } from "@/lib/audit/user-action";
import { writeSourceColumns } from "@/lib/security/write-guard";
import { recordServerInteraction } from "@/lib/analytics/server-interactions";
import { validateReviewText } from "@/lib/moderation/reviews";
import { restriccion } from "@/lib/moderation/restriccion";
import { avisar } from "@/lib/notifications/avisar";
import { WHATSAPP_CONTACT_COOKIE, hashContactToken } from "@/lib/contact-followup";
import { NAME_MAX_LENGTH } from "@/lib/text-limits";
import { contactosParaResena } from "@/lib/contact/seguimientos-escritura";
import { areaWasFirst, areaWrite, settleArea, writeArea } from "@/lib/data-d1";
import { noPuedeVotar } from "@/lib/directory/review-votes-write";
import { contarResena, refrescarFicha } from "@/lib/reviews/contar-resena";
import type { EnEspera } from "@/lib/reviews/resena-primero";
import { fotosPropias } from "@/lib/reviews/fotos-propias";
import { alLlegar } from "@/lib/datos/puerta";

const RETIRADA = {
  status: 403,
  es: "El equipo de ContrataCR retiró esta reseña y no se puede cambiar. Si necesita ayuda, escriba a soporte.",
  en: "The ContrataCR team removed this review and it cannot be changed. If you need help, contact support.",
};

/** What D1 has and the database does not yet, as this person left it. Nothing is loaded nor asked where D1 was never the first. */
const enEspera = async (userId: string): Promise<EnEspera[]> => (process.env.REVIEW_VOTES_D1_WRITE ? (await import("@/lib/reviews/resena-primero")).enEspera(userId) : []);

/**
 * Una reseña sin cuenta, para quien ya contactó por WhatsApp.
 *
 * Medido sobre los 68 avisos de seguimiento de producción: los 44 que tenían
 * cuenta dejaron 7 reseñas (16%); los 24 que no tenían dejaron CERO. El muro no
 * filtra a nadie —un correo desechable toma treinta segundos— y sí frena a quien
 * iba de buena fe.
 *
 * Esto NO es anónimo: para llegar aquí hay que traer la cookie de contacto que
 * abrió ese seguimiento, o sea haber escrito a ESE profesional desde ESE
 * dispositivo. Queda amarrada al seguimiento, que guarda la huella de la visita,
 * y el índice único deja una sola reseña por contacto.
 */
async function reseñaSinCuenta(
  req: NextRequest,
  datos: { professionalId: string; rating: number; comment?: string; contactId?: string | null; clientName?: string | null },
) {
  const { professionalId, rating, contactId } = datos;
  const comment = datos.comment ?? "";
  if (!contactId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const token = req.cookies.get(WHATSAPP_CONTACT_COOKIE)?.value ?? "";
  if (!token) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  // A contact that D1 saved first gets to Supabase before the review that names it.
  if (!(await contactosParaResena(null, hashContactToken(token)))) return respuestaDeFallo(req, "reviews", { message: "write pending" }, { status: 503 });
  const admin = createAdminClient();
  const { data: seguimiento } = await admin
    .from("whatsapp_contact_followups")
    .select("id, professional_id, client_id, anonymous_token_hash, service_name, status")
    .eq("id", contactId)
    .maybeSingle();
  const fila = seguimiento as {
    professional_id?: string; client_id?: string | null;
    anonymous_token_hash?: string | null; service_name?: string | null;
  } | null;
  // El seguimiento tiene que ser de ESTE dispositivo y de ESTE profesional. Si
  // ya tenía cuenta, que entre con ella: ahí la reseña lleva nombre y correo.
  if (!fila || fila.client_id || fila.professional_id !== professionalId) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (fila.anonymous_token_hash !== hashContactToken(token)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const nombre = (datos.clientName ?? "").trim().replace(/\s+/gu, " ").slice(0, NAME_MAX_LENGTH);
  if (nombre.length < 2) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Escriba su nombre para publicar la reseña.", en: "Enter your name to post the review." }) }, { status: 400 });
  }

  const { data: pro } = await admin
    .from("professionals")
    .select("profile_id, slug")
    .eq("id", professionalId)
    .maybeSingle();
  if (!pro) return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional no encontrado.", en: "Professional not found." }) }, { status: 404 });

  const { data: creada, error } = await admin
    .from("reviews")
    .insert({
      professional_id: professionalId,
      client_id: null,
      client_name_snapshot: nombre,
      whatsapp_contact_id: contactId,
      job_title: fila.service_name ? String(fila.service_name).slice(0, 80) : null,
      rating,
      comment,
      ...writeSourceColumns(req),
    })
    .select("id")
    .single();
  // El índice único por contacto convierte un segundo envío en «ya reseñaste».
  if (error) {
    const yaEstaba = /duplicate key|reviews_whatsapp_contact_uidx/i.test(error.message);
    return NextResponse.json(
      { error: yaEstaba ? mensajeDeError(req, { es: "Ya dejó su reseña para este contacto.", en: "You already left your review for this contact." }) : error.message },
      { status: yaEstaba ? 409 : 500 },
    );
  }

  await refrescarFicha((pro as { slug?: string | null }).slug);

  await writeArea("seguimientos", () => admin
    .from("whatsapp_contact_followups")
    .update({ status: "reviewed", updated_at: new Date().toISOString() })
    .eq("id", contactId));

  if ((pro as { profile_id?: string; slug?: string }).profile_id && creada?.id) {
    const estrellas = Number(rating).toLocaleString("es-CR", { maximumFractionDigits: 1 });
    await avisar(admin, {
      llave: `resena:${creada.id}`,
      user_id: (pro as { profile_id: string }).profile_id,
      type: "review_received",
      title: "Nueva reseña recibida",
      message: `${nombreDeSaludo(nombre)} le dejó una reseña de ${estrellas} estrellas.`,
      data: {
        link: `/profesionales/${(pro as { slug?: string }).slug ?? ""}?tab=resenas#resenas`,
        professional_id: professionalId,
        review_id: creada.id,
        client_name: nombreDeSaludo(nombre),
        actor_name: nombreDeSaludo(nombre),
        rating: Number(rating),
      },
    });
  }

  await recordServerInteraction(admin, req, {
    type: "review_created",
    professionalId,
    viewerUserId: null,
    source: "whatsapp_followup",
    metadata: { whatsapp_contact_id: contactId, rating, sin_cuenta: true },
  });

  return NextResponse.json({ ok: true, edited: false });
}

// Authenticated users can review a professional directly from the profile.
// If the review comes from a real project or WhatsApp follow-up, we keep
// that context, but a completed item is no longer required.
export async function POST(req: NextRequest) {
  // Una reseña por minuto de sobra; sin esto no había ningún tope.
  const limitado = await enforceRateLimit(req, "reviews", 10, 60_000);
  if (limitado) return limitado;
  const { professionalId, rating, comment, contactId, clientName } = await req.json();

  if (!professionalId || !rating) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Faltan campos requeridos.", en: "Required fields are missing." }) }, { status: 400 });
  }

  const r = Number(rating);
  if (!(r >= 0.5 && r <= 5 && r * 2 === Math.floor(r * 2))) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Calificación inválida.", en: "Invalid rating." }) }, { status: 400 });
  }

  const reviewText = validateReviewText(comment, idiomaDeLaPeticion(req));
  if (!reviewText.ok) {
    return NextResponse.json({ error: reviewText.error }, { status: 400 });
  }
  const cleanComment = reviewText.comment;

  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) {
    return reseñaSinCuenta(req, { professionalId: String(professionalId), rating: r, comment: cleanComment, contactId, clientName });
  }

  const refused = await noPuedeVotar(supabase, user, req);
  if (refused) return refused;

  // The database refuses it by itself (261): it is asked before only where D1 saves first.
  const [negada, { data: profile }] = await Promise.all([
    areaWrite("votos") ? restriccion(createAdminClient(), user.id) : null,
    supabase
      .from("profiles")
      .select("full_name, email")
      .eq("id", user.id)
      .maybeSingle(),
  ]);
  if (negada) return NextResponse.json({ error: mensajeDeError(req, negada) }, { status: negada.status });

  const { data: targetPro } = await supabase
    .from("professionals")
    .select("profile_id, slug, business_name")
    .eq("id", professionalId)
    .maybeSingle();

  if (!targetPro) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional no encontrado.", en: "Professional not found." }) }, { status: 404 });
  }

  if (targetPro.profile_id === user.id) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "No puede dejarse una reseña a sí mismo.", en: "You cannot review yourself." }) }, { status: 400 });
  }

  let jobTitle: string | null = null;
  let reviewContactId: string | null = null;
  // Las reseñas POR CITA y POR PROYECTO se retiraron con esas funciones: ya
  // ningún formulario manda `projectId`. Queda el contacto de
  // WhatsApp, que es el que usa el seguimiento del servicio.
  if (contactId) {
    if (!(await contactosParaResena(user.id, null))) return respuestaDeFallo(req, "reviews", { message: "write pending" }, { status: 503 });
    const { data: contact } = await createAdminClient()
      .from("whatsapp_contact_followups")
      .select("id, service_name")
      .eq("id", contactId)
      .eq("client_id", user.id)
      .eq("professional_id", professionalId)
      .maybeSingle();
    if (contact) {
      reviewContactId = contactId;
      if (contact.service_name) jobTitle = String(contact.service_name).slice(0, 80);
    }
  }

  const auditar = (id: string | undefined, action: "review.create" | "review.edit") => auditUserAction(createAdminClient(), req, {
    actorUserId: user.id,
    actorRole: "client",
    action,
    entityTable: "reviews",
    entityId: id,
    entityOwnerUserId: user.id,
    afterData: {
      professional_id: professionalId,
      rating,
      comment: cleanComment,
      whatsapp_contact_id: reviewContactId,
      ...(action === "review.create" ? { job_title: jobTitle } : {}),
    },
  });
  const anotarVisita = () => recordServerInteraction(createAdminClient(), req, {
    type: "review_created",
    professionalId,
    viewerUserId: user.id,
    source: reviewContactId ? "whatsapp_followup" : "profile",
    metadata: {
      whatsapp_contact_id: reviewContactId,
      rating: r,
    },
  });

  // D1 first when it is on and clearly allowed (docs/infra/votos-d1.md, section 6): it does by itself what follows a review.
  const primero = areaWrite("votos") && targetPro.profile_id && targetPro.slug
    ? await (await import("@/lib/reviews/resena-primero")).resenarProfesionalPrimero(createAdminClient(), { proId: String(professionalId), owner: targetPro.profile_id, slug: targetPro.slug, proName: targetPro.business_name ?? null, userId: user.id, userName: profile?.full_name ?? null, rating: r, comment: cleanComment ?? "", contactId: reviewContactId, from: writeSourceColumns(req) })
    : null;
  if (primero === "espere") return respuestaDeFallo(req, "reviews", { message: "write pending" }, { status: 503 });
  if (primero) {
    await auditar(primero.id, primero.nueva ? "review.create" : "review.edit");
    if (primero.nueva) await anotarVisita();
    return NextResponse.json({ ok: true, edited: !primero.nueva });
  }
  // What this person had left in D1 is in the database before its review is looked for.
  if (areaWasFirst("votos") && (!(await settleArea("votos", [user.id])) || !(await (await import("@/lib/reviews/resena-primero")).terminarNota(createAdminClient(), "pro", user.id, String(professionalId))))) return respuestaDeFallo(req, "reviews", { message: "write pending" }, { status: 503 });

  // UNA RESEÑA POR PERSONA Y PROFESIONAL. Antes la búsqueda de «ya reseñó» se
  // hacía por CONTEXTO —una por cita, otra por proyecto, otra suelta desde la
  // ficha—, así que la misma persona acumulaba varias del mismo profesional y
  // editar una creaba otra en vez de cambiarla (se encontraron duplicadas en
  // la base). Ahora la llave es la persona y el profesional: la que exista se
  // actualiza, venga del contexto que venga.
  const { data: existing } = await supabase
    .from("reviews")
    .select("id")
    .eq("client_id", user.id)
    .eq("professional_id", professionalId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  // Reviews are written by the server only (migration 781), always with the signed-in person as author.
  const writer = createAdminClient();
  // Where D1 was first, the database looks at it again (261): restricted since it was asked above, or a review that the team withdrew.
  const fallo = async (error: { code?: string; message: string }) => {
    if (error.code !== "42501" || !areaWasFirst("votos")) return respuestaDeFallo(req, "reviews", error);
    const motivo = await restriccion(writer, user.id) ?? RETIRADA;
    return NextResponse.json({ error: mensajeDeError(req, motivo) }, { status: motivo.status });
  };
  if (existing) {
    const { error } = await writer
      .from("reviews")
      .update({ rating: r, comment: cleanComment, edited_at: new Date().toISOString() })
      .eq("id", existing.id)
      .eq("client_id", user.id);
    if (error) return fallo(error);
    await alLlegar("resenas_pro", () => refrescarFicha(targetPro.slug));

    await auditar(existing.id, "review.edit");
    return NextResponse.json({ ok: true, edited: true });
  }

  const row: Record<string, unknown> = {
    professional_id: professionalId,
    client_id: user.id,
    client_name_snapshot: profile?.full_name ?? (user.user_metadata?.full_name as string) ?? null,
    client_email_snapshot: profile?.email ?? user.email ?? null,
    rating: r,
    comment: cleanComment,
    ...writeSourceColumns(req),
  };
  if (reviewContactId) row.whatsapp_contact_id = reviewContactId;
  if (jobTitle) row.job_title = jobTitle;

  const { data: insertedReview, error } = await writer.from("reviews").insert(row).select("id").single();
  if (error) return fallo(error);
  await alLlegar("resenas_pro", () => refrescarFicha(targetPro.slug));

  await auditar(insertedReview?.id, "review.create");
  if (insertedReview?.id) {
    await contarResena(createAdminClient(), { id: insertedReview.id, userId: user.id, proId: String(professionalId), owner: targetPro.profile_id, slug: targetPro.slug, nombre: profile?.full_name ?? null, rating: r, contactId: reviewContactId });
  }
  await anotarVisita();
  return NextResponse.json({ ok: true, edited: false });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const projectId = url.searchParams.get("projectId");
  const professionalId = url.searchParams.get("professionalId");
  const contactId = url.searchParams.get("contactId");
  const mine = url.searchParams.get("mine");

  const supabase = await createClient();
  const user = await readingPerson(supabase);
  if (!user) return NextResponse.json({ review: null, reviews: [] });

  if (mine) {
    const full = await supabase
      .from("reviews")
      .select("id, rating, comment, edited_at, professional_id, project_id")
      .eq("client_id", user.id);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let reviews: any[] = full.data ?? [];
    if (full.error && /project_id|column/i.test(full.error.message)) {
      const legacy = await supabase
        .from("reviews")
        .select("id, rating, comment, professional_id")
        .eq("client_id", user.id);
      reviews = legacy.data ?? [];
    }
    const esperan = await enEspera(user.id), ids = new Set(esperan.map((x) => x.professional_id));
    return NextResponse.json({ reviews: [...reviews.filter((x) => !ids.has(x.professional_id)), ...esperan.map((x) => ({ ...x, project_id: null }))] });
  }

  let q = supabase.from("reviews").select("id, rating, comment, edited_at, professional_id").eq("client_id", user.id);
  if (contactId) q = q.eq("whatsapp_contact_id", contactId);
  else if (projectId) q = q.eq("project_id", projectId);
  else if (professionalId) q = q.eq("professional_id", professionalId);
  else return NextResponse.json({ review: null });

  const [{ data }, esperan] = await Promise.all([q.limit(1).maybeSingle(), professionalId && !contactId && !projectId ? enEspera(user.id) : Promise.resolve<EnEspera[]>([])]);
  const espera = esperan.find((x) => x.professional_id === professionalId?.toLowerCase());
  const review = espera ?? (data as { id: string; rating: number; comment: string; edited_at: string | null; professional_id: string } | null);
  if (!review) return NextResponse.json({ review: null });
  // Its photos, waiting or approved (940): they come with it, so the card is filled once.
  const fotos = await fotosPropias(user.id, review.professional_id);
  return NextResponse.json({ review: { id: review.id, rating: review.rating, comment: review.comment, edited_at: review.edited_at, ...(fotos ? { fotos } : {}) } });
}
