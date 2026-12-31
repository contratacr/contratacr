import {appointmentNotificationData, isAppointmentNotification} from './pro/appointment-notification';
import {appointmentReminderData, isAppointmentReminder} from './pro/appointment-reminder-notification';
import {isPaymentPlanClientNotification, paymentPlanClientData} from './pro/payment-plan-client-notification';
import { avisoDeRegla, esAvisoDeRegla } from "@/lib/publications/avisos-texto";
import { serviceSuggestionEditorLink } from "@/lib/service-suggestion-request";
// Maps each notification to the role context and dashboard target it belongs to.
// One account can receive client, professional, support, and account notifications
// in the same stream, so routing and per-panel filtering must stay explicit.
export type NotificationLinkInput = {
  type: string;
  data?: {
    link?: string;
    version?: unknown;
    request_id?: unknown;
    action?: unknown;
    suggestion_decision?: string | null;
    category_id?: string | null;
    project_id?: string | null;
    conversation_id?: string | null;
    activity_id?: string | null;
    job_id?: string | null;
    application_id?: string | null;
    professional_id?: string | null;
    activity_type?: string | null;
    content_id?: string | null;
    place_slug?: unknown;
    no_se_guardo?: unknown;
    /** A notice of the round of the publications (publications/avisos-texto.ts): its button says what to do there. */
    regla?: unknown;
  } | null;
};

export type NotificationContext = "professional" | "client" | "support" | null;

// Solo tipos que el app genera hoy. `new_project` le llega al PROFESIONAL de
// la categoria; `project_cancelled` (autocierre) y las respuestas de soporte, a
// quien publico. Las citas de Pro usan tipos propios por destinatario; los
// tipos antiguos de citas, propuestas, postulaciones y seguir se retiraron.
const PRO_TYPES = new Set([
  "pro_appointment_provider",
  "pro_appointment_reminder_provider",
  "review_received",
  "quote_accepted",
  "quote_declined",
  "new_project",
  "new_job",
]);

const CLIENT_TYPES = new Set([
  "pro_appointment_client",
  "pro_appointment_reminder_client",
  "pro_payment_plan_client",
  "project_cancelled",
]);

export function notificationContext(type: string): NotificationContext {
  if (type === "support_reply") return "support";
  if (PRO_TYPES.has(type)) return "professional";
  if (CLIENT_TYPES.has(type)) return "client";
  return null;
}

export function notificationInMode(type: string, mode: "use" | "offer"): boolean {
  const ctx = notificationContext(type);
  if (ctx === "professional") return mode === "offer";
  if (ctx === "client") return mode === "use";
  return true;
}

function remapClientLink(link: string): string {
  return link
    // Las citas se borraron: un aviso viejo de «Mis citas» abre «Mis proyectos».
    .replace("/dashboard/cliente?tab=bookings", "/dashboard/profesional?tab=sent_projects")
    .replace("/dashboard/cliente?tab=projects", "/dashboard/profesional?tab=sent_projects")
    .replace("/dashboard/cliente?tab=saved", "/dashboard/profesional?tab=saved")
    .replace("/dashboard/cliente?tab=notifications", "/dashboard/profesional?tab=notifications")
    .replace("/dashboard/cliente?tab=soporte", "/dashboard/profesional?tab=soporte");
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const withoutLocale = (link: string) => link.replace(/^\/(?:es|en)(?=\/|$)/, "") || "/";

/**
 * A stored link to a whole board opens the item the notice is about. The board of requests ignored `?project=`, and the
 * board of jobs only read `?job=` on its first paint, so an open board stayed where it was. Null = the link is fine.
 */
function exactItem(n: NotificationLinkInput): string | null {
  const [path, query = ""] = withoutLocale(n.data?.link ?? "").split("#")[0].split("?");
  const id = (value: unknown) => (typeof value === "string" && UUID.test(value) ? value : null);
  const board = !n.data?.link || path === "/solicitudes" || path === "/proyectos" || path === "/empleos";
  if (!board) return null;
  if (n.type === "new_project") {
    const project = id(n.data?.project_id);
    return project ? `/solicitudes/${project}` : null;
  }
  if (n.type === "new_job") {
    const job = id(n.data?.job_id) ?? id(new URLSearchParams(query).get("job"));
    return job ? `/empleos/${job}` : null;
  }
  return null;
}

function withTargetParams(link: string, data?: NotificationLinkInput["data"]): string {
  if (!data?.project_id) return link;
  // The address already is that request, or a conversation: nothing to add.
  if (/^\/(?:solicitudes|proyectos)\/[^/?#]+/.test(withoutLocale(link)) || /^\/mensajes(?:[/?#]|$)/.test(withoutLocale(link))) return link;
  const [base, hash = ""] = link.split("#");
  const [path, query = ""] = base.split("?");
  const params = new URLSearchParams(query);
  if (data.project_id) params.set("project", data.project_id);
  const qs = params.toString();
  const target = qs ? `${path}?${qs}` : path;
  return hash ? `${target}#${hash}` : target;
}

function withLocale(link: string, locale: string): string {
  const safeLocale = locale === "en" ? "en" : "es";
  // Los enlaces guardados de otra época empiezan por /es/: hoy el español va sin
  // prefijo, así que /es/ se quita y /en/ se pone solo si se lee en inglés.
  if (link.startsWith("/es/") || link.startsWith("/en/")) {
    return link.replace(/^\/(es|en)\//, safeLocale === "en" ? "/en/" : "/");
  }
  // El español va SIN prefijo: «/es/…» respondía 308 y cada toque en una
  // notificación hacía un viaje de más (9-oct-2026).
  if (link.startsWith("/")) return safeLocale === "en" ? `/en${link}` : link;
  return link;
}

/** Reservation notices saved before the link named the business: with several, the screen opened the first one. */
function withItsBusiness(link: string, data: NotificationLinkInput["data"]): string {
  const slug = data?.place_slug;
  return typeof slug === "string" && slug && !link.includes("?") ? `${link}?lugar=${encodeURIComponent(slug)}` : link;
}

function withReviewTarget(link: string): string {
  const [base, hash = ""] = link.split("#");
  const [path, query = ""] = base.split("?");
  const params = new URLSearchParams(query);
  params.set("tab", "resenas");
  return `${path}?${params.toString()}#${hash || "resenas"}`;
}

export const APPROVED_SUGGESTION_LINK = "/dashboard/profesional?mode=offer&tab=services&focus=services";

export function notificationHref(n: NotificationLinkInput, _role?: string, locale = "es"): string {
  if (isAppointmentReminder(n.type)) {
    const data = appointmentReminderData(n.data);
    if (!data) return notificationsCenterHref(locale);
    const tab = n.type === 'pro_appointment_reminder_provider' ? 'pro_agenda' : 'appointments';
    return withLocale(`/dashboard/profesional?tab=${tab}&citaSolicitud=${encodeURIComponent(data.request_id)}`, locale);
  }
  if (isPaymentPlanClientNotification(n.type)) {
    const data = paymentPlanClientData(n.data);
    if (!data) return notificationsCenterHref(locale);
    return withLocale(`/dashboard/profesional?tab=appointments&citaSolicitud=${encodeURIComponent(data.request_id)}`, locale);
  }
  if (isAppointmentNotification(n.type)) {
    const data = appointmentNotificationData(n.data);
    if (!data) return notificationsCenterHref(locale);
    const tab = n.type === 'pro_appointment_provider' ? 'pro_agenda' : 'appointments';
    return withLocale(`/dashboard/profesional?tab=${tab}&citaSolicitud=${encodeURIComponent(data.request_id)}`, locale);
  }
  // Also repair stored approvals that still point to the notifications panel.
  if (n.type === "suggestion_approved" || (n.type === "support_reply" && n.data?.suggestion_decision === "approved")) {
    return withLocale(n.data?.category_id ? serviceSuggestionEditorLink(n.data.category_id) : APPROVED_SUGGESTION_LINK, locale);
  }
  const exact = exactItem(n);
  if (exact) return withLocale(exact, locale);
  // "//host" and "/\host" leave the site: only paths of the app.
  if (n.data?.link && /^\/(?![/\\])/.test(n.data.link)) {
    const link = n.type === "review_received" ? withReviewTarget(n.data.link) : n.type === "dir_reservation_received" ? withItsBusiness(n.data.link, n.data) : n.data.link;
    return withLocale(withTargetParams(remapClientLink(link), n.data), locale);
  }

  let href: string;
  switch (n.type) {
    case "direct_message":
      href = n.data?.conversation_id ? `/mensajes?conversation=${encodeURIComponent(String(n.data.conversation_id))}` : "/mensajes";
      break;

    case "new_job":
      // Abre ESA vacante, no la lista: el aviso dice «Abre el empleo».
      href = n.data?.job_id ? `/empleos?job=${encodeURIComponent(String(n.data.job_id))}` : "/empleos";
      break;

    case "new_project":
    case "project_cancelled":
      href = "/solicitudes";
      break;

    case "counterparty_account_deleted":
    case "support_reply":
      href = "/dashboard/profesional?tab=soporte";
      break;

    case "invita_proyecto":
      href = "/publicar-solicitud";
      break;

    case "completa_perfil":
      href = "/dashboard/profesional?mode=offer&tab=completion";
      break;

    // Neither is a step of that list: each opens where it is done.
    case "pide_resenas":
      href = "/dashboard/profesional?mode=offer&share=reviews";
      break;

    case "agrega_precio":
      // The first service without a price, scrolled to its price field.
      href = "/dashboard/profesional?mode=offer&tab=services&focus=servicePrice";
      break;

    default:
      href = "/dashboard/profesional?tab=notifications";
  }

  return withLocale(withTargetParams(href, n.data), locale);
}

const NON_NAVIGABLE_TYPES = new Set([
  "suggestion_rejected",
]);

export function notificationActionHref(n: NotificationLinkInput, role?: string, locale = "es"): string | null {
  if (isAppointmentReminder(n.type) && !appointmentReminderData(n.data)) return null;
  if (isAppointmentNotification(n.type) && !appointmentNotificationData(n.data)) return null;
  if (NON_NAVIGABLE_TYPES.has(n.type)) return null;
  return notificationHref(n, role, locale);
}

export function notificationsCenterHref(locale = "es"): string {
  return withLocale("/notificaciones", locale);
}

/** Short notices that Notificaciones opens in a card, on the spot, instead of another screen. */
export const NOTICES_IN_A_CARD: ReadonlySet<string> = new Set([
  "resena_google",
  "verification_approved",
  "verification_pending",
  "suggestion_approved",
  "suggestion_rejected",
  "counterparty_account_deleted",
]);

/**
 * Where a tapped push lands: the SAME place its entry in Notificaciones opens. A notice that opens in a card goes to the
 * list with that card up; one without its own screen, to the list.
 */
export function notificationPushHref(n: NotificationLinkInput, locale = "es", notificationId?: string | null): string {
  const center = notificationsCenterHref(locale);
  if (NOTICES_IN_A_CARD.has(n.type)) return notificationId ? `${center}?aviso=${encodeURIComponent(notificationId)}` : center;
  const href = notificationActionHref(n, undefined, locale);
  if (!href) return center;
  const url = new URL(href, "https://contratacr.com");
  if (url.origin !== "https://contratacr.com" || url.searchParams.get("tab") === "notifications") return center;
  return `${url.pathname}${url.search}${url.hash}`;
}

/** Name the actual destination, including historical notifications. */
export function notificationActionLabel(n: NotificationLinkInput, role?: string, locale = "es"): string | null {
  const href = notificationActionHref(n, role, locale);
  if (!href) return null;
  const url = new URL(href, "https://contratacr.com");
  const tab = url.searchParams.get("tab");
  if (tab === "notifications" || /\/notificaciones$/.test(url.pathname)) return null;
  const en = locale === "en";
  const label = (es: string, english: string) => en ? english : es;
  if (n.data?.no_se_guardo) return label("Abrir", "Open");
  if (esAvisoDeRegla(n.data?.regla)) return avisoDeRegla(n.data.regla, null, en).boton;
  if (isAppointmentNotification(n.type) || isAppointmentReminder(n.type)) return label("Ver cita", "View appointment");
  if (n.type === "counterparty_account_deleted") return label("Contactar soporte", "Contact support");
  if (n.type === "agrega_precio") return label("Agregar un precio", "Add a price");
  if (n.type === "pide_resenas") return label("Pedir reseñas", "Ask for reviews");
  if (n.type === "completa_perfil") return label("Completar mi perfil", "Complete my profile");
  if (n.type === "invita_proyecto") return label("Publicar una solicitud", "Post a request");
  if (n.type === "quote_accepted" || n.type === "quote_declined") return label("Ver la cotización", "View the quote");
  if (n.type === "review_received") return label("Ver reseña", "View review");
  // Postularse a un empleo (migración 660): el empleador abre al postulante y
  // quien se postuló, su postulación.
  if (n.type === "job_application" || ((n.type === "job_application_status") && tab === "jobs")) return label("Ver postulante", "View applicant");
  if (n.type === "job_application_status") return label("Ver mi postulación", "View my application");
  if (n.type === "dir_review_received") return label("Ver reseñas", "View reviews");
  if (n.type === "dir_review_replied") return label("Ver la respuesta", "View the reply");
  if (n.type === "dir_message_received" || n.type === "dir_quote_received") return label("Abrir conversación", "Open conversation");
  if (n.type === "dir_reservation_received") return label("Ver reservas", "View reservations");
  if (n.type === "dir_listing_request_received") return label("Ver solicitudes", "View requests");
  if (n.type.startsWith("verification")) return label("Revisar verificación", "Review verification");
  if (n.type === "suggestion_approved" || n.data?.suggestion_decision === "approved") return n.data?.category_id ? label("Completar servicio", "Complete service") : label("Ver servicios", "View services");
  if (tab === "soporte" || /\/soporte(?:\/|$)/.test(url.pathname)) return label("Abrir soporte", "Open support");
  if (n.type === "direct_message" || /\/mensajes(?:\/|$)/.test(url.pathname)) return label("Abrir conversación", "Open conversation");
  if (/\/(?:solicitudes|proyectos)(?:\/|$)/.test(url.pathname)) return label("Ver solicitud", "View request");
  if (/\/empleos(?:\/|$)/.test(url.pathname)) return label("Ver empleo", "View job");
  if (/\/promociones(?:\/|$)/.test(url.pathname)) return label("Ver promoción", "View promotion");
  if (/\/profesionales\//.test(url.pathname)) return label("Ver perfil", "View profile");
  if (tab === "notifications" || /\/notificaciones$/.test(url.pathname)) return null;
  return label("Abrir mi panel", "Open my dashboard");
}
