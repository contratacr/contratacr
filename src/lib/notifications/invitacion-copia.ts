import "server-only";
import { despuesDeResponder } from "@/lib/after-response";
import { withPromiseTimeout } from "@/lib/promise-timeout";

// Whether an account already has the invitation to review ContrataCR on Google, noted in D1 (docs/infra/mensajes-do.md, section 17). Loaded only with
// REVIEW_INVITE_D1 in 1, and used only while `invite` says so in D1 (0057).
//  · D1 can only say "it has it already", and only because Supabase said so before: nothing is sent and Supabase is not asked. Anything else (not noted, noted long ago, D1
//    failing) is asked there, as always, and there each account gets it once.
//  · If D1 were wrong, nobody gets anything twice: the daily run (resena-google.yml) asks Supabase about everybody and gives it to whoever lacks it.
//  · `compare` asks both and counts what is different, without saying whose it is.

type Consulta = { bind(...v: unknown[]): Consulta };
type D1 = { prepare(sql: string): Consulta; batch(list: Consulta[]): Promise<{ results: Record<string, unknown>[] }[]> };
export type Nota = { d1: D1; modo: "compare" | "on"; anotada: boolean };

const TOPE_MS = 500;
/** A note is believed this long. Then it is asked again, and the ones that nobody renews go away. */
const VALE_MS = 90 * 86_400_000;
const fallo = (que: string, error: unknown) => console.warn(`[invitacion] ${que}`, error instanceof Error ? error.message.slice(0, 160) : "failed");

/** Null: off, or D1 does not say. */
export async function notaDeInvitacion(cuenta: string): Promise<Nota | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare"), { DATOS_D1: d1 } = getCloudflareContext().env as { DATOS_D1?: D1 };
    if (!d1) return null;
    const [estado] = await withPromiseTimeout(d1.batch([d1.prepare("select v,exists(select 1 from review_invites where account_id=?1 and at>?2) hay from message_object_state where k='invite'").bind(cuenta, Date.now() - VALE_MS)]), TOPE_MS, "note timeout");
    const { v: modo, hay } = estado!.results[0] ?? {};
    return modo === "on" || modo === "compare" ? { d1, modo, anotada: hay === 1 } : null;
  } catch (error) { fallo("not read", error); return null; }
}

/** After Supabase answered. `tiene`: it already had it before this. The one that is given now is noted the next time, when Supabase says it. */
export function anotarInvitacion(cuenta: string, { d1, modo, anotada }: Nota, tiene: boolean): void {
  const ahora = Date.now(), lista = tiene && !anotada ? [
    d1.prepare("insert into review_invites(account_id,at) values(?1,?2) on conflict(account_id) do update set at=excluded.at").bind(cuenta, ahora),
    d1.prepare("delete from review_invites where at<?1").bind(ahora - VALE_MS),
  ] : [];
  if (anotada && modo === "compare") lista.push(d1.prepare("insert into message_shadow(day,what,n) values(?1,?2,1) on conflict(day,what) do update set n=n+1").bind(new Date(ahora).toISOString().slice(0, 10), tiene ? "invitacion_igual" : "dif_invitacion"));
  if (lista.length) despuesDeResponder(d1.batch(lista).catch((error) => fallo("not noted", error)), "invitacion:anotar");
}
