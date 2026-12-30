import { respuestaDeFallo } from "@/lib/api-failure";
import { mensajeDeError } from "@/lib/api-errors";
import { withCurrentSupportNames } from "@/lib/support/current-names";
import { NextResponse } from "next/server";
import type { User } from "@supabase/supabase-js";
import type { SupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { SUPPORT_MESSAGE_MAX_LENGTH, exceedsTrimmedLength, limitTrimmedText } from "@/lib/text-limits";
import { auditUserAction } from "@/lib/audit/user-action";
import { despuesDeResponder } from "@/lib/after-response";
import { areaWasFirst, settleArea } from "@/lib/data-d1";
import { cuentaQueNoLee } from "@/lib/account/copia";
import { claimGuestTicketsByEmail } from "@/lib/support/claim-guest-tickets";
import { adjuntosValidos } from "@/lib/support/adjuntos";
import { firmarAdjuntos } from "@/lib/support/firmar-adjuntos";
import { keyOfAnotherMessage, sendKey } from "@/lib/direct-chat/envio";
import { sealedFirst } from "@/lib/contact/parts";
import { INVALID_TEXT_MESSAGE, REOPEN_TEXT, replyDigest, replyOnce } from "@/lib/support/envio";

// Guest→account linking: when a user with a VERIFIED email views/uses support,
// attach any prior GUEST tickets (user_id null) with the same email to their
// account so the history appears in-app. Only on verified email — never claim
// someone else's tickets.
async function claimGuestTickets(db: SupabaseClient, user: User) {
  if (!user.email || !user.email_confirmed_at) return;
  await claimGuestTicketsByEmail(db, user.id, user.email);
}

async function getCanonicalProfileContact(db: SupabaseClient, user: User) {
  const { data: profile } = await db
    .from("profiles")
    .select("full_name, email")
    .eq("id", user.id)
    .maybeSingle();
  return {
    name: (profile?.full_name as string | null) || (user.user_metadata?.full_name as string) || null,
    email: (profile?.email as string | null) || user.email || "",
  };
}

async function syncUserTicketEmail(db: SupabaseClient, user: User, email: string) {
  if (!email) return;
  await db.from("support_tickets").update({ email }).eq("user_id", user.id).neq("email", email);
}

/** What D1 saved of these cases and Supabase does not have yet (docs/infra/estados-primero-d1.md). */
const comoEstan = async <T extends Record<string, unknown>>(casos: T[]) => (areaWasFirst("estados") ? (await import("@/lib/account/estados-primero")).casesNow(casos) : casos);

/** What this account wrote to support that Supabase does not have yet (docs/infra/soporte-primero-d1.md). */
const enEspera = async (db: SupabaseClient, userId: string) => (sealedFirst("support") ? (await import("@/lib/support/soporte-primero")).supportWaiting(db, userId) : null);

// GET /api/support — the logged-in user's tickets.
// GET /api/support?id=… — one of THEIR tickets + its message thread.
export async function GET(req: Request) {
  const supa = await createClient();
  const user = await safeGetUser(supa);
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  // La cuenta cerrada y el segundo paso se miran igual que en los números de la cuenta, con su mismo interruptor.
  const negada = await cuentaQueNoLee("estadisticas", req);
  if (negada) return negada;

  const db = createAdminClient();
  const id = new URL(req.url).searchParams.get("id");

  const espera = await enEspera(db, user.id);
  if (id) {
    const abierto = espera?.opened.find((o) => o.ticket.id === id.toLowerCase());
    if (abierto) return NextResponse.json({ ticket: abierto.ticket, messages: await firmarAdjuntos(db, abierto.messages) }, { headers: { "Cache-Control": "no-store" } });
    await claimGuestTickets(db, user);
    const contact = await getCanonicalProfileContact(db, user);
    if (contact.email && contact.email !== user.email) {
      await claimGuestTicketsByEmail(db, user.id, contact.email);
    }
    await syncUserTicketEmail(db, user, contact.email);
    const { data: ticket } = await db.from("support_tickets").select("*").eq("id", id).eq("user_id", user.id).single();
    if (!ticket) return NextResponse.json({ error: mensajeDeError(req, { es: "Ticket no encontrado", en: "Ticket not found" }) }, { status: 404 });
    const { data: messages } = await db
      .from("support_ticket_messages")
      .select("*")
      .eq("ticket_id", id)
      .order("created_at", { ascending: true });
    const current = await withCurrentSupportNames(db, ticket ? [ticket] : [], messages ?? []);
    const casos = await comoEstan(current.tickets);
    return NextResponse.json({ ticket: (espera?.now(casos) ?? casos)[0] ?? null, messages: await firmarAdjuntos(db, [...current.messages, ...espera?.written(id) ?? []]) }, { headers: { "Cache-Control": "no-store" } });
  }

  const selectUserTickets = () => db
    .from("support_tickets")
    .select("*")
    .eq("user_id", user.id)
    .order("last_reply_at", { ascending: false, nullsFirst: false })
    .order("created_at", { ascending: false });

  const { data: existingTickets } = await selectUserTickets();
  if ((existingTickets?.length ?? 0) > 0) {
    const current = await withCurrentSupportNames(db, existingTickets ?? []);
    const casos = await comoEstan(current.tickets);
    return NextResponse.json({ tickets: espera?.all(casos) ?? casos }, { headers: { "Cache-Control": "no-store" } });
  }

  await claimGuestTickets(db, user);
  const contact = await getCanonicalProfileContact(db, user);
  if (contact.email && contact.email !== user.email) {
    await claimGuestTicketsByEmail(db, user.id, contact.email);
  }
  await syncUserTicketEmail(db, user, contact.email);

  const { data } = await selectUserTickets();
  const current = await withCurrentSupportNames(db, data ?? []);
  const casos = await comoEstan(current.tickets);
  return NextResponse.json({ tickets: espera?.all(casos) ?? casos }, { headers: { "Cache-Control": "no-store" } });
}

// POST /api/support — the user replies in one of THEIR ticket threads.
export async function POST(req: Request) {
  const rl = await enforceRateLimit(req, "support-reply", 10, 60_000);
  if (rl) return rl;

  const supa = await createClient();
  const user = await safeGetUser(supa);
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });

  const sent = await req.json() as Enviado;
  if (!sent.ticketId) return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  // "Solved" or "not solved" goes after what they had written and still waits.
  if (sealedFirst("support") && sent.action && !await (await import("@/lib/contact/first")).settleItem(String(sent.ticketId), "support")) return sinGuardar(req);
  if (areaWasFirst("estados")) {
    if (sent.action === "confirm" || sent.action === "reopen") return estadoPrimero(req, user, sent);
    // What was done with the case goes before what is written now. If it cannot be sent, this is saved all the same: it is the last word of the person.
    await settleArea("estados", [String(sent.ticketId).toLowerCase()], true);
  }
  return sealedFirst("support") && !sent.action ? respuestaPrimero(req, user, sent) : contestar(req, user, sent);
}

const sinGuardar = (req: Request) => NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos guardar el cambio. Inténtelo de nuevo.", en: "We could not save the change. Please try again." }) }, { status: 503 });
/** What the account writes in its case, saved first in the encrypted base (docs/infra/soporte-primero-d1.md). What does not have its key, or is not clearly right, as always. */
async function respuestaPrimero(req: Request, user: User, sent: Enviado): Promise<Response> {
  const usual = () => contestar(req, user, sent), ticketId = String(sent.ticketId).toLowerCase(), key = sendKey(sent.sendKey);
  const body = limitTrimmedText(sent.body, SUPPORT_MESSAGE_MAX_LENGTH), attachments = adjuntosValidos(sent.attachments, ticketId);
  if (!key || exceedsTrimmedLength(sent.body, SUPPORT_MESSAGE_MAX_LENGTH) || (!body && !attachments.length)) return usual();
  const r = await (await import("@/lib/support/soporte-primero")).replyFirst(user.id, { key, ticketId, body, attachments, name: (user.user_metadata?.full_name as string) || null }, usual);
  if ("response" in r) return r.response;
  if ("error" in r) return r.error.hint === "invalid_text" ? noSePuedeGuardar(req) : r.error.code === "22023" ? otroMensaje(req) : r.error.code === "P0002" ? noEsta(req) : !r.error.code ? sinGuardar(req) : respuestaDeFallo(req, "support", r.error);
  const db = createAdminClient();
  // Its files are shown when their links can be made; the message is saved all the same.
  const [message] = await firmarAdjuntos(db, [r.message]).catch(() => [r.message]);
  if (r.audit) despuesDeResponder(r.audit(db, req), "support.reply:audit");
  return NextResponse.json({ ok: true, message, status: r.status });
}

const noEsta = (req: Request) => NextResponse.json({ error: mensajeDeError(req, { es: "Ticket no encontrado", en: "Ticket not found" }) }, { status: 404 });
const noSePuedeGuardar = (req: Request) => NextResponse.json({ error: mensajeDeError(req, INVALID_TEXT_MESSAGE) }, { status: 400 });
const otroMensaje = (req: Request) => NextResponse.json({ error: mensajeDeError(req, { es: "No se envió el mensaje. Inténtelo de nuevo.", en: "The message was not sent. Try again." }), code: "send-key-reused" }, { status: 409 });
type Enviado = { ticketId?: string; body?: unknown; action?: unknown; attachments?: unknown; sendKey?: unknown };
/** "It is solved" and "it is not", without anything written, change only the state of the case: D1 saves it first (docs/infra/estados-primero-d1.md). With a text, as always. */
async function estadoPrimero(req: Request, user: User, sent: Enviado): Promise<Response> {
  const { caseAct, changeState } = await import("@/lib/account/estados-primero");
  const id = String(sent.ticketId).toLowerCase(), actor = user.id.toLowerCase(), key = sendKey(sent.sendKey), confirma = sent.action === "confirm";
  const sinTexto = !sent.body, puede = confirma || (sinTexto && !!key);
  const r = await changeState("cases", actor, id, puede ? (row) => (confirma
    ? row.last_reply_at ? caseAct(actor, id, { action: "confirm", seen: String(row.last_reply_at) }) : null
    : caseAct(actor, id, { action: "reopen", key: key!, content: replyDigest(REOPEN_TEXT, [], true) })) : null, () => contestar(req, user, sent));
  if (r instanceof Response) return r;
  if (!r) return sinGuardar(req);
  const status = confirma ? "resolved" : "in_progress";
  if (!r.again) despuesDeResponder(auditUserAction(createAdminClient(), req, {
    actorUserId: user.id, actorRole: "user", action: confirma ? "support.confirm_resolved" : "support.reopen", entityTable: "support_tickets", entityId: id, entityOwnerUserId: user.id,
    beforeData: { status: r.before.status }, afterData: { status, user_confirmed: confirma },
  }), confirma ? "support.confirm:audit" : "support.reopen:audit");
  return NextResponse.json({ ok: true });
}

async function contestar(req: Request, user: User, { ticketId: pedido, body, action, attachments, sendKey: sentKey }: Enviado) {
  const ticketId = String(pedido);
  const db = createAdminClient();
  // Las dos consultas son independientes: en serie sumaban dos viajes a la base
  // antes de siquiera guardar el mensaje.
  const [{ data: ticket }, contact] = await Promise.all([
    db.from("support_tickets").select("*").eq("id", ticketId).eq("user_id", user.id).single(),
    getCanonicalProfileContact(db, user),
  ]);
  if (!ticket) return NextResponse.json({ error: mensajeDeError(req, { es: "Ticket no encontrado", en: "Ticket not found" }) }, { status: 404 });

  const now = new Date().toISOString();
  const senderName = contact.name || ticket.name || null;
  if (contact.email && ticket.email !== contact.email) {
    despuesDeResponder(
      db.from("support_tickets").update({ email: contact.email }).eq("id", ticketId) as unknown as Promise<unknown>,
      "support.sync-email",
    );
  }
  if (exceedsTrimmedLength(body, SUPPORT_MESSAGE_MAX_LENGTH)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: `El mensaje supera ${SUPPORT_MESSAGE_MAX_LENGTH} caracteres. Acórtelo o divídalo en dos mensajes.`, en: `The message is over ${SUPPORT_MESSAGE_MAX_LENGTH} characters. Shorten it or split it into two messages.` }) }, { status: 400 });
  }
  const safeBody = limitTrimmedText(body, SUPPORT_MESSAGE_MAX_LENGTH);

  // CONFIRM — the user agrees the ticket is resolved (finalizes it).
  if (action === "confirm") {
    await db.from("support_tickets").update({ user_confirmed: true, status: "resolved" }).eq("id", ticketId);
    despuesDeResponder(auditUserAction(db, req, {
      actorUserId: user.id,
      actorRole: "user",
      action: "support.confirm_resolved",
      entityTable: "support_tickets",
      entityId: ticketId,
      entityOwnerUserId: user.id,
      beforeData: { status: ticket.status },
      afterData: { status: "resolved", user_confirmed: true },
    }), "support.confirm:audit");
    return NextResponse.json({ ok: true });
  }

  // With the key of the send (docs/infra/envio-una-vez.md) a second tap or a retry is the same message: null, as before.
  const key = sendKey(sentKey);
  const once = async (input: { body: string; attachments?: ReturnType<typeof adjuntosValidos>; reopen?: boolean }) => {
    const saved = key ? await replyOnce(db, { side: "account", sender: user.id, key, ticketId, name: senderName, ...input }) : null;
    if (!saved) return null;
    if (saved.data) return { data: saved.data, failed: null };
    if (keyOfAnotherMessage(saved.error)) return { data: null, failed: otroMensaje(req) };
    if (saved.error?.code === "P0002") return { data: null, failed: noEsta(req) };
    return { data: null, failed: respuestaDeFallo(req, "support", saved.error) };
  };

  // REOPEN — the problem persists; the SAME thread goes back to "En proceso"
  // (never a new ticket) and the inbox is notified.
  if (action === "reopen") {
    const reason = safeBody || REOPEN_TEXT;
    const saved = await once({ body: reason, reopen: true });
    if (saved?.failed) return saved.failed;
    if (saved?.data?.replayed) return NextResponse.json({ ok: true });
    if (!saved) {
      await db.from("support_tickets").update({ status: "in_progress", user_confirmed: false, last_reply_at: now, last_reply_role: "user" }).eq("id", ticketId);
      await db.from("support_ticket_messages").insert({
        ticket_id: ticketId, sender_role: "user", sender_id: user.id, sender_name: senderName, body: reason,
      });
    }
    despuesDeResponder(auditUserAction(db, req, {
      actorUserId: user.id,
      actorRole: "user",
      action: "support.reopen",
      entityTable: "support_tickets",
      entityId: ticketId,
      entityOwnerUserId: user.id,
      beforeData: { status: ticket.status },
      afterData: { status: "in_progress", user_confirmed: false },
    }), "support.reopen:audit");
    return NextResponse.json({ ok: true });
  }

  // Otherwise: a normal reply message (texto, adjuntos o ambos).
  const adjuntos = adjuntosValidos(attachments, ticketId);
  if (!safeBody && !adjuntos.length) return NextResponse.json({ error: mensajeDeError(req, { es: "Escriba un mensaje.", en: "Write a message." }) }, { status: 400 });
  const saved = await once({ body: safeBody, attachments: adjuntos });
  if (saved?.failed) return saved.failed;
  if (saved?.data?.replayed) {
    const [message] = await firmarAdjuntos(db, [saved.data.message]);
    return NextResponse.json({ ok: true, message, status: saved.data.status });
  }
  const { data: filaGuardada, error: msgErr } = saved ? { data: saved.data.message, error: null } : await db.from("support_ticket_messages").insert({
    ticket_id: ticketId, sender_role: "user", sender_id: user.id, sender_name: senderName, body: safeBody,
    ...(adjuntos.length ? { attachments: adjuntos } : {}),
  }).select("*").single();
  const [savedMessage] = filaGuardada ? await firmarAdjuntos(db, [filaGuardada]) : [filaGuardada];
  if (msgErr) return respuestaDeFallo(req, "support", msgErr);

  // A user reply re-opens a resolved ticket into "En proceso" (same thread).
  const nextStatus = saved ? saved.data.status : ticket.status === "resolved" ? "in_progress" : ticket.status;
  if (!saved) await db.from("support_tickets").update({ status: nextStatus, user_confirmed: false, last_reply_at: now, last_reply_role: "user" }).eq("id", ticketId);

  // El correo a la bandeja de soporte (una llamada HTTP a Brevo, ~0,5-1,7 s) y
  // la auditoría no pintan nada en pantalla: salen del camino de la respuesta
  // para que enviar un mensaje sea inmediato.
  //
  // Y va UNO POR RÁFAGA, no uno por mensaje: si quien habló de último ya era la
  // persona, el equipo ya tiene el aviso de este hilo y tres mensajes seguidos
  // aclarando lo mismo mandaban tres correos. En cuanto el equipo responde, el
  // siguiente mensaje vuelve a avisar. Es el mismo criterio que el chat directo
  // ya usa con los mensajes sin leer.
  // Sin correo al buzón: el ticket pasa a «en proceso» con última respuesta del
  // usuario y eso es exactamente lo que cuenta el contador de Soporte del panel.

  despuesDeResponder(auditUserAction(db, req, {
    actorUserId: user.id,
    actorRole: "user",
    action: "support.reply",
    entityTable: "support_tickets",
    entityId: ticketId,
    entityOwnerUserId: user.id,
    beforeData: { status: ticket.status },
    afterData: { status: nextStatus, last_reply_role: "user" },
    metadata: { message_length: safeBody.length, attachments: adjuntos.length },
  }), "support.reply:audit");

  return NextResponse.json({ ok: true, message: savedMessage, status: nextStatus });
}
