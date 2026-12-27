import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { personAtDoor } from "@/lib/supabase/get-user";
import { actividadDeLaCopia, cuentaQueNoLee } from "@/lib/account/copia";
import { areaRead } from "@/lib/data-d1";
import { cuentaQueNoLeeSolicitudes, solicitudesEnCopia } from "@/lib/projects/copia";
import { inAppActivity, ownProfessional, proposalsByRequest } from "@/lib/dashboard/in-app-activity";

export async function GET(req: NextRequest) {
  const days = Number(req.nextUrl.searchParams.get("days") ?? 30);
  if (![0, 7, 30, 90].includes(days)) return NextResponse.json({ error: "Invalid period." }, { status: 400 });

  const supabase = await createClient();
  const { person: user, error: authError } = await personAtDoor(supabase);
  if (authError || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const negada = await cuentaQueNoLeeSolicitudes(req) ?? (solicitudesEnCopia() ? null : await cuentaQueNoLee("estadisticas", req));
  if (negada) return negada;

  // The figures from their copy, when it is on and can answer; the professional profile of this account is read live, once for both.
  const profile = areaRead("estadisticas") ? await ownProfessional(user.id) : undefined;
  const copied = profile === undefined ? null : await actividadDeLaCopia(user.id, profile?.id ?? null, days);

  // The RPC is authenticated as this user. It derives ownership from auth.uid(),
  // and never accepts a profile or publication id from the browser.
  const [{ data, error }, app] = await Promise.all([
    copied ? { data: copied, error: null } : supabase.rpc("get_account_activity", { p_days: days }),
    inAppActivity(user.id, days, profile),
  ]);
  if (error) {
    console.error("[dashboard/activity] Could not load account activity", error.message);
    return NextResponse.json({ error: "Could not load activity." }, { status: 503 });
  }
  // The ids come from the function above: only this account's own requests.
  const activity = (data ?? {}) as { projects?: { id: string }[] };
  const received = await proposalsByRequest((activity.projects ?? []).map((project) => project.id), days);
  const projects = (activity.projects ?? []).map((project, index) => ({ ...project, proposals: received && index < 100 ? received[project.id] ?? 0 : null }));
  return NextResponse.json({ ...activity, projects, app }, { headers: { "Cache-Control": "private, no-store" } });
}
