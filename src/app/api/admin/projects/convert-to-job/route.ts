import { writeArea } from "@/lib/data-d1";
import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { moderationAccess } from "@/lib/moderation/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditUserAction } from "@/lib/audit/user-action";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { rutaEmpleo } from "@/lib/marketplace-url";
import { findConvertedJob, JOB_STATUS_PARAMS, planEmployerProfile, planProjectToJob, type ConvertOverrides, type EmployerProfileRow } from "@/lib/admin/project-to-job";

// POST /api/admin/projects/convert-to-job
//   { projectId, dryRun?, title?, description?, serviceCategoryId?,
//     employmentType?, experienceLevel?, workplaceType?, locationLabel?, openings?,
//     jobStatus? ("pending_review" | "published") }
//
// Una cuenta publicó una vacante dentro de «Solicitudes». Un administrador
// (permiso de moderación) la pasa a «Empleos» como empleo del MISMO dueño, con
// el mismo texto, sin pedirle que la republique. Si el dueño es un profesional,
// el empleo sale publicado (como siempre). Si es un CLIENTE (migración 775), se
// crea su perfil de empleador con el nombre y el WhatsApp de la solicitud y el
// empleo queda EN REVISIÓN, salvo que el administrador pida `jobStatus:
// "published"` (entonces queda aprobado por él). La solicitud no se borra: queda
// cancelada y archivada (reversible). No se avisa a profesionales ni al dueño
// (aprobar después, desde el panel de empleos, sí avisa a los profesionales).
// Es idempotente: una segunda llamada devuelve el empleo ya creado.
// `dryRun: true` solo devuelve lo que se crearía.

const AUDIT_ACTION = "project.convert_to_job";
const UUID = /^[0-9a-f-]{36}$/i;
const OVERRIDE_KEYS = ["title", "description", "serviceCategoryId", "employmentType", "experienceLevel", "workplaceType", "locationLabel", "openings"] as const;

function revalidateViews(jobId: string, projectId: string) {
  for (const locale of ["es", "en"]) {
    for (const base of ["/empleos", "/solicitudes", "/dashboard/profesional"]) for (const r of rutasDeCache(locale, base)) revalidatePath(r);
    for (const r of rutasDeCache(locale, `/empleos/${jobId}`)) revalidatePath(r);
    for (const r of rutasDeCache(locale, `/solicitudes/${projectId}`)) revalidatePath(r);
  }
}

export async function POST(request: Request) {
  const access = await moderationAccess();
  if (!access) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Origen inválido" }, { status: 403 });
  const body = await request.json().catch(() => ({}));
  const projectId = String(body?.projectId ?? "");
  if (!UUID.test(projectId)) return NextResponse.json({ error: "projectId requerido." }, { status: 400 });
  if (body?.dryRun !== undefined && typeof body.dryRun !== "boolean") return NextResponse.json({ error: "dryRun debe ser true o false." }, { status: 400 });
  const dryRun = body?.dryRun === true;
  if (body?.jobStatus !== undefined && !(JOB_STATUS_PARAMS as readonly unknown[]).includes(body.jobStatus)) return NextResponse.json({ error: "jobStatus debe ser «pending_review» o «published».", code: "bad_job_status" }, { status: 400 });
  const jobStatus = body?.jobStatus as (typeof JOB_STATUS_PARAMS)[number] | undefined;
  const overrides: ConvertOverrides = {};
  for (const key of OVERRIDE_KEYS) if (body?.[key] !== undefined) overrides[key] = body[key];

  const db = createAdminClient();
  const { data: project, error: projectError } = await db.from("projects")
    .select("id, title, description, status, category_id, provincia_id, canton_id, client_id, client_phone_snapshot, accepted_professional_id, created_at, archived_by_client")
    .eq("id", projectId).maybeSingle();
  if (projectError) return NextResponse.json({ error: "No se pudo leer la solicitud." }, { status: 500 });
  if (!project) return NextResponse.json({ error: "Solicitud no encontrada." }, { status: 404 });
  if (!project.client_id) return NextResponse.json({ error: "La solicitud no tiene dueño." }, { status: 422 });

  const { data: hold, error: holdError } = await db.from("moderation_holds").select("target_id").eq("target_type", "project").eq("target_id", projectId).eq("active", true).maybeSingle();
  if (holdError) return NextResponse.json({ error: "No se pudo comprobar el estado de moderación." }, { status: 503 });
  if (hold) return NextResponse.json({ error: "La solicitud está retirada por moderación. Restáurela antes de pasarla a empleos." }, { status: 409 });

  const { data: profile } = await db.from("profiles").select("id, is_disabled, full_name, phone").eq("id", project.client_id).maybeSingle();
  if (!profile || profile.is_disabled === true) return NextResponse.json({ error: "La cuenta del dueño no existe o está deshabilitada." }, { status: 422 });
  const { data: pros, error: prosError } = await db.from("professionals").select("id").eq("profile_id", project.client_id).limit(2);
  if (prosError) return NextResponse.json({ error: "No se pudo leer la cuenta profesional del dueño." }, { status: 500 });
  if (pros && pros.length > 1) return NextResponse.json({ error: "El dueño tiene más de una cuenta profesional; resuélvalo manualmente." }, { status: 409 });
  // Sin cuenta profesional el dueño es un cliente: su empleador es el perfil de empleador (775).
  const employerId = (pros?.[0]?.id as string | undefined) ?? undefined;
  let employerProfileId: string | null = null;
  if (!employerId) {
    const { data: perfilEmpleador, error: perfilError } = await db.from("employer_profiles").select("id").eq("profile_id", project.client_id).maybeSingle();
    if (perfilError) return NextResponse.json({ error: "No se pudo leer el perfil de empleador del dueño." }, { status: 500 });
    employerProfileId = (perfilEmpleador?.id as string | undefined) ?? null;
  }

  const province = project.provincia_id ? getProvinceById(project.provincia_id)?.name : null;
  const canton = project.canton_id ? getCantonById(project.canton_id)?.name : null;
  const projectLocationLabel = canton && province ? `${canton}, ${province}` : null;

  // Primero lo ya convertido: aunque la solicitud ya no esté abierta.
  const { data: audited } = await db.from("user_action_audit").select("after_data").eq("action", AUDIT_ACTION).eq("entity_id", projectId).order("created_at", { ascending: false }).limit(1);
  const auditedJobId = (audited?.[0]?.after_data as { job_id?: string } | null)?.job_id ?? null;
  let existing: { id: string; title: string } | null = null;
  if (auditedJobId && UUID.test(auditedJobId)) {
    const { data } = await db.from("job_posts").select("id, title").eq("id", auditedJobId).maybeSingle();
    existing = data ?? null;
  }
  const probe = planProjectToJob({ project: { ...project, status: "open", accepted_professional_id: null }, employerId, employerProfileId, jobStatus, projectLocationLabel, overrides });
  if (!existing && probe.ok && (employerId || employerProfileId)) {
    const { data: candidates } = await db.from("job_posts").select((employerId ? "id, employer_id, title, description, created_at" : "id, employer_id, employer_profile_id, title, description, created_at") as "*").eq(employerId ? "employer_id" : "employer_profile_id", (employerId ?? employerProfileId) as string).gte("created_at", project.created_at).limit(50);
    existing = findConvertedJob(probe.job, project.created_at, candidates ?? []);
  }

  const plan = existing ? probe : planProjectToJob({ project, employerId, employerProfileId, jobStatus, projectLocationLabel, overrides });
  // El perfil de empleador de un cliente que aún no lo tiene, con lo que dicen su cuenta y su solicitud.
  const newProfilePlan = !employerId && !employerProfileId ? planEmployerProfile({ profileId: project.client_id, fullName: profile.full_name, accountPhone: profile.phone, project, projectLocationLabel }) : null;
  if (!existing && newProfilePlan && !newProfilePlan.ok) return NextResponse.json({ error: newProfilePlan.error, code: newProfilePlan.code }, { status: 422 });
  const newProfileRow: EmployerProfileRow | null = newProfilePlan?.ok ? newProfilePlan.row : null;
  if (!existing && !plan.ok) return NextResponse.json({ error: plan.error, code: plan.code }, { status: plan.code === "project_not_open" || plan.code === "project_has_professional" ? 409 : 400 });

  const origin = new URL(request.url).origin;
  const urlOf = (job: { id: string; title: string }) => `${origin}${rutaEmpleo(job)}`;
  const archiveNeeded = project.status === "open" || (project.status === "cancelled" && project.archived_by_client !== true);

  if (dryRun) {
    return NextResponse.json({
      dryRun: true,
      alreadyConverted: !!existing,
      existingJob: existing ? { id: existing.id, url: urlOf(existing) } : null,
      wouldCreate: !existing && plan.ok ? plan.job : null,
      categoryNote: plan.ok ? plan.categoryNote : null,
      wouldArchiveProject: { id: projectId, status: "cancelled", archived_by_client: true, needed: archiveNeeded },
      employerId: employerId ?? null,
      employerKind: employerId ? "professional" : "client",
      employerProfileId,
      wouldCreateEmployerProfile: !existing && !employerId && !employerProfileId ? newProfileRow : null,
      jobStatus: plan.ok ? plan.job.status : null,
      ownerUserId: project.client_id,
    });
  }

  let job: { id: string; title: string } | null = existing;
  let profileCreated = false;
  const created = !existing;
  if (!job) {
    if (!plan.ok) return NextResponse.json({ error: plan.error, code: plan.code }, { status: 400 });
    if (!employerId && !employerProfileId && newProfileRow) {
      const { data: nuevoPerfil, error: nuevoPerfilError } = await db.from("employer_profiles").upsert(newProfileRow, { onConflict: "profile_id" }).select("id").single();
      if (nuevoPerfilError || !nuevoPerfil) {
        console.error("[admin/convert-to-job] employer profile", nuevoPerfilError?.code, nuevoPerfilError?.message);
        return NextResponse.json({ error: "No se pudo crear el perfil de empleador del dueño." }, { status: 500 });
      }
      employerProfileId = nuevoPerfil.id as string;
      profileCreated = true;
    }
    // Un cliente cuyo empleo el administrador publica directamente queda aprobado por él.
    const aprobacion = !employerId && plan.job.status === "published" ? { approved_at: new Date().toISOString(), approved_by: access.admin.id } : {};
    const insertar = (fila: Record<string, unknown>) => db.from("job_posts").insert(fila).select("id, title").single();
    let { data, error } = await writeArea(["tableros", "empleos"], () => insertar({ ...plan.job, ...(employerId ? {} : { employer_profile_id: employerProfileId }), ...aprobacion }));
    if (error && error.code !== "42501") {
      // La columna contact_whatsapp llega con la migración 209: igual que el
      // formulario, se reintenta sin ella antes de rendirse.
      console.error("[admin/convert-to-job] primer intento falló; se reintenta sin contact_whatsapp", error.code, error.message);
      const { contact_whatsapp: _sinColumna, ...resto } = plan.job;
      void _sinColumna;
      ({ data, error } = await writeArea(["tableros", "empleos"], () => insertar({ ...resto, ...(employerId ? {} : { employer_profile_id: employerProfileId }), ...aprobacion })));
    }
    if (error?.code === "42501") return NextResponse.json({ error: "La cuenta del dueño está restringida por moderación; no se puede crear el empleo." }, { status: 409 });
    if (error || !data?.id) {
      console.error("[admin/convert-to-job] insert", error?.code, error?.message);
      return NextResponse.json({ error: "No se pudo crear el empleo." }, { status: 500 });
    }
    job = data as { id: string; title: string };
  }

  // Lo menos destructivo que ya existe en el esquema: cancelada + archivada
  // por el cliente. Sale del tablero y del panel del dueño; no se borra nada.
  if (archiveNeeded) {
    const { error: archiveError } = await writeArea(["tableros", "solicitudes"], () => db.from("projects").update({ status: "cancelled", archived_by_client: true, updated_at: new Date().toISOString() }).eq("id", projectId));
    if (archiveError) {
      console.error("[admin/convert-to-job] archive", archiveError.code, archiveError.message);
      if (created) await auditUserAction(db, request, { actorUserId: access.admin.id, actorRole: "admin", action: AUDIT_ACTION, entityTable: "projects", entityId: projectId, entityOwnerUserId: project.client_id, beforeData: { status: project.status, title: project.title }, afterData: { job_id: job.id, project_archived: false } });
      return NextResponse.json({ error: "El empleo se creó, pero no se pudo archivar la solicitud. Repita la llamada: no se duplicará.", jobId: job.id, url: urlOf(job) }, { status: 500 });
    }
  }

  if (created || archiveNeeded) {
    await auditUserAction(db, request, {
      actorUserId: access.admin.id,
      actorRole: "admin",
      action: AUDIT_ACTION,
      entityTable: "projects",
      entityId: projectId,
      entityOwnerUserId: project.client_id,
      beforeData: { status: project.status, archived_by_client: project.archived_by_client === true, title: project.title, description: project.description, category_id: project.category_id },
      afterData: { job_id: job.id, employer_id: employerId ?? null, employer_profile_id: employerProfileId, employer_profile_created: profileCreated, job_status: plan.ok ? plan.job.status : null, status: "cancelled", archived_by_client: true, created, project_archived: true },
    });
  }
  revalidateViews(job.id, projectId);
  return NextResponse.json({ ok: true, created, alreadyConverted: !created, jobId: job.id, url: urlOf(job), employerKind: employerId ? "professional" : "client", employerProfileId, employerProfileCreated: profileCreated, jobStatus: plan.ok ? plan.job.status : null, projectId, projectStatus: "cancelled", projectArchived: true });
}
