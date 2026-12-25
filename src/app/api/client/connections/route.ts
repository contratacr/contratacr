import { respuestaDeFallo } from "@/lib/api-failure";
import { getProfessionalDisplayName } from "@/lib/display-name";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { createAdminClient } from "@/lib/supabase/admin";
import { contactosDe, personaDelSeguimiento, seguimientosEnCopia } from "@/lib/contact/seguimientos-copia";
import { cuentaQueNoLeeSolicitudes, lectorDeSolicitudes, solicitudesEnCopia } from "@/lib/projects/copia";
import { getCategoryLabel } from "@/lib/data/categories";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

const PROJECT_CONNECTION_STATUSES = ["in_progress", "awaiting_confirmation", "completed"];
// Conversaciones y clics a WhatsApp: trato real aunque no haya solicitud.
const CONTACT_EVENT_TYPES = ["whatsapp_click"];

type Connection = {
  professionalId: string;
  slug: string | null;
  name: string;
  avatarUrl: string | null;
  isVerified: boolean;
  categoryId: string | null;
  categoryLabel: string | null;
  lastInteractionAt: string | null;
  source: "project" | "contact" | "both";
  status: string;
  title: string | null;
  count: number;
};

export async function GET(req: Request) {
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  if (!user) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const negada = await cuentaQueNoLeeSolicitudes(req);
  if (negada) return negada;
  if (seguimientosEnCopia() && !solicitudesEnCopia()) {
    const persona = await personaDelSeguimiento(req);
    if (persona instanceof Response) return persona;
  }

  const admin = createAdminClient();
  // Sin la tabla de citas (borradas el 8-oct-2026): si su consulta fallaba,
  // toda la lista devolvía 500.
  const [projectsResult, chatsResult, whatsappResult, contactResult] = await Promise.all([
    lectorDeSolicitudes()
      .from("projects")
      .select("id, accepted_professional_id, status, title, category_id, created_at, updated_at, completed_at, work_done_at")
      .eq("client_id", user.id)
      .in("status", PROJECT_CONNECTION_STATUSES)
      .not("accepted_professional_id", "is", null),
    admin
      .from("direct_conversations")
      .select("professional_id, last_message_at, created_at")
      .eq("client_id", user.id),
    admin
      .from("interaction_events")
      .select("professional_id, created_at")
      .eq("viewer_user_id", user.id)
      .in("event_type", CONTACT_EVENT_TYPES),
    // An actual requested contact remains available even when optional analytics is off.
    contactosDe(user.id).then<{ data: unknown }>((copiados) => copiados ? { data: copiados }
      : admin.from("whatsapp_contact_followups").select("professional_id, contacted_at").eq("client_id", user.id)),
  ]);

  if (projectsResult.error) {
    console.error("[GET /api/client/connections] projects:", projectsResult.error.message);
    return NextResponse.json({ error: projectsResult.error.message, connections: [] }, { status: 500 });
  }

  const rows = [
    ...((contactResult.data ?? []) as Array<Record<string, unknown>>).filter(row => !(whatsappResult.data ?? []).some(event => event.professional_id === row.professional_id)).map(row => ({ professionalId: String(row.professional_id ?? ""), source: "contact" as const, status: "contact", title: null as string | null, categoryId: null as string | null, date: String(row.contacted_at ?? "") })),
    ...((projectsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      professionalId: String(row.accepted_professional_id ?? ""),
      source: "project" as const,
      status: String(row.status ?? ""),
      title: repairVisibleText(String(row.title || "")) || null,
      categoryId: row.category_id ? String(row.category_id) : null,
      date: String(row.completed_at || row.work_done_at || row.updated_at || row.created_at || ""),
    })),
    ...((chatsResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      professionalId: String(row.professional_id ?? ""),
      source: "contact" as const,
      status: "contact",
      title: null as string | null,
      categoryId: null as string | null,
      date: String(row.last_message_at || row.created_at || ""),
    })),
    ...((whatsappResult.data ?? []) as Array<Record<string, unknown>>).map((row) => ({
      professionalId: String(row.professional_id ?? ""),
      source: "contact" as const,
      status: "contact",
      title: null as string | null,
      categoryId: null as string | null,
      date: String(row.created_at || ""),
    })),
  ].filter((row) => row.professionalId);

  const professionalIds = [...new Set(rows.map((row) => row.professionalId))];
  if (professionalIds.length === 0) return NextResponse.json({ connections: [] });

  const { data: professionals, error: professionalsError } = await admin
    .from("professionals")
    .select("id, slug, business_name, category_id, verification_status, profiles(full_name, avatar_url)")
    .in("id", professionalIds);
  if (professionalsError) {
    console.error("[GET /api/client/connections] professionals:", professionalsError.message);
    return respuestaDeFallo(req, "client/connections", professionalsError);
  }

  const professionalMap = new Map((professionals ?? []).map((pro) => [String(pro.id), pro as Record<string, unknown>]));
  const grouped = new Map<string, Connection>();

  for (const row of rows) {
    const pro = professionalMap.get(row.professionalId);
    if (!pro) continue;
    const profile = pro.profiles as { full_name?: string | null; avatar_url?: string | null } | null;
    const existing = grouped.get(row.professionalId);
    const currentTime = row.date ? new Date(row.date).getTime() : 0;
    const previousTime = existing?.lastInteractionAt ? new Date(existing.lastInteractionAt).getTime() : 0;
    const categoryId = row.categoryId || (pro.category_id ? String(pro.category_id) : null);
    const connection: Connection = existing ?? {
      professionalId: row.professionalId,
      slug: pro.slug ? String(pro.slug) : null,
      name: repairVisibleText(String(getProfessionalDisplayName(profile?.full_name || "", pro.business_name as string | undefined).primaryDesktop || "Profesional")),
      avatarUrl: profile?.avatar_url ?? null,
      isVerified: pro.verification_status === "verified",
      categoryId,
      categoryLabel: categoryId ? getCategoryLabel(categoryId, "es") : null,
      lastInteractionAt: row.date || null,
      source: row.source,
      status: row.status,
      title: row.title,
      count: 0,
    };

    connection.count += 1;
    connection.source = connection.source === row.source ? connection.source : "both";
    if (!connection.categoryId && categoryId) connection.categoryId = categoryId;
    if (!connection.categoryLabel && categoryId) connection.categoryLabel = getCategoryLabel(categoryId, "es");
    if (currentTime >= previousTime) {
      connection.lastInteractionAt = row.date || connection.lastInteractionAt;
      connection.status = row.status;
      connection.title = row.title || connection.title;
    }
    grouped.set(row.professionalId, connection);
  }

  const connections = [...grouped.values()].sort((a, b) => {
    const ad = a.lastInteractionAt ? new Date(a.lastInteractionAt).getTime() : 0;
    const bd = b.lastInteractionAt ? new Date(b.lastInteractionAt).getTime() : 0;
    return bd - ad;
  });

  return NextResponse.json({ connections });
}
