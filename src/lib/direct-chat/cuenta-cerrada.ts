import { createAdminClient } from "@/lib/supabase/admin";

/** A closed account can still hold an open session: in the chat it is treated as signed out. */
export async function cuentaCerrada(id: string): Promise<boolean> {
  const { data } = await createAdminClient().from("profiles").select("is_disabled").eq("id", id).maybeSingle();
  return data?.is_disabled === true;
}
