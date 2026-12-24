import { getIdentityAdmin, getSupportAdmin } from "@/lib/moderation/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { SUPPORT_BUCKET, mayReadSupportFile } from "@/lib/files/access";
import { noFile, privateFile } from "@/lib/files/respond";

// GET ?ruta=<path> → an attachment of a support case or an identity document (docs/infra/archivos-r2.md). For the person
// of the case, the support team and, for verification documents, the identity team.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await safeGetUser(await createClient());
  if (!user) return noFile(401);
  const db = createAdminClient();
  const reader = { person: user.id, support: async () => !!(await getSupportAdmin()), identity: async () => !!(await getIdentityAdmin()) };
  return privateFile(db, SUPPORT_BUCKET, req, (path) => mayReadSupportFile(db, reader, path));
}
