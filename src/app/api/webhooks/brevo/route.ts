import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { refreshAreas } from "@/lib/data-d1";
import { campaignFromEvent, COLUMNA_POR_EVENTO } from "@/lib/email/campana";
import { timingSafeEqualText } from "@/lib/maintenance";

/**
 * LO QUE BREVO CUENTA DE VUELTA SOBRE UN CORREO DE CAMPAÑA.
 *
 * El panel sabía cuántos correos SALIERON y nada más. «Se enviaron 200» es
 * trabajo hecho, no resultado: no dice si alguien abrió ni si alguien tocó el
 * botón, que es lo único que decide si la próxima campaña vale la pena.
 *
 * Brevo ya lo registra y lo avisa por aquí. Cada aviso trae el correo de la
 * persona y la etiqueta de campaña que `sendBrevoEmail` mandó en `tags`, y con
 * esas dos cosas se encuentra la fila de `admin_campaign_sends`.
 *
 * Solo se anota la PRIMERA vez de cada cosa (`is null` en el `update`): la
 * segunda apertura no cambia ninguna decisión, y así un correo reenviado en
 * cadena no corre la hora de lectura.
 *
 * Esta ruta la llama Brevo, no el app: no hay sesión que revisar. La defensa es
 * un secreto compartido en la dirección (`?clave=`), que es lo que Brevo
 * permite configurar. Sin `BREVO_WEBHOOK_SECRET` la ruta queda apagada, para
 * que no exista una puerta abierta en un entorno donde nadie la configuró.
 */

export async function POST(request: Request) {
  const secreto = process.env.BREVO_WEBHOOK_SECRET;
  if (!secreto) return NextResponse.json({ ok: true, ignorado: "sin secreto configurado" });
  // The secret may come in the address (what Brevo has always been configured with) or, where the webhook is set up with
  // a token, in the Authorization header, which stays out of access logs. Compared in constant time.
  const enCabecera = /^Bearer\s+(.+)$/i.exec(request.headers.get("authorization") ?? "")?.[1]?.trim();
  const recibido = enCabecera || new URL(request.url).searchParams.get("clave") || "";
  if (!recibido || !timingSafeEqualText(recibido, secreto)) {
    return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  }

  const aviso = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!aviso) return NextResponse.json({ error: "Cuerpo inválido" }, { status: 400 });

  const evento = String(aviso.event ?? "");
  const columna = COLUMNA_POR_EVENTO[evento];
  const email = String(aviso.email ?? "").toLowerCase().trim();

  // BAJA DESDE EL BUZÓN.
  //
  // Nuestro enlace de baja pasa por `/api/email/baja` y ahí sí se anota. Pero
  // hay dos salidas más que nunca tocan ese enlace: el botón que Brevo pone al
  // pie de sus propios correos, y el «Esto es spam» del buzón. Las dos llegan
  // solo por aquí. Sin esto, alguien se da de baja, Gmail y Brevo lo dan por
  // hecho, y la próxima campaña se lo vuelve a mandar: exactamente la queja
  // que más castiga la reputación del dominio.
  //
  // Una queja de spam pesa más que una baja, no menos: se trata igual.
  if (email && (evento === "unsubscribed" || evento === "spam")) {
    const motivo = evento === "spam" ? "lo marcó como no deseado" : "botón del buzón";
    const { error } = await createAdminClient()
      .from("email_bajas")
      .upsert({ correo: email, motivo }, { onConflict: "correo", ignoreDuplicates: true });
    if (error) return NextResponse.json({ ok: false, error: "unsubscribe_unavailable" }, { status: 503 });
    await refreshAreas("correo");
  }

  const rawTags = aviso.tags ?? aviso.tag;
  let tags: unknown = rawTags;
  if (typeof tags === "string" && tags.startsWith("[")) { try { tags = JSON.parse(tags); } catch { tags = []; } }
  const receiptTag = (Array.isArray(tags) ? tags : [tags]).find((tag) => typeof tag === "string" && /^ccr-mail-[a-f0-9-]{36}$/i.test(tag));
  if (typeof receiptTag === "string" && email) {
    const { error } = await createAdminClient().rpc("record_email_delivery_event", {
      p_id: receiptTag.slice(9), p_recipient: email, p_event: evento,
      p_provider: typeof aviso["message-id"] === "string" ? aviso["message-id"] : null,
    });
    // Return a retriable response: receipt updates are idempotent.
    if (error) return NextResponse.json({ ok: false, error: "receipt_unavailable" }, { status: 503 });
  }

  // La etiqueta puede llegar como lista (`tags`) o suelta (`tag`), según el
  // tipo de aviso; Brevo no es consistente entre unos y otros.
  const campana = campaignFromEvent(aviso);
  if (!columna || !email || !campana) return NextResponse.json({ ok: true, ignorado: true });

  // La hora la manda Brevo; si no viene, vale la de ahora. Nunca se inventa una
  // hora anterior: eso desordenaría la lectura de «a qué hora abre la gente».
  const cuando = typeof aviso.date === "string" ? new Date(aviso.date) : new Date();
  const momento = Number.isNaN(cuando.getTime()) ? new Date().toISOString() : cuando.toISOString();

  const db = createAdminClient();
  const { error } = await db
    .from("admin_campaign_sends")
    .update({ [columna]: momento, ...(columna !== "rebote_en" ? { status: "sent" } : {}) })
    .eq("campana", campana)
    .eq("email", email)
    .is(columna, null);

  // A temporary storage failure asks Brevo to retry; receipt updates are idempotent.
  if (error) return NextResponse.json({ ok: false, error: "campaign_receipt_unavailable" }, { status: 503 });
  return NextResponse.json({ ok: true });
}
