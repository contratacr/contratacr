import { createAdminClient } from "@/lib/supabase/admin";
import type { Person } from "@/lib/supabase/get-user";

const abiertas = new WeakSet<Person>();
/** A closed account can still hold an open session: in the chat it is treated as signed out. */
export async function cuentaCerrada(person: Person): Promise<boolean> {
  if (person.open) return false; // the copy in D1 has just said so
  const { data } = await createAdminClient().from("profiles").select("is_disabled").eq("id", person.id).maybeSingle();
  if (data?.is_disabled === false) abiertas.add(person);
  return data?.is_disabled === true;
}
/** After `cuentaCerrada`: the account is really known to be open. Not when it could not be asked, or does not exist any more. */
export const cuentaAbierta = (person: Person) => person.open === true || abiertas.has(person);
