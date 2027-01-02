import { readAllAdminRows, readAdminRowsByIds } from "@/lib/admin/read-all-rows";
import { moderationAccess } from "@/lib/moderation/admin";
import { NextResponse } from "next/server";
import { writeArea } from "@/lib/data-d1";
import type { Resultado } from "@/lib/moderation/decision-d1";
import { marcarSancion } from "@/lib/moderation/sanciones-copia";
import { getCategoryLabel } from "@/lib/data/categories";
import { getModerationAdmin as getApiAdmin } from "@/lib/moderation/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { validateReviewText } from "@/lib/moderation/reviews";
import { invalidateProfessionalCache } from "@/lib/cache/professional-revision";
import { formatFullPersonName } from "@/lib/display-name";

type ReviewRow = {
  id: string;
  professional_id: string | null;
  client_id: string | null;
  rating: number;
  comment: string | null;
  job_title?: string | null;
  project_id?: string | null;
  whatsapp_contact_id?: string | null;
  created_at: string;
  edited_at?: string | null;
  client_name_snapshot?: string | null;
  client_email_snapshot?: string | null;
  moderation_status?: "published" | "hidden";
  moderation_reason?: string | null;
  moderated_at?: string | null;
};

export async function GET(req: Request) {
  const admin = await getApiAdmin();
  if (!admin) return NextResponse.json({ error: "No autorizado" }, { status: 403 });

  const url = new URL(req.url);
  const q = (url.searchParams.get("q") ?? "").trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get("page") ?? "1") || 1);
  const pageSize = Math.min(100, Math.max(10, Number(url.searchParams.get("pageSize") ?? "50") || 50));

  const db = createAdminClient();
  const full = await readAllAdminRows((from, to) => db
    .from("reviews")
    .select("id, professional_id, client_id, rating, comment, job_title, project_id, whatsapp_contact_id, created_at, edited_at, client_name_snapshot, client_email_snapshot, moderation_status, moderation_reason, moderated_at")
    .order("created_at", { ascending: false })
    .order("id").range(from, to));

  let rows = (full.data ?? []) as ReviewRow[];
  let error = full.error;
  if (error && /job_title|project_id|whatsapp_contact_id|client_.*snapshot|edited_at|column|schema cache|PGRST204/i.test(error.message)) {
    const fallback = await readAllAdminRows((from, to) => db
      .from("reviews")
      .select("id, professional_id, client_id, rating, comment, created_at")
      .order("created_at", { ascending: false })
      .order("id").range(from, to));
    rows = (fallback.data ?? []) as ReviewRow[];
    error = fallback.error;
  }

  if (error) {
    console.error("[admin/reviews] list error:", error.message);
    return NextResponse.json({ error: "No se pudo cargar reseñas." }, { status: 500 });
  }

  const professionalIds = [...new Set(rows.map((row) => row.professional_id).filter(Boolean))] as string[];
  const clientIds = [...new Set(rows.map((row) => row.client_id).filter(Boolean))] as string[];

  const [professionalsRes, clientsRes] = await Promise.all([
    professionalIds.length
      ? readAdminRowsByIds(professionalIds, (batch, from, to) => db.from("professionals").select("id, business_name, slug, category_id, profiles(full_name)").in("id", batch).order("id").range(from, to))
      : Promise.resolve({ data: [] }),
    clientIds.length
      ? readAdminRowsByIds(clientIds, (batch, from, to) => db.from("profiles").select("id, full_name, email, avatar_url").in("id", batch).order("id").range(from, to))
      : Promise.resolve({ data: [] }),
  ]);

  const professionalMap = new Map((professionalsRes.data ?? []).map((item) => [item.id, item]));
  const clientMap = new Map((clientsRes.data ?? []).map((item) => [item.id, item]));

  const enriched = rows.map((row) => {
    const professional = row.professional_id ? professionalMap.get(row.professional_id) : null;
    const client = row.client_id ? clientMap.get(row.client_id) : null;
    const moderation = validateReviewText(row.comment ?? "");
    // Una reseña sin cuenta se reconoce en la lista: es la prueba del cambio,
    // y si algún día hay abuso, se ve aquí primero.
    const source = row.whatsapp_contact_id
      ? row.client_id ? "WhatsApp" : "WhatsApp sin cuenta"
      : row.project_id
        ? "Proyecto"
        : "Perfil";

    return {
      id: row.id,
      rating: row.rating,
      comment: row.comment ?? "",
      jobTitle: row.job_title ?? null,
      createdAt: row.created_at,
      editedAt: row.edited_at ?? null,
      source,
      needsReview: !moderation.ok,
      moderationStatus: row.moderation_status ?? "published",
      moderationReason: row.moderation_reason ?? null,
      moderatedAt: row.moderated_at ?? null,
      professional: {
        id: row.professional_id,
        name: professional?.business_name || formatFullPersonName((professional?.profiles as { full_name?: string | null } | null)?.full_name) || "Profesional",
        slug: professional?.slug ?? null,
        profession: professional?.category_id ? getCategoryLabel(professional.category_id) : null,
      },
      client: {
        id: row.client_id,
        name: formatFullPersonName(client?.full_name || row.client_name_snapshot) || "Cliente",
        email: client?.email || row.client_email_snapshot || null,
        avatarUrl: client?.avatar_url ?? null,
      },
    };
  });

  const filtered = q
    ? enriched.filter((row) =>
        `${row.comment} ${row.professional.name} ${row.client.name} ${row.client.email ?? ""} ${row.source}`
          .toLowerCase()
          .includes(q)
      )
    : enriched;

  // Photos waiting for a decision (940), wherever their review is in the list. Without that migration there are none.
  const waiting = await readAllAdminRows((from, to) => db.from("review_photos").select("id, review_id").eq("status", "pending").order("created_at").order("id").range(from, to));
  if (waiting.error && !["PGRST205", "42P01"].includes(waiting.error.code)) return NextResponse.json({ error: "No se pudo cargar las fotos de las reseñas." }, { status: 500 });
  const waitingIn = new Set(((waiting.data ?? []) as { review_id: string }[]).map((row) => row.review_id));
  const listed = url.searchParams.get("fotos") === "pendientes" ? filtered.filter((row) => waitingIn.has(row.id)) : filtered;

  const total = listed.length;
  const start = (page - 1) * pageSize;
  const shown = listed.slice(start, start + pageSize);
  const photos = new Map<string, { id: string; status: string; reason: string | null }[]>();
  if (shown.length && !waiting.error) {
    const { data, error: photosError } = await readAdminRowsByIds(shown.map((row) => row.id), (batch, from, to) => db.from("review_photos").select("id, review_id, status, moderation_reason").in("review_id", batch).neq("status", "removed").order("created_at").order("id").range(from, to));
    if (photosError) return NextResponse.json({ error: "No se pudo cargar las fotos de las reseñas." }, { status: 500 });
    for (const row of (data ?? []) as { id: string; review_id: string; status: string; moderation_reason: string | null }[]) photos.set(row.review_id, [...(photos.get(row.review_id) ?? []), { id: row.id, status: row.status, reason: row.moderation_reason }]);
  }
  return NextResponse.json({
    reviews: shown.map((row) => ({ ...row, photos: photos.get(row.id) ?? [] })),
    counts: {
      total: filtered.length,
      pendingPhotos: waiting.data?.length ?? 0,
      needsReview: filtered.filter((row) => row.needsReview).length,
      profile: filtered.filter((row) => row.source === "Perfil").length,
      // Cuántas llegaron sin cuenta: el número que dice si la prueba sirvió.
      sinCuenta: filtered.filter((row) => row.source === "WhatsApp sin cuenta").length,
      hidden: filtered.filter((row) => row.moderationStatus === "hidden").length,
    },
    pagination: {
      page,
      pageSize,
      total,
      pages: Math.max(1, Math.ceil(total / pageSize)),
    },
  });
}

export async function PATCH(req:Request){
 const access=await moderationAccess();if(!access)return NextResponse.json({error:"No autorizado"},{status:403});
 if(req.headers.get("origin")!==new URL(req.url).origin)return NextResponse.json({error:"Origen inválido"},{status:403});
 const p=await req.json().catch(()=>({}));
 if(!["hide","restore"].includes(p.action)||typeof p.reason!=="string"||p.reason.trim().length<5)return NextResponse.json({error:"Indique la reseña, la acción y el motivo."},{status:400});
 if(!await marcarSancion(createAdminClient(),"review",String(p.id)))return NextResponse.json({error:"No se guardó la decisión. Intente de nuevo."},{status:503});
 const guarda=()=>access.db.rpc("moderate_content",{p_kind:"review",p_id:p.id,p_action:p.action,p_reason:p.reason,p_report:null,p_days:7});
 // With the data door on, the mark of what is taken down and maybe the review are in D1 (docs/infra/moderacion-en-d1.md).
 const {error}:Resultado=await writeArea<Resultado>("sanciones",process.env.DATA_DOOR_D1==="1"?async()=>(await import("@/lib/moderation/decision-d1")).decidir(access.db,{kind:"review",id:String(p.id),action:p.action,reason:p.reason},guarda):guarda);
 if(error?.status)return NextResponse.json({error:error.message,aMedias:!!error.aMedias},{status:error.status});
 if(error)return NextResponse.json({error:"No se guardó la moderación y su auditoría."},{status:409});
 await invalidateProfessionalCache();
 return NextResponse.json({ok:true});
}
export async function DELETE(){if(!(await moderationAccess()))return NextResponse.json({error:"No autorizado"},{status:403});return NextResponse.json({error:"Oculta la reseña con un motivo para conservar su historial."},{status:405});}
