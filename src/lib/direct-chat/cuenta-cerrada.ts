import { createAdminClient } from "@/lib/supabase/admin";
import type { Person } from "@/lib/supabase/get-user";

/** A closed account can still hold an open session: in the chat it is treated as signed out. */
export async function cuentaCerrada({ id, open }: Person): Promise<boolean> {
  if (open) return false; // the copy in D1 has just said so
  const { data } = await createAdminClient().from("profiles").select("is_disabled").eq("id", id).maybeSingle();
  return data?.is_disabled === true;
}
