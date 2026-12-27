import { refreshAreas, writeArea } from "@/lib/data-d1";
import { readAllAdminRows } from "@/lib/admin/read-all-rows";
import { withCurrentSupportNames } from "@/lib/support/current-names";
import { NextResponse } from "next/server";
import { getSupportAdmin as getApiAdmin } from "@/lib/moderation/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { notifyUserOfReply } from "@/lib/support-notify";
import { SUPPORT_MESSAGE_MAX_LENGTH, exceedsTrimmedLength, limitTrimmedText } from "@/lib/text-limits";
import { avisar, empujarGuardado } from "@/lib/notifications/avisar";
import { avisar as senalar } from "@/lib/realtime/emitir";
import { buildSupportCloseMessage, supportCloseReason } from "@/lib/support/close-reasons";
import { adjuntosValidos } from "@/lib/support/adjuntos";
import { firmarAdjuntos } from "@/lib/support/firmar-adjuntos";
import { keyOfAnotherMessage, sendKey } from "@/lib/direct-chat/envio";
import { replyOnce } from "@/lib/support/envio";

const STATUSES = ["open", "in_progress", "resolved"];

// GET /api/admin/support?status=… — ticket list (admin-only).
// GET /api/admin/support?id=… — one ticket + its full message thread.
export async function GET(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const db = createAdminClient();

  if (id) {
    const { data: ticket } = await db.from("support_tickets").select("*").eq("id", id).single();
    const { data: messages, error: messagesError } = await readAllAdminRows((from, to) => db
      .from("support_ticket_messages")
      .select("*")
      .eq("ticket_id", id)
      .order("created_at", { ascending: true }).order("id").range(from, to));
    if (messagesError) return NextResponse.json({ error: "No se pudo cargar el historial completo." }, { status: 500 });
    const current = await withCurrentSupportNames(db, ticket ? [ticket] : [], messages ?? []);
    return NextResponse.json({ ticket: current.tickets[0] ?? null, messages: await firmarAdjuntos(db, current.messages) }, { headers: { "Cache-Control": "no-store" } });
  }

  const status = url.searchParams.get("status") ?? "open";
  let q = db.from("support_tickets").select("*").order("last_reply_at", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false });
  if (STATUSES.includes(status)) q = q.eq("status", status);
  const { data, error } = await readAllAdminRows((from, to) => q.order("id").range(from, to));
  if (error) return NextResponse.json({ error: "No se pudo cargar la lista completa." }, { status: 500 });

  // Per-status badge counts. "Pendientes" = open; "En proceso" awaiting a reply
  // = in_progress whose last message is the USER's. Needs-attention = both.
  const { count: pending } = await db
    .from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open");
  const { count: inProgress } = await db
    .from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "in_progress");
  const { count: awaitingReply } = await db
    .from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "in_progress").eq("last_reply_role", "user");
  const needsAttention = (pending ?? 0) + (awaitingReply ?? 0);

  const current = await withCurrentSupportNames(db, data ?? []);
  return NextResponse.json({
    tickets: current.tickets,
    openCount: needsAttention,
    needsAttention,
    counts: { open: pending ?? 0, in_progress: inProgress ?? 0, awaiting: awaitingReply ?? 0 },
  }, { headers: { "Cache-Control": "no-store" } });
}

// PATCH /api/admin/support — change ticket status (with audit). Admin-only.
export async function PATCH(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id, status, reason, note } = await req.json();
  if (!id || !STATUSES.includes(status)) {
    return NextResponse.json({ error: "Datos inválidos" }, { status: 400 });
  }
  const db = createAdminClient();
  const { data: ticket } = await db.from("support_tickets").select("*").eq("id", id).single();
  if (!ticket) return NextResponse.json({ error: "Ticket no encontrado" }, { status: 404 });

  // Cerrar exige un motivo: es lo que el usuario va a leer en el hilo.
  const cerrando = status === "resolved" && ticket.status !== "resolved";
  if (cerrando && !supportCloseReason(String(reason ?? ""))) {
    return NextResponse.json({ error: "Elija el motivo del cierre." }, { status: 400 });
  }

  // One-way flow: open→in_progress→resolved (open→resolved allowed). Never move
  // BACKWARD (in_progress/resolved → open). Reopen happens only via a new reply.
  const cur = ticket.status as string;
  const ok =
    cur === status ||
    (cur === "open" && (status === "in_progress" || status === "resolved")) ||
    (cur === "in_progress" && status === "resolved");
  if (!ok) return NextResponse.json({ error: "Transición no permitida." }, { status: 400 });

  const now = new Date().toISOString();
  const cuerpoCierre = cerrando
    ? buildSupportCloseMessage(String(reason), limitTrimmedText(note, SUPPORT_MESSAGE_MAX_LENGTH))
    : null;

  const change = db
    .from("support_tickets")
    .update({
      status,
      reviewed_at: now,
      handled_by: admin.id,
      handled_by_name: admin.fullName,
      handled_at: now,
      ...(cuerpoCierre ? { last_reply_at: now, last_reply_role: "admin", user_confirmed: false } : {}),
    })
    .eq("id", id);
  // Two taps at once: the database lets one close it, and only that one writes in the thread.
  const { data: changed, error } = await (cuerpoCierre ? change.neq("status", "resolved") : change).select("id");
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (cuerpoCierre && !changed?.length) return NextResponse.json({ ok: true });

  if (!cuerpoCierre) await refreshAreas("soporte");

  // El cierre se cuenta como cualquier respuesta de soporte: queda escrito en el
  // hilo y llega por correo y campana. Un caso que se cierra en silencio deja a
  // la persona sin saber si la leyeron.
  if (cuerpoCierre) {
    await writeArea("soporte", () => db.from("support_ticket_messages").insert({
      ticket_id: id, sender_role: "admin", sender_id: admin.id, sender_name: admin.fullName, body: cuerpoCierre,
    }));

    // Closed once per state of the case: the last answer it had when it was closed. Two taps at once read the same one, so the
    // queue of e-mails and the bell keep one. The automatic close uses the same keys.
    const cierre = `${id}:${ticket.last_reply_at ?? ticket.created_at}`;
    let panel: "cliente" | "profesional" = "cliente";
    if (ticket.user_id) {
      const { data: prof } = await db.from("profiles").select("role").eq("id", ticket.user_id).maybeSingle();
      if (prof?.role === "professional") panel = "profesional";
    }
    if (ticket.email) {
      await notifyUserOfReply({ toEmail: ticket.email, toName: ticket.name, subject: ticket.subject, body: cuerpoCierre, eventKey: `support-close:${cierre}`, hasAccount: !!ticket.user_id, panel, ticketId: id, topic: ticket.topic });
    }
    if (ticket.user_id) {
      await avisar(db, {
        llave: `soporte-cierre:${cierre}`,
        user_id: ticket.user_id,
        type: "support_reply",
        title: "Caso de soporte cerrado",
        message: `Soporte cerró su caso "${ticket.subject}". Puede responder si el problema continúa.`,
        data: { link: `/dashboard/${panel}?tab=soporte&ticket=${id}`, ticketId: id, ticket_subject: ticket.subject },
      });
    }
  }

  return NextResponse.json({ ok: true });
}

// POST /api/admin/support — admin replies in the thread; emails the user. Admin-only.
export async function POST(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const { id, body, attachments, sendKey: sentKey } = await req.json();
  if (exceedsTrimmedLength(body, SUPPORT_MESSAGE_MAX_LENGTH)) {
    return NextResponse.json({ error: `La respuesta supera ${SUPPORT_MESSAGE_MAX_LENGTH} caracteres. Acórtela o divídala en dos mensajes.` }, { status: 400 });
  }
  const safeBody = limitTrimmedText(body, SUPPORT_MESSAGE_MAX_LENGTH);
  const adjuntos = id ? adjuntosValidos(attachments, id) : [];
  if (!id || (!safeBody && !adjuntos.length)) {
    return NextResponse.json({ error: "Escriba una respuesta." }, { status: 400 });
  }
  const db = createAdminClient();
  const { data: ticket } = await db.from("support_tickets").select("*").eq("id", id).single();
  if (!ticket) return NextResponse.json({ error: "Ticket no encontrado" }, { status: 404 });

  // Reply email + bell deep-link both open THIS exact ticket in the requester's
  // panel. Resolve their role so a professional lands on the pro panel, not cliente.
  let panel: "cliente" | "profesional" = "cliente";
  if (ticket.user_id) {
    const { data: prof } = await db.from("profiles").select("role").eq("id", ticket.user_id).maybeSingle();
    if (prof?.role === "professional") panel = "profesional";
  }
  const notice = {
    title: "Respuesta de soporte",
    message: `Soporte respondió a su ticket "${ticket.subject}".`,
    data: {
      link: `/dashboard/${panel}?tab=soporte&ticket=${id}`,
      ticketId: id,
      ticket_subject: ticket.subject,
    },
  };

  // An admin reply always (re)opens the ticket into "in_progress" — picking up a
  // pending one OR reopening a resolved one — in the SAME thread, never a new
  // ticket. Clears any user confirmation. With the key of the send, message, state
  // and bell are saved together and once (docs/infra/envio-una-vez.md).
  const key = sendKey(sentKey);
  const saved = key ? await writeArea("soporte", () => replyOnce(db, { side: "team", sender: admin.id, key, ticketId: id, name: admin.fullName, body: safeBody, attachments: adjuntos, notice })) : null;
  if (saved?.error) {
    if (keyOfAnotherMessage(saved.error)) return NextResponse.json({ error: "No se envió la respuesta. Inténtelo de nuevo.", code: "send-key-reused" }, { status: 409 });
    return NextResponse.json({ error: saved.error.code === "P0002" ? "Ticket no encontrado" : saved.error.message }, { status: saved.error.code === "P0002" ? 404 : 500 });
  }
  // The database saved the notice with the answer: the owner of the case hears it now, before the e-mail. Asked again it is told again,
  // in case the first time stopped here: it carries no content and the notice is still one (docs/infra/tiempo-real-do.md).
  if (saved) senalar(ticket.user_id, { tema: "avisos", que: "nuevo" });
  let messageId = saved?.data?.message.id;
  if (!messageId) {
    const now = new Date().toISOString();
    const { data: replyMessage, error: msgErr } = await db.from("support_ticket_messages").insert({
      ticket_id: id, sender_role: "admin", sender_id: admin.id, sender_name: admin.fullName, body: safeBody,
      ...(adjuntos.length ? { attachments: adjuntos } : {}),
    }).select("id").single();
    if (msgErr) return NextResponse.json({ error: msgErr.message }, { status: 500 });
    messageId = replyMessage!.id as string;
    await writeArea("soporte", () => db.from("support_tickets").update({
      status: "in_progress", user_confirmed: false,
      last_reply_at: now, last_reply_role: "admin",
      handled_by: admin.id, handled_by_name: admin.fullName, handled_at: now,
    }).eq("id", id));
  }

  // Email the user (best-effort) AND drop a tagged notification in their bell so
  // the reply also shows in their general Notifications and links to the ticket.
  if (ticket.email) {
    // `user_id` set → the requester has an account → deep-link to the exact ticket in
    // their panel; null → a guest (no panel) → "create account / sign in" path instead.
    // The e-mail carries the id of the message: a retry asks for it again and the queue does not repeat it.
    await notifyUserOfReply({ toEmail: ticket.email, toName: ticket.name, subject: ticket.subject, body: safeBody || "Le enviamos un archivo adjunto.", eventKey: `support-reply:${messageId}`, hasAccount: !!ticket.user_id, panel, ticketId: id, topic: ticket.topic });
  }
  if (ticket.user_id) {
    // Sent with a key, the notice was saved with the message (844) and only its push is missing.
    if (!saved) await avisar(db, { llave: `soporte-respuesta:${messageId}`, user_id: ticket.user_id, type: "support_reply", ...notice });
    else if (!saved.data?.replayed) await empujarGuardado({ user_id: ticket.user_id, ...notice });
  }

  return NextResponse.json({ ok: true });
}
// DELETE /api/admin/support?id=… — removes a ticket and its whole thread.
export async function DELETE(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Identificador requerido." }, { status: 400 });
  const db = createAdminClient();
  const { error } = await writeArea("soporte", () => db.from("support_tickets").delete().eq("id", id));
  if (error) {
    console.error("[admin/support] delete", error.message);
    return NextResponse.json({ error: "No se pudo eliminar el caso." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, id });
}
