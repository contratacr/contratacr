import { endSentence } from "@/lib/text/sentence";
import { straightDoubleQuotes } from "@/lib/display-quotes";
import { avisoDeRegla, esAvisoDeRegla } from "@/lib/publications/avisos-texto";
import { detenidoTexto, esNoSeGuardo, noSeGuardoTexto } from "@/lib/notifications/no-se-guardo-texto";
import { textoCompletarPerfil, type FaltaDelPerfil } from "@/lib/notifications/completar-perfil-texto";
import {appointmentNotificationCopy, isAppointmentNotification} from './pro/appointment-notification';
import {appointmentReminderCopy, isAppointmentReminder} from './pro/appointment-reminder-notification';
import {isPaymentPlanClientNotification, paymentPlanClientCopy} from './pro/payment-plan-client-notification';
import { getAllCategories, getCategoryLabel } from "./data/categories";
import { formatBusinessName, formatPersonDisplayName } from "./display-name";
import { vistaPreviaDeMensaje } from "./direct-chat/vista-previa";

// Los avisos nuevos de citas de Pro tienen tipos propios. Las citas antiguas,
// las propuestas, las postulaciones,
// seguir y las cotizaciones enviadas dentro del app salieron del producto: sus
// tipos se retiran de aqui y los avisos viejos que queden en la base se pintan
// con el texto guardado en la fila (la rama por defecto).
export const TRANSLATED_NOTIFICATION_TYPES = new Set([
  "pro_appointment_provider",
  "pro_appointment_client",
  "pro_appointment_reminder_provider",
  "pro_appointment_reminder_client",
  "pro_payment_plan_client",
  "review_received",
  // The client answered a quote by its link (migration 950, quote-answers.ts).
  "quote_accepted",
  "quote_declined",
  "new_project",
  "new_job",
  "project_cancelled",
  "support_reply",
  "verification",
  "verification_approved",
  "verification_pending",
  "verification_rejected",
  "verification_reverted",
  "verification_appeal_received",
  "verification_outreach",
  "suggestion_approved",
  "suggestion_rejected",
  "direct_message",
  "counterparty_account_deleted",
  // Los dos de bienvenida (5-oct-2026): mismo texto para todos, en su idioma.
  "invita_proyecto",
  "completa_perfil",
  "resena_google",
  // Empujones al profesional (9-oct-2026).
  "pide_resenas",
  "agrega_precio",
  // «Agregar mi empresa» decided by the team (2026-11-27, place-request-notice.ts).
  "place_request_published",
  "place_request_rejected",
  // Owner tools of the directory (Yelp parity, migrations 580/581; in-app only).
  "dir_review_received",
  "dir_review_replied",
  "dir_message_received",
  "dir_quote_received",
  "dir_reservation_received",
  // Requests on vehicle/property listings (migration 598; in-app only).
  "dir_listing_request_received",
]);

type NotificationCopyInput = {
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown> | null;
};

type NotificationLocale = "es" | "en";

const TITLES: Record<string, Record<NotificationLocale, string>> = {
  quote_accepted: { es: "Aceptaron su cotización", en: "Your quote was accepted" },
  quote_declined: { es: "Respondieron su cotización", en: "Your quote was answered" },
  review_received: { es: "Nueva reseña recibida", en: "New review received" },
  new_project: { es: "Nueva solicitud", en: "New request" },
  new_job: { es: "Nueva vacante", en: "New job" },
  project_cancelled: { es: "Solicitud cancelada", en: "Request cancelled" },
  support_reply: { es: "Respuesta de soporte", en: "Support reply" },
  verification: { es: "Actualización de verificación", en: "Verification update" },
  verification_approved: { es: "¡Su identidad fue verificada!", en: "Your identity was verified!" },
  verification_pending: { es: "Su verificación está en revisión", en: "Your verification is under review" },
  verification_rejected: { es: "Su verificación no fue aprobada", en: "Your verification was not approved" },
  verification_reverted: { es: "Su verificación fue actualizada", en: "Your verification was updated" },
  verification_appeal_received: { es: "Nueva apelación de verificación", en: "New verification appeal" },
  suggestion_approved: { es: "El servicio que sugirió ya está disponible", en: "The service you suggested is now available" },
  suggestion_rejected: { es: "Sugerencia rechazada", en: "Suggestion rejected" },
  place_request_published: { es: "Su negocio ya está en ContrataCR", en: "Your business is on ContrataCR" },
  place_request_rejected: { es: "Solicitud de negocio no aprobada", en: "Business request not approved" },
  dir_review_received: { es: "Nueva reseña de su negocio", en: "New review of your business" },
  dir_review_replied: { es: "El negocio respondió su reseña", en: "The business replied to your review" },
  dir_quote_received: { es: "Nueva solicitud de cotización", en: "New quote request" },
  direct_message: { es: "Nuevo mensaje", en: "New message" },
  verification_outreach: { es: "Terminemos su verificación", en: "Let's finish your verification" },
  counterparty_account_deleted: { es: "Cuenta eliminada", en: "Account deleted" },
  invita_proyecto: { es: "¿Necesita a alguien?", en: "Need someone?" },
  completa_perfil: { es: "Complete su perfil", en: "Complete your profile" },
  pide_resenas: { es: "Pida sus primeras reseñas", en: "Ask for your first reviews" },
  resena_google: { es: "¿Nos deja una reseña?", en: "Would you leave us a review?" },
  agrega_precio: { es: "Agregue un precio de referencia", en: "Add a reference price" },
};

function normalizeLegacyNotificationText(value: string): string {
  const legacyMarkerCount = (text: string) => {
    const markerCodePoints = new Set([195, 194, 226]);
    return Array.from(text).reduce(
      (count, char) => count + (markerCodePoints.has(char.codePointAt(0) ?? -1) ? 1 : 0),
      0,
    );
  };
  if (legacyMarkerCount(value) === 0) return value;
  const bytes: number[] = [];
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code > 255) return value;
    bytes.push(code);
  }
  try {
    const decoded = new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
    return legacyMarkerCount(decoded) < legacyMarkerCount(value) ? decoded : value;
  } catch {
    return value;
  }
}


function stringData(data: Record<string, unknown> | null | undefined, ...keys: string[]): string {
  for (const key of keys) {
    const value = data?.[key];
    if (typeof value === "string" && value.trim()) return normalizeLegacyNotificationText(value).trim();
    if (typeof value === "number" && Number.isFinite(value)) return String(value);
  }
  return "";
}


function firstMatch(message: string, patterns: RegExp[]): RegExpMatchArray | null {
  for (const pattern of patterns) {
    const match = message.match(pattern);
    if (match) return match;
  }
  return null;
}

function quotedValue(message: string): string {
  return message.match(/["“]([^"”]+)["”]/)?.[1]?.trim() ?? "";
}

function splitReason(message: string, data?: Record<string, unknown> | null) {
  const structured = stringData(data, "review_reason", "cancel_reason", "reason");
  const match = message.match(/\s+(?:Motivo|Reason):\s*([\s\S]+)$/i);
  const legacyReason = (match?.[1] ?? "")
    .trim()
    .replace(/\s*\.?\s*(?:Puedes apelar desde tu panel|Puede apelar desde su panel|You can appeal from your panel|Revisa tu panel para ver el detalle|Revise su panel para ver el detalle|Revisa su panel para ver el detalle|Check your panel for details)\.?\s*$/i, "")
    .trim()
    .replace(/\.$/, "");
  return {
    message: match ? message.slice(0, match.index).trim() : message,
    reason: structured || legacyReason,
  };
}

function appendReason(message: string, reason: string, locale: NotificationLocale) {
  if (!reason) return message;
  return `${message} ${locale === "en" ? "Reason" : "Motivo"}: ${reason}`;
}

/** Día y hora de la reserva tal como la eligió el cliente (hora de Costa Rica): "23 de diciembre, 7:00 p. m.". */
function reservationWhen(day: string, time: string, locale: NotificationLocale) {
  const hour = /^\d{2}:\d{2}/.exec(time)?.[0];
  const en = locale === "en";
  const date = new Date(`${day}T${hour ?? "12:00"}:00Z`);
  if (!day || Number.isNaN(date.getTime())) return [day, time].filter(Boolean).join(" ");
  return new Intl.DateTimeFormat(en ? "en-US" : "es-CR", {
    day: "numeric", month: "long", ...(hour ? { hour: "numeric", minute: "2-digit", hour12: true } as const : {}), timeZone: "UTC",
  }).format(date);
}

/** Notices whose Spanish title is written with the notice itself. */
const TITULOS_EN: Record<string, string> = {
  proposal_received: "New proposal", project_proposal_accepted: "The client chose you", project_proposal_declined: "Request closed",
  job_application: "New application", job_application_status: "Update on your job or application",
};

/**
 * Job notices in English. The row keeps the Spanish text written by the database (migrations 660 and 775) or by
 * aviso-de-cierre.ts; here it is rebuilt from the data and, when the data has no job title, from that text.
 * Returns null for a text it does not recognise: the stored one is shown then.
 */
function jobNoticeEn(type: string, message: string, data?: Record<string, unknown> | null): { title: string; message: string } | null {
  const text = message.trim();
  const dataTitle = stringData(data, "job_title");
  const job = (found?: string) => {
    const name = dataTitle || (found ?? "").trim().replace(/^["“]|["”]$/g, "");
    return name && !/^(?:su|este) empleo$/i.test(name) ? `"${name}"` : "";
  };
  const person = (found: string) => (/^una persona$/i.test(found.trim()) ? "Someone" : found.trim());

  if (type === "job_application") {
    const applied = text.match(/^(.+?) se postuló a ([\s\S]+)\.$/);
    if (!applied) return null;
    return { title: "New application", message: `${person(applied[1])} applied to ${job(applied[2]) || "your job"}.` };
  }

  const withdrew = text.match(/^(.+?) retiró su postulación a ([\s\S]+)\.$/);
  if (withdrew) return { title: "Application withdrawn", message: `${person(withdrew[1])} withdrew their application to ${job(withdrew[2]) || "your job"}.` };

  const sent = text.match(/^(?:Su|Tu) postulación a ([\s\S]+) fue enviada\. Le avisaremos cuando cambie de estado\.$/);
  if (sent) return { title: "Application sent", message: `Your application to ${job(sent[1]) || "this job"} was sent. We will let you know when its status changes.` };

  const STATUS_ES: Record<string, string> = {
    "volvió a Recibida": "submitted", "está en revisión": "reviewing", "fue preseleccionada": "shortlisted",
    "fue descartada": "rejected", "fue aceptada para el puesto": "hired", "fue actualizada": "",
  };
  const STATUS_EN: Record<string, string> = {
    submitted: "is back to Received", reviewing: "is in review", shortlisted: "was shortlisted",
    rejected: "was not selected", hired: "was accepted for the position",
  };
  const changed = text.match(new RegExp(`^(?:Su|Tu) postulación a ([\\s\\S]+) (${Object.keys(STATUS_ES).join("|")})\\.$`));
  if (changed) {
    const status = STATUS_ES[changed[2]] || stringData(data, "status");
    return { title: "Update on your application", message: `Your application to ${job(changed[1]) || "this job"} ${STATUS_EN[status] ?? "was updated"}.` };
  }

  const closed = text.match(/^(["“][\s\S]+["”]) ya no recibe postulaciones\. La suya sigue guardada\.$/);
  if (closed) return { title: "The job has closed", message: `${job(closed[1])} is no longer accepting applications. Yours is still saved.` };

  const deleted = text.match(/^(["“][\s\S]+["”]) ya no está disponible\. Su postulación se borró, con los documentos que envió\.$/);
  if (deleted) return { title: "The job was deleted", message: `${job(deleted[1])} is no longer available. Your application was deleted, with the documents you sent.` };

  const published = text.match(/^(["“][\s\S]+["”]) ya se puede ver en Empleos\.$/);
  if (published) return { title: "Your job is published", message: `${job(published[1])} is now visible in Jobs.` };

  const needsChange = text.match(/^(["“][\s\S]+?["”]) necesita un cambio\. Motivo: ([\s\S]*)$/);
  if (needsChange) return { title: "Your job was not published", message: `${job(needsChange[1])} needs a change. Reason: ${needsChange[2].trim()}` };

  return null;
}

function localizedTitle(type: string, locale: NotificationLocale, fallback: string) {
  return TITLES[type]?.[locale] ?? ({ en: TITULOS_EN[type], es: undefined })[locale] ?? normalizeLegacyNotificationText(fallback);
}

function legacyOr(message: string, fallback: string) {
  return message.trim() || fallback;
}

function notificationCopy(notification: NotificationCopyInput, locale: string) {
  if (isAppointmentReminder(notification.type)) return appointmentReminderCopy(notification.data, locale);
  if (isAppointmentNotification(notification.type)) return appointmentNotificationCopy(notification.data, locale);
  if (isPaymentPlanClientNotification(notification.type)) return paymentPlanClientCopy(notification.data, locale);
  const language: NotificationLocale = locale === "en" ? "en" : "es";
  const en = language === "en";
  const data = notification.data;
  const normalizedMessage = normalizeLegacyNotificationText(notification.message);
  const title = localizedTitle(notification.type, language, notification.title);
  if (esAvisoDeRegla(data?.regla)) { const { title, message } = avisoDeRegla(data.regla, stringData(data, "nombre"), en); return { title, message }; }
  if (esNoSeGuardo(data?.detenido)) return detenidoTexto(data.detenido, stringData(data, "nombre") || null, en);
  if (esNoSeGuardo(data?.no_se_guardo)) return noSeGuardoTexto(data.no_se_guardo, stringData(data, "nombre") || null, en);

  if (notification.type === "counterparty_account_deleted") {
    const person = normalizedMessage.match(/^(.+?) eliminó su cuenta de ContrataCR\./)?.[1]
      || normalizedMessage.match(/^(.+?) deleted their ContrataCR account\./)?.[1];
    return { title, message: en
      ? `${person || "This person"} deleted their ContrataCR account. Your conversation is no longer available. You do not need to do anything. If you need help, contact support.`
      : `${person || "Esta persona"} eliminó su cuenta de ContrataCR. La conversación ya no está disponible. No necesita hacer nada. Si necesita ayuda, contacte a soporte.` };
  }

  if (notification.type === "invita_proyecto") {
    return { title, message: en
      ? "Post what you need and professionals answer you."
      : "Publique lo que necesita y los profesionales le responden." };
  }
  if (notification.type === "resena_google") {
    // La base guarda el texto en español (invitacion-resena-google.ts).
    return { title, message: en
      ? "A Google review helps more people find ContrataCR. It takes less than a minute."
      : "Una reseña en Google ayuda a que más personas encuentren ContrataCR. Tarda menos de un minuto." };
  }
  if (notification.type === "pide_resenas") {
    return { title, message: en
      ? "Ask clients you have worked with for a review. Your panel has a message ready to share on WhatsApp."
      : "Pida una reseña a clientes con los que ya trabajó. En su panel tiene un mensaje listo para compartir por WhatsApp." };
  }
  if (notification.type === "agrega_precio") {
    return { title, message: en
      ? "It will appear as \"From ₡…\" to guide clients. The final price may vary depending on the job."
      : "Se mostrará como \"Desde ₡…\" para orientar a los clientes. El precio final puede variar según el trabajo." };
  }
  if (notification.type === "completa_perfil") {
    // Lo que faltaba al registrarse (18-nov-2026); los avisos viejos no lo traen.
    const faltan = (Array.isArray(notification.data?.faltan) ? notification.data.faltan : [])
      .filter((f: unknown): f is FaltaDelPerfil => f === "foto" || f === "descripcion" || f === "servicios");
    return { title, message: textoCompletarPerfil(faltan.length > 0 ? faltan : ["foto", "descripcion", "servicios"], en ? "en" : "es") };
  }

  if (notification.type === "verification_outreach") {
    // La base guarda el texto en tú ("Te enviamos..."); la app habla de usted (19-nov-2026).
    return { title, message: en
      ? "We emailed you the steps to verify your identity."
      : "Le enviamos al correo los pasos para verificar su identidad." };
  }
  if (notification.type === "quote_accepted" || notification.type === "quote_declined") {
    if (!en) return { title, message: notification.message };
    const name = stringData(data, "client_name") || "Your client", quote = stringData(data, "quote_title"), which = quote ? ` "${quote}"` : "";
    return { title, message: notification.type === "quote_accepted" ? `${name} accepted the quote${which}.` : `Your client is not interested in the quote${which}.` };
  }
  if (notification.type === "review_received") {
    const legacy = firstMatch(normalizedMessage, [
      /^(.+?) te dej[oó] una rese[nñ]a de ([\d.,]+) estrellas\.$/i,
      /^(.+?) left you a ([\d.,]+)-star review\.$/i,
    ]);
    const client = stringData(data, "client_name") || legacy?.[1] || (en ? "A client" : "Un cliente");
    const rawRating = data?.rating;
    const rating = typeof rawRating === "number" && Number.isFinite(rawRating)
      ? new Intl.NumberFormat(en ? "en-US" : "es-CR", { maximumFractionDigits: 1 }).format(rawRating)
      : stringData(data, "rating") || legacy?.[2] || "";
    return { title, message: en ? `${client} left you a ${rating || "new"}-star review.` : `${client} le dejó una reseña de ${rating || "nuevas"} estrellas.` };
  }

  // Propuesta estructurada a una solicitud (migración 650): quién y para qué solicitud.
  if (notification.type === "proposal_received" && stringData(data, "proposal_id")) {
    const project = stringData(data, "project_title") || quotedValue(normalizedMessage);
    const who = stringData(data, "professional_name") || (en ? "A professional" : "Un profesional");
    return { title, message: en ? `${who} sent you a proposal${project ? ` for "${project}"` : ""}. Compare it on your request.` : `${who} le envió una propuesta${project ? ` para "${project}"` : ""}. Compárela en su solicitud.` };
  }

  if (["proposal_updated", "proposal_withdrawn", "proposal_accepted", "project_proposal_accepted", "project_proposal_declined"].includes(notification.type)) {
    const project = stringData(data, "project_title") || quotedValue(normalizedMessage);
    if (notification.type === "proposal_updated") return { title, message: en ? `A professional updated their reply${project ? ` to "${project}"` : ""}.` : `Un profesional actualizó su respuesta${project ? ` a "${project}"` : ""}.` };
    if (notification.type === "proposal_withdrawn" && stringData(data, "proposal_id")) {
      const who = stringData(data, "professional_name") || (en ? "A professional" : "Un profesional");
      return { title, message: en ? `${who} withdrew their proposal${project ? ` for "${project}"` : ""}.` : `${who} retiró su propuesta${project ? ` para "${project}"` : ""}.` };
    }
    if (notification.type === "proposal_withdrawn") return { title, message: en ? `A professional withdrew their reply${project ? ` to "${project}"` : ""}.` : `Un profesional retiró su respuesta${project ? ` a "${project}"` : ""}.` };
    if (notification.type === "project_proposal_declined") {
      const another = stringData(data, "proposal_outcome") === "another_selected" || /eligi[oó] otra|selected another/i.test(normalizedMessage);
      const thanks = another && stringData(data, "proposal_outcome") === "another_selected" ? (en ? " Thank you for sending your proposal." : " Gracias por enviar su propuesta.") : "";
      return { title, message: en ? `The client ${another ? "chose another professional" : "did not choose you"}${project ? ` for "${project}"` : ""}.${thanks}` : `El cliente ${another ? "eligió a otro profesional" : "no le eligió"}${project ? ` para "${project}"` : ""}.${thanks}` };
    }
    return {
      title,
      message: en
        ? `The client chose you${project ? ` for "${project}"` : ""}. Coordinate the details by message.`
        : `El cliente le eligió${project ? ` para "${project}"` : ""}. Coordinen los detalles por mensaje.`,
    };
  }

  if (en && (notification.type === "job_application" || notification.type === "job_application_status")) {
    const jobNotice = jobNoticeEn(notification.type, normalizedMessage, data);
    if (jobNotice) return jobNotice;
  }

  if (notification.type === "new_job") {
    const job = stringData(data, "job_title") || quotedValue(normalizedMessage) || (en ? "a new job" : "una vacante");
    const categoryId = stringData(data, "category_id");
    const category = categoryId ? getCategoryLabel(categoryId, language) : "";
    return {
      title,
      message: en
        ? `A job was posted: "${job}"${category ? ` in ${category}` : ""}. Open it and apply.`
        : `Publicaron "${job}"${category ? ` en ${category}` : ""}. Abra el empleo y postúlese.`,
    };
  }

  // A request that already had their proposal (projects/contar-cambio.ts).
  if (notification.type === "new_project" && ["editada", "reabierta"].includes(stringData(data, "project_action"))) {
    const project = stringData(data, "project_title") || quotedValue(normalizedMessage) || (en ? "the request" : "la solicitud");
    return stringData(data, "project_action") === "editada"
      ? { title: en ? "The client changed the request" : "El cliente cambió la solicitud", message: en ? `The client changed the details of "${project}". Check whether your proposal still stands.` : `El cliente cambió los datos de "${project}". Revise si su propuesta sigue igual.` }
      : { title: en ? "The request is open again" : "La solicitud está abierta otra vez", message: en ? `The client published "${project}" again. Your proposal is still waiting for an answer.` : `El cliente volvió a publicar "${project}". Su propuesta sigue esperando respuesta.` };
  }

  if (notification.type === "new_project") {
    const legacy = firstMatch(normalizedMessage, [
      /^Un cliente public[oó] ["“](.+?)["”] en (.+?)\.$/i,
      /^A client published ["“](.+?)["”] in (.+?)\.$/i,
    ]);
    const project = stringData(data, "project_title") || legacy?.[1] || (en ? "a new request" : "una nueva solicitud");
    const categoryId = stringData(data, "category_id");
    const category = categoryId
      ? getCategoryLabel(categoryId, language)
      : stringData(data, "category_label") || legacy?.[2] || "";
    // Solicitud con propuestas (650): se responde con una propuesta, no por WhatsApp.
    const cta = stringData(data, "contact_mode") === "proposals" ? (en ? " Send your proposal from the request." : " Envíele su propuesta desde la solicitud.") : "";
    return { title, message: en ? `A client published "${project}"${category ? ` in ${category}` : ""}.${cta}` : `Un cliente publicó "${project}"${category ? ` en ${category}` : ""}.${cta}` };
  }

  if (["project_completed", "project_cancelled", "project_deleted"].includes(notification.type)) {
    const project = stringData(data, "project_title") || quotedValue(normalizedMessage) || (en ? "the request" : "la solicitud");
    if (notification.type === "project_completed") return { title, message: en ? `The client confirmed completion of "${project}". Great work.` : `El cliente confirmó la finalización de "${project}". Buen trabajo.` };
    // The client closed it while someone was waiting for the answer (projects/route.ts).
    if (notification.type === "project_cancelled" && notification.title === "El cliente cerró la solicitud") return { title: en ? "The client closed the request" : notification.title, message: en ? `"${project}" is no longer active.` : `"${project}" ya no está activa.` };
    if (stringData(data, "project_action") === "auto_closed") return { title: en ? "We closed your request" : "Cerramos su solicitud", message: en ? `"${project}" had no activity for a while. If you still need it, you can publish it again.` : `"${project}" llevaba tiempo sin movimiento. Si todavía la necesita, puede volver a publicarla.` };
    if (stringData(data, "project_action") === "closed_unanswered") return { title: en ? "A request was closed" : "Se cerró una solicitud", message: en ? `"${project}" was closed after a month without activity.` : `La solicitud "${project}" se cerró por falta de movimiento. Ya no está activa.` };
    const deleted = notification.type === "project_deleted";
    return { title, message: en ? `The client ${deleted ? "deleted" : "cancelled"} the request "${project}". It is no longer active.` : `El cliente ${deleted ? "eliminó" : "canceló"} la solicitud "${project}". Ya no está activa.` };
  }

  if (notification.type === "support_reply") {
    const suggestionDecision = stringData(data, "suggestion_decision");
    if (suggestionDecision) {
      const service = stringData(data, "service_name") || (en ? "your suggestion" : "su sugerencia");
      const reason = stringData(data, "review_reason");
      const approved = suggestionDecision === "approved";
      const body = approved
        ? (en ? `"${service}" is now on ContrataCR. You can complete its details and add it to your profile.` : `"${service}" ya está en ContrataCR. Puede completar sus datos y agregarlo a su perfil.`)
        : (en ? `Your suggestion "${service}" was not approved.` : `Su sugerencia "${service}" no fue aprobada.`);
      return { title: localizedTitle(approved ? "suggestion_approved" : "suggestion_rejected", language, notification.title), message: appendReason(body, reason, language) };
    }
    const subject = stringData(data, "ticket_subject") || quotedValue(normalizedMessage);
    if (data?.service_clarification === true) {
      const service = quotedValue(normalizedMessage) || subject.replace(/^Aclaración del servicio: /, "");
      return { title: en ? "Tell us more about your service" : "Cuéntenos más sobre su servicio", message: en
        ? `We need a clarification to review${service ? ` "${service}"` : " your service"}. You can reply in the same case.`
        : `Necesitamos una aclaración para revisar${service ? ` "${service}"` : " su servicio"}. Puede responder en el mismo caso.` };
    }
    if (notification.title === "Caso de soporte cerrado") return { title: en ? "Support case closed" : notification.title, message: en
      ? `Support closed your case${subject ? ` "${subject}"` : ""}. You can reply if the problem continues.`
      : `Soporte cerró su caso${subject ? ` "${subject}"` : ""}. Puede responder si el problema continúa.` };
    return { title, message: en ? `Support replied to your ticket${subject ? ` "${subject}"` : ""}.` : `Soporte respondió a su ticket${subject ? ` "${subject}"` : ""}.` };
  }

  if (notification.type === "verification_approved") {
    return { title, message: en ? "We confirmed that your ID is valid and matches the official records. The Verified badge now appears on your profile and in search results." : "Confirmamos que su cédula es real y coincide con los registros oficiales. La insignia \"Verificado\" ya aparece en su perfil y en los resultados de búsqueda." };
  }

  if (notification.type === "verification_pending") {
    return { title, message: en ? "We could not automatically confirm your identity. Your case is under review and your account remains active." : "No pudimos confirmar automáticamente su identidad. Su caso quedó en revisión y su cuenta sigue activa." };
  }

  // LEGADO, y se queda: el tipo generico «verification» ya no se emite, pero
  // hay avisos guardados con el y sin este bloque quien usa el app en ingles
  // los leia en espanol. No es basura: es como se pinta la historia.
  if (notification.type === "verification") {
    const withReason = splitReason(normalizedMessage, data);
    const status = stringData(data, "verification_status", "status").toLowerCase();
    const stateText = `${status} ${withReason.message}`;
    if (/rejected|not approved|no fue aprobada/i.test(stateText)) {
      const body = en
        ? "Your identity verification was not approved. You can appeal from your panel."
        : "Su verificación de identidad no fue aprobada. Puede apelar desde su panel.";
      return { title, message: appendReason(body, withReason.reason, language) };
    }
    if (/reverted|removed|quitada|retirada/i.test(stateText)) {
      const body = en
        ? "Your verification badge was removed. Check your panel for details."
        : "Su insignia de verificación fue retirada. Revise su panel para ver el detalle.";
      return { title, message: appendReason(body, withReason.reason, language) };
    }
    if (/approved|verified|verificada|verificado/i.test(stateText)) {
      return {
        title,
        message: en
          ? "We confirmed that your ID is valid and matches the official records. The Verified badge now appears on your profile and in search results."
          : "Confirmamos que su cédula es real y coincide con los registros oficiales. La insignia \"Verificado\" ya aparece en su perfil y en los resultados de búsqueda.",
      };
    }
    if (/pending|under review|en revisi[oó]n/i.test(stateText)) {
      return {
        title,
        message: en
          ? "We could not automatically confirm your identity. Your case is under review and your account remains active."
          : "No pudimos confirmar automáticamente su identidad. Su caso quedó en revisión y su cuenta sigue activa.",
      };
    }
    return {
      title,
      message: en
        ? "Your verification status was updated. Check your panel for details."
        : "El estado de su verificación fue actualizado. Revise su panel para ver el detalle.",
    };
  }

  if (notification.type === "verification_rejected" || notification.type === "verification_reverted") {
    const withReason = splitReason(normalizedMessage, data);
    const rejected = notification.type === "verification_rejected";
    const body = rejected
      ? (en ? "Your identity verification was not approved. You can appeal from your panel." : "Su verificación de identidad no fue aprobada. Puede apelar desde su panel.")
      : (en ? "Your verification badge was removed. Check your panel for details." : "Su insignia de verificación fue retirada. Revise su panel para ver el detalle.");
    return { title, message: appendReason(body, withReason.reason, language) };
  }

  if (notification.type === "verification_appeal_received") {
    const legacy = firstMatch(normalizedMessage, [
      /^(.+?) apel[oó] su revisi[oó]n: ["“]([\s\S]+)["”]$/i,
      /^(.+?) appealed their review: ["“]([\s\S]+)["”]$/i,
    ]);
    const provider = stringData(data, "provider_name") || legacy?.[1] || (en ? "A professional" : "Un profesional");
    const appeal = stringData(data, "appeal_message") || legacy?.[2] || "";
    return { title, message: en ? `${provider} appealed their review${appeal ? `: "${appeal}"` : "."}` : `${provider} apeló su revisión${appeal ? `: "${appeal}"` : "."}` };
  }

  if (notification.type === "place_request_published" || notification.type === "place_request_rejected") {
    const place = stringData(data, "place_name") || quotedValue(normalizedMessage) || (en ? "your business" : "su negocio");
    return { title, message: notification.type === "place_request_published"
      ? (stringData(data, "link").startsWith("/dashboard/negocio")
        // «Crear mi negocio» (2026-12-09): the business is already the person's; the link opens «Mi negocio».
        ? (en ? `"${place}" is now published on ContrataCR. Manage it from "My business".` : `"${place}" ya está publicado en ContrataCR. Adminístrelo desde "Mi negocio".`)
        : (en ? `"${place}" is now published on ContrataCR. Claim it to manage its page.` : `"${place}" ya está publicado en ContrataCR. Reclámelo para administrar su ficha.`))
      : (en ? `Your request to add "${place}" was not approved. If you think this is a mistake, write to support.` : `Su solicitud para agregar "${place}" no fue aprobada. Si cree que es un error, escriba a soporte.`) };
  }

  if (notification.type === "dir_listing_request_received") {
    const listing = stringData(data, "listing_title") || quotedValue(normalizedMessage) || (en ? "your listing" : "su anuncio");
    const kind = stringData(data, "request_kind");
    const head = kind === "test_drive" ? (en ? "Test drive request" : "Solicitud de prueba de manejo") : kind === "visit" ? (en ? "Visit request" : "Solicitud de visita") : (en ? "Someone is interested" : "Alguien está interesado");
    return { title: head, message: en ? `"${listing}" received a request.` : `"${listing}" recibió una solicitud.` };
  }

  if (notification.type.startsWith("dir_") && ["dir_review_received", "dir_review_replied", "dir_message_received", "dir_quote_received", "dir_reservation_received"].includes(notification.type)) {
    const place = stringData(data, "place_name") || quotedValue(normalizedMessage) || (en ? "your business" : "su negocio");
    if (notification.type === "dir_review_received") return { title, message: en ? `"${place}" received a new review.` : `"${place}" recibió una reseña nueva.` };
    if (notification.type === "dir_review_replied") return { title, message: en ? `"${place}" replied to your review.` : `"${place}" respondió su reseña.` };
    if (notification.type === "dir_reservation_received") {
      const party = typeof data?.party_size === "number" ? data.party_size : null;
      const people = en ? "" : party === 1 ? "1 persona" : `${party ?? ""} personas`;
      const when = reservationWhen(stringData(data, "day"), stringData(data, "time"), language);
      if (data?.waitlist === true) return { title: en ? "New person on the waitlist" : "Nueva persona en la lista de espera", message: en ? `"${place}": party of ${party ?? ""} on the waitlist.` : `"${place}": ${people} en la lista de espera.` };
      return { title: en ? "New table reservation" : "Nueva reserva de mesa", message: endSentence(en ? `"${place}": reservation for ${party ?? ""}${when ? ` on ${when}` : ""}` : `"${place}": reserva para ${people}${when ? ` el ${when}` : ""}`) };
    }
    // Migration 806: who wrote and what. Entries saved before it only have the place.
    const sender = stringData(data, "sender_name");
    if (sender && notification.type === "dir_quote_received") return { title, message: en ? `${sender} asked "${place}" for a quote: ${normalizedMessage}` : `${sender} le pidió una cotización a "${place}": ${normalizedMessage}` };
    if (sender) return { title: stringData(data, "audience") === "business" ? `${formatPersonDisplayName(sender)} · ${formatBusinessName(place)}` : formatBusinessName(sender), message: vistaPreviaDeMensaje(normalizedMessage, en) };
    if (notification.type === "dir_quote_received") return { title, message: en ? `"${place}" received a quote request.` : `"${place}" recibió una solicitud de cotización.` };
    const toBusiness = stringData(data, "audience") === "business";
    return {
      title: toBusiness ? (en ? "New message from a customer" : "Nuevo mensaje de un cliente") : (en ? "New message from a business" : "Nuevo mensaje de un negocio"),
      message: toBusiness ? (en ? `"${place}" received a message.` : `"${place}" recibió un mensaje.`) : (en ? `"${place}" replied to you.` : `"${place}" le respondió.`),
    };
  }

  if (notification.type === "suggestion_approved" || notification.type === "suggestion_rejected") {
    const service = stringData(data, "service_name") || quotedValue(normalizedMessage) || (en ? "your suggestion" : "su sugerencia");
    const reason = stringData(data, "review_reason");
    const approved = notification.type === "suggestion_approved";
    const body = approved
      ? (en ? `"${service}" is now on ContrataCR. You can complete its details and add it to your profile.` : `"${service}" ya está en ContrataCR. Puede completar sus datos y agregarlo a su perfil.`)
      : (en ? `Your suggestion "${service}" was not approved.` : `Su sugerencia "${service}" no fue aprobada.`);
    return { title, message: appendReason(body, reason, language) };
  }

  // Recordatorios por inactividad. El aviso guardado ya trae el texto en
  // español; los datos (hito, título, cuántas) permiten rehacerlo en inglés.
  if (notification.type === "direct_message") {
    // Migration 806: the title is who wrote. Entries saved before it keep "Nuevo mensaje".
    const sender = stringData(data, "sender_name");
    const name = data?.sender_business === true ? formatBusinessName(sender) : formatPersonDisplayName(sender);
    return { title: name || title, message: vistaPreviaDeMensaje(normalizedMessage, en) };
  }

  // «Estudio Delta agregó un nuevo servicio: Sistemas de audio.» La base lo
  // guarda en español (migración 161); en inglés se rearma con el nombre, lo
  // que hizo y el título. Un servicio se nombra con el catálogo en inglés.
  if (notification.type === "followed_professional_activity" && en) {
    const TIPO_ES: Record<string, string> = {
      success_case: "publicó un nuevo caso de éxito",
      service: "agregó un nuevo servicio",
      offer: "publicó una nueva promoción",
      job: "publicó una nueva oportunidad de empleo",
    };
    const TIPO_EN: Record<string, string> = {
      success_case: "posted a new success story",
      service: "added a new service",
      offer: "posted a new promotion",
      job: "posted a new job opening",
    };
    const tipo = stringData(notification.data, "activity_type") ?? "";
    const accionEs = TIPO_ES[tipo] ?? "publicó una novedad";
    const [nombre, resto] = normalizedMessage.split(` ${accionEs}`);
    if (nombre && resto !== undefined) {
      const contenido = stringData(notification.data, "content_id") ?? "";
      const tituloEs = resto.replace(/^:\s*/, "").replace(/\.$/, "");
      // El aviso guarda el NOMBRE del servicio en español, no su llave: se busca
      // en el catálogo por ese nombre para decirlo en inglés.
      const servicio = tipo === "service" ? getAllCategories().find((c) => c.id === contenido || getCategoryLabel(c.id, "es") === tituloEs) : undefined;
      const tituloEn = servicio ? getCategoryLabel(servicio.id, "en") : tituloEs;
      return {
        title: tipo === "offer" ? "New promotion near you" : `New post from ${nombre}`,
        message: `${nombre} ${TIPO_EN[tipo] ?? "posted an update"}${tituloEn ? `: ${tituloEn}` : ""}.`,
      };
    }
  }

  return { title, message: legacyOr(normalizedMessage, en ? "Open the notification to see the details." : "Abra la notificación para ver los detalles.") };
}

export function localizedNotificationCopy(notification: NotificationCopyInput, locale: string) {
  const copy = notificationCopy(notification, locale);
  return { ...copy, title: straightDoubleQuotes(copy.title), message: straightDoubleQuotes(copy.message) };
}
