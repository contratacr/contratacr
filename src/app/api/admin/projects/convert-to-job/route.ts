import { NextResponse } from "next/server";
import { revalidatePath } from "next/cache";
import { moderationAccess } from "@/lib/moderation/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { auditUserAction } from "@/lib/audit/user-action";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { rutaEmpleo } from "@/lib/marketplace-url";
import { findConvertedJob, planProjectToJob, type ConvertOverrides } from "@/lib/admin/project-to-job";

// POST /api/admin/projects/convert-to-job
//   { projectId, dryRun?, title?, description?, serviceCategoryId?,
//     employmentType?, experienceLevel?, workplaceType?, locationLabel?, openings? }
//
// Una cuenta profesional publicó una vacante dentro de «Solicitudes». Un
// administrador (permiso de moderación) la pasa a «Empleos» como empleo del
// MISMO dueño, con el mismo texto, sin pedirle que la republique. La solicitud
// no se borra: queda cancelada y archivada (reversible). No se avisa a
// profesionales ni al dueño. Es idempotente: una segunda llamada devuelve el
// empleo ya creado. `dryRun: true` solo devuelve lo que se crearía.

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

  const { data: profile } = await db.from("profiles").select("id, is_disabled").eq("id", project.client_id).maybeSingle();
  if (!profile || profile.is_disabled === true) return NextResponse.json({ error: "La cuenta del dueño no existe o está deshabilitada." }, { status: 422 });
  const { data: pros, error: prosError } = await db.from("professionals").select("id").eq("profile_id", project.client_id).limit(2);
  if (prosError) return NextResponse.json({ error: "No se pudo leer la cuenta profesional del dueño." }, { status: 500 });
  if (!pros?.length) return NextResponse.json({ error: "El dueño no tiene cuenta profesional, así que no puede ser empleador." }, { status: 422 });
  if (pros.length > 1) return NextResponse.json({ error: "El dueño tiene más de una cuenta profesional; resuélvalo manualmente." }, { status: 409 });
  const employerId = pros[0].id as string;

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
  const probe = planProjectToJob({ project: { ...project, status: "open", accepted_professional_id: null }, employerId, projectLocationLabel, overrides });
  if (!existing && probe.ok) {
    const { data: candidates } = await db.from("job_posts").select("id, employer_id, title, description, created_at").eq("employer_id", employerId).gte("created_at", project.created_at).limit(50);
    existing = findConvertedJob(probe.job, project.created_at, candidates ?? []);
  }

  const plan = existing ? probe : planProjectToJob({ project, employerId, projectLocationLabel, overrides });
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
      employerId,
      ownerUserId: project.client_id,
    });
  }

  let job: { id: string; title: string } | null = existing;
  const created = !existing;
  if (!job) {
    if (!plan.ok) return NextResponse.json({ error: plan.error, code: plan.code }, { status: 400 });
    const insertar = (fila: Record<string, unknown>) => db.from("job_posts").insert(fila).select("id, title").single();
    let { data, error } = await insertar(plan.job);
    if (error && error.code !== "42501") {
      // La columna contact_whatsapp llega con la migración 209: igual que el
      // formulario, se reintenta sin ella antes de rendirse.
      console.error("[admin/convert-to-job] primer intento falló; se reintenta sin contact_whatsapp", error.code, error.message);
      const { contact_whatsapp: _sinColumna, ...resto } = plan.job;
      void _sinColumna;
      ({ data, error } = await insertar(resto));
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
    const { error: archiveError } = await db.from("projects").update({ status: "cancelled", archived_by_client: true, updated_at: new Date().toISOString() }).eq("id", projectId);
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
      afterData: { job_id: job.id, employer_id: employerId, status: "cancelled", archived_by_client: true, created, project_archived: true },
    });
  }
  revalidateViews(job.id, projectId);
  return NextResponse.json({ ok: true, created, alreadyConverted: !created, jobId: job.id, url: urlOf(job), projectId, projectStatus: "cancelled", projectArchived: true });
}
