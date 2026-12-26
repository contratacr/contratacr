import { fileBucket } from "@/lib/files";
import { writeArea } from "@/lib/data-d1";
import { cuentaQueNoLeeEmpleos, postulacionesDeLaCopia } from "@/lib/jobs/copia";
import { crTodayISO } from "@/lib/time-cr";
import { NextResponse } from "next/server";
import { duenoDeEmpleo, primero } from "@/lib/jobs/empleador";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import { embedEmpleadorCliente } from "@/lib/jobs/empleador-server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { enforceRateLimit } from "@/lib/rate-limit";
import { scanUpload } from "@/lib/moderation/files";
import { quedaPorCompletar } from "@/lib/cv/por-completar";
import { CV_BUCKET, CV_FILE_MAX, cvFileType } from "@/lib/cv/file-validation";
import { drainPushOutbox } from "@/lib/push/worker";
import { avisarPorCorreoSinApp } from "@/lib/notifications/aviso-por-correo";
import { despuesDeResponder } from "@/lib/after-response";
import { cambiandoHilo } from "@/lib/direct-chat/hilo-objeto";
import { seguirEnvio } from "@/lib/direct-chat/objeto";
import { avisarCambio, copiarCambio } from "@/lib/direct-chat/sin-leer-copia";
import { avisosDelSitio, contarNotas } from "@/lib/notifications/del-sitio";
import { avisar, avisarMensaje } from "@/lib/realtime/emitir";
import { isObject, isUuid, ownDbFail, ownWriter } from "@/lib/session/own-rows";
import { isSameOriginRequest } from "@/lib/security/write-guard";
import { ESTADOS_POSTULACION, MAX_NOTA, normalizarPreguntas, textoDeRespuesta, validarRespuestas, type TarjetaPostulacion } from "@/lib/jobs/postulacion";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POSTULARSE A UN EMPLEO (30-nov-2026).
 *
 * POST (multipart): crea la postulación con el CV elegido (uno de ContrataCR o
 * un PDF/DOCX), la carta opcional, las respuestas y la nota. Una por empleo y
 * persona. Llega al panel del empleador y como tarjeta en Mensajes; los avisos
 * (campana y push) los escribe la base (migración 660). Al empleador que no
 * puede recibirlos en el teléfono le llega un correo.
 *
 * PATCH {id, status}: el empleador cambia el estado; el postulante solo puede
 * retirarse («withdrawn»), y al retirarse se borran su CV y su carta de la
 * postulación.
 *
 * PUT {jobId, datos}: el borrador propio de la postulación.
 *
 * Todo lo demás se escribe con la llave de servicio DESPUÉS de validar: la base ya no
 * deja escribir postulaciones desde el navegador.
 */

const headers = { "Cache-Control": "private, no-store" };
const json = (data: unknown, status = 200) => NextResponse.json(data, { status, headers });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** El idioma lo dice la pantalla (?locale=en), no el navegador. */
function esEn(req: Request) {
  return new URL(req.url).searchParams.get("locale") === "en";
}

/** Solo desde las páginas de ContrataCR (la misma regla de las demás escrituras). */
function mismoOrigen(req: Request) {
  return isSameOriginRequest(req) && req.headers.get("sec-fetch-site") !== "cross-site";
}

async function usuario() {
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  return { supabase, user };
}

type Borrador = { cv?: unknown; carta?: unknown };
/** Un documento del generador con forma de currículum (o de carta). */
function documentoValido(datos: unknown, tipo: "cv" | "carta") {
  const b = datos as Borrador | null;
  if (!b || typeof b !== "object" || !b.cv || typeof b.cv !== "object") return false;
  const nombre = (b.cv as { nombre?: unknown }).nombre;
  if (typeof nombre !== "string" || !nombre.trim()) return false;
  return tipo === "cv" || (!!b.carta && typeof b.carta === "object");
}

async function leerArchivo(valor: FormDataEntryValue | null, en: boolean): Promise<{ bytes: Uint8Array; extension: "pdf" | "docx"; mime: string; nombre: string } | { error: string } | null> {
  if (!(valor instanceof File) || valor.size === 0) return null;
  if (valor.size > CV_FILE_MAX) return { error: en ? "Use a PDF or DOCX of up to 5 MB." : "Use un PDF o DOCX de hasta 5 MB." };
  const bytes = new Uint8Array(await valor.arrayBuffer());
  try {
    const tipo = cvFileType(bytes, valor.name);
    await scanUpload(bytes);
    return { bytes, ...tipo, nombre: valor.name.slice(0, 120) };
  } catch (error) {
    return { error: error instanceof Error && error.message ? error.message : (en ? "Choose a valid PDF or DOCX." : "Elija un PDF o DOCX válido.") };
  }
}

/** El borrador: una fila por persona y empleo. La persona es la de la sesión; la base limita su tamaño. */
/** Las postulaciones propias, con el estado que les va poniendo quien publica («Mis solicitudes»). */
export async function GET(req: Request) {
  const limitado = await enforceRateLimit(req, "postulaciones-propias", 60, 60_000);
  if (limitado) return limitado;
  const { user } = await usuario();
  if (!user) return json({ error: "Inicie sesión." }, 401);
  const negada = await cuentaQueNoLeeEmpleos(req);
  if (negada) return negada;
  // Con la llave de servicio y SOLO las de esta cuenta: un empleo ya cerrado no se puede leer desde el navegador, y su
  // postulación tiene que seguir diciendo a qué puesto fue.
  // From their copy in D1 when it is on and can answer (docs/infra/empleos-d1.md).
  const copiadas = await postulacionesDeLaCopia(user.id).catch(() => null);
  const { data, error } = copiadas ? { data: copiadas, error: null } : await createAdminClient().from("job_applications")
    .select(`id, status, created_at, job_posts!inner(id, title, status, application_deadline, professionals!job_posts_employer_id_fkey(business_name, profiles(full_name))${await embedEmpleadorCliente()})` as "*")
    .eq("applicant_id", user.id).neq("status", "withdrawn")
    .order("created_at", { ascending: false }).limit(50);
  if (error) return json({ error: "No se pudieron cargar sus postulaciones." }, 503);
  const hoy = crTodayISO();
  type Empleo = { id: string; title: string | null; status: string; application_deadline: string | null; professionals?: unknown; employer_profiles?: unknown };
  const applications = ((data ?? []) as unknown as Array<{ id: string; status: string; created_at: string; job_posts: Empleo | Empleo[] }>).flatMap((fila) => {
    const empleo = primero(fila.job_posts);
    if (!empleo) return [];
    const pro = primero(empleo.professionals as { business_name?: string | null; profiles?: { full_name?: string | null } | { full_name?: string | null }[] | null } | null);
    const cliente = primero(empleo.employer_profiles as { display_name?: string | null } | null);
    const nombre = pro ? getProfessionalDisplayName(primero(pro.profiles)?.full_name || "", pro.business_name || undefined).primaryDesktop : cliente?.display_name;
    return [{
      id: fila.id, jobId: empleo.id, title: repairVisibleText(String(empleo.title ?? "")), employer: repairVisibleText(nombre || ""),
      status: fila.status, createdAt: fila.created_at,
      closed: empleo.status !== "published" || (!!empleo.application_deadline && String(empleo.application_deadline) < hoy),
    }];
  });
  return json({ applications });
}

export async function PUT(req: Request) {
  const mio = await ownWriter(req, "postulacion-borrador", { maxBytes: 32_768 });
  if (mio instanceof Response) return mio;
  const { jobId, datos } = mio.body;
  if (!isUuid(jobId) || !isObject(datos)) return json({ error: "Solicitud inválida." }, 400);
  const { error } = await mio.db.from("job_application_drafts").upsert(
    { user_id: mio.userId, job_id: jobId, datos, updated_at: new Date().toISOString() },
    { onConflict: "user_id,job_id" },
  );
  return error ? ownDbFail(error, req) : json({ ok: true });
}

export async function POST(req: Request) {
  const limitado = await enforceRateLimit(req, "postulacion-empleo", 40, 3_600_000);
  if (limitado) return limitado;
  const en = esEn(req);
  if (!mismoOrigen(req)) return json({ error: en ? "Request not allowed." : "Solicitud no permitida." }, 403);
  const { supabase, user } = await usuario();
  if (!user) return json({ error: en ? "Sign in to apply." : "Inicie sesión para postularse." }, 401);
  if (Number(req.headers.get("content-length")) > CV_FILE_MAX * 2 + 65_536) return json({ error: en ? "The files are too large." : "Los archivos son demasiado grandes." }, 413);

  let form: FormData;
  try { form = await req.formData(); } catch { return json({ error: en ? "Invalid request." : "Solicitud inválida." }, 400); }
  const jobId = String(form.get("jobId") ?? "");
  if (!UUID.test(jobId)) return json({ error: en ? "Job not found." : "Empleo no encontrado." }, 404);

  const db = createAdminClient();
  const embedCliente = await embedEmpleadorCliente();
  const { data: job } = await db.from("job_posts")
    .select(`id, title, status, application_deadline, screening_questions, employer_id, professionals!job_posts_employer_id_fkey(id, profile_id)${embedCliente}` as "*")
    .eq("id", jobId).maybeSingle();
  // El empleador es un profesional o, desde la migración 775, un cliente con perfil de empleador.
  const empleador = (Array.isArray(job?.professionals) ? job?.professionals[0] : job?.professionals) as { id?: string; profile_id?: string } | null | undefined;
  const duenoProfileId = duenoDeEmpleo(job as never).profileId;
  if (!job || job.status !== "published" || !duenoProfileId) return json({ error: en ? "This job is no longer accepting applications." : "Este empleo ya no recibe postulaciones." }, 409);
  if (job.application_deadline && String(job.application_deadline) < crTodayISO()) return json({ error: en ? "The application deadline has passed." : "El plazo para postularse ya venció." }, 409);
  if (duenoProfileId === user.id) return json({ error: en ? "You cannot apply to your own job." : "No puede postularse a su propio empleo." }, 400);

  const { data: previa } = await db.from("job_applications").select("id, status").eq("job_id", jobId).eq("applicant_id", user.id).maybeSingle();
  if (previa) return json({ error: previa.status === "withdrawn" ? (en ? "You withdrew your application to this job." : "Usted retiró su postulación a este empleo.") : (en ? "You already applied to this job." : "Usted ya se postuló a este empleo."), applicationId: previa.id }, 409);

  // Las respuestas, contra las preguntas que el empleo tiene HOY.
  const preguntas = normalizarPreguntas(job.screening_questions);
  let respuestasCrudas: unknown = [];
  try { respuestasCrudas = JSON.parse(String(form.get("answers") ?? "[]")); } catch { /* se valida abajo */ }
  const validadas = validarRespuestas(preguntas, respuestasCrudas, en);
  if (!validadas.ok) return json({ error: validadas.error, field: `pregunta:${validadas.preguntaId}` }, 400);
  const nota = String(form.get("note") ?? "").trim().slice(0, MAX_NOTA) || null;

  const applicationId = crypto.randomUUID();
  const subidos: string[] = [];
  const fila: Record<string, unknown> = {
    id: applicationId, job_id: jobId, applicant_id: user.id, status: "submitted",
    note: nota, answers: validadas.respuestas, cover_letter: null, letter_source: "none",
  };
  const limpiar = async () => { if (subidos.length) await fileBucket(db, CV_BUCKET).remove(subidos); };

  // ── El CV: obligatorio ──
  const fuenteCv = String(form.get("cvSource") ?? "");
  let etiquetaCv = en ? "Resume" : "CV";
  if (fuenteCv === "builder") {
    const id = String(form.get("cvDocumentId") ?? "");
    // Con el cliente de la sesión: RLS asegura que el documento es de quien se postula.
    const { data: doc } = UUID.test(id) ? await supabase.from("cv_documents").select("id, tipo, titulo, datos").eq("id", id).eq("tipo", "cv").maybeSingle() : { data: null };
    if (!doc || !documentoValido(doc.datos, "cv")) return json({ error: en ? "Choose one of your resumes." : "Elija uno de sus currículums.", field: "cv" }, 400);
    // Un modelo con espacios sin llenar no sale (dueño 2026-12-24): quien publica recibiría «[su logro principal]».
    if (quedaPorCompletar((doc.datos as Borrador).cv)) return json({ error: en ? "Your resume still has [bracketed] text to fill in. Finish it and send your application again." : "A su CV le falta completar lo que está entre [corchetes]. Complételo y vuelva a enviar la postulación.", field: "cv" }, 400);
    Object.assign(fila, { cv_source: "builder", cv_document_id: doc.id, cv_snapshot: doc.datos });
    etiquetaCv = String(doc.titulo || "").trim() || etiquetaCv;
  } else if (fuenteCv === "upload") {
    const archivo = await leerArchivo(form.get("cvFile"), en);
    if (!archivo) return json({ error: en ? "Attach your resume (PDF or DOCX)." : "Adjunte su currículum (PDF o DOCX).", field: "cv" }, 400);
    if ("error" in archivo) return json({ error: archivo.error, field: "cv" }, 400);
    const path = `${user.id}/postulaciones/${applicationId}/cv-${crypto.randomUUID()}.${archivo.extension}`;
    const subida = await fileBucket(db, CV_BUCKET).upload(path, archivo.bytes, { contentType: archivo.mime, upsert: false, cacheControl: "0" });
    if (subida.error) return json({ error: en ? "The file could not be saved." : "No se pudo guardar el archivo." }, 503);
    subidos.push(path);
    Object.assign(fila, { cv_source: "upload", cv_file_path: path, cv_file_mime: archivo.mime });
    etiquetaCv = archivo.nombre || etiquetaCv;
  } else {
    return json({ error: en ? "Choose your resume or upload one." : "Elija su currículum o suba uno.", field: "cv" }, 400);
  }

  // ── La carta: opcional ──
  const fuenteCarta = String(form.get("letterSource") ?? "none");
  let etiquetaCarta: string | null = null;
  if (fuenteCarta === "builder") {
    const id = String(form.get("letterDocumentId") ?? "");
    const { data: doc } = UUID.test(id) ? await supabase.from("cv_documents").select("id, tipo, titulo, datos").eq("id", id).eq("tipo", "carta").maybeSingle() : { data: null };
    if (!doc || !documentoValido(doc.datos, "carta")) { await limpiar(); return json({ error: en ? "Choose one of your letters." : "Elija una de sus cartas.", field: "carta" }, 400); }
    if (quedaPorCompletar((doc.datos as Borrador).carta)) { await limpiar(); return json({ error: en ? "Your letter still has [bracketed] text to fill in. Finish it and send your application again." : "A su carta le falta completar lo que está entre [corchetes]. Complétela y vuelva a enviar la postulación.", field: "carta" }, 400); }
    Object.assign(fila, { letter_source: "builder", letter_document_id: doc.id, letter_snapshot: doc.datos });
    etiquetaCarta = String(doc.titulo || "").trim() || (en ? "Cover letter" : "Carta de presentación");
  } else if (fuenteCarta === "upload") {
    const archivo = await leerArchivo(form.get("letterFile"), en);
    if (!archivo || "error" in archivo) { await limpiar(); return json({ error: archivo && "error" in archivo ? archivo.error : (en ? "Attach your letter (PDF or DOCX)." : "Adjunte su carta (PDF o DOCX)."), field: "carta" }, 400); }
    const path = `${user.id}/postulaciones/${applicationId}/carta-${crypto.randomUUID()}.${archivo.extension}`;
    const subida = await fileBucket(db, CV_BUCKET).upload(path, archivo.bytes, { contentType: archivo.mime, upsert: false, cacheControl: "0" });
    if (subida.error) { await limpiar(); return json({ error: en ? "The file could not be saved." : "No se pudo guardar el archivo." }, 503); }
    subidos.push(path);
    Object.assign(fila, { letter_source: "upload", letter_file_path: path, letter_file_mime: archivo.mime });
    etiquetaCarta = archivo.nombre || (en ? "Cover letter" : "Carta de presentación");
  }

  const { error: insertError } = await writeArea("empleos", () => db.from("job_applications").insert(fila));
  if (insertError) {
    await limpiar();
    if (insertError.code === "23505") return json({ error: en ? "You already applied to this job." : "Usted ya se postuló a este empleo." }, 409);
    console.error("[jobs/applications] insert failed", insertError.code, insertError.message);
    return json({ error: en ? "We could not send your application. Try again." : "No pudimos enviar su postulación. Inténtelo nuevamente." }, 500);
  }

  // ── La tarjeta en Mensajes: la misma conversación de siempre con esa persona ──
  // Un empleador cliente no tiene conversación directa (es de profesionales):
  // ve la postulación en «Mis empleos» y recibe el aviso de la campana.
  const conversationId = !empleador?.id || !empleador.profile_id ? null : await enviarTarjeta(db, {
    userId: user.id,
    professionalId: String(empleador.id),
    professionalProfileId: empleador.profile_id,
    card: {
      type: "job_application",
      applicationId,
      jobId,
      jobTitle: String(job.title ?? ""),
      answers: validadas.respuestas.map((r) => ({ pregunta: r.pregunta, respuesta: textoDeRespuesta(r, en) })),
      note: nota,
      cv: { label: etiquetaCv },
      letter: etiquetaCarta ? { label: etiquetaCarta } : null,
    },
  }).catch((error) => { console.error("[jobs/applications] card failed", error); return null; });
  if (conversationId) await writeArea("empleos", () => db.from("job_applications").update({ conversation_id: conversationId }).eq("id", applicationId));
  await db.from("job_application_drafts").delete().eq("user_id", user.id).eq("job_id", jobId);
  avisoDeLaPostulacion(db, applicationId, duenoProfileId);
  const tituloEmpleo = String(job.title ?? "su empleo");
  despuesDeResponder(avisarPorCorreoSinApp({
    destinatarios: [duenoProfileId], eventId: applicationId,
    asunto: `Nueva postulación a "${tituloEmpleo}"`,
    titular: `Una persona se postuló a "${tituloEmpleo}".`,
    parrafos: ["Ábrala para ver su currículum y sus respuestas."],
    boton: { texto: "Ver la postulación", ruta: `${empleador?.profile_id ? "/dashboard/profesional?mode=offer&tab=jobs&job=" : "/empleos/mis-empleos?job="}${jobId}&postulante=${applicationId}` },
    porQue: "Le llega porque publicó un empleo en ContrataCR.",
    campana: "aviso-postulacion",
  }), "jobs-application:correo");
  return json({ ok: true, applicationId, conversationId });
}

type Admin = ReturnType<typeof createAdminClient>;
/** The notice of what just changed: the database gave it with the row, or it noted it for the site to give (docs/infra/avisos-del-sitio.md). Then its push. */
function avisoDeLaPostulacion(db: Admin, applicationId: string, persona: string | null) {
  avisar(persona, { tema: "avisos", que: "nuevo" });
  const contada = avisosDelSitio() ? contarNotas(db, applicationId) : Promise.resolve(0);
  despuesDeResponder(contada.then(() => drainPushOutbox({ limit: 10 })), "jobs-application:drain");
}
async function enviarTarjeta(db: Admin, { userId, professionalId, professionalProfileId, card }: { userId: string; professionalId: string; professionalProfileId: string; card: TarjetaPostulacion }): Promise<string | null> {
  const { data: existente } = await db.from("direct_conversations")
    .select("id, status, contexts")
    .eq("client_id", userId).eq("professional_id", professionalId)
    .in("status", ["open", "blocked"])
    .order("last_message_at", { ascending: false, nullsFirst: false })
    .limit(1).maybeSingle();
  // Una conversación bloqueada no se reabre por una postulación: llega al panel igual.
  if (existente?.status === "blocked") return null;
  const origen = { type: "profile", title: card.jobTitle, at: new Date().toISOString() };
  // Their unread number is about to change (docs/infra/sin-leer-d1.md); the copy of the minute ends the note.
  await avisarCambio([userId, professionalProfileId]);
  let conversationId = existente?.id as string | undefined;
  if (!conversationId) {
    const { data: creada, error } = await db.from("direct_conversations").insert({
      client_id: userId, professional_id: professionalId, professional_profile_id: professionalProfileId,
      subject: card.jobTitle, contexts: [origen],
    }).select("id").single();
    if (error || !creada) throw error ?? new Error("conversation");
    conversationId = creada.id as string;
  } else {
    const previos = Array.isArray(existente?.contexts) ? existente.contexts as Array<Record<string, unknown>> : [];
    await db.from("direct_conversations").update({
      subject: card.jobTitle, contexts: [origen, ...previos.filter((c) => c?.title !== card.jobTitle)].slice(0, 12),
      client_deleted_at: null, professional_deleted_at: null, updated_at: new Date().toISOString(),
    }).eq("id", conversationId);
  }
  const texto = `Postulación a "${card.jobTitle}"`.slice(0, 2000), seguir = seguirEnvio(db, { conversationId, senderId: userId, body: texto });
  if (process.env.MENSAJES_DO_WRITE === "1" && !(await (await import("@/lib/direct-chat/buzon")).vaciar(db, conversationId))) throw new Error("earlier messages are still waiting");
  const { data: enviado, error } = await cambiandoHilo(conversationId, () => db.rpc("send_direct_message_atomic", {
    p_conversation_id: conversationId,
    p_sender_id: userId,
    p_body: texto,
    p_attachment_urls: [],
    p_card: card,
  }));
  seguir?.({ message: Array.isArray(enviado) ? enviado[0] : enviado, error });
  if (error) throw error;
  despuesDeResponder(copiarCambio(), "jobs-application:copia");
  avisarMensaje({ id: conversationId, client_id: userId, professional_profile_id: professionalProfileId }, userId);
  return conversationId;
}

export async function PATCH(req: Request) {
  const limitado = await enforceRateLimit(req, "postulacion-estado", 120, 3_600_000);
  if (limitado) return limitado;
  const en = esEn(req);
  if (!mismoOrigen(req)) return json({ error: en ? "Request not allowed." : "Solicitud no permitida." }, 403);
  const { user } = await usuario();
  if (!user) return json({ error: en ? "Sign in." : "Inicie sesión." }, 401);
  const body = await req.json().catch(() => ({})) as { id?: unknown; status?: unknown };
  const id = String(body.id ?? "");
  const status = String(body.status ?? "");
  if (!UUID.test(id)) return json({ error: en ? "Application not found." : "Postulación no encontrada." }, 404);
  const db = createAdminClient();
  const embedCliente = await embedEmpleadorCliente();
  const { data: app } = await db.from("job_applications")
    .select(`id, status, applicant_id, cv_file_path, letter_file_path, job_posts!inner(id, title, professionals!job_posts_employer_id_fkey(profile_id)${embedCliente})` as "*")
    .eq("id", id).maybeSingle();
  const jobRow = (Array.isArray(app?.job_posts) ? app?.job_posts[0] : app?.job_posts) as Parameters<typeof duenoDeEmpleo>[0];
  if (!app) return json({ error: en ? "Application not found." : "Postulación no encontrada." }, 404);
  const esEmpleador = duenoDeEmpleo(jobRow).profileId === user.id;
  const esPostulante = app.applicant_id === user.id;
  // Para cualquier otra persona la postulación no existe.
  if (!esEmpleador && !esPostulante) return json({ error: en ? "Application not found." : "Postulación no encontrada." }, 404);
  if (app.status === "withdrawn") return json({ error: en ? "This application was withdrawn." : "Esta postulación fue retirada." }, 409);

  if (esPostulante && status === "withdrawn") {
    const archivos = [app.cv_file_path, app.letter_file_path].filter((p): p is string => typeof p === "string" && !!p);
    const { error } = await writeArea("empleos", () => db.from("job_applications").update({
      status: "withdrawn", withdrawn_at: new Date().toISOString(),
      cv_source: null, cv_snapshot: null, cv_file_path: null, cv_file_mime: null,
      letter_source: "none", letter_snapshot: null, letter_file_path: null, letter_file_mime: null,
    }).eq("id", id).eq("applicant_id", user.id));
    if (error) return json({ error: en ? "We could not withdraw it. Try again." : "No se pudo retirar. Inténtelo nuevamente." }, 500);
    if (archivos.length) await fileBucket(db, CV_BUCKET).remove(archivos);
    avisoDeLaPostulacion(db, id, duenoDeEmpleo(jobRow).profileId);
    return json({ ok: true, status: "withdrawn" });
  }
  if (!esEmpleador || !(ESTADOS_POSTULACION as readonly string[]).includes(status)) {
    return json({ error: en ? "Invalid status." : "Estado no válido." }, 400);
  }
  if (status === app.status) return json({ ok: true, status });
  const { error } = await writeArea("empleos", () => db.from("job_applications").update({ status }).eq("id", id));
  if (error) return json({ error: en ? "We could not change the status." : "No se pudo cambiar el estado." }, 500);
  avisoDeLaPostulacion(db, id, app.applicant_id as string | null);
  // Quien usa solo la página no recibe avisos en el teléfono: las respuestas que está esperando le llegan por correo.
  const noticia = ({ shortlisted: "Lo preseleccionaron", hired: "Lo eligieron", rejected: "Ya hay respuesta" } as Record<string, string>)[status];
  if (noticia && app.applicant_id) {
    const puesto = repairVisibleText(String((jobRow as { title?: string | null } | null)?.title ?? "")) || "este empleo";
    const empleoId = String((jobRow as { id?: string } | null)?.id ?? "");
    despuesDeResponder(avisarPorCorreoSinApp({
      destinatarios: [String(app.applicant_id)], eventId: `${id}:${status}`,
      asunto: status === "rejected" ? `Respuesta a su postulación a "${puesto}"` : `${noticia} para "${puesto}"`,
      titular: status === "rejected" ? `Quien publicó "${puesto}" no continuará con su postulación.` : `${noticia} para "${puesto}".`,
      parrafos: [status === "rejected" ? "Gracias por postularse. Hay más empleos publicados en ContrataCR." : "Quien publicó el empleo puede comunicarse con usted para seguir el proceso."],
      boton: { texto: "Ver mi postulación", ruta: `/empleos/${empleoId}/postular` },
      porQue: "Le llega porque se postuló a un empleo en ContrataCR.",
      campana: "aviso-postulacion",
    }), "jobs-application:correo-postulante");
  }
  return json({ ok: true, status });
}
