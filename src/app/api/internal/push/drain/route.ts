import { FirebasePushReadinessError, verifyFirebasePushCredentials } from "@/lib/push/firebase-admin";
import { NextResponse } from "next/server";
import { drainPushOutbox, normalizePushDrainLimit, PushWorkerError } from "@/lib/push/worker";
import { isAuthorizedPushWorkerRequest } from "@/lib/push/worker-auth";
import { isPushDeliveryEnabled } from "@/lib/push/retry";
import { MINUTE_HEADER } from "@/lib/push/scheduled";
import { queueIsEmpty } from "@/lib/cron/route";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function handleDrain(request: Request, limit: unknown, checkOnly = false, objeto?: unknown, mensajes = false, propuestas = false, avisos = false, postulaciones = false, resenas = false, votos = false, respuestas = false, aportes = false, pushes = false, negocios = false, sellados = false, datos = false) {
  if (!process.env.PUSH_WORKER_SECRET && !process.env.CRON_SECRET) {
    return NextResponse.json({ ok: false, error: "push_worker_not_configured" }, { status: 503 });
  }
  if (!isAuthorizedPushWorkerRequest(request)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  try {
    if (checkOnly) {
      await verifyFirebasePushCredentials();
      return NextResponse.json({ ok: true, credentialReady: true, sent: 0 });
    }
    // The queue in Durable Objects asks here to send one push (docs/infra/push-do.md), also with its variable already off.
    if (objeto) return NextResponse.json({ ok: true, objeto: await (await import("@/lib/push/cola")).atenderObjeto(objeto) });
    // The messages that wait in their objects (docs/infra/mensajes-do.md, section 12), asked by the minute of cloudflare-worker.js only when D1 has some.
    if (mensajes) return NextResponse.json({ ok: true, mensajes: await (await import("@/lib/direct-chat/buzon")).atenderBuzones((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The proposals whose client was not told yet (docs/infra/solicitudes-d1.md, section 12), asked in the same way.
    if (propuestas) return NextResponse.json({ ok: true, propuestas: await (await import("@/lib/projects/propuesta-primero")).contarPropuestasEnEspera((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The applications to a job that D1 saved and are not finished (docs/infra/empleos-d1.md, section 11).
    if (postulaciones) return NextResponse.json({ ok: true, postulaciones: await (await import("@/lib/jobs/postular-primero")).contarPostulacionesEnEspera((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The reviews that D1 saved and are not finished (docs/infra/votos-d1.md, section 6).
    if (resenas) return NextResponse.json({ ok: true, resenas: await (await import("@/lib/reviews/resena-primero")).contarResenasEnEspera((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The answers to a review whose author was not told yet (docs/infra/lo-del-dueno-primero-d1.md, section 7).
    if (respuestas) return NextResponse.json({ ok: true, respuestas: await (await import("@/lib/directory/reply-write")).tellRepliesLeft((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The votes that Supabase refused after they were said to be saved (docs/infra/escrituras-d1.md, section 12).
    if (votos) return NextResponse.json({ ok: true, votos: await (await import("@/lib/reviews/votos-rechazados")).contarVotosRechazados((await import("@/lib/supabase/admin")).createAdminClient()) });
    // What somebody left on the page of a business and Supabase refused later (docs/infra/comunidad-primero-d1.md).
    // Or did with a quote or a support case (docs/infra/estados-primero-d1.md).
    if (aportes) {
      const admin = (await import("@/lib/supabase/admin")).createAdminClient();
      return NextResponse.json({ ok: true, aportes: await (await import("@/lib/directory/community-write")).tellRefused(admin) + await (await import("@/lib/account/estados-primero")).tellRefusedStates(admin) });
    }
    // What the businesses in objects left to do (docs/infra/negocio-en-objetos.md, section 9).
    if (negocios) return NextResponse.json({ ok: true, negocios: await (await import("@/lib/pro/core/tasks-today")).doTasks((await import("@/lib/supabase/admin")).createAdminClient()) });
    // What was saved first in the encrypted base and Supabase does not have yet (docs/infra/negocio-primero-d1.md).
    if (sellados) return NextResponse.json({ ok: true, sellados: await (await import("@/lib/contact/after")).drainAll((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The notices of what the data engine saved (docs/infra/puerta-de-datos.md).
    if (datos) return NextResponse.json({ ok: true, datos: await (await import("@/lib/datos/puerta")).entregaAvisos() });
    // The pushes that D1 gave to their objects and have not reached them (docs/infra/push-directo.md).
    if (pushes) return NextResponse.json({ ok: true, pushes: await (await import("@/lib/push/directo")).atenderDirectos() });
    // The notices that the site gives instead of a trigger and were left for later (docs/infra/avisos-del-sitio.md).
    if (avisos) return NextResponse.json({ ok: true, avisos: await (await import("@/lib/notifications/del-sitio")).contarNotas((await import("@/lib/supabase/admin")).createAdminClient()) });
    // The second way (GitHub), when the minute has just said that nothing waits (docs/infra/tareas-con-una-pregunta.md, section 9).
    if (!request.headers.has(MINUTE_HEADER) && isPushDeliveryEnabled() && await queueIsEmpty("push")) return NextResponse.json({ ok: true, disabled: false, claimed: 0, delivered: 0, suppressed: 0, retried: 0, failed: 0 });
    const summary = await drainPushOutbox({ limit: normalizePushDrainLimit(limit) });
    return NextResponse.json({ ok: true, ...summary });
  } catch (error) {
    const code = error instanceof PushWorkerError || error instanceof FirebasePushReadinessError
      ? error.code : "push_worker_failed";
    // Only a bounded internal code is logged. Notification bodies, raw provider
    // errors and registration tokens must never enter application logs.
    console.error("[push-worker] drain failed", { code });
    return NextResponse.json({ ok: false, error: code }, { status: 500 });
  }
}

export async function GET(request: Request) {
  return handleDrain(request, 25);
}

export async function POST(request: Request) {
  const body = await request.json().catch(() => ({})) as { limit?: unknown; checkOnly?: unknown; objeto?: unknown; mensajes?: unknown; propuestas?: unknown; avisos?: unknown; postulaciones?: unknown; resenas?: unknown; votos?: unknown; respuestas?: unknown; aportes?: unknown; pushes?: unknown; negocios?: unknown; sellados?: unknown; datos?: unknown };
  return handleDrain(request, body.limit, body.checkOnly === true, body.objeto, body.mensajes === true, body.propuestas === true, body.avisos === true, body.postulaciones === true, body.resenas === true, body.votos === true, body.respuestas === true, body.aportes === true, body.pushes === true, body.negocios === true, body.sellados === true, body.datos === true);
}
