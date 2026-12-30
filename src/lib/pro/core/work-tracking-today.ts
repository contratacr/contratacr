import { proFail, proRouteHeaders } from "@/lib/pro/route-common";
import { askCore, coreStatus, type CoreResult } from "./client";
import { sessionToday } from "./session-today";

// /api/pro/work-tracking with the switch on: the same questions, the same answers and the same words, from the object.

const ask = (owner: string, command: string, args: Record<string, unknown>) => askCore(sessionToday, { owner, command, id: crypto.randomUUID(), args: JSON.parse(JSON.stringify(args)) });
const answer = (body: unknown) => Response.json(body, { headers: proRouteHeaders });
function failed(r: Exclude<CoreResult, { ok: true }>, write: boolean): Response {
  if (r.code === "signed_out") return proFail(401, "Inicie sesión");
  if (r.code === "unavailable" || r.code === "XX000") return proFail(503, write ? "No se pudo comprobar el guardado. Reintente." : "No se pudo cargar el seguimiento. Reintente.");
  if (r.code === "P0002") return proFail(404, r.message === "Tracking is off" ? "Active primero el seguimiento." : "Trabajo no disponible.");
  if (r.code === "42501") return proFail(403, "Sin acceso.");
  return proFail(coreStatus(r.code), r.message === "Choose one of the list" ? "Elija un estado de la lista." : "Revise los datos.");
}

type Read = { tracking: ({ token: string } & Record<string, unknown>) | null; events: { id: string; status: string; note: string; at: string }[] };
/** One job, or what is still to be delivered (`workId` null). */
export async function readTracking(owner: string, workId: string | null, origin: string): Promise<Response> {
  const r = await ask(owner, workId === null ? "tracking.open" : "tracking.read", workId === null ? {} : { workId });
  if (!r.ok) return failed(r, false);
  if (workId === null) return answer(r.value);
  const { tracking, events, ...rest } = r.value as Read, { token, ...shown } = tracking ?? { token: "" };
  return answer({ ...rest, tracking: tracking ? { ...shown, url: `${origin}/seguimiento/${token}` } : null, events: events.map(({ at, ...e }) => ({ ...e, created_at: at })) });
}
export async function writeTracking(owner: string, { action, ...args }: { action: "enable" | "settings" | "status" | "revoke"; workId: string }): Promise<Response> {
  const r = await ask(owner, `tracking.${action}`, args);
  return r.ok ? answer({ ok: true }) : failed(r, true);
}
