import { withCurrentSupportNames } from "@/lib/support/current-names";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCategoryLabel } from "@/lib/data/categories";

// ── Recent cross-table activity feed for the admin "Actividad" view. ──
// `solicitud` era la cita. Las citas salieron del producto, así que el feed
// muestra cotizaciones, que sí se siguen creando.
export type ActivityKind = "pro" | "client" | "cotizacion" | "proyecto" | "ticket";
export type ActivityEvent = { id: string; kind: ActivityKind; title: string; sub: string; createdAt: string };

export async function getAdminActivity(limit = 40, locale = "es"): Promise<ActivityEvent[]> {
  try {
    const admin = createAdminClient({ reports: true });
    const N = 15;
    const [pros, clients, cotizaciones, projects, tickets] = await Promise.all([
      admin.from("professionals").select("id, created_at, category_id, profiles(full_name)").order("created_at", { ascending: false }).limit(N),
      admin.from("profiles").select("id, created_at, full_name").eq("role", "client").order("created_at", { ascending: false }).limit(N),
      admin.from("quotes").select("id, created_at, title, client_name").order("created_at", { ascending: false }).limit(N),
      admin.from("projects").select("id, created_at, title, category_id").order("created_at", { ascending: false }).limit(N),
      admin.from("support_tickets").select("id, user_id, created_at, subject, name").order("created_at", { ascending: false }).limit(N),
    ]);

    const currentTickets = await withCurrentSupportNames(admin, tickets.data ?? []);
    const events: ActivityEvent[] = [];
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const p of (pros.data ?? []) as any[]) events.push({ id: `pro-${p.id}`, kind: "pro", title: p.profiles?.full_name || "Profesional", sub: `Nuevo profesional${p.category_id ? ` · ${getCategoryLabel(p.category_id, locale)}` : ""}`, createdAt: p.created_at });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const c of (clients.data ?? []) as any[]) events.push({ id: `cli-${c.id}`, kind: "client", title: c.full_name || "Cliente", sub: "Nuevo cliente", createdAt: c.created_at });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const q of (cotizaciones.data ?? []) as any[]) events.push({ id: `cot-${q.id}`, kind: "cotizacion", title: q.client_name || "Cliente", sub: `Cotización: ${(q.title || "").slice(0, 60) || "sin título"}`, createdAt: q.created_at });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const pr of (projects.data ?? []) as any[]) events.push({ id: `proy-${pr.id}`, kind: "proyecto", title: pr.title || "Proyecto", sub: `Proyecto publicado${pr.category_id ? ` · ${getCategoryLabel(pr.category_id, locale)}` : ""}`, createdAt: pr.created_at });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    for (const t of currentTickets.tickets as any[]) events.push({ id: `tic-${t.id}`, kind: "ticket", title: t.name || "Soporte", sub: `Ticket: ${(t.subject || "consulta").slice(0, 60)}`, createdAt: t.created_at });

    return events
      .filter((e) => e.createdAt)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
      .slice(0, limit);
  } catch (err) {
    console.error("[getAdminActivity]", err);
    return [];
  }
}
