import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cuentaQueNoLeeSolicitudes } from "@/lib/projects/copia";
import { inAppActivity, proposalsByRequest } from "@/lib/dashboard/in-app-activity";

export async function GET(req: NextRequest) {
  const days = Number(req.nextUrl.searchParams.get("days") ?? 30);
  if (![0, 7, 30, 90].includes(days)) return NextResponse.json({ error: "Invalid period." }, { status: 400 });

  const supabase = await createClient();
  const { data: { user }, error: authError } = await supabase.auth.getUser();
  if (authError || !user) return NextResponse.json({ error: "Sign in required." }, { status: 401 });
  const negada = await cuentaQueNoLeeSolicitudes(req);
  if (negada) return negada;

  // The RPC is authenticated as this user. It derives ownership from auth.uid(),
  // and never accepts a profile or publication id from the browser.
  const [{ data, error }, app] = await Promise.all([
    supabase.rpc("get_account_activity", { p_days: days }),
    inAppActivity(user.id, days),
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
