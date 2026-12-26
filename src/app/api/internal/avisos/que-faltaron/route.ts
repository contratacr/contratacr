import { NextResponse } from "next/server";
import { recordarPostulacionesSinRevisar } from "@/lib/jobs/recordar-postulaciones";
import { avisosQueFaltaron } from "@/lib/notifications/faltaron";
import { isAuthorizedPushWorkerRequest } from "@/lib/push/worker-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

// Called three times a day by avisos-que-faltaron.yml. Without the secret it does nothing. Only counts in the answer, never who.
export async function POST(request: Request) {
  if (!process.env.CRON_SECRET && !process.env.PUSH_WORKER_SECRET) return NextResponse.json({ ok: false, error: "cron_not_configured" }, { status: 503 });
  if (!isAuthorizedPushWorkerRequest(request)) return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  // One failing does not stop the other.
  const [faltaron, postulaciones] = await Promise.allSettled([avisosQueFaltaron(), recordarPostulacionesSinRevisar()]);
  for (const r of [faltaron, postulaciones]) if (r.status === "rejected") console.error("[avisos-que-faltaron]", r.reason instanceof Error ? r.reason.message : r.reason?.message ?? "failed");
  const ok = faltaron.status === "fulfilled" && postulaciones.status === "fulfilled";
  return NextResponse.json({ ok, ...(faltaron.status === "fulfilled" ? faltaron.value : {}), ...(postulaciones.status === "fulfilled" ? { postulaciones: postulaciones.value } : {}) }, { status: ok ? 200 : 500 });
}
