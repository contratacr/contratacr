import "server-only";
import { after } from "next/server";
import { getCategoryLabel } from "@/lib/data/categories";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { rutaProyecto } from "@/lib/marketplace-url";
import { avisar } from "@/lib/notifications/avisar";
import { avisarPorCorreo, type AvisoPorCorreo } from "@/lib/notifications/aviso-por-correo";
import { describeGuidedAnswers, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { projectRecipients } from "@/lib/projects/project-recipients-server";
import type { createAdminClient } from "@/lib/supabase/admin";

/**
 * A new open request reaches whoever offers that service and covers that place: bell, push and e-mail. Used by the route that
 * publishes it and by the round that looks for notices that did not go out (docs/infra/avisos-que-faltaron.md). Told twice, it
 * is one notice and one e-mail per person: both have the request in their key.
 */
export async function avisarSolicitudAProfesionales(admin: ReturnType<typeof createAdminClient>, s: {
  projectId: string; categoryId: string; ownerId: string | null | undefined; provinciaId: string | null | undefined; cantonId: string | null | undefined;
  title: string; createdAt: string | null | undefined; conPropuestas: boolean; guidedAnswers: GuidedAnswers; description: string;
}): Promise<number> {
  const recipients = await projectRecipients(s.categoryId, s.ownerId, s.provinciaId, s.cantonId);
  if (!recipients.length) return 0;
  const label = getCategoryLabel(s.categoryId);
  await avisar(admin, recipients.map((profileId) => ({
    llave: `solicitud:${s.projectId}:nueva`,
    user_id: profileId,
    type: "new_project",
    title: "Nueva solicitud",
    message: s.conPropuestas
      ? `Un cliente publicó "${s.title}" en ${label}. Envíele su propuesta desde la solicitud.`
      : `Un cliente publicó "${s.title}" en ${label}. Escríbale por WhatsApp si le interesa.`,
    data: {
      ...(s.conPropuestas ? { contact_mode: "proposals" } : {}),
      link: "/solicitudes",
      project_id: s.projectId,
      project_created_at: s.createdAt,
      project_title: s.title,
      category_id: s.categoryId,
    },
  })));
  const zona = [...new Set([getCantonById(s.cantonId ?? "")?.name, getProvinceById(s.provinciaId ?? "")?.name].filter(Boolean))].join(", ");
  after(() => avisarPorCorreo({
    destinatarios: recipients, eventId: s.projectId,
    asunto: `Nueva solicitud de ${label}${zona ? ` en ${zona}` : ""}`,
    titular: `Un cliente publicó una solicitud de ${label}${zona ? ` en ${zona}` : ""}: "${s.title}".`,
    parrafos: [
      ...(s.conPropuestas ? describeGuidedAnswers(s.categoryId, s.guidedAnswers, "es").map((fila) => `${fila.label} ${fila.value}`) : []),
      ...(s.description ? [s.description.length > 280 ? `${s.description.slice(0, 277).trimEnd()}…` : s.description] : []),
      s.conPropuestas
        ? "Si le interesa, ábrala y envíe su propuesta con precio y cuándo puede empezar. El cliente compara y elige."
        : "Si le interesa, ábralo y escríbale por WhatsApp. Responder rápido es lo que más pesa para que le elijan.",
    ],
    boton: { texto: "Ver la solicitud", ruta: rutaProyecto({ id: s.projectId, title: s.title }) },
    porQue: `Le llega porque ofrece ${label} en ContrataCR.`,
    campana: "aviso-proyecto",
  }));
  return recipients.length;
}

/** The e-mail of a quote asked to one professional. `recordatorio`: nobody answered it in two days. */
export function correoDeCotizacion(c: {
  projectId: string; professionalProfileId: string; conversationId: string; label: string; zona: string;
  respuestas: Array<{ label: string; value: string }>; description?: string | null; recordatorio?: boolean;
}): AvisoPorCorreo {
  const de = `${c.label}${c.zona ? ` en ${c.zona}` : ""}`;
  return {
    destinatarios: [c.professionalProfileId], eventId: c.recordatorio ? `${c.projectId}:recordatorio` : c.projectId,
    asunto: c.recordatorio ? `Un cliente espera su cotización de ${de}` : `Le piden una cotización de ${de}`,
    titular: c.recordatorio ? `Un cliente le pidió una cotización de ${de} y todavía no tiene respuesta.` : `Un cliente le pidió una cotización de ${de}.`,
    parrafos: [...c.respuestas.map((f) => `${f.label} ${f.value}`), ...(c.description ? [c.description] : []), "Ábrala para responderle con su precio y cuándo puede empezar."],
    boton: { texto: "Ver la solicitud", ruta: `/mensajes?conversation=${encodeURIComponent(c.conversationId)}` },
    porQue: `Le llega porque ofrece ${c.label} en ContrataCR.`,
    campana: "aviso-cotizacion",
  };
}
