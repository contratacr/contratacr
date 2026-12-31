import { writeArea } from "@/lib/data-d1";
import { readAllAdminRows, readAllRowsAfter, readAdminRowsByIds } from "@/lib/admin/read-all-rows";
import type { Resultado } from "@/lib/moderation/decision-d1";
import { revalidatePath } from "next/cache";
import { rutasDeCache } from "@/lib/prefijo-de-idioma";
import { avisarVacanteAProfesionales } from "@/lib/jobs/aviso-de-vacante";
import { primero } from "@/lib/jobs/empleador";
import { avisarRevisionDeEmpleo } from "@/lib/jobs/aviso-de-cierre";
import { avisarPorCorreoSinApp } from "@/lib/notifications/aviso-por-correo";
import { embedEmpleadorCliente, empleosDeClientesDisponibles } from "@/lib/jobs/empleador-server";
import { rutaEmpleo, rutaPromocion } from "@/lib/marketplace-url";
import { moderationAccess } from "@/lib/moderation/admin";
import { NextResponse } from "next/server";
import { getModerationAdmin as getApiAdmin } from "@/lib/moderation/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategoryLabel } from "@/lib/data/categories";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { emptyPublicationStats, readPublicationStats } from "@/lib/admin/publication-stats";
import { formatFullPersonName } from "@/lib/display-name";

// /api/admin/marketplace — the job board and the offers board as the owner sees
// them: every publication with the account that created it, its status, its
// reach (views and WhatsApp clicks: applications no longer exist) and the
// moderation actions an admin can take.
//
//   GET  ?kind=jobs|offers&filter=all|published|paused|closed|expired|sold_out|draft&q=&page=
//   PATCH { kind, id, status }   — pause, republish, close or expire a publication

const PAGE_SIZE = 25;

type CreatorRow = {
  id: string;
  profile_id: string | null;
  slug: string | null;
  business_name: string | null;
  verification_status: string | null;
  profiles: { full_name: string | null; email: string | null; avatar_url: string | null } | null;
};

type JobRow = {
  id: string;
  employer_id: string | null;
  employer_profile_id?: string | null;
  title: string | null;
  description: string | null;
  status: string | null;
  employment_type: string | null;
  workplace_type: string | null;
  provincia_id: string | null;
  canton_id: string | null;
  location_label: string | null;
  salary_min: number | null;
  salary_max: number | null;
  salary_period: string | null;
  currency: string | null;
  show_salary: boolean | null;
  openings: number | null;
  application_deadline: string | null;
  service_category_id: string | null;
  created_at: string;
  updated_at: string | null;
};

type OfferRow = {
  id: string;
  professional_id: string | null;
  title: string | null;
  description: string | null;
  status: string | null;
  offer_type: string | null;
  service_label: string | null;
  service_category_id: string | null;
  image_urls: string[] | null;
  price_now: number | null;
  price_before: number | null;
  currency: string | null;
  price_unit: string | null;
  location_label: string | null;
  valid_until: string | null;
  quantity_available: number | null;
  created_at: string;
  updated_at: string | null;
};

function normalize(value: string | null | undefined) {
  return (value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
}

function placeLabel(provinciaId: string | null, cantonId: string | null, fallback: string | null) {
  const canton = cantonId ? getCantonById(cantonId)?.name : null;
  const province = provinciaId ? getProvinceById(provinciaId)?.name : null;
  const parts = [canton, province].filter(Boolean);
  return parts.length ? parts.join(", ") : fallback || "Costa Rica";
}

function creatorOf(row: CreatorRow | undefined) {
  if (!row) return null;
  return {
    id: row.id,
    profileId: row.profile_id,
    slug: row.slug,
    name: (row.business_name ?? "").trim().length > 1 ? (row.business_name as string).trim() : formatFullPersonName(row.profiles?.full_name) || "Profesional",
    personName: formatFullPersonName(row.profiles?.full_name) || null,
    email: row.profiles?.email ?? null,
    avatarUrl: row.profiles?.avatar_url ?? null,
    verified: row.verification_status === "verified",
  };
}

export async function GET(request: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const url = new URL(request.url);
  const kind = url.searchParams.get("kind") === "offers" ? "offers" : "jobs";
  const filter = url.searchParams.get("filter") ?? "all";
  const q = normalize(url.searchParams.get("q")).trim().slice(0, 100);
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const db = createAdminClient();
  const clientesListos = await empleosDeClientesDisponibles();

  // Each page starts after the last id of the one before (by position every page walks again over the earlier rows); the order of the list, newest first, is set here.
  const listRes = kind === "jobs"
    ? await readAllRowsAfter<{ id: string }>((after, limit) => {
      const pagina = db.from("job_posts")
        .select(`id, employer_id, ${clientesListos ? "employer_profile_id, " : ""}title, description, status, employment_type, workplace_type, provincia_id, canton_id, location_label, salary_min, salary_max, salary_period, currency, show_salary, openings, application_deadline, service_category_id, created_at, updated_at` as "*")
        .order("id").limit(limit);
      return after === null ? pagina : pagina.gt("id", after);
    }, (row) => row.id)
    : await readAllRowsAfter<{ id: string }>((after, limit) => {
      const pagina = db.from("professional_offers")
        .select("id, professional_id, title, description, status, offer_type, service_label, service_category_id, image_urls, price_now, price_before, currency, price_unit, location_label, valid_until, quantity_available, created_at, updated_at")
        .order("id").limit(limit);
      return after === null ? pagina : pagina.gt("id", after);
    }, (row) => row.id);

  if (listRes.error) {
    console.error(`[admin/marketplace] ${kind}`, listRes.error.message);
    return NextResponse.json({ error: "No se pudo cargar el marketplace." }, { status: 500 });
  }

  const rows = ((listRes.data ?? []) as unknown as Array<JobRow | OfferRow>)
    .sort((a, b) => (a.created_at < b.created_at ? 1 : a.created_at > b.created_at ? -1 : a.id < b.id ? -1 : 1));
  const held=await readAllAdminRows((from,to)=>db.from("moderation_holds").select("target_id").eq("target_type",kind==="jobs"?"job":"offer").eq("active",true).order("target_id").range(from,to));
  if(held.error)return NextResponse.json({error:"No se pudo comprobar el estado de moderación."},{status:503});
  const heldIds=new Set((held.data??[]).map(row=>row.target_id));
  const creatorIds = [...new Set(rows.map((row) => ("employer_id" in row ? row.employer_id : row.professional_id)).filter(Boolean))] as string[];
  const creatorsRes = creatorIds.length
    ? await readAdminRowsByIds(creatorIds, (batch, from, to) => db.from("professionals").select("id, profile_id, slug, business_name, verification_status, profiles(full_name, email, avatar_url)").in("id", batch).order("id").range(from, to))
    : { data: [] as CreatorRow[] };
  const creators = new Map(((creatorsRes.data ?? []) as unknown as CreatorRow[]).map((row) => [row.id, row]));
  // Empleos publicados por un cliente (migración 775): su «creador» es el perfil de empleador.
  const clientIds = [...new Set(rows.map((row) => ("employer_profile_id" in row ? row.employer_profile_id : null)).filter(Boolean))] as string[];
  const clientsRes = clientIds.length && clientesListos
    ? await readAdminRowsByIds(clientIds, (batch, from, to) => db.from("employer_profiles").select("id, profile_id, display_name, whatsapp, profiles(full_name, email, avatar_url)").in("id", batch).order("id").range(from, to))
    : { data: [] };
  const clients = new Map(((clientsRes.data ?? []) as unknown as Array<{ id: string; profile_id: string; display_name: string; whatsapp: string | null; profiles: CreatorRow["profiles"] }>).map((row) => [row.id, row]));

  const items = rows.map((row) => {
    const client = "employer_profile_id" in row && row.employer_profile_id ? clients.get(row.employer_profile_id) : undefined;
    const creator = client
      ? { id: client.id, profileId: client.profile_id, slug: null, name: client.display_name, personName: formatFullPersonName(client.profiles?.full_name) || null, email: client.profiles?.email ?? null, avatarUrl: client.profiles?.avatar_url ?? null, verified: false, isClientEmployer: true }
      : creatorOf(creators.get(("employer_id" in row ? row.employer_id : row.professional_id) ?? ""));
    const category = row.service_category_id ? getCategoryLabel(row.service_category_id) : null;
    if ("employer_id" in row) {
      return {
        kind: "job" as const,
        id: row.id,
        title: row.title ?? "Sin título",
        description: row.description ?? "",
        status: row.status ?? "draft",
        moderationHidden:heldIds.has(row.id),
        category,
        place: placeLabel(row.provincia_id, row.canton_id, row.location_label),
        employmentType: row.employment_type,
        workplaceType: row.workplace_type,
        salary: row.show_salary === false ? null : { min: row.salary_min, max: row.salary_max, period: row.salary_period, currency: row.currency ?? "CRC" },
        openings: row.openings ?? 1,
        deadline: row.application_deadline,
        createdAt: row.created_at,
        updatedAt: row.updated_at,
        creator,
        href: rutaEmpleo({ id: row.id, title: row.title }),
      };
    }
    return {
      kind: "offer" as const,
      id: row.id,
      title: row.title ?? "Sin título",
      description: row.description ?? "",
      status: row.status ?? "draft",
      moderationHidden:heldIds.has(row.id),
      category: category ?? row.service_label,
      place: row.location_label || "Costa Rica",
      offerType: row.offer_type,
      image: Array.isArray(row.image_urls) ? row.image_urls[0] ?? null : null,
      price: { now: row.price_now, before: row.price_before, unit: row.price_unit, currency: row.currency ?? "CRC" },
      quantity: row.quantity_available,
      validUntil: row.valid_until,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      creator,
      href: rutaPromocion({ id: row.id, title: row.title }),
    };
  });

  const counts: Record<string, number> = { all: items.length };
  for (const item of items) counts[item.status] = (counts[item.status] ?? 0) + 1;

  const filtered = items.filter((item) => {
    if (filter !== "all" && item.status !== filter) return false;
    if (!q) return true;
    const haystack = normalize([item.title, item.category, item.place, item.creator?.name, item.creator?.personName, item.creator?.email, item.id].filter(Boolean).join(" "));
    return haystack.includes(q);
  });

  const total = filtered.length;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const current = Math.min(page, pages);
  const start = (current - 1) * PAGE_SIZE;
  const pageItems = filtered.slice(start, start + PAGE_SIZE);
  // Solo las de esta página: el panel nunca pide las de todo el historial.
  const stats = await readPublicationStats(db, kind === "jobs" ? "job" : "offer", pageItems.map((item) => item.id));
  if (stats.error) {
    console.error(`[admin/marketplace] stats ${kind}`, stats.error.message);
    return NextResponse.json({ error: "No se pudieron contar los clics de contacto." }, { status: 500 });
  }

  return NextResponse.json({
    kind,
    items: pageItems.map((item) => ({ ...item, stats: stats.data.get(item.id) ?? emptyPublicationStats() })),
    counts,
    pagination: { page: current, pageSize: PAGE_SIZE, total, pages },
  });
}

export async function PATCH(request: Request) {
 const access=await moderationAccess();if(!access)return NextResponse.json({error:"No autorizado"},{status:403});
 if(request.headers.get("origin")!==new URL(request.url).origin)return NextResponse.json({error:"Origen inválido"},{status:403});
 const p=await request.json().catch(()=>({}));
 if(!["jobs","offers"].includes(p.kind)||!p.id||typeof p.reason!=="string"||p.reason.trim().length<5)return NextResponse.json({error:"Indique publicación, estado y motivo."},{status:400});
 // With the service key: the session of the team does not see a job that is still in review, and then nobody was told of the decision.
 const antes=p.kind==="jobs"?(await createAdminClient().from("job_posts").select(`status, title, updated_at, service_category_id${await embedEmpleadorCliente()}` as "*").eq("id",p.id).maybeSingle()).data as {status?:string;title?:string|null;updated_at?:string|null;service_category_id?:string|null;employer_profiles?:{profile_id?:string}|{profile_id?:string}[]|null}|null:null;
 const kind=p.kind==="jobs"?"job":"offer",guarda=()=>access.db.rpc("admin_publication_state",{p_kind:kind,p_id:p.id,p_status:p.status,p_reason:p.reason});
 const {error}:Resultado=await writeArea<Resultado>(["tableros", "empleos"], process.env.DATA_DOOR_D1==="1"?async()=>(await import("@/lib/moderation/decision-d1")).decidir(access.db,{kind,id:String(p.id),action:"publication_state",status:String(p.status),reason:p.reason,actor:access.admin.id},guarda):guarda);
 if(error?.status)return NextResponse.json({error:error.message,aMedias:!!error.aMedias},{status:error.status});
 if(error)return NextResponse.json({error:"No se guardó el estado y su auditoría; comprueba si existe un retiro de moderación."},{status:409});
 // Empleo de cliente en revisión (migración 775): al APROBARLO sale el aviso a los
 // profesionales del servicio; al rechazarlo queda el motivo para el dueño.
 if(antes?.status==="pending_review"){
  const dueno=primero(antes.employer_profiles??null)?.profile_id??null;
  if(p.status==="closed")await writeArea("empleos", () => createAdminClient().from("job_posts").update({review_note:p.reason.trim().slice(0,1000)}).eq("id",p.id));
  if(dueno&&(p.status==="published"||p.status==="closed")){
   const aprobado=p.status==="published",titulo=String(antes.title??"Su empleo"),motivo=p.reason.trim().slice(0,500);
   await avisarRevisionDeEmpleo({jobId:p.id,titulo,duenoId:dueno,aprobado,motivo,revision:String(antes.updated_at??"")});
   await avisarPorCorreoSinApp({destinatarios:[dueno],eventId:`${p.id}:${p.status}`,asunto:aprobado?`Su empleo "${titulo}" ya está publicado`:`Su empleo "${titulo}" necesita un cambio`,titular:aprobado?`"${titulo}" ya está publicado.`:`"${titulo}" todavía no se publicó.`,parrafos:[aprobado?"Le avisaremos cuando alguien se postule.":`Motivo: ${motivo}`],boton:{texto:"Ver mi empleo",ruta:`/empleos/mis-empleos?job=${p.id}`},porQue:"Le llega porque publicó un empleo en ContrataCR.",campana:"aviso-postulacion"});
  }
  if(p.status==="published"&&dueno){
   try{await avisarVacanteAProfesionales({jobId:p.id,serviceCategoryId:antes.service_category_id??null,title:String(antes.title??""),employerProfileId:dueno});}
   catch(avisoError){console.error("[admin/marketplace] aviso de vacante aprobada",avisoError);}
  }
 }
 if(p.kind==="jobs")for(const locale of["es","en"]){for(const r of rutasDeCache(locale,"/empleos"))revalidatePath(r);for(const r of rutasDeCache(locale,`/empleos/${p.id}`))revalidatePath(r);}
 return NextResponse.json({id:p.id,status:p.status});
}
export async function DELETE(){if(!(await moderationAccess()))return NextResponse.json({error:"No autorizado"},{status:403});return NextResponse.json({error:"Use el retiro reversible desde Reportes y moderación."},{status:405});}
