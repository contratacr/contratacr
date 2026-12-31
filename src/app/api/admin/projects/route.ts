import { writeArea } from "@/lib/data-d1";
import { readAllAdminRows, readAdminRowsByIds } from "@/lib/admin/read-all-rows";
import { NextResponse } from "next/server";
import { getModerationAdmin as getApiAdmin } from "@/lib/moderation/admin";
import { auditUserAction } from "@/lib/audit/user-action";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategoryLabel } from "@/lib/data/categories";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { emptyPublicationStats, readPublicationStats } from "@/lib/admin/publication-stats";
import { formatFullPersonName } from "@/lib/display-name";

type ProposalSummary = {
  id: string;
  status: string | null;
  professional_id: string | null;
};

type ProjectRow = {
  id: string;
  title: string | null;
  description: string | null;
  status: string | null;
  category_id: string | null;
  provincia_id: string | null;
  canton_id: string | null;
  budget_min: number | null;
  budget_max: number | null;
  timeline: string | null;
  client_identity_status: string | null;
  client_id: string | null;
  client_name_snapshot: string | null;
  client_email_snapshot: string | null;
  client_phone_snapshot: string | null;
  accepted_professional_id: string | null;
  created_at: string;
  updated_at: string | null;
  completed_at: string | null;
  work_done_at: string | null;
  archived_by_client: boolean | null;
  allow_direct_contact: boolean | null;
  for_someone_else: boolean | null;
  beneficiary_name: string | null;
  beneficiary_dob: string | null;
  profiles?: {
    full_name: string | null;
    avatar_url: string | null;
  } | null;
  proposals?: ProposalSummary[] | null;
};

type ProfessionalRow = {
  id: string;
  profile_id: string | null;
  slug: string | null;
  business_name: string | null;
  profiles?: {
    full_name: string | null;
    email: string | null;
    avatar_url: string | null;
  } | null;
};

function normalize(value: string | null | undefined) {
  return (value ?? "")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "");
}

function countsFor(rows: ProjectRow[]) {
  return {
    all: rows.length,
    open: rows.filter((row) => row.status === "open").length,
    in_progress: rows.filter((row) => row.status === "in_progress").length,
    awaiting_confirmation: rows.filter((row) => row.status === "awaiting_confirmation").length,
    completed: rows.filter((row) => row.status === "completed").length,
    cancelled: rows.filter((row) => row.status === "cancelled").length,
  };
}

function locationLabel(row: ProjectRow) {
  const province = row.provincia_id ? getProvinceById(row.provincia_id)?.name : null;
  const canton = row.canton_id ? getCantonById(row.canton_id)?.name : null;
  return [canton, province].filter(Boolean).join(", ") || null;
}

export async function GET(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const url = new URL(req.url);
  const filter = url.searchParams.get("filter") ?? "all";
  const q = (url.searchParams.get("q") ?? "").trim();
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize") ?? "25") || 25));
  const db = createAdminClient();
  const held=await readAllAdminRows((from,to)=>db.from("moderation_holds").select("target_id").eq("target_type","project").eq("active",true).order("target_id").range(from,to));
  if(held.error)return NextResponse.json({error:"No se pudo comprobar el estado de moderación."},{status:503});
  const heldIds=new Set((held.data??[]).map(row=>row.target_id));

  const rows: ProjectRow[] = [];
  const batchSize = 1000;
  // Each page starts after the last id of the one before (by position every page walks again over the earlier rows); the order of the list, newest first, is set after.
  for (let after: string | null = null; ; ) {
    const page = db
      .from("projects")
      .select(`
        id, title, description, status, category_id, provincia_id, canton_id,
        budget_min, budget_max, timeline, client_identity_status,
        client_name_snapshot, client_email_snapshot, client_phone_snapshot,
        client_id, accepted_professional_id, created_at, updated_at,
        completed_at, work_done_at, archived_by_client, allow_direct_contact,
        for_someone_else, beneficiary_name, beneficiary_dob,
        profiles:client_id(full_name, avatar_url)
      `)
      .order("id")
      .limit(batchSize);
    const { data, error } = await (after ? page.gt("id", after) : page);

    if (error) {
      console.error("[admin/projects] list error:", error);
      return NextResponse.json({ error: "No se pudieron cargar los proyectos." }, { status: 500 });
    }

    rows.push(...((data ?? []) as unknown as ProjectRow[]));
    if ((data ?? []).length < batchSize) break;
    after = rows[rows.length - 1].id;
  }
  rows.sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? -1 : 1));

  const acceptedIds = [...new Set(rows.map((row) => row.accepted_professional_id).filter((id): id is string => !!id))];
  const professionalMap = new Map<string, ProfessionalRow>();
  if (acceptedIds.length > 0) {
    const { data, error } = await readAdminRowsByIds(acceptedIds, (batch, from, to) => db
      .from("professionals")
      .select("id, profile_id, slug, business_name, profiles(full_name, email, avatar_url)")
      .in("id", batch).order("id").range(from, to));
    if (!error) {
      for (const pro of (data ?? []) as unknown as ProfessionalRow[]) professionalMap.set(pro.id, pro);
    }
  }

  // The e-mail and the ID number of each client, asked apart: contact details are never read next to a row that may be saved in D1.
  const clientes = new Map<string, { email: string | null; cedula: string | null }>();
  const clienteIds = [...new Set(rows.map((row) => row.client_id).filter((id): id is string => !!id))];
  if (clienteIds.length > 0) {
    const { data, error } = await readAdminRowsByIds(clienteIds, (batch, from, to) => db.from("profiles").select("id, email, cedula").in("id", batch).order("id").range(from, to));
    if (error) return NextResponse.json({ error: "No se pudieron cargar los proyectos." }, { status: 500 });
    for (const c of (data ?? []) as Array<{ id: string; email: string | null; cedula: string | null }>) clientes.set(c.id, c);
  }
  const deCliente = (row: ProjectRow) => (row.client_id ? clientes.get(row.client_id) : undefined);

  const counts = countsFor(rows);
  const queryTokens = normalize(q).split(/\s+/).filter(Boolean);
  const filtered = rows.filter((row) => {
    if (filter !== "all" && row.status !== filter) return false;
    if (queryTokens.length === 0) return true;

    const accepted = row.accepted_professional_id ? professionalMap.get(row.accepted_professional_id) : null;
    const loc = locationLabel(row);
    const haystack = normalize([
      row.id,
      row.title,
      row.description,
      row.category_id,
      row.category_id ? getCategoryLabel(row.category_id) : "",
      loc,
      row.timeline,
      row.status,
      row.client_name_snapshot,
      row.client_email_snapshot,
      row.profiles?.full_name,
      deCliente(row)?.email,
      deCliente(row)?.cedula,
      accepted?.business_name,
      accepted?.profiles?.full_name,
      accepted?.profiles?.email,
    ].filter(Boolean).join(" "));
    return queryTokens.every((token) => haystack.includes(token));
  });

  const total = filtered.length;
  const start = (page - 1) * pageSize;
  // CUÁNTOS LE ESCRIBIERON, no cuántas propuestas recibió. Las propuestas se
  // retiraron: el panel mostraba «0 total» en todos los proyectos porque ya
  // nadie las crea. Hoy el profesional contacta por WhatsApp (o lo llama) y
  // eso sí queda registrado, con el proyecto en la metadata del evento. Mismo
  // conteo que empleos y promociones: clics, personas distintas y vistas.
  const stats = await readPublicationStats(db, "project", filtered.slice(start, start + pageSize).map((row) => row.id as string));
  if (stats.error) return NextResponse.json({ error: "No se pudo contar los contactos." }, { status: 500 });
  const items = filtered.slice(start, start + pageSize).map((row) => {
    const accepted = row.accepted_professional_id ? professionalMap.get(row.accepted_professional_id) : null;
    return {
      id: row.id,
      title: row.title ?? "Proyecto sin titulo",
      description: row.description,
      status: row.status ?? "open",
      category_id: row.category_id,
      category_label: row.category_id ? getCategoryLabel(row.category_id) : null,
      location_label: locationLabel(row),
      budget_min: row.budget_min,
      budget_max: row.budget_max,
      timeline: row.timeline,
      client_identity_status: row.client_identity_status,
      created_at: row.created_at,
      updated_at: row.updated_at,
      completed_at: row.completed_at,
      work_done_at: row.work_done_at,
      archived_by_client: row.archived_by_client === true,
      // Falso solo en los publicados antes del tablero público.
      allow_direct_contact: row.allow_direct_contact !== false,
      for_someone_else: row.for_someone_else === true,
      beneficiary_name: row.beneficiary_name,
      beneficiary_dob: row.beneficiary_dob,
      stats: stats.data.get(row.id as string) ?? emptyPublicationStats(),
      client: {
        id: row.client_id,
        name: formatFullPersonName(row.profiles?.full_name || row.client_name_snapshot) || "Cliente",
        email: row.client_email_snapshot ?? deCliente(row)?.email ?? null,
        cedula: deCliente(row)?.cedula ?? null,
        avatar_url: row.profiles?.avatar_url ?? null,
        phone: row.client_phone_snapshot ?? null,
      },
      accepted_professional: accepted
        ? {
            id: accepted.id,
            profile_id: accepted.profile_id,
            slug: accepted.slug,
            name: accepted.business_name || formatFullPersonName(accepted.profiles?.full_name) || "Profesional",
            email: accepted.profiles?.email ?? null,
            avatar_url: accepted.profiles?.avatar_url ?? null,
          }
        : null,
    };
  });

  return NextResponse.json({
    projects: items.map(item=>({...item,moderationHidden:heldIds.has(item.id)})),
    counts,
    pagination: {
      page,
      pageSize,
      total,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}
// DELETE /api/admin/projects?id=… — removes the project and its proposals.
// PATCH /api/admin/projects — saca al tablero público un proyecto que se
// publicó antes de que el tablero existiera. Esos nacieron con el permiso en
// `false` (migración 207): bajo la regla vieja los veían los profesionales de
// su oficio en «Oportunidades», y al retirarse esa pestaña dejaron de verse
// del todo. Encenderlo les devuelve audiencia; el alcance es mayor, así que la
// decisión es de un administrador y queda en la bitácora.
export async function PATCH(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  const { id, action } = await req.json().catch(() => ({ id: "", action: "" }));
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ""))) return NextResponse.json({ error: "Identificador requerido." }, { status: 400 });
  if (action !== "publicar_en_tablero") return NextResponse.json({ error: "Acción no soportada." }, { status: 400 });

  const db = createAdminClient();
  const { data: proyecto } = await db.from("projects").select("id, status, title, client_id, target_professional_id").eq("id", id).maybeSingle();
  if (!proyecto) return NextResponse.json({ error: "Proyecto no encontrado." }, { status: 404 });
  if (proyecto.target_professional_id) return NextResponse.json({ error: "Esta solicitud es para un solo profesional: no sale al tablero." }, { status: 409 });
  if (proyecto.status !== "open") return NextResponse.json({ error: "Solo un proyecto abierto sale al tablero." }, { status: 409 });

  const { error } = await writeArea(["tableros", "solicitudes"], () => db.from("projects").update({ allow_direct_contact: true }).eq("id", id));
  if (error) {
    console.error("[admin/projects] publicar", error.message);
    return NextResponse.json({ error: "No se pudo publicar en el tablero." }, { status: 500 });
  }
  await auditUserAction(db, req, {
    actorUserId: admin.id,
    actorRole: "admin",
    action: "project.publicar_en_tablero",
    entityTable: "projects",
    entityId: String(id),
    entityOwnerUserId: proyecto.client_id ?? null,
    beforeData: { allow_direct_contact: false, title: proyecto.title },
    afterData: { allow_direct_contact: true, title: proyecto.title },
  });
  return NextResponse.json({ ok: true, id });
}

export async function DELETE(){if(!(await getApiAdmin()))return NextResponse.json({error:"No autorizado"},{status:403});return NextResponse.json({error:"Use el retiro reversible desde Reportes y moderación."},{status:405});}
