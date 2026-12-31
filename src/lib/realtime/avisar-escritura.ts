import { despuesDeResponder } from "@/lib/after-response";
import { avisar } from "./emitir";

const direccion = (input: RequestInfo | URL) => (typeof input === "string" ? input : input instanceof URL ? input.href : input.url);

// The notices of Pro are written by SQL (triggers and functions) that do not say whom they told. Each one leaves a receipt with its person: after one of these functions, the receipts it has just
// written say whom to tell. None new, nobody is told. A new function that can write one goes here.
const CITAS = "pro_appointment_notice_receipts", RECORDATORIOS = "pro_appointment_reminder_receipts";
export const RECIBOS: Readonly<Record<string, string>> = {
  pro_appointment_mutate: CITAS, pro_appointment_reschedule_mutate: CITAS,
  // A quote that is agreed, or a client that is linked, moves the appointment of its work.
  pro_private_estimate_publication_mutate: CITAS, pro_estimate_link_publish: CITAS, pro_esign_event_apply: CITAS,
  pro_work_client_invitation_accept: CITAS, pro_work_client_link_consent: CITAS, pro_work_client_invitations_mutate: CITAS,
  pro_appointment_reminders_run: RECORDATORIOS, pro_appointment_reminders_run_except: RECORDATORIOS,
  pro_client_installment_reminders_run: "pro_client_installment_notices",
};
/** These say how many they wrote, and are asked often (every count of the notices of Pro, the round of every five minutes): with none, nothing is read. */
const CUENTAN = new Set(["pro_appointment_reminders_run", "pro_appointment_reminders_run_except", "pro_client_installment_reminders_run"]);
/** The receipt has the hour of the database and this one that of the Worker. */
const RELOJES_MS = 5_000;

async function avisarRecibos(url: URL, tabla: string, pide: typeof fetch, desde: number, contesta: Response | null): Promise<void> {
  // A number, or { created }. What cannot be read is looked for.
  const dice = contesta && ((await contesta.json().catch(() => null)) as number | { created?: unknown } | null);
  if (dice === 0 || (typeof dice === "object" && dice?.created === 0)) return;
  const llave = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!llave) return;
  const base = url.href.slice(0, url.href.indexOf("/rpc/"));
  const r = await pide(`${base}/${tabla}?select=recipient_id&created_at=gte.${new Date(desde - RELOJES_MS).toISOString()}`, { headers: { apikey: llave, authorization: `Bearer ${llave}` }, cache: "no-store" });
  // Without them, the poll finds the notice.
  if (!r.ok) return;
  avisar(((await r.json()) as { recipient_id: string }[]).map((f) => f.recipient_id), { tema: "avisos", que: "nuevo" });
}

/** A write in `notifications` that worked: its owner is told. The ones written by SQL are told by their route (the rest are found by the poll), and those of Pro by their receipt. */
export function avisarEscritura(input: RequestInfo | URL, metodo: string, cuerpo: unknown, pide: typeof fetch, desde: number, respuesta: Response): void {
  const url = new URL(direccion(input));
  const funcion = /\/rest\/v1\/rpc\/(\w+)$/.exec(url.pathname)?.[1];
  if (funcion) {
    if (Object.hasOwn(RECIBOS, funcion)) despuesDeResponder(avisarRecibos(url, RECIBOS[funcion]!, pide, desde, CUENTAN.has(funcion) ? respuesta.clone() : null), "tiempo-real:pro");
    return;
  }
  if (!url.pathname.endsWith("/rest/v1/notifications")) return;
  if (metodo === "POST" && typeof cuerpo === "string") {
    const filas = [JSON.parse(cuerpo)].flat() as { user_id?: unknown }[];
    avisar(filas.map((f) => (typeof f?.user_id === "string" ? f.user_id : null)), { tema: "avisos", que: "nuevo" });
  } else {
    const dueno = url.searchParams.get("user_id");
    if (dueno?.startsWith("eq.")) avisar(dueno.slice(3), { tema: "avisos", que: "cambio" });
  }
}
