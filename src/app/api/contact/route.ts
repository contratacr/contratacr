export const runtime = "nodejs";

import { NextRequest, NextResponse } from "next/server";
import { mensajeDeError } from "@/lib/api-errors";
import { correoValido, escaparHtml } from "@/lib/email/escape";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createClient } from "@/lib/supabase/server";
import { personAtDoor, safeGetUser } from "@/lib/supabase/get-user";
import { rechazoEnIngles, validateUpload, IMAGE_KINDS, DOC_KINDS } from "@/lib/upload-validation";
import { cleanImageUpload } from "@/lib/media/clean-image-upload";
import { brandedEmailDocument, sendBrevoEmail } from "@/lib/email/send";
import { notifyUserTicketCreated, supportTicketCreatedAutoMessage } from "@/lib/support-notify";
import { supportTicketRef } from "@/lib/support-ticket";
import { LONG_TEXT_MAX_LENGTH, NAME_MAX_LENGTH, SHORT_TEXT_MAX_LENGTH, limitTrimmedText } from "@/lib/text-limits";
import { auditUserAction } from "@/lib/audit/user-action";
import { writeSourceColumns } from "@/lib/security/write-guard";
import { keyOfAnotherMessage, sendKey } from "@/lib/direct-chat/envio";
import { sealedFirst } from "@/lib/contact/parts";
import { caseDigest, INVALID_TEXT_MESSAGE, openCaseOnce } from "@/lib/support/envio";

// ALL of the app's automated email goes through BREVO (the contratacr.com domain is
// verified there → SPF/DKIM pass → good deliverability), via the shared
// `sendBrevoEmail` helper. Zoho stays only as a HUMAN mailbox for
// soporte@contratacr.com (a person can read/reply there manually) — the app never
// sends through it. From-address is the verified @contratacr.com domain.
const SUPPORT_TO = "soporte@contratacr.com";
type SupportLocale = "es" | "en";

function normalizeLocale(value?: string | null): SupportLocale {
  return value === "en" ? "en" : "es";
}

function localeFromRequest(req: NextRequest, submittedLocale?: string | null): SupportLocale {
  if (submittedLocale === "en" || submittedLocale === "es") return submittedLocale;
  const referer = req.headers.get("referer");
  if (referer) {
    try {
      const path = new URL(referer).pathname;
      if (path === "/en" || path.startsWith("/en/")) return "en";
      return "es";
    } catch { /* ignore malformed referers */ }
  }
  return normalizeLocale(req.headers.get("accept-language")?.toLowerCase().startsWith("en") ? "en" : "es");
}

/* ─── Parse FormData from request ─── */
async function parseRequest(req: NextRequest) {
  const contentType = req.headers.get("content-type") ?? "";
  let name = "", email = "", subject = "", message = "", topic = "", locale = "", key: unknown = null, from: unknown = null;
  const fileAttachments: { filename: string; content: Buffer; contentType: string }[] = [];

  if (contentType.includes("multipart/form-data")) {
    const fd = await req.formData();
    name    = (fd.get("name")    as string) ?? "";
    email   = (fd.get("email")   as string) ?? "";
    subject = (fd.get("subject") as string) ?? "";
    message = (fd.get("message") as string) ?? "";
    topic   = (fd.get("topic")   as string) ?? "";
    locale  = (fd.get("locale")  as string) ?? "";
    key     = fd.get("sendKey");
    from    = fd.get("from");
    for (const file of fd.getAll("attachments") as File[]) {
      if (file && file.size > 0) {
        fileAttachments.push({
          filename: file.name,
          content: Buffer.from(await file.arrayBuffer()),
          contentType: file.type || "application/octet-stream",
        });
      }
    }
  } else {
    const body = await req.json();
    ({ name = "", email = "", subject = "", message = "", topic = "", locale = "" } = body);
    key = body.sendKey;
    from = body.from;
  }

  return {
    name: limitTrimmedText(name, NAME_MAX_LENGTH),
    email: limitTrimmedText(email, SHORT_TEXT_MAX_LENGTH),
    subject: limitTrimmedText(subject, SHORT_TEXT_MAX_LENGTH),
    message: limitTrimmedText(message, LONG_TEXT_MAX_LENGTH),
    topic: limitTrimmedText(topic, SHORT_TEXT_MAX_LENGTH),
    locale: limitTrimmedText(locale, SHORT_TEXT_MAX_LENGTH),
    key: sendKey(key),
    business: from === "business",
    fileAttachments,
  };
}

/* ─── HTML email body ─── */
function buildHtml(name: string, email: string, subject: string, message: string, filenames: string[]) {
  return brandedEmailDocument({
    title: "Nuevo mensaje de soporte — ContrataCR",
    bodyHtml: `
        <h1 style="font-size:20px;line-height:1.3;margin:0 0 16px">Nuevo mensaje de soporte</h1>
        <table style="width:100%;border-collapse:collapse;margin-bottom:20px;">
          <tr>
            <td style="padding:8px 0;color:#6b7280;font-size:13px;width:80px;">De:</td>
            <td style="padding:8px 0;font-weight:600;color:#111827;">${escaparHtml(name || "Sin nombre")} &lt;${escaparHtml(email)}&gt;</td>
          </tr>
          <tr>
            <td style="padding:8px 0;color:#6b7280;font-size:13px;">Asunto:</td>
            <td style="padding:8px 0;color:#111827;">${escaparHtml(subject)}</td>
          </tr>
          ${filenames.length > 0 ? `
          <tr>
            <td style="padding:8px 0;color:#6b7280;font-size:13px;">Archivos:</td>
            <td style="padding:8px 0;color:#009FD9;">${filenames.map(escaparHtml).join(", ")}</td>
          </tr>` : ""}
        </table>
        <hr style="border:none;border-top:1px solid #f3f4f6;margin:16px 0;"/>
        <div style="font-size:14px;color:#374151;line-height:1.7;white-space:pre-wrap;">${message.replace(/</g, "&lt;").replace(/>/g, "&gt;")}</div>
        <hr style="border:none;border-top:1px solid #f3f4f6;margin:24px 0 16px;"/>
        <p style="font-size:12px;color:#9ca3af;margin:0;">Responda directamente a este correo para contestar al usuario.</p>`,
  });
}

/* ─── Send the new-ticket notification to the support inbox via Brevo ─── */
async function sendInboxEmail(
  name: string, email: string, subject: string, message: string,
  fileAttachments: { filename: string; content: Buffer; contentType: string }[],
  eventKey?: string,
): Promise<boolean> {
  const r = await sendBrevoEmail({
    to: SUPPORT_TO, purpose: "support", eventKey,
    replyTo: correoValido(email) || undefined, // so a human reply from the inbox goes to the requester
    subject: `[Soporte] ${subject}`,
    html: buildHtml(name, email, subject, message, fileAttachments.map((f) => f.filename)),
    attachments: fileAttachments.map((f) => ({ name: f.filename, content: f.content.toString("base64") })),
  });
  return r.ok;
}

/* ─── Persist as an admin support ticket + seed the thread's first message ─── */
type SavedSupportTicket = {
  id: string;
  created_at?: string | null;
  case_number?: number | string | null;
};
/** `reused`: the key came with another case. `replayed`: this case was already open. */
/** `waits`: saved, and Supabase does not have it yet: its number and its e-mail are of when it arrives. */
/** `invalid`: it has something that cannot be saved. */
type TicketResult = { ticket: SavedSupportTicket | null; reused?: boolean; waits?: true; invalid?: true };
const NOT_SAVED: TicketResult = { ticket: null };

/** «Mi negocio» is opened by whoever has it, and by the active members of the team of someone who has it. */
async function opensBusiness(admin: ReturnType<typeof createAdminClient>, userId: string) {
  const has = async (id: string) => (await admin.rpc("pro_private_work_tools_enabled", { p_actor: id })).data === true;
  if (await has(userId)) return true;
  const { data } = await admin.from("pro_company_members").select("owner_id").eq("member_user_id", userId).eq("active", true).limit(5);
  for (const row of data ?? []) if (await has(row.owner_id as string)) return true;
  return false;
}

async function saveTicket(req: NextRequest, name: string, email: string, subject: string, message: string, topic: string | undefined, locale: SupportLocale, send: { key: string; content: string } | null, files: boolean, business: boolean): Promise<TicketResult> {
  try {
    let userId: string | null = null;
    try {
      const supa = await createClient();
      userId = (await personAtDoor(supa)).person?.id ?? null;
    } catch { /* guest — no session */ }
    const admin = createAdminClient();
    // Written from «Mi negocio» by someone who can open it: the case is marked here, never by what the screen says,
    // so those cases can be given priority if that space is ever charged for. Same list and thread as every other.
    if (business && userId && await opensBusiness(admin, userId)) topic = "pro";
    const audit = (id: string) => auditUserAction(admin, req, {
      actorUserId: userId,
      actorRole: userId ? "user" : "guest",
      action: "support.ticket_create",
      entityTable: "support_tickets",
      entityId: id,
      entityOwnerUserId: userId,
      afterData: { subject, topic: topic || null, email, has_account: !!userId },
      metadata: { message_length: message.length, locale },
    });
    if (send) {
      const input = {
        ...send, userId, reply: supportTicketCreatedAutoMessage(locale),
        case: { name: name || null, email, subject, message, topic: topic || null, ...writeSourceColumns(req) },
      };
      const usual = () => openCaseOnce(admin, input);
      // With SUPPORT_D1_WRITE it is saved first in the encrypted base (docs/infra/soporte-primero-d1.md).
      const opened = sealedFirst("support") ? await (await import("@/lib/support/soporte-primero")).openCaseFirst(input, { locale, files }, usual) : await usual();
      if (opened && "waits" in opened) return { ticket: null, waits: true };
      if (opened) {
        if (opened.error?.hint === "invalid_text") return { ticket: null, invalid: true };
        if (keyOfAnotherMessage(opened.error)) return { ticket: null, reused: true };
        if (opened.error || !opened.data) { console.error("[contact] ticket once:", opened.error?.message); return NOT_SAVED; }
        if (!opened.data.replayed) await audit(opened.data.case.id);
        return { ticket: opened.data.case };
      }
    }
    const now = new Date().toISOString();
    let { data: ticket, error } = await admin
      .from("support_tickets")
      .insert({ user_id: userId, name: name || null, email, subject, message, topic: topic || null, last_reply_at: now, last_reply_role: "user", ...writeSourceColumns(req) })
      .select("id, created_at, case_number")
      .single();
    if (error && /created_source|created_app|created_supabase|column|schema cache|PGRST204|could not find/i.test(error.message)) {
      ({ data: ticket, error } = await admin
        .from("support_tickets")
        .insert({ user_id: userId, name: name || null, email, subject, message, topic: topic || null, last_reply_at: now, last_reply_role: "user" })
        .select("id, created_at, case_number")
        .single());
    }
    if (error) { console.error("[contact] ticket insert:", error.message); return NOT_SAVED; }
    // Seed the conversation thread with the user's first message plus the one-time
    // support acknowledgement. Keep last_reply_role as "user" so admin queues still
    // treat the new ticket as needing attention.
    if (ticket?.id) {
      const { error: msgErr } = await admin.from("support_ticket_messages").insert([
        {
          ticket_id: ticket.id,
          sender_role: "user",
          sender_id: userId,
          sender_name: name || null,
          body: message,
        },
        {
          ticket_id: ticket.id,
          sender_role: "admin",
          sender_name: "Soporte ContrataCR",
          body: supportTicketCreatedAutoMessage(locale),
        },
      ]);
      if (msgErr) console.error("[contact] ticket messages insert:", msgErr.message);
      await audit(ticket.id);
    }
    return { ticket };
  } catch (e) {
    console.error("[contact] ticket insert:", e);
    return NOT_SAVED;
  }
}

/* ─── Route handler ─── */
async function resolveRequester(input: { name: string; email: string }) {
  try {
    const supa = await createClient();
    const { person: user } = await personAtDoor(supa);
    if (!user) return input;

    const admin = createAdminClient();
    const { data: profile } = await admin
      .from("profiles")
      .select("full_name, email")
      .eq("id", user.id)
      .maybeSingle();
    // D1 has no name or e-mail: when the profile lacks one, the accounts server says it, as before.
    const account = user.live ?? (profile?.full_name && profile?.email ? null : await safeGetUser(supa));

    return {
      name: limitTrimmedText(profile?.full_name || (account?.user_metadata?.full_name as string) || input.name, NAME_MAX_LENGTH),
      email: limitTrimmedText(profile?.email || account?.email || input.email, SHORT_TEXT_MAX_LENGTH),
    };
  } catch {
    return input;
  }
}

export async function POST(req: NextRequest) {
  const rl = await enforceRateLimit(req, "contact", 5, 60_000);
  if (rl) return rl;
  try {
    const parsed = await parseRequest(req);
    const { subject, message, topic, fileAttachments } = parsed;
    const locale = localeFromRequest(req, parsed.locale);
    const { name, email } = await resolveRequester({ name: parsed.name, email: parsed.email });

    if (!email || !subject || !message) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Faltan campos requeridos", en: "Required fields are missing." }) }, { status: 400 });
    }

    const totalAttachmentBytes = fileAttachments.reduce((total, file) => total + file.content.length, 0);
    if (totalAttachmentBytes > 3.7 * 1024 * 1024) {
      return NextResponse.json({ ok: false, error: mensajeDeError(req, { es: "Los archivos juntos son muy pesados. Use menos archivos o archivos más livianos.", en: "The files are too large together. Use fewer or lighter files." }) }, { status: 400 });
    }

    // What the person sent, before the files are cleaned: a retry sends the same.
    const send = parsed.key ? { key: parsed.key, content: caseDigest({ subject, message, topic, files: fileAttachments }) } : null;

    // Validate EVERY attachment by magic bytes — safe images OR PDF only (no SVG /
    // scripts / executables), 4 MB each — before saving or emailing anything.
    for (const f of fileAttachments) {
      const check = validateUpload(f.content, {
        allow: [...IMAGE_KINDS, ...DOC_KINDS],
        maxBytes: 4 * 1024 * 1024,
        allowLabel: "JPG, PNG, WEBP, AVIF, HEIC/HEIF, GIF o PDF",
      });
      if (!check.ok) {
        return NextResponse.json({ ok: false, error: mensajeDeError(req, { es: check.error, en: rechazoEnIngles(check.motivo, 4 * 1024 * 1024, "JPG, PNG, WEBP, AVIF, HEIC/HEIF, GIF or PDF") }) }, { status: 400 });
      }
      // Privacy: strip EXIF/GPS/XMP from image attachments before they are emailed (fail closed). PDFs untouched.
      const cleaned = cleanImageUpload(check.kind, f.content);
      if (!cleaned.ok) {
        return NextResponse.json({ ok: false, error: mensajeDeError(req, cleaned.text), code: cleaned.code }, { status: 400 });
      }
      f.content = cleaned.bytes;
    }

    // Record the ticket in the admin panel (primary record), then notify the support
    // inbox by email — via Brevo. Even if the email can't be sent, the ticket is
    // already saved and shows in the admin panel.
    const { ticket: ticketSaved, reused, waits, invalid } = await saveTicket(req, name, email, subject, message, topic, locale, send, fileAttachments.length > 0, parsed.business);
    if (waits) return NextResponse.json({ ok: true });
    if (invalid) return NextResponse.json({ ok: false, error: mensajeDeError(req, INVALID_TEXT_MESSAGE) }, { status: 400 });
    if (reused) {
      return NextResponse.json({ ok: false, code: "send-key-reused", error: mensajeDeError(req, { es: "No pudimos registrar su mensaje. Intente de nuevo.", en: "We could not save your message. Try again." }) }, { status: 409 });
    }
    // El ticket ES el registro y el contador de Soporte en el panel es el aviso.
    // El correo al buzón queda para dos casos: cuando el caso trae ADJUNTOS
    // —el ticket no los guarda, solo viajan en el correo— y cuando el guardado
    // falló, porque entonces el caso no aparecería en ninguna pantalla.
    const sent = (fileAttachments.length > 0 || !ticketSaved)
      ? await sendInboxEmail(name, email, subject, message, fileAttachments,
        // The same case is one e-mail, also when a retry asks for it again.
        ticketSaved ? `support-inbox:${ticketSaved.id}` : send ? `support-inbox:${send.key}:${send.content.slice(0, 32)}` : undefined)
      : false;
    if (ticketSaved) {
      await notifyUserTicketCreated({
        toEmail: email,
        locale,
        ticketRef: supportTicketRef(ticketSaved.id, ticketSaved.created_at, ticketSaved.case_number),
      });
    }

    if (!ticketSaved && !sent) {
      return NextResponse.json({
        ok: false,
        error: mensajeDeError(req, { es: "No pudimos registrar su mensaje. Intente de nuevo en unos minutos.", en: "We could not save your message. Try again in a few minutes." }),
      }, { status: 503 });
    }

    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[contact] error:", err);
    return NextResponse.json({
      ok: false,
      error: mensajeDeError(req, { es: "Error al enviar el mensaje. Intente de nuevo en unos minutos.", en: "The message could not be sent. Try again in a few minutes." }),
    }, { status: 500 });
  }
}
