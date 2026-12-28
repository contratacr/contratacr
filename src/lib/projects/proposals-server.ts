import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { lectorDeSolicitudes, unaSolicitud } from "@/lib/projects/copia";
import { r2Thumb } from "@/lib/r2-image-url";
import { describeGuidedAnswers, type Locale } from "@/lib/projects/guided-questions";
import { repairVisibleText } from "@/lib/text/repair-visible-text";
import type { ProposalView } from "@/lib/projects/solicitud-view";

/**
 * Propuestas estructuradas de una solicitud (migración 650), leídas con el cliente de servicio y recortadas a mano.
 *
 * Reglas que viven aquí y en /api/projects/proposals:
 *  - El dueño ve TODAS las propuestas de su solicitud; un profesional ve SOLO la suya. Nunca la de otro.
 *  - Orden neutro: de la más nueva a la más vieja (created_at desc, id desc). Nunca depende de plan ni de pago.
 *  - Sin límite de propuestas por solicitud (decisión de Isaac).
 *  - El teléfono del cliente no sale de aquí: se pide a /api/contact/project-lead, que solo lo entrega al elegido.
 */

export type { ProposalView };

export type ProjectExtras = {
  id: string;
  clientId: string;
  status: string;
  categoryId: string | null;
  contactMode: "proposals" | "whatsapp_direct";
  guidedAnswers: Record<string, string>;
  photoUrls: string[];
  targetProfessionalId: string | null;
  acceptedProfessionalId: string | null;
};

type Row = Record<string, unknown>;

/** Lo que la ficha necesita además del recorte público. Sin la migración 650, el modo de siempre.
 *  `mostrar`: solo para enseñarla, puede salir de la copia (docs/infra/solicitudes-d1.md). Para decidir una escritura, nunca. */
export async function loadProjectExtras(projectId: string, mostrar = false): Promise<ProjectExtras | null> {
  const leer = (columnas: string) => {
    const consulta = (db: ReturnType<typeof lectorDeSolicitudes>) => db.from("projects").select(columnas).eq("id", projectId).maybeSingle();
    return mostrar ? unaSolicitud<unknown>(consulta) : consulta(createAdminClient());
  };
  const base = "id, client_id, status, category_id, photo_urls, accepted_professional_id";
  let { data, error } = await leer(`${base}, contact_mode, guided_answers, target_professional_id`);
  if (error?.code === "42703") ({ data, error } = await leer(base));
  if (error || !data) return null;
  const row = data as Row;
  return {
    id: String(row.id),
    clientId: String(row.client_id ?? ""),
    status: String(row.status ?? ""),
    categoryId: (row.category_id as string | null) ?? null,
    contactMode: row.contact_mode === "proposals" ? "proposals" : "whatsapp_direct",
    guidedAnswers: row.guided_answers && typeof row.guided_answers === "object" ? row.guided_answers as Record<string, string> : {},
    photoUrls: Array.isArray(row.photo_urls) ? (row.photo_urls as unknown[]).filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u)).slice(0, 5) : [],
    targetProfessionalId: (row.target_professional_id as string | null) ?? null,
    acceptedProfessionalId: (row.accepted_professional_id as string | null) ?? null,
  };
}

const PROPOSAL_COLUMNS = "id, project_id, professional_id, price, price_max, needs_visit, start_when, message, status, created_at, withdrawn_at";

function first<T>(value: T | T[] | null | undefined): T | null {
  return Array.isArray(value) ? value[0] ?? null : value ?? null;
}

async function toViews(rows: Row[]): Promise<ProposalView[]> {
  if (rows.length === 0) return [];
  const db = createAdminClient();
  const ids = [...new Set(rows.map((row) => String(row.professional_id)))];
  const { data: pros } = await db.from("professionals")
    .select("id, slug, business_name, rating_avg, review_count, portfolio_urls, is_banned, profiles(full_name, avatar_url, is_disabled)")
    .in("id", ids);
  const byId = new Map(((pros ?? []) as Row[]).map((pro) => [String(pro.id), pro]));
  return rows.map((row) => {
    const pro = byId.get(String(row.professional_id)) ?? {};
    const profile = first(pro.profiles as Row | Row[] | null) ?? {};
    const avatar = (profile.avatar_url as string | null) ?? null;
    const photos = Array.isArray(pro.portfolio_urls)
      ? (pro.portfolio_urls as unknown[]).filter((u): u is string => typeof u === "string" && /^https?:\/\//.test(u) && u !== avatar).slice(0, 3).map((u) => r2Thumb(u, 360))
      : [];
    const business = String(pro.business_name ?? "").trim();
    return {
      id: String(row.id),
      professionalId: String(row.professional_id),
      proName: repairVisibleText(business || String(profile.full_name ?? "").trim() || "Profesional"),
      proAvatar: avatar,
      proSlug: (pro.slug as string | null) ?? null,
      rating: Number(pro.rating_avg ?? 0) || 0,
      reviewCount: Number(pro.review_count ?? 0) || 0,
      workPhotos: photos,
      price: typeof row.price === "number" ? row.price : null,
      priceMax: typeof row.price_max === "number" ? row.price_max : null,
      needsVisit: row.needs_visit === true,
      startWhen: (row.start_when as string | null) ?? null,
      message: repairVisibleText(String(row.message ?? "")),
      status: row.withdrawn_at ? "withdrawn" : row.status === "accepted" ? "accepted" : row.status === "declined" ? "declined" : "pending",
      createdAt: String(row.created_at ?? ""),
      ...(byId.has(String(row.professional_id)) && (pro.is_banned === true || profile.is_disabled === true) ? { unavailable: true } : {}),
    } satisfies ProposalView;
  });
}

/** Todas las propuestas de la solicitud, solo para su dueño. Más nuevas primero. */
export async function loadProposalsForOwner(projectId: string, ownerId: string): Promise<ProposalView[]> {
  const extras = await loadProjectExtras(projectId, true);
  if (!extras || extras.clientId !== ownerId) return [];
  const { data, error } = await lectorDeSolicitudes().from("proposals").select(PROPOSAL_COLUMNS)
    .eq("project_id", projectId)
    .is("withdrawn_at", null)
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });
  if (error) return [];
  return toViews((data ?? []) as Row[]);
}

/** La propuesta de ESTE profesional (y su id de profesional), o null si todavía no mandó una. */
export async function loadOwnProposal(projectId: string, profileId: string): Promise<{ professionalId: string | null; suspended?: boolean; proposal: ProposalView | null }> {
  const db = createAdminClient();
  const leer = () => db.from("professionals").select("id, is_banned").eq("profile_id", profileId).maybeSingle();
  let { data: pro, error: sinLeer } = await leer();
  if (sinLeer) ({ data: pro, error: sinLeer } = await leer());
  if (sinLeer) console.error("[proposals] professional lookup failed", sinLeer.message);
  const professionalId = (pro as { id?: string } | null)?.id ?? null;
  if (!professionalId) return { professionalId: null, proposal: null };
  const suspended = (pro as { is_banned?: boolean | null } | null)?.is_banned === true;
  const { data, error } = await unaSolicitud<unknown>((copia) => copia.from("proposals").select(PROPOSAL_COLUMNS).eq("project_id", projectId).eq("professional_id", professionalId).maybeSingle());
  if (error || !data) return { professionalId, suspended, proposal: null };
  return { professionalId, suspended, proposal: (await toViews([data as Row]))[0] ?? null };
}

/** Respuestas legibles para la ficha, en el idioma de la pantalla. */
export function guidedRows(extras: ProjectExtras | null, locale: string) {
  if (!extras) return [];
  return describeGuidedAnswers(extras.categoryId, extras.guidedAnswers, (({ en: "en" } as Record<string, Locale>)[locale] ?? "es"));
}
