import { despuesDeResponder } from "@/lib/after-response";
import { createAdminClient } from "@/lib/supabase/admin";
import { saveServerError } from "./server-error";

/** Writes a server failure to client_errors without making anybody wait and without ever throwing. */
export function reportServerError(error: unknown, route: string): Promise<void> {
  const work = saveServerError(error, route, async (row) => {
    const { error: failed } = await createAdminClient().from("client_errors").insert(row);
    if (failed) throw new Error("client_errors insert failed");
  }, process.env.NEXT_PUBLIC_APP_ENVIRONMENT ?? null);
  despuesDeResponder(work, "server-error");
  return work;
}
