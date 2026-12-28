import { respuestaDeFallo } from "@/lib/api-failure";
import { recordGrowthConversion } from "@/lib/analytics/growth-server";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { afterFollowupAnswer } from "@/lib/contact/no-response-server";
import { personaDelSeguimiento, seguimientoPendiente, seguimientosEnCopia } from "@/lib/contact/seguimientos-copia";
import { contactosAlDia } from "@/lib/contact/seguimientos-escritura";
import { refreshAreas, writeArea } from "@/lib/data-d1";
import { cuentaCerrada } from "@/lib/notifications/copia";
import { fotosDeResenas } from "@/lib/reviews/fotos-servidor";
import { despuesDeResponder } from "@/lib/after-response";
import { contactCookieValue, hashContactToken, setContactCookie, tieneCookieDeContacto } from "@/lib/contact-followup";

const DIA_MS = 24 * 60 * 60 * 1000;
const FOLLOW_UP_DELAY_MS = 3 * DIA_MS;
// Los frenos para que la pregunta no canse. Se pregunta a los 3 días y, si la
// respuesta es «Aún no», UNA vez más a los 3 días; un segundo «Aún no» la
// cierra. Antes se reprogramaba sin límite: quien nunca contestaba «Sí» o «No»
// la veía cada pocos días para siempre. (Eran 5 y 10 días hasta el 8-oct-2026.)
const ULTIMA_PREGUNTA_MS = 6 * DIA_MS;
// Pasado un mes del contacto ya nadie se acuerda: la pregunta solo estorba.
const CADUCA_MS = 30 * DIA_MS;
// «Aún no» también quiere decir «ahora no me pregunten»: las demás pendientes
// esperan al menos un día, así nunca sale más de una tarjeta por día.
const RESPIRO_MS = DIA_MS;
// Dijo «Sí» y cerró la reseña sin escribirla: UN recordatorio a los 2 días.
// Si la vuelve a cerrar, no se insiste más.
const RECORDATORIO_RESENA_MS = 2 * DIA_MS;

const currentPerson = async () => knownPerson(await createClient());

export async function GET(request: NextRequest) {
  const conHuella = tieneCookieDeContacto(request);
  const token = contactCookieValue(request);
  const tokenHash = hashContactToken(token);
  // Con la copia (docs/infra/seguimientos-d1.md) la cuenta se revisa en vivo: una cerrada no lee nada.
  const copia = seguimientosEnCopia();
  const persona = copia ? await personaDelSeguimiento(request) : { userId: (await currentPerson())?.id ?? null };
  if (persona instanceof Response) return persona;
  const { userId } = persona;
  // Sin sesión y sin la cookie de haber contactado a alguien no hay nada que buscar: no se consulta la base.
  if (!userId && !conHuella) return NextResponse.json({ followUp: null, pendingCount: 0, authenticated: false });
  const db = createAdminClient();
  const ahora = new Date().toISOString(), desde = new Date(Date.now() - CADUCA_MS).toISOString();
  const deLaCopia = async () => copia ? seguimientoPendiente({ userId, hash: conHuella ? tokenHash : null }, ahora, desde) : null;
  let copiado = await deLaCopia();

  // Lo que este navegador contactó antes de entrar pasa a la cuenta. Si la copia dice que no hay nada, no se escribe.
  // Uno que D1 guardó primero llega antes a la base; si no puede, pasa a la cuenta en la próxima pregunta.
  if (userId && conHuella && copiado?.porReclamar !== false && await contactosAlDia(null, tokenHash)) {
    const { data: reclamados } = await db
      .from("whatsapp_contact_followups")
      .update({ client_id: userId, updated_at: ahora })
      .eq("anonymous_token_hash", tokenHash)
      .is("client_id", null)
      .select("id");
    if (reclamados?.length) await refreshAreas("seguimientos");
    if (copiado) copiado = await deLaCopia();
  }

  let query = db
    .from("whatsapp_contact_followups")
    .select("id, professional_id, professional_name, service_name, contact_method, status, contacted_at", { count: "exact" })
    .in("status", ["contacted", "hire_intent"])
    .lte("follow_up_at", ahora)
    .gte("contacted_at", desde)
    .order("contacted_at", { ascending: false })
    .limit(1);

  query = userId ? query.eq("client_id", userId) : query.eq("anonymous_token_hash", tokenHash).is("client_id", null);
  const { data, error, count } = copiado ? { data: copiado.followUp, error: null, count: copiado.count } : await query.maybeSingle();
  if (error) {
    // La pregunta de seguimiento es un extra: si no se pudo leer, esta visita no pregunta y la siguiente sí.
    console.error("[contact/follow-up] read failed:", error.message);
    return NextResponse.json({ followUp: null, pendingCount: 0, authenticated: Boolean(userId), unavailable: true });
  }

  const response = NextResponse.json({
    followUp: data ?? null,
    pendingCount: count ?? (data ? 1 : 0),
    authenticated: Boolean(userId),
  });
  setContactCookie(response, token);
  return response;
}

export async function PATCH(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const id = String(body.id ?? "");
  const action = String(body.action ?? "");
  if (!id || !["hired", "not_now", "not_hired", "no_response", "review_later"].includes(action)) {
    return NextResponse.json({ error: "Acción inválida." }, { status: 400 });
  }

  const token = contactCookieValue(request);
  const tokenHash = hashContactToken(token);
  const persona = await currentPerson(), userId = persona?.id ?? null;
  const cerrada = persona && seguimientosEnCopia() ? await cuentaCerrada(persona, request) : null;
  if (cerrada) return cerrada;
  // The answer is written in Supabase, where its effects are: what D1 saved first gets there before it.
  if (!(await contactosAlDia(userId, tokenHash))) return respuestaDeFallo(request, "contact/follow-up", { message: "write pending" }, { status: 503 });
  const db = createAdminClient();
  const { data: followUp } = await db
    .from("whatsapp_contact_followups")
    .select("id, client_id, anonymous_token_hash, professional_id, professional_name, service_name, contact_method, status, contacted_at, follow_up_at, responded_at")
    .eq("id", id)
    .maybeSingle();

  const ownsFollowUp = followUp && (
    (userId && followUp.client_id === userId) ||
    (!followUp.client_id && followUp.anonymous_token_hash === tokenHash)
  );
  if (!ownsFollowUp) return NextResponse.json({ error: "Seguimiento no encontrado." }, { status: 404 });

  // Cerró el formulario de reseña sin publicarla. `responded_at` guarda el
  // PRIMER «Sí»: si la cita ya quedó después de esa fecha, ese recordatorio
  // ya se dio y no se programa otro.
  if (action === "review_later") {
    if (followUp.status !== "hired") return NextResponse.json({ ok: true, reminder: false });
    const primerSi = followUp.responded_at ? new Date(String(followUp.responded_at)).getTime() : 0;
    const cita = new Date(String(followUp.follow_up_at)).getTime();
    if (primerSi && cita > primerSi) return NextResponse.json({ ok: true, reminder: false });
    const ahora = Date.now();
    const { error } = await writeArea("seguimientos", () => db.from("whatsapp_contact_followups").update({
      status: "hire_intent",
      follow_up_at: new Date(ahora + RECORDATORIO_RESENA_MS).toISOString(),
      updated_at: new Date(ahora).toISOString(),
    }).eq("id", id));
    if (error) return respuestaDeFallo(request, "contact/follow-up", error);
    return NextResponse.json({ ok: true, reminder: true });
  }

  if (action === "not_now") {
    const ahora = Date.now();
    const edad = ahora - new Date(String(followUp.contacted_at)).getTime();
    // Segunda vez que dice «Aún no»: se cierra, no se vuelve a preguntar.
    const cambios = edad >= ULTIMA_PREGUNTA_MS
      ? { status: "dismissed", responded_at: new Date(ahora).toISOString(), updated_at: new Date(ahora).toISOString() }
      : { follow_up_at: new Date(ahora + FOLLOW_UP_DELAY_MS).toISOString(), updated_at: new Date(ahora).toISOString() };
    const { error } = await writeArea("seguimientos", () => db.from("whatsapp_contact_followups").update(cambios).eq("id", id));
    if (error) return respuestaDeFallo(request, "contact/follow-up", error);

    // Las demás pendientes de esta misma persona esperan al menos un día.
    let otras = db
      .from("whatsapp_contact_followups")
      .update({ follow_up_at: new Date(ahora + RESPIRO_MS).toISOString(), updated_at: new Date(ahora).toISOString() })
      .neq("id", id)
      .in("status", ["contacted", "hire_intent"])
      .lte("follow_up_at", new Date(ahora + RESPIRO_MS).toISOString());
    otras = followUp.client_id
      ? otras.eq("client_id", followUp.client_id)
      : otras.eq("anonymous_token_hash", tokenHash).is("client_id", null);
    await writeArea("seguimientos", () => otras);
    return NextResponse.json({ ok: true, closed: edad >= ULTIMA_PREGUNTA_MS });
  }

  // «No me respondió» es el único dato de si el profesional contesta: la
  // conversación es por WhatsApp y el app no la ve (8-oct-2026).
  if (action === "not_hired" || action === "no_response") {
    // Saying it again is the same report: its date does not move, so it cannot be renewed after «Sigo activo».
    if (action === "no_response" && followUp.status === "no_response") return NextResponse.json({ ok: true });
    const { error } = await writeArea("seguimientos", () => db.from("whatsapp_contact_followups").update({
      status: action === "no_response" ? "no_response" : "dismissed",
      responded_at: action === "no_response" && followUp.responded_at ? followUp.responded_at : new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", id));
    if (error) return respuestaDeFallo(request, "contact/follow-up", error);
    despuesDeResponder(afterFollowupAnswer(followUp.professional_id, action === "no_response" ? action : "other"), "contact/no-response");
    return NextResponse.json({ ok: true });
  }

  if (!userId) {
    // Sin cuenta también se puede reseñar: para llegar aquí hubo que contactar a
    // ESE profesional desde ESTE dispositivo, y la reseña queda amarrada al
    // seguimiento. Medido: de 24 avisos a gente sin cuenta, el muro dejó CERO
    // reseñas. El nombre se pide en el formulario.
    const { error } = await writeArea("seguimientos", () => db.from("whatsapp_contact_followups").update({
      status: "hired",
      responded_at: followUp.responded_at ?? new Date().toISOString(),
      updated_at: new Date().toISOString(),
    }).eq("id", id));
    if (error) return respuestaDeFallo(request, "contact/follow-up", error);
    despuesDeResponder(afterFollowupAnswer(followUp.professional_id, "other"), "contact/no-response");
    const metaConversion = await recordGrowthConversion(request,"service_hire_confirmed",`followup:${id}`,userId);
    const response = NextResponse.json({
      ok: true,
      metaConversion,
      review: {
        contactId: followUp.id,
        professionalId: followUp.professional_id,
        professionalName: followUp.professional_name,
        needsName: true,
      },
    });
    setContactCookie(response, token);
    return response;
  }

  const { error } = await writeArea("seguimientos", () => db.from("whatsapp_contact_followups").update({
    client_id: userId,
    status: "hired",
    responded_at: followUp.responded_at ?? new Date().toISOString(),
    updated_at: new Date().toISOString(),
  }).eq("id", id));
  if (error) return respuestaDeFallo(request, "contact/follow-up", error);
  despuesDeResponder(afterFollowupAnswer(followUp.professional_id, "other"), "contact/no-response");
  const metaConversion = await recordGrowthConversion(request,"service_hire_confirmed",`followup:${id}`,userId);
  return NextResponse.json({
    ok: true,
    metaConversion,
    review: {
      contactId: followUp.id,
      professionalId: followUp.professional_id,
      professionalName: followUp.professional_name,
      // Whether its review may carry photos (940): known before the form opens, so nothing moves in it.
      conFotos: (await fotosDeResenas(followUp.professional_id, 0)) !== null,
    },
  });
}
