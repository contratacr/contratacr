import { redirect } from "@/i18n/navigation";

// There is no longer a separate client panel — every account uses the ONE unified
// "Mi panel" (with a mode switch). This route now just forwards any old client
// link into the unified panel's "Usar servicios" mode, mapping the legacy tabs.
// Las citas se borraron: un enlace viejo a «Mis citas» abre «Mis proyectos».
// Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the forward happens on the server. Before, the
// page mounted, showed a full-screen spinner (prod panels use skeletons) and only then replaced the URL.
const TAB_MAP: Record<string, string> = {
  bookings: "sent_projects",
  projects: "sent_projects",
  saved: "saved",
  notifications: "notifications",
  soporte: "soporte",
  profile: "profile",
  cuenta: "cuenta",
};

export default async function ClientDashboardRedirect({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const [{ locale }, query] = await Promise.all([params, searchParams]);
  const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);
  const legacy = one(query.tab) ?? "projects";
  const tab = TAB_MAP[legacy] ?? "sent_projects";
  const next = new URLSearchParams({ tab });
  // Ambiguous tabs (profile + shared) need the mode so we land in "Usar servicios".
  if (!["sent_projects", "saved"].includes(tab)) next.set("mode", "use");
  const ticket = one(query.ticket);
  if (ticket) next.set("ticket", ticket);
  const project = one(query.project);
  if (project) next.set("project", project);
  redirect({ href: `/dashboard/profesional?${next}`, locale });
}
