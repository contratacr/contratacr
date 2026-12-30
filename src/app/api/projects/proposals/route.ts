import { areaWrite, settleArea, writeArea } from "@/lib/data-d1";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { respuestaDeFallo } from "@/lib/api-failure";
import { mensajeDeError } from "@/lib/api-errors";
import { enforceRateLimit } from "@/lib/rate-limit";
import { auditUserAction } from "@/lib/audit/user-action";
import { RESTRINGIDA, restriccion } from "@/lib/moderation/restriccion";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";
import { loadProjectExtras } from "@/lib/projects/proposals-server";
import { sendKey } from "@/lib/direct-chat/envio";
import { canalDeElegida } from "@/lib/projects/canal-elegida";
import { contarEleccion, contarPropuesta, sePuedeElegir } from "@/lib/projects/contar-propuesta";
import { isStartWhen, PROPOSAL_MESSAGE_MAX, PROPOSAL_PRICE_MAX } from "@/lib/projects/guided-questions";
import { refuseClosed } from "@/lib/session/closed";
import { avisar } from "@/lib/notifications/avisar";
import { rutaProyecto } from "@/lib/marketplace-url";

/**
 * Propuestas estructuradas a una solicitud (migración 650).
 *
 * POST  (profesional): manda o corrige SU propuesta: precio, rango o "necesito visitar para cotizar", cuándo puede
 *        empezar y un mensaje corto. Una por profesional y solicitud; sin límite de propuestas por solicitud.
 * PATCH (cliente):     elige una. La solicitud se cierra (in_progress, accepted_professional_id), el elegido recibe
 *        aviso y puede ver el WhatsApp del cliente, y a los demás se les avisa con cortesía que se cerró. Si ya había
 *        elegido, puede pasar a otro sin cerrarla: se le avisa a los dos.
 * PATCH (profesional, action "withdraw"): retira la suya mientras no le han elegido; puede volver a enviarla.
 *
 * Todo se escribe con el cliente de servicio después de comprobar quién es quién: las políticas que dejaban escribir
 * propuestas desde el navegador se quitaron en 650. Los avisos van al app y al teléfono; a quien no
 * puede recibirlos ahí le llega un correo (propuesta nueva, elegido).
 *
 * Con REQUESTS_D1_WRITE, la propuesta se guarda primero en D1 (docs/infra/solicitudes-d1.md, sección 12), y elegir también.
 */

type Row = Record<string, unknown>;

const UUID = /^[0-9a-f-]{36}$/i;
const sinCuentaProfesional = (req: NextRequest) => NextResponse.json({ error: mensajeDeError(req, { es: "Necesita una cuenta profesional para enviar propuestas.", en: "You need a professional account to send proposals." }) }, { status: 403 });
const conRestriccion = (req: NextRequest, r: typeof RESTRINGIDA) => NextResponse.json({ error: mensajeDeError(req, r) }, { status: r.status });
const enCamino = (req: NextRequest) => NextResponse.json({ error: mensajeDeError(req, { es: "No se pudo guardar en este momento. Inténtelo de nuevo.", en: "It could not be saved right now. Please try again." }) }, { status: 503 });
const asInt = (value: unknown) => {
  const n = typeof value === "number" ? value : typeof value === "string" ? Number(value.replace(/[^\d]/g, "")) : NaN;
  return Number.isFinite(n) && n > 0 && n <= PROPOSAL_PRICE_MAX ? Math.round(n) : null;
};

type Dicho = { mode: "price" | "range" | "visit"; price: number | null; priceMax: number | null; startWhen: string; message: string };

/** Lo que dice la propuesta, o qué le falta. */
function leerPropuesta(body: Row): Dicho | { error: { es: string; en: string }; field: string } {
  const mode = body.mode === "visit" ? "visit" : body.mode === "range" ? "range" : "price";
  const price = mode === "visit" ? null : asInt(body.price);
  const priceMax = mode === "range" ? asInt(body.priceMax) : null;
  const startWhen = body.startWhen;
  const message = typeof body.message === "string" ? body.message.replace(/\r\n/g, "\n").trim().slice(0, PROPOSAL_MESSAGE_MAX) : "";
  const falta = (es: string, en: string, field: string) => ({ error: { es, en }, field });
  if (mode !== "visit" && price === null) return falta("Escriba el precio en colones.", "Enter the price in colones.", "price");
  if (mode === "range" && (priceMax === null || priceMax <= (price ?? 0))) return falta("El precio máximo tiene que ser mayor que el mínimo.", "The maximum price must be higher than the minimum.", "priceMax");
  if (!isStartWhen(startWhen)) return falta("Elija cuándo puede empezar.", "Choose when you can start.", "startWhen");
  if (message.length < 2) return falta("Escriba un mensaje corto para el cliente.", "Write a short message for the client.", "message");
  return { mode, price, priceMax, startWhen, message };
}

const anotar = (req: NextRequest, admin: ReturnType<typeof createAdminClient>, userId: string, projectId: string, clientId: string | null, proposalId: string, updated: boolean, p: Dicho) => auditUserAction(admin, req, {
  actorUserId: userId, actorRole: "professional", action: updated ? "proposal.update" : "proposal.create",
  entityTable: "proposals", entityId: proposalId, entityOwnerUserId: clientId,
  afterData: { project_id: projectId, price: p.price, price_max: p.priceMax, needs_visit: p.mode === "visit", start_when: p.startWhen },
});

const anotarEleccion = (req: NextRequest, admin: ReturnType<typeof createAdminClient>, userId: string, projectId: string, proId: string, proposalId: string, anterior: string | null = null) => auditUserAction(admin, req, {
  actorUserId: userId, actorRole: "client", action: "project.choose_proposal", entityTable: "projects", entityId: projectId, entityOwnerUserId: userId,
  beforeData: anterior ? { status: "in_progress", accepted_professional_id: anterior } : { status: "open" }, afterData: { status: "in_progress", accepted_professional_id: proId, proposal_id: proposalId },
});

/** The WhatsApp of the chosen one, and which button goes first (canal-elegida.ts). Not with a blocked chat. */
async function conCanal(admin: ReturnType<typeof createAdminClient>, projectId: string, proId: string, whatsappHref: string | null) {
  const canal = await canalDeElegida(admin, { projectId, proId, quien: "cliente" });
  return { whatsappHref: canal === "solo_mensajes" ? null : whatsappHref, ...(canal ? { canal } : {}) };
}

export async function POST(req: NextRequest) {
  const limited = await enforceRateLimit(req, "propuesta-solicitud", 30, 3_600_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as Row;
  const projectId = String(body.projectId ?? "");
  if (!UUID.test(projectId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud inválida.", en: "Invalid request." }) }, { status: 400 });

  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Entre con su cuenta profesional para enviar una propuesta.", en: "Sign in with your professional account to send a proposal." }) }, { status: 401 });

  const admin = createAdminClient();
  const [{ data: proData }, negada] = await Promise.all([
    admin.from("professionals").select("id, profile_id, is_banned, business_name, profiles(full_name, email, is_disabled)").eq("profile_id", user.id).maybeSingle(),
    restriccion(admin, user.id),
  ]);
  const pro = proData as { id: string; profile_id: string; is_banned?: boolean | null; business_name?: string | null; profiles?: { full_name?: string | null; is_disabled?: boolean | null } | { full_name?: string | null; is_disabled?: boolean | null }[] | null } | null;
  if (!pro || pro.is_banned) return sinCuentaProfesional(req);
  if ((Array.isArray(pro.profiles) ? pro.profiles[0] : pro.profiles)?.is_disabled) return sinCuentaProfesional(req);
  if (negada) return conRestriccion(req, negada);

  const profile = Array.isArray(pro.profiles) ? pro.profiles[0] : pro.profiles;
  const proName = String(pro.business_name ?? "").trim() || String(profile?.full_name ?? "").trim() || "Un profesional";
  const dicho = leerPropuesta(body);
  if (areaWrite("solicitudes") && "message" in dicho) {
    const r = await (await import("@/lib/projects/propuesta-primero")).enviarPropuestaPrimero(admin, { ...dicho, projectId, proId: pro.id, userId: user.id, proName, key: sendKey(body.sendKey) });
    if (r === "espere") return enCamino(req);
    // The usual way gives the reason, with the account looked at again: it may have been suspended meanwhile.
    if (r === "rechazada") {
      const { data: ahora } = await admin.from("professionals").select("is_banned").eq("id", pro.id).maybeSingle();
      if (!ahora || ahora.is_banned) return sinCuentaProfesional(req);
    } else if (r) {
      await anotar(req, admin, user.id, projectId, r.clientId || null, r.proposalId, r.updated, dicho);
      return NextResponse.json({ ok: true, proposalId: r.proposalId, updated: r.updated, conversationId: r.conversationId });
    }
  }
  // What D1 saved before for this request is in the database before it is looked at.
  if (!(await settleArea("solicitudes", [projectId.toLowerCase()]))) return enCamino(req);

  const project = await loadProjectExtras(projectId);
  if (!project || project.contactMode !== "proposals") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud no recibe propuestas.", en: "This request does not take proposals." }), code: "sin_propuestas" }, { status: 404 });
  if (project.clientId === user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud es suya.", en: "This request is yours." }) }, { status: 409 });
  if (project.targetProfessionalId && project.targetProfessionalId !== pro.id) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud no encontrada.", en: "Request not found." }) }, { status: 404 });
  if (project.status !== "open") return NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya se cerró.", en: "This request is already closed." }), code: "cerrada" }, { status: 409 });

  if ("field" in dicho) return NextResponse.json({ error: mensajeDeError(req, dicho.error), field: dicho.field }, { status: 400 });
  const { mode, price, priceMax, startWhen, message } = dicho;

  const { data: existing } = await admin.from("proposals").select("id, status, withdrawn_at").eq("project_id", projectId).eq("professional_id", pro.id).maybeSingle();
  const previous = existing as { id: string; status: string; withdrawn_at?: string | null } | null;
  // One they withdrew can be sent again, as a new one, while the request is open.
  const retirada = Boolean(previous?.withdrawn_at);
  if (previous && previous.status !== "pending" && !retirada) return NextResponse.json({ error: mensajeDeError(req, { es: "Esta propuesta ya no se puede cambiar.", en: "This proposal can no longer be changed." }) }, { status: 409 });

  const fields = { price, price_max: priceMax, needs_visit: mode === "visit", start_when: startWhen, message, updated_at: new Date().toISOString() };
  let proposalId = previous?.id ?? "";
  if (previous) {
    const { error } = await writeArea("solicitudes", () => admin.from("proposals").update({ ...fields, ...(retirada ? { status: "pending", withdrawn_at: null, created_at: fields.updated_at } : {}) }).eq("id", previous.id));
    if (error?.code === "42501") return conRestriccion(req, RESTRINGIDA);
    if (error) return respuestaDeFallo(req, "projects/proposals", error);
  } else {
    const { data, error } = await writeArea("solicitudes", () => admin.from("proposals").insert({
      ...fields,
      project_id: projectId,
      professional_id: pro.id,
      status: "pending",
      professional_user_id_snapshot: user.id,
      professional_name_snapshot: proName,
    }).select("id").single());
    if (error || !data) {
      if (error?.code === "42501") return conRestriccion(req, RESTRINGIDA);
      // Dos toques seguidos: la otra ya entró. Si dice lo mismo, es esta y ya se está avisando; con otro texto, queda la primera.
      if (error?.code === "23505") {
        const { data: igual } = await admin.from("proposals").select("id, price, price_max, needs_visit, start_when, message").eq("project_id", projectId).eq("professional_id", pro.id).eq("status", "pending").maybeSingle();
        const suya = igual as Row | null, monto = (v: unknown) => v === null || v === undefined ? null : Number(v);
        if (suya && monto(suya.price) === monto(price) && monto(suya.price_max) === monto(priceMax) && suya.needs_visit === fields.needs_visit && suya.start_when === startWhen && (suya.message ?? null) === (message ?? null)) {
          return NextResponse.json({ ok: true, proposalId: String(suya.id), updated: false, conversationId: null });
        }
        return NextResponse.json({ error: mensajeDeError(req, { es: "Ya envió una propuesta a esta solicitud.", en: "You already sent a proposal to this request." }) }, { status: 409 });
      }
      return respuestaDeFallo(req, "projects/proposals", error ?? "no row", { textos: { es: "No se pudo guardar la propuesta. Inténtelo de nuevo.", en: "The proposal could not be saved. Please try again." } });
    }
    proposalId = String((data as { id: string }).id);
  }

  await anotar(req, admin, user.id, projectId, project.clientId, proposalId, Boolean(previous) && !retirada, dicho);

  const { data: titleRow } = await admin.from("projects").select("title").eq("id", projectId).maybeSingle();
  const { conversationId } = await contarPropuesta(admin, {
    ...dicho, proposalId, projectId, clientId: project.clientId, title: String((titleRow as { title?: string } | null)?.title ?? ""),
    proId: pro.id, userId: user.id, proName, updated: Boolean(previous) && !retirada, key: sendKey(body.sendKey), cambio: fields.updated_at,
  });
  return NextResponse.json({ ok: true, proposalId, updated: Boolean(previous) && !retirada, conversationId });
}

/** The professional takes back their own proposal while nobody has been chosen. `status` allows only three values, so it is the date that says it; sending again leaves it as new. */
async function retirar(req: NextRequest, admin: ReturnType<typeof createAdminClient>, userId: string, proposalId: string) {
  if (process.env.REQUESTS_D1_SYNC === "1" && !(await (await import("@/lib/projects/propuesta-primero")).asentarLasDeEstaSolicitud(proposalId))) return enCamino(req);
  const { data, error } = await admin.from("proposals").select("id, project_id, professional_id, status, withdrawn_at").eq("id", proposalId).maybeSingle();
  if (error) return respuestaDeFallo(req, "projects/proposals", error);
  const [{ data: suyo, error: sinPro }, { data: project, error: sinSolicitud }] = data ? await Promise.all([
    admin.from("professionals").select("profile_id, business_name, profiles(full_name)").eq("id", data.professional_id).maybeSingle(),
    admin.from("projects").select("client_id, title").eq("id", data.project_id).maybeSingle(),
  ]) : [{ data: null, error: null }, { data: null, error: null }];
  if (sinPro || sinSolicitud) return respuestaDeFallo(req, "projects/proposals", sinPro ?? sinSolicitud);
  const pro = suyo as { profile_id?: string; business_name?: string | null; profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null } | null;
  if (!data || pro?.profile_id !== userId) return NextResponse.json({ error: mensajeDeError(req, { es: "Propuesta no encontrada.", en: "Proposal not found." }) }, { status: 404 });
  if (data.withdrawn_at) return NextResponse.json({ ok: true });
  const now = new Date().toISOString();
  const { data: hecha, error: sinRetirar } = await writeArea("solicitudes", () => admin.from("proposals").update({ status: "declined", withdrawn_at: now, updated_at: now }).eq("id", proposalId).eq("status", "pending").select("id"));
  if (sinRetirar) return respuestaDeFallo(req, "projects/proposals", sinRetirar);
  if (!hecha?.length) return NextResponse.json({ error: mensajeDeError(req, { es: "El cliente ya eligió. Esta propuesta no se puede retirar.", en: "The client has already chosen. This proposal cannot be withdrawn." }), code: "cerrada" }, { status: 409 });
  await auditUserAction(admin, req, {
    actorUserId: userId, actorRole: "professional", action: "proposal.withdraw", entityTable: "proposals", entityId: proposalId, entityOwnerUserId: String(project?.client_id ?? ""),
    beforeData: { status: "pending" }, afterData: { withdrawn_at: now, project_id: data.project_id },
  });
  const title = String(project?.title ?? ""), proName = String(pro?.business_name ?? "").trim() || String((Array.isArray(pro?.profiles) ? pro.profiles[0] : pro?.profiles)?.full_name ?? "").trim() || "Un profesional";
  if (project?.client_id && await puedeVolverAAvisar(userId, `propuesta-retirada:${proposalId}`)) {
    const { error: sinAvisar } = await avisar(admin, [{
      llave: `propuesta:${proposalId}:retirada:${now}`, user_id: String(project.client_id), type: "proposal_withdrawn", title: "Propuesta retirada",
      message: `${proName} retiró su propuesta para "${title}".`,
      data: { link: rutaProyecto({ id: String(data.project_id), title }), project_id: String(data.project_id), project_title: title, proposal_id: proposalId, professional_name: proName },
    }]);
    if (sinAvisar) console.error("[proposals] notify failed:", sinAvisar.message);
  }
  return NextResponse.json({ ok: true });
}

/** What request_choose answers. */
type Hecha = { hecha: boolean; ya: boolean; title: string | null; cuando: string | null; otros: string[] };

export async function PATCH(req: NextRequest) {
  const limited = await enforceRateLimit(req, "elegir-propuesta", 20, 3_600_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => ({}))) as Row;
  const proposalId = String(body.proposalId ?? "");
  if ((body.action !== "choose" && body.action !== "withdraw") || !UUID.test(proposalId)) return NextResponse.json({ error: mensajeDeError(req, { es: "Solicitud inválida.", en: "Invalid request." }) }, { status: 400 });

  const supabase = await createClient();
  const user = await safeGetUser(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
  const refused = await refuseClosed(user, req);
  if (refused) return refused;
  const admin = createAdminClient();
  if (body.action === "withdraw") return retirar(req, admin, user.id, proposalId);

  const tope = () => NextResponse.json({ error: mensajeDeError(req, { es: "Ya eligió varias veces en esta solicitud hoy. Intente de nuevo mañana.", en: "You have already chosen several times on this request today. Try again tomorrow." }) }, { status: 429 });
  const noDisponible = () => NextResponse.json({ error: mensajeDeError(req, { es: "Este profesional ya no está disponible en ContrataCR. Puede elegir otra propuesta.", en: "This professional is no longer available on ContrataCR. You can choose another proposal." }), code: "no_disponible" }, { status: 409 });
  // Whoever is chosen has to hear it, so beyond the limit nothing is chosen, instead of choosing somebody in silence. Counted once.
  let cabe: Promise<boolean> | undefined;
  const puede = (projectId: string) => (cabe ??= puedeVolverAAvisar(user.id, `solicitud-elegida:${projectId}`));
  if (areaWrite("solicitudes")) {
    const r = await (await import("@/lib/projects/propuesta-primero")).elegirPrimero(admin, { proposalId, userId: user.id, puede });
    if (r === "espere") return enCamino(req);
    if (r === "tope") return tope();
    if (r === "no_disponible") return noDisponible();
    if (r) {
      await anotarEleccion(req, admin, user.id, r.projectId, r.proId, proposalId);
      return NextResponse.json({ ok: true, conversationId: r.conversationId, ...await conCanal(admin, r.projectId, r.proId, r.whatsappHref) });
    }
  }
  // Loaded only with the copy on.
  if (process.env.REQUESTS_D1_SYNC === "1" && !(await (await import("@/lib/projects/propuesta-primero")).asentarLasDeEstaSolicitud(proposalId))) return enCamino(req);
  const { data: proposalData } = await admin.from("proposals").select("id, project_id, professional_id, status, withdrawn_at").eq("id", proposalId).maybeSingle();
  const proposal = proposalData as { id: string; project_id: string; professional_id: string; status: string; withdrawn_at?: string | null } | null;
  if (!proposal) return NextResponse.json({ error: mensajeDeError(req, { es: "Propuesta no encontrada.", en: "Proposal not found." }) }, { status: 404 });
  const project = await loadProjectExtras(proposal.project_id);
  if (!project || project.clientId !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado.", en: "You do not have permission for this." }) }, { status: 403 });
  if (proposal.withdrawn_at) return NextResponse.json({ error: mensajeDeError(req, { es: "El profesional retiró esta propuesta. Puede elegir otra.", en: "The professional withdrew this proposal. You can choose another one." }), code: "retirada" }, { status: 409 });
  const yaCerrada = () => NextResponse.json({ error: mensajeDeError(req, { es: "Esta solicitud ya se cerró.", en: "This request is already closed." }), code: "cerrada" }, { status: 409 });
  // Somebody else instead of the one they had chosen, without closing the request. Only when the page says instead of whom: one left open from
  // before does not change it by accident.
  const anterior = project.status === "in_progress" && proposal.status === "declined" && project.acceptedProfessionalId && project.acceptedProfessionalId === String(body.insteadOf ?? "").toLowerCase() ? project.acceptedProfessionalId : null;
  if (!anterior && (project.status !== "open" || proposal.status !== "pending")) {
    return yaCerrada();
  }

  const disponible = await sePuedeElegir(admin, proposal.professional_id);
  if (disponible === null) return enCamino(req);
  if (!disponible) return noDisponible();
  if (!(await puede(project.id))) return tope();

  // The request, the chosen one and the others, in one step (995). An answer that is lost may have been saved: it is asked again, and for the one that is already chosen it says the same as the first time.
  const elegir = () => writeArea(["tableros", "solicitudes"], () => admin.rpc("request_choose", { p_proposal: proposal.id, p_client: user.id, p_instead_of: anterior })) as Promise<{ data: Hecha | null; error: { code?: string; message: string } | null; status?: number }>;
  let deUnaVez = await elegir();
  if (deUnaVez.error && (!deUnaVez.status || deUnaVez.status >= 500)) { await new Promise((listo) => setTimeout(listo, 500)); deUnaVez = await elegir(); }
  if (!deUnaVez.error || !["PGRST202", "42883"].includes(deUnaVez.error.code ?? "")) {
    const hecha = deUnaVez.data;
    if (deUnaVez.error || !hecha) return respuestaDeFallo(req, "projects/proposals", deUnaVez.error ?? "no row");
    if (!hecha.hecha || !hecha.cuando) return yaCerrada();
    await anotarEleccion(req, admin, user.id, project.id, proposal.professional_id, proposal.id, anterior);
    const { conversationId, whatsappHref } = await contarEleccion(admin, {
      projectId: project.id, title: hecha.title ?? "", clientId: user.id, proposalId: proposal.id, proId: proposal.professional_id, otros: hecha.otros, cuando: new Date(hecha.cuando).toISOString(),
    });
    return NextResponse.json({ ok: true, conversationId, ...await conCanal(admin, project.id, proposal.professional_id, whatsappHref) });
  }

  // Without 995 yet, in three calls. Cerrar primero, y solo si sigue abierta: dos toques (o dos pestañas) no eligen a dos profesionales.
  const now = new Date().toISOString();
  const cerrar = (fila: Row) => anterior
    ? writeArea(["tableros", "solicitudes"], () => admin.from("projects").update(fila).eq("id", project.id).eq("status", "in_progress").eq("accepted_professional_id", anterior).select("id, title"))
    : writeArea(["tableros", "solicitudes"], () => admin.from("projects").update(fila).eq("id", project.id).eq("status", "open").select("id, title"));
  const elegida = { status: "in_progress", accepted_professional_id: proposal.professional_id, updated_at: now };
  let { data: closed, error: closeError } = await cerrar({ ...elegida, chosen_at: now });
  if (closeError?.code === "42703") ({ data: closed, error: closeError } = await cerrar(elegida));
  if (closeError) return respuestaDeFallo(req, "projects/proposals", closeError);
  if (!closed || closed.length === 0) return yaCerrada();
  const title = String((closed[0] as { title?: string }).title ?? "");

  const { data: others } = await writeArea("solicitudes", async () => {
    await admin.from("proposals").update({ status: "accepted", updated_at: now }).eq("id", proposal.id);
    return admin.from("proposals").update({ status: "declined", updated_at: now })
      .eq("project_id", project.id).eq("status", anterior ? "accepted" : "pending").neq("id", proposal.id).select("professional_id");
  });

  await anotarEleccion(req, admin, user.id, project.id, proposal.professional_id, proposal.id, anterior);
  const { conversationId, whatsappHref } = await contarEleccion(admin, {
    projectId: project.id, title, clientId: user.id, proposalId: proposal.id, proId: proposal.professional_id,
    otros: [...new Set([...((others ?? []) as Array<{ professional_id: string }>).map((o) => o.professional_id), ...(anterior ? [anterior] : [])])], cuando: now,
  });
  return NextResponse.json({ ok: true, conversationId, ...await conCanal(admin, project.id, proposal.professional_id, whatsappHref) });
}
