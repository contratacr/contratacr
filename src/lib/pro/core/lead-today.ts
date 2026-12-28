import { proFail, proRouteHeaders as headers } from "../route-common";
import { askCore, type CoreResult } from "./client";
import { sessionToday } from "./session-today";
import { coreOn } from "./switch";

// The tasks and the files of an opportunity, from the object, for the routes that write those rows by themselves (lead-work, lead-files and lead-delete).

export { coreOn };
type Told = Extract<CoreResult, { ok: true }>;
type Said = { missing?: string; conflict?: string; many?: string; wrong?: string };
export const ask = (owner: string, command: string, args: object, id: string = crypto.randomUUID()) => askCore(sessionToday, { owner, command, id, args: args as Record<string, unknown> });
/** What was refused, in the words of the route. */
export function refused(r: Exclude<CoreResult, Told>, said: Said = {}): Response {
  if (r.code === "P0002") return proFail(404, r.message === "Task unavailable" || r.message === "File unavailable" || r.message === "Request unavailable" ? (said.missing ?? "Solicitud no disponible.") : "Solicitud no disponible.");
  if (r.code === "42501" || r.code === "signed_out") return proFail(403, "Sin acceso.");
  if (r.code === "40001" && said.conflict) return proFail(409, said.conflict);
  if (r.code === "54000" && said.many) return proFail(429, said.many);
  if (r.code === "22023") return proFail(400, said.wrong ?? "Revise los datos.");
  return proFail(503, "No se pudo completar la operación. Reintente: no se duplicará.");
}

type Task = { id: string; done: boolean; revision: number };
const TASKS = { add: "tasks.add", set_done: "tasks.done", edit: "tasks.edit", remove: "tasks.remove" } as const;
type TaskChange = { action: keyof typeof TASKS; id: string; kind: string; leadId: string; revision?: number; done?: boolean };
/** The tasks after reading them or after a change. */
export async function leadTasks(owner: string, about: { kind: string; leadId: string }, change?: TaskChange): Promise<Response> {
  const read = () => ask(owner, "tasks.read", about), { action, ...args } = change ?? { action: undefined };
  let r = action ? await ask(owner, TASKS[action], args) : await read();
  if (!r.ok && r.code === "40001" && change?.action === "set_done") {
    // The same change that already landed is not a conflict.
    const now = await read(), task = now.ok ? (now.value as { items: Task[] }).items.find((t) => t.id === change.id) : undefined;
    if (task && task.revision === change.revision! + 1 && task.done === change.done) r = now;
  }
  return r.ok ? Response.json(r.value, { headers }) : refused(r, { missing: "Tarea no disponible.", conflict: "La tarea cambió. Se actualizó la lista; revise e intente de nuevo.", many: "Esta solicitud ya tiene el máximo de tareas.", wrong: "La tarea ya existe con otro contenido." });
}
/** The files of one, as its screen reads them. */
export const leadFiles = (r: CoreResult): Response => (r.ok ? Response.json(r.value, { headers: { ...headers, "Referrer-Policy": "no-referrer" } }) : refused(r, { missing: "Archivo no disponible.", many: "Esta solicitud ya tiene el máximo de archivos.", wrong: "Archivo inválido." }));

const CANNOT = { closed: [409, "Esta solicitud ya no permite preparar una cotización."], no_client: [404, "Prepare la cotización desde la solicitud para asociar al cliente."], client_archived: [409, "El cliente está archivado. Revíselo en Clientes antes de preparar una cotización."] } as const;
/** What /api/pro/appointment-quote-context answers with the request and its client in the object. */
export async function quoteContext(owner: string, requestId: string, prepare: boolean): Promise<Response> {
  const r = await ask(owner, prepare ? "appointments.quote_prepare" : "appointments.quote_context", { requestId });
  if (!r.ok) return refused(r, { missing: "Solicitud no encontrada." });
  const { blocked, requestId: id, clientId, service, clientName } = r.value as { blocked: keyof typeof CANNOT | null; requestId?: string; clientId?: string; service?: string; clientName?: string };
  return blocked ? proFail(CANNOT[blocked][0], CANNOT[blocked][1]) : Response.json({ requestId: id, clientId, service, clientName }, { headers });
}
