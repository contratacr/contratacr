import { mensajeDeError } from "@/lib/api-errors";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Person } from "@/lib/session/gateway";

// Before a route writes in the name of an account, or gives it a phone or a file of somebody else (docs/infra/salida-de-supabase.md, section 8).
// A new route of either kind goes in the list of tests/direct-chat/cuentas-sin-acceso.test.mjs.
const TEXTS = {
  closed: { es: "Su cuenta no tiene acceso.", en: "Your account has no access." },
  unknown: { es: "No disponible en este momento. Intente de nuevo.", en: "Not available right now. Please try again." },
};
const answer = (req: Request, status: 403 | 503) => Response.json(
  { error: mensajeDeError(req, status === 403 ? TEXTS.closed : TEXTS.unknown), reason: status === 403 ? "forbidden" : "unavailable" },
  { status, headers: { "Cache-Control": "private, no-store" } },
);

/** The answer for a closed account, or null to go on. It does not ask when D1 has just said that the account is open. */
export async function refuseClosed(person: Pick<Person, "id" | "open">, req: Request): Promise<Response | null> {
  if (person.open) return null;
  const { data, error } = await createAdminClient().from("profiles").select("is_disabled").eq("id", person.id).maybeSingle();
  return error ? answer(req, 503) : data?.is_disabled ? answer(req, 403) : null;
}

/** The same for a route that also needs something of the profile of that person: both come in one question. When D1 has just said that the account is
 *  open, nothing is asked until `profile()` is called. */
export async function openAccount<T extends object>(person: Pick<Person, "id" | "open">, req: Request, columns: string) {
  const read = async () => {
    const { data, error } = await createAdminClient().from("profiles").select(`is_disabled, ${columns}`).eq("id", person.id).maybeSingle();
    return { data: data as (T & { is_disabled: boolean | null }) | null, error };
  };
  if (person.open) return { refused: null, profile: read };
  const got = await read();
  return { refused: got.error ? answer(req, 503) : got.data?.is_disabled ? answer(req, 403) : null, profile: async () => got };
}

/** The same for a professional that the team suspended. Whoever offers no services is not one. */
export async function refuseSuspended(person: Pick<Person, "id">, req: Request): Promise<Response | null> {
  const { data, error } = await createAdminClient().from("professionals").select("is_banned").eq("profile_id", person.id).maybeSingle();
  return error ? answer(req, 503) : data?.is_banned ? answer(req, 403) : null;
}
