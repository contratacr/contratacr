import "server-only";
import { getCategoryLabel, OTHER_CATEGORY } from "@/lib/data/categories";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { avisarVacanteAProfesionales } from "@/lib/jobs/aviso-de-vacante";
import { autorNoDisponible, duenoDeEmpleo } from "@/lib/jobs/empleador";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { avisarPorCorreo } from "@/lib/notifications/aviso-por-correo";
import { ESPERA_MS, queLeToca, sinAvisar, VENTANA_MS } from "@/lib/notifications/faltaron-reglas";
import { correoDelDia } from "@/lib/publications/correo-del-dia";
import { avisarSolicitudAProfesionales, correoDeCotizacion } from "@/lib/projects/aviso-de-solicitud";
import { describeGuidedAnswers, type GuidedAnswers } from "@/lib/projects/guided-questions";
import { createAdminClient } from "@/lib/supabase/admin";

type Fila = Record<string, unknown> & { id: string };
const texto = (v: unknown) => (typeof v === "string" ? v : "");

/**
 * The notices that did not go out (docs/infra/avisos-que-faltaron.md). The screen that publishes tells people at once; this round,
 * three times a day, looks at the last seven days and tells whoever should have been told and was not. Every notice and e-mail has the
 * publication in its key, so looking again never tells anyone twice.
 */
export async function avisosQueFaltaron(ahora = Date.now()) {
  const db = createAdminClient(), desde = new Date(ahora - VENTANA_MS).toISOString(), hasta = new Date(ahora - ESPERA_MS).toISOString();
  const avisadas = async (tipo: string, campo: string, ids: string[]) => {
    const hechas = new Set<string>();
    for (const id of ids) {
      const { data, error } = await db.from("notifications").select("id").eq("type", tipo).contains("data", { [campo]: id }).limit(1);
      if (error) throw error;
      if (data?.length) hechas.add(id);
    }
    return hechas;
  };

  const { data: empleos, error: e1 } = await db.from("job_posts")
    .select(`id, title, service_category_id, professionals!job_posts_employer_id_fkey(profile_id,is_banned,profiles(is_disabled))${await embedEmpleadorCliente("cuenta")}` as "*")
    .eq("status", "published").not("service_category_id", "is", null).gte("created_at", desde).lt("created_at", hasta).order("created_at").limit(200);
  if (e1) throw e1;
  const vacantes = ((empleos ?? []) as unknown as Fila[]).filter((j) => !autorNoDisponible(j));
  let empleosAvisados = 0;
  for (const j of sinAvisar(vacantes, await avisadas("new_job", "job_id", vacantes.map((x) => x.id)))) {
    const personas = await avisarVacanteAProfesionales({ jobId: j.id, serviceCategoryId: texto(j.service_category_id), title: texto(j.title), employerProfileId: duenoDeEmpleo(j as Parameters<typeof duenoDeEmpleo>[0]).profileId });
    if (personas) empleosAvisados++;
  }

  const { data: proyectos, error: e2 } = await db.from("projects")
    .select("id, title, description, category_id, client_id, provincia_id, canton_id, created_at, contact_mode, guided_answers, target_professional_id, profiles:client_id(is_disabled)")
    .eq("status", "open").not("category_id", "is", null).gte("created_at", desde).lt("created_at", hasta).order("created_at").limit(200);
  if (e2) throw e2;
  const todas = (proyectos ?? []) as Fila[];
  // Those of a closed account are not on the board (docs/infra/tableros-d1.md).
  const abiertas = todas.filter((p) => !(p.profiles as { is_disabled?: boolean } | null)?.is_disabled && !p.target_professional_id && p.category_id !== OTHER_CATEGORY.id);
  let solicitudesAvisadas = 0;
  for (const p of sinAvisar(abiertas, await avisadas("new_project", "project_id", abiertas.map((x) => x.id)))) {
    const personas = await avisarSolicitudAProfesionales(db, {
      projectId: p.id, categoryId: texto(p.category_id), ownerId: texto(p.client_id), provinciaId: texto(p.provincia_id) || null, cantonId: texto(p.canton_id) || null,
      title: texto(p.title), createdAt: texto(p.created_at), conPropuestas: p.contact_mode === "proposals", guidedAnswers: (p.guided_answers ?? {}) as GuidedAnswers, description: texto(p.description),
    });
    if (personas) solicitudesAvisadas++;
  }

  let cotizaciones = 0, recordatorios = 0, dia: Awaited<ReturnType<typeof correoDelDia>> | undefined;
  for (const p of todas.filter((x) => x.target_professional_id)) {
    const { data: hilo, error: e3 } = await db.from("direct_conversations").select("id, professional_profile_id, status")
      .eq("project_id", p.id).eq("professional_id", texto(p.target_professional_id)).limit(1).maybeSingle();
    if (e3) throw e3;
    if (!hilo || hilo.status !== "open") continue;
    const [respuesta, correo] = await Promise.all([
      db.from("direct_messages").select("id").eq("conversation_id", hilo.id).eq("sender_id", hilo.professional_profile_id).gte("created_at", texto(p.created_at)).limit(1),
      db.from("email_deliveries").select("created_at").like("event_key", `aviso-cotizacion:${p.id}:%`).order("created_at").limit(1),
    ]);
    if (respuesta.error ?? correo.error) throw respuesta.error ?? correo.error;
    const toca = queLeToca({ id: p.id, createdAt: texto(p.created_at), contestada: !!respuesta.data?.length }, correo.data?.[0]?.created_at as string | undefined, ahora);
    if (!toca) continue;
    // A reminder waits for tomorrow if this person already had their e-mail of the day; the first notice does not.
    if (toca === "recordatorio" && dia === undefined) dia = await correoDelDia(ahora);
    if (toca === "recordatorio" && dia?.yaHoy.has(hilo.professional_profile_id)) continue;
    const enviados = await avisarPorCorreo(correoDeCotizacion({
      projectId: p.id, professionalProfileId: hilo.professional_profile_id, conversationId: hilo.id, label: getCategoryLabel(texto(p.category_id)),
      zona: [getCantonById(texto(p.canton_id))?.name, getProvinceById(texto(p.provincia_id))?.name].filter(Boolean).join(", "),
      respuestas: describeGuidedAnswers(texto(p.category_id), p.guided_answers, "es"), description: texto(p.description), recordatorio: toca === "recordatorio",
    }));
    if (enviados) { if (toca === "correo") cotizaciones++; else { recordatorios++; await dia?.anotar(hilo.professional_profile_id, p.id, "cotizacion"); } }
  }
  return { empleosAvisados, solicitudesAvisadas, cotizaciones, recordatorios };
}
