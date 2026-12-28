import { asentarPostulacionesDelEmpleo } from "@/lib/jobs/asentar";
import { areaWrite, writeArea } from "@/lib/data-d1";
import { puedeVolverAAvisar } from "@/lib/notifications/volver-a-avisar";
import { avisarCierreDeEmpleo } from "@/lib/jobs/aviso-de-cierre";
import { recordGrowthConversion } from "@/lib/analytics/growth-server";
import { NextRequest, NextResponse } from "next/server";
import { mensajeDeError } from "@/lib/api-errors";
import { respuestaDeFallo } from "@/lib/api-failure";
import { cuentaQueNoLeeEmpleos, puedeVerSusEmpleos } from "@/lib/jobs/copia";
import { myJobs } from "@/lib/marketplace/own-publications-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { avisarVacanteAProfesionales, destinatariosDeVacante } from "@/lib/jobs/aviso-de-vacante";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { readingPerson } from "@/lib/session/gateway";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditUserAction } from "@/lib/audit/user-action";
import { EMPLOYMENT_TYPES, EXPERIENCE_LEVELS, SALARY_PERIODS, WORKPLACE_TYPES } from "@/lib/jobs";
import { MAX_MONEY_AMOUNT } from "@/lib/forms/numeric-validation";
import { crTodayISO } from "@/lib/time-cr";
import { revalidateJobViews } from "@/lib/jobs/revalidar";
import { invitarAResenaAhora } from "@/lib/notifications/invitar-ahora";
import { normalizarPreguntas } from "@/lib/jobs/postulacion";
import { embedEmpleadorCliente, empleosDeClientesDisponibles } from "@/lib/jobs/empleador-server";
import { duenoDeEmpleo, estadoDeGuardado, estadoNuevoDeCliente, limpiarNombreEmpleador, limpiarWhatsapp, primero } from "@/lib/jobs/empleador";
import { tomar, type Db } from "@/lib/publications/registro";
import { refuseClosed, refuseSuspended } from "@/lib/session/closed";
import { despedirPostulaciones, postulacionesDeEmpleos } from "@/lib/jobs/empleo-eliminado";
import { contactEnv, correctPublication, forgetPublication } from "@/lib/contact/door";

const CURRENCIES = new Set(["CRC", "USD"]);
const STATUSES = new Set(["draft", "published", "paused", "closed", "pending_review"]);
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;
const cleanList = (value: unknown) => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map((item) => item.trim()).filter(Boolean).slice(0, 20) : [];
const optionalMoney = (value: unknown) => value == null ? null : typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= MAX_MONEY_AMOUNT ? value : undefined;

// GET /api/jobs/posts?destinatarios=<servicio> — a cuántos profesionales les
// llegaría el aviso de una vacante de ese servicio. El formulario lo muestra al
// elegir el servicio, antes de publicar (6-oct-2026: una vacante de asistente
// administrativa salió marcada como «Desarrollo web» y le avisó a 18 devs).
export async function GET(req: NextRequest) {
  // The jobs of the person in session, as a professional and as a client, with their applications, for "Mis publicaciones" of the panel. The
  // browser used to ask the database itself; the number of each job is only readable by the server.
  if (new URL(req.url).searchParams.get("mine") === "1") {
    const supabase = await createClient();
    const user = await readingPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Su sesión expiró. Inicie sesión nuevamente.", en: "Your session expired. Sign in again." }) }, { status: 401 });
    const negada = await cuentaQueNoLeeEmpleos(req);
    if (negada) return negada;
    try {
      return NextResponse.json(await myJobs(supabase, user.id), { headers: { "Cache-Control": "no-store, private" } });
    } catch (causa) {
      return respuestaDeFallo(req, "jobs/posts", causa, { status: 503 });
    }
  }
  const servicio = new URL(req.url).searchParams.get("destinatarios") ?? "";
  if (!/^[a-z0-9_-]{1,60}$/.test(servicio)) return NextResponse.json({ total: 0 });
  const supabase = await createClient();
  const user = await readingPerson(supabase);
  if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
  const destinatarios = await destinatariosDeVacante(servicio, user.id);
  return NextResponse.json({ total: destinatarios.length });
}

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const supabase = await createClient();
    const user = await knownPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "Su sesión expiró. Inicie sesión nuevamente.", en: "Your session expired. Sign in again." }) }, { status: 401 });
    const closed = await refuseClosed(user, req);
    if (closed) return closed;
    // Each published job notifies the professionals of its service: bounded per account.
    const limited = await enforceRateLimit(req, `job-posts-${user.id}`, 30, 3_600_000);
    if (limited) return limited;
    const employerId = typeof body.employer_id === "string" ? body.employer_id : "";
    // Sin employer_id publica un CLIENTE con su perfil de empleador (migración
    // 775). Un profesional siempre publica como profesional.
    const esCliente = !employerId;
    if (!esCliente) {
      const { data: professional } = await supabase.from("professionals").select("id, is_banned").eq("id", employerId).eq("profile_id", user.id).maybeSingle();
      if (!professional || professional.is_banned) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para publicar este empleo.", en: "You do not have permission to publish this job." }) }, { status: 403 });
    }

    const title = typeof body.title === "string" ? body.title.trim() : "";
    const description = typeof body.description === "string" ? body.description.trim() : "";
    const responsibilities = cleanList(body.responsibilities);
    const requirements = cleanList(body.requirements);
    const benefits = cleanList(body.benefits);
    const salaryMin = optionalMoney(body.salary_min);
    const salaryMax = optionalMoney(body.salary_max);
    const openings = body.openings;
    const deadline = body.application_deadline == null ? null : typeof body.application_deadline === "string" && ISO_DATE.test(body.application_deadline) ? body.application_deadline : undefined;
    const editingId = typeof body.id === "string" ? body.id : null;

    // Responsabilidades y requisitos son OPCIONALES, como dice el formulario y
    // permite la base. Exigirlos aquí devolvía 400 a todo empleo publicado sin
    // ellos («No pudimos guardar el empleo»): pasó en producción el 18-sep.
    if (title.length < 3 || title.length > 120 || description.length < 30 || description.length > 5000 || salaryMin === undefined || salaryMax === undefined || !Number.isInteger(openings) || openings < 1 || openings > 100 || deadline === undefined || (deadline && deadline < crTodayISO())) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "Revise la información del empleo e inténtelo nuevamente.", en: "Check the job details and try again." }) }, { status: 400 });
    }
    if (salaryMin !== null && salaryMax !== null && salaryMax < salaryMin) return NextResponse.json({ error: mensajeDeError(req, { es: "El salario máximo debe ser mayor o igual al mínimo.", en: "The maximum salary must be greater than or equal to the minimum." }) }, { status: 400 });
    if (!Object.hasOwn(EMPLOYMENT_TYPES, body.employment_type) || !Object.hasOwn(EXPERIENCE_LEVELS, body.experience_level) || !Object.hasOwn(WORKPLACE_TYPES, body.workplace_type) || !Object.hasOwn(SALARY_PERIODS, body.salary_period) || !CURRENCIES.has(body.currency) || !STATUSES.has(body.status) || (!esCliente && body.status === "pending_review")) {
      return NextResponse.json({ error: mensajeDeError(req, { es: "El empleo contiene una opción no válida.", en: "The job contains an invalid option." }) }, { status: 400 });
    }
    const location = typeof body.location_label === "string" ? body.location_label.trim().slice(0, 200) : "";
    if (body.workplace_type !== "remote" && !location) return NextResponse.json({ error: mensajeDeError(req, { es: "Indique la ubicación del empleo.", en: "Enter the job location." }) }, { status: 400 });

    let employerProfileId: string | null = null;
    if (esCliente) {
      // Something new goes with the professional profile; what they published before as a client is still theirs to correct.
      const { data: esProfesional } = editingId ? { data: null } : await supabase.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
      if (esProfesional) return NextResponse.json({ error: mensajeDeError(req, { es: "Su cuenta es profesional: publique el empleo desde su panel profesional.", en: "Your account is a professional account: post the job from your professional dashboard." }) }, { status: 403 });
      if (!limpiarWhatsapp(body.contact_whatsapp)) return NextResponse.json({ error: mensajeDeError(req, { es: "Indique el WhatsApp al que las personas pueden escribirle.", en: "Enter the WhatsApp number people can write to." }) }, { status: 400 });
      const nombre = limpiarNombreEmpleador(body.employer_name);
      if (!nombre) return NextResponse.json({ error: mensajeDeError(req, { es: "Indique el nombre de la empresa o de la persona que contrata.", en: "Enter the name of the company or person hiring." }) }, { status: 400 });
      const datosPerfil = { display_name: nombre, whatsapp: limpiarWhatsapp(body.contact_whatsapp), location_label: body.workplace_type === "remote" ? null : location };
      const { data: existente } = await supabase.from("employer_profiles").select("id").eq("profile_id", user.id).maybeSingle();
      if (editingId && !existente) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para modificar este empleo.", en: "You do not have permission to change this job." }) }, { status: 403 });
      // An account suspended as a professional corrects nothing that is on view.
      const suspendida = editingId ? await refuseSuspended(user, req) : null;
      if (suspendida) return suspendida;
      if (existente) {
        const { error: perfilError } = await writeArea("tableros", () => supabase.from("employer_profiles").update(datosPerfil).eq("id", existente.id));
        if (perfilError) throw perfilError;
        employerProfileId = existente.id;
      } else {
        const { data: nuevo, error: perfilError } = await supabase.from("employer_profiles").insert({ profile_id: user.id, ...datosPerfil }).select("id").single();
        if (perfilError || !nuevo) throw perfilError ?? new Error("employer profile");
        employerProfileId = nuevo.id;
      }
    }
    let anterior: { status: string; approved_at: string | null } | null = null;
    if (esCliente && editingId) {
      const { data: previo } = await supabase.from("job_posts").select("status, approved_at").eq("id", editingId).eq("employer_profile_id", employerProfileId as string).maybeSingle();
      if (!previo) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para modificar este empleo.", en: "You do not have permission to change this job." }) }, { status: 403 });
      anterior = previo;
    }
    const estado = !esCliente ? body.status : editingId ? estadoDeGuardado({ esCliente: true, pedido: body.status, anterior }) : estadoNuevoDeCliente(body.status);
    const payload = {
      ...(esCliente ? { employer_profile_id: employerProfileId } : { employer_id: employerId }),
      service_category_id: typeof body.service_category_id === "string" ? body.service_category_id : null,
      title,
      description,
      responsibilities,
      requirements,
      benefits,
      duration_label: typeof body.duration_label === "string" ? body.duration_label.trim().slice(0, 80) || null : null,
      employment_type: body.employment_type,
      experience_level: body.experience_level,
      workplace_type: body.workplace_type,
      location_label: body.workplace_type === "remote" ? null : location,
      salary_min: salaryMin,
      salary_max: salaryMax,
      salary_period: body.salary_period,
      currency: body.currency,
      show_salary: body.show_salary === true,
      openings,
      application_deadline: deadline,
      status: estado,
      // El WhatsApp de ESTA vacante; nulo = el de la cuenta.
      contact_whatsapp: typeof body.contact_whatsapp === "string" ? body.contact_whatsapp.replace(/[^\d+]/gu, "").slice(0, 20) || null : null,
      // Hasta 3 preguntas cortas para quien se postula (migración 660).
      screening_questions: normalizarPreguntas(body.screening_questions),
    };
    // Las postulaciones que D1 guardó primero llegan antes de que el empleo cambie.
    if (editingId && !await asentarPostulacionesDelEmpleo(editingId)) throw new Error("applications still pending");
    const guardar = (fila: Record<string, unknown>) => (editingId
      ? supabase.from("job_posts").update(fila).eq("id", editingId).eq(esCliente ? "employer_profile_id" : "employer_id", esCliente ? (employerProfileId as string) : employerId).select("id, status").maybeSingle()
      : supabase.from("job_posts").insert(fila).select("id, status").single());
    // La columna llega con la migración 209: si todavía no está, se guarda sin
    // ella en vez de tumbar la publicación entera.
    let { data, error } = await writeArea(["tableros", "empleos"], () => guardar(payload));
    const conNumero = !error;
    // PostgREST responde PGRST204 cuando la columna no está en su caché de
    // esquema y 42703 cuando no existe en la base: las dos valen.
    // Ante CUALQUIER error se reintenta sin la columna nueva, no solo ante los
    // códigos conocidos (42703, PGRST204): si producción responde otra cosa
    // —un permiso por columna, por ejemplo—, publicar no puede depender de
    // adivinar el mensaje. Si el error era otro, el reintento falla igual y se
    // informa abajo.
    if (error) {
      console.error("[publicar] primer intento falló; se reintenta sin contact_whatsapp", error.code, error.message);
      const { contact_whatsapp: _sinColumna, screening_questions: _sinPreguntas, ...resto } = payload;
      void _sinColumna; void _sinPreguntas;
      ({ data, error } = await writeArea(["tableros", "empleos"], () => guardar(resto)));
    }
    if (error || !data?.id) {
      console.error("[POST /api/jobs/posts] save failed", error);
      return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos guardar el empleo. Inténtelo nuevamente.", en: "We could not save the job. Try again." }) }, { status: 500 });
    }
    // El estado real, que puede ser distinto del pedido (la base manda un empleo de cliente editado a revisión).
    const guardado = (data as { status?: string }).status ?? payload.status;
    if (editingId) await (await import("@/lib/jobs/cerrar-primero")).olvidarCierreDeEmpleo(editingId, guardado);
    // A new one is brought by the copy of each minute (docs/infra/datos-de-contacto.md); a corrected number, at once.
    if (editingId && conNumero) await correctPublication(await contactEnv(), "job", user.id, data.id, payload.contact_whatsapp);
    revalidateJobViews(data.id);
    // Una vacante publicada le suena a quien hace ese oficio. Si falla el
    // aviso, la vacante ya quedó guardada: no se devuelve un error por eso.
    if (!editingId && !esCliente && payload.status === "published") {
      try {
        await avisarVacanteAProfesionales({
          jobId: data.id,
          serviceCategoryId: payload.service_category_id,
          title: String(payload.title ?? ""),
          employerProfileId: user.id,
        });
      } catch (avisoError) {
        console.error("[POST /api/jobs/posts] aviso a profesionales", avisoError);
      }
    }
    const metaConversion = guardado === "published" ? await recordGrowthConversion(req,"employer_job_published",data.id,user.id) : null;
    if (esCliente) {
      await auditUserAction(createAdminClient(), req, {
        actorUserId: user.id, actorRole: "client", action: editingId ? "job.client_update" : "job.client_create",
        entityTable: "job_posts", entityId: data.id, entityOwnerUserId: user.id,
        afterData: { status: guardado, title: payload.title, employer_profile_id: employerProfileId },
      });
    } else {
      await invitarAResenaAhora(user.id);
    }
    return NextResponse.json({ id: data.id, status: guardado, enRevision: guardado === "pending_review", metaConversion });
  } catch (error) {
    console.error("[POST /api/jobs/posts] unexpected failure", error);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos publicar el empleo. Inténtelo nuevamente.", en: "We could not publish the job. Try again." }) }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest) {
  try {
    const body = await req.json();
    const id = typeof body.id === "string" ? body.id : "";
    const status = typeof body.status === "string" ? body.status : "";
    // "Yes, it is still open": the round asked (docs/infra/reglas-de-publicaciones.md) and does not ask nor pause it again.
    const confirma = !!id && body.action === "sigue_disponible";
    if (!confirma && (!id || !STATUSES.has(status))) return NextResponse.json({ error: mensajeDeError(req, { es: "Estado de empleo no válido.", en: "Invalid job status." }) }, { status: 400 });
    const supabase = await createClient();
    const user = await knownPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
    const closed = await refuseClosed(user, req);
    if (closed) return closed;
    if (confirma) {
      const admin = createAdminClient(), { data: suyo } = await admin.from("job_posts").select(`id, professionals!job_posts_employer_id_fkey(profile_id)${await embedEmpleadorCliente()}` as "*").eq("id", id).maybeSingle();
      if (!suyo || duenoDeEmpleo(suyo as never).profileId !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para modificar este empleo.", en: "You do not have permission to change this job." }) }, { status: 403 });
      await tomar(admin as unknown as Db, [{ rule: "jobs", action: "confirmado", ref: id, episodio: "", persona: user.id }], Date.now());
      return NextResponse.json({ ok: true });
    }
    // Counted once, by whichever way it is closed.
    let cabe: Promise<boolean> | undefined;
    const puede = () => (cabe ??= puedeVolverAAvisar(user.id, `empleo-cerrado:${id}`));
    if ((status === "closed" || status === "paused") && areaWrite("empleos") && await (await import("@/lib/jobs/cerrar-primero")).cerrarEmpleoPrimero(createAdminClient(), { jobId: id, userId: user.id, estado: status, cuenta: () => puedeVerSusEmpleos(supabase, user.id), puede })) {
      revalidateJobViews(id);
      return NextResponse.json({ ok: true, status, deadlineCleared: false, metaConversion: null });
    }
    const { data: job } = await supabase.from("job_posts").select(`employer_id, status, title, updated_at, application_deadline, professionals!job_posts_employer_id_fkey(profile_id, is_banned)${(await empleosDeClientesDisponibles()) ? ", employer_profile_id, approved_at" : ""}${await embedEmpleadorCliente()}` as "*").eq("id", id).maybeSingle();
    const dueno = duenoDeEmpleo(job as never);
    if (!job || dueno.profileId !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para modificar este empleo.", en: "You do not have permission to change this job." }) }, { status: 403 });
    const esCliente = dueno.tipo === "cliente";
    // A suspended professional may stop what is published, not publish it.
    if (!esCliente && status === "published" && primero((job as { professionals?: { is_banned?: boolean | null } | null }).professionals)?.is_banned) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para modificar este empleo.", en: "You do not have permission to change this job." }) }, { status: 403 });
    const suspendida = esCliente && status === "published" ? await refuseSuspended(user, req) : null;
    if (suspendida) return suspendida;
    if (!esCliente && status === "pending_review") return NextResponse.json({ error: mensajeDeError(req, { es: "Estado de empleo no válido.", en: "Invalid job status." }) }, { status: 400 });
    // Un cliente no se publica solo: si pide publicar algo que un administrador
    // no ha aprobado, queda en revisión (la base también lo exige).
    const nuevo = esCliente ? estadoDeGuardado({ esCliente: true, pedido: status, anterior: { status: job.status, approved_at: (job as { approved_at?: string | null }).approved_at ?? null } }) : status;
    // Published again after its last day: with the old date nobody would see it (offers already do this).
    const fila = job as unknown as { status?: string; title?: string | null; updated_at?: string | null; application_deadline?: string | null };
    const deadlineCleared = (nuevo === "published" || nuevo === "pending_review") && !!fila.application_deadline && String(fila.application_deadline) < crTodayISO();
    if (!await asentarPostulacionesDelEmpleo(id)) throw new Error("applications still pending");
    await (await import("@/lib/jobs/cerrar-primero")).olvidarCierreDeEmpleo(id, nuevo);
    const { error } = await writeArea(["tableros", "empleos"], () => supabase.from("job_posts").update({ status: nuevo, ...(deadlineCleared ? { application_deadline: null } : {}) }).eq("id", id).eq(esCliente ? "employer_profile_id" : "employer_id", (esCliente ? (job as { employer_profile_id?: string }).employer_profile_id : job.employer_id) as string));
    if (error) throw error;
    revalidateJobViews(id);
    if (nuevo === "closed" && fila.status === "published") await avisarCierreDeEmpleo(id, String(fila.title ?? ""), String(fila.updated_at ?? ""), user.id, puede);
    const metaConversion = nuevo === "published" ? await recordGrowthConversion(req,"employer_job_published",id,user.id) : null;
    return NextResponse.json({ ok: true, status: nuevo, deadlineCleared, metaConversion });
  } catch (error) {
    console.error("[PATCH /api/jobs/posts] status update failed", error);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos actualizar el empleo.", en: "We could not update the job." }) }, { status: 500 });
  }
}

/**
 * Eliminar del todo. Solo lo que YA no está publicado: lo publicado primero se
 * detiene, para que nadie borre por accidente algo que la gente está viendo.
 * Se autoriza contra la fila y se borra con el cliente de servicio: el borrado
 * atado a RLS puede afectar cero filas sin avisar.
 */
export async function DELETE(req: NextRequest) {
  try {
    const id = new URL(req.url).searchParams.get("id") ?? "";
    if (!id) return NextResponse.json({ error: mensajeDeError(req, { es: "Falta el id.", en: "The id is missing." }) }, { status: 400 });
    const supabase = await createClient();
    const user = await knownPerson(supabase);
    if (!user) return NextResponse.json({ error: mensajeDeError(req, { es: "No autorizado", en: "Log in to continue." }) }, { status: 401 });
    const closed = await refuseClosed(user, req);
    if (closed) return closed;
    const admin = createAdminClient();
    const { data: fila } = await admin.from("job_posts").select(`id, status, title, employer_id, professionals!job_posts_employer_id_fkey(profile_id)${(await empleosDeClientesDisponibles()) ? ", employer_profile_id" : ""}${await embedEmpleadorCliente()}` as "*").eq("id", id).maybeSingle();
    if (!fila) return NextResponse.json({ ok: true });
    const dueno = duenoDeEmpleo(fila as never);
    if (dueno.profileId !== user.id) return NextResponse.json({ error: mensajeDeError(req, { es: "No tiene permiso para eliminar este empleo.", en: "You do not have permission to delete this job." }) }, { status: 403 });
    if (fila.status === "published") return NextResponse.json({ error: mensajeDeError(req, { es: "Primero cierre la vacante; después la puede eliminar.", en: "Close the opening first; then you can delete it." }) }, { status: 409 });
    if (!await asentarPostulacionesDelEmpleo(id)) throw new Error("applications still pending");
    const postulaciones = await postulacionesDeEmpleos(admin, [id]);
    const { error } = await writeArea(["tableros", "empleos"], () => admin.from("job_posts").delete().eq("id", id));
    if (error) throw error;
    await forgetPublication(await contactEnv(), "job", user.id, id).catch((e) => console.error("[contact] forget", e instanceof Error ? e.name : "failed"));
    await auditUserAction(admin, req, {
      actorUserId: user.id,
      actorRole: dueno.tipo === "cliente" ? "client" : "professional",
      action: "job.delete",
      entityTable: "job_posts",
      entityId: id,
      entityOwnerUserId: user.id,
      beforeData: { status: fila.status, title: fila.title },
      afterData: { deleted: true },
    });
    await despedirPostulaciones(admin, id, String(fila.title ?? ""), postulaciones);
    revalidateJobViews(id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("[DELETE job_posts] failed", error);
    return NextResponse.json({ error: mensajeDeError(req, { es: "No pudimos eliminar este empleo. Inténtelo nuevamente.", en: "We could not delete this job. Try again." }) }, { status: 500 });
  }
}
