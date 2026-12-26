import { createAdminClient } from "@/lib/supabase/admin";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { CHAT_BUCKET, mayReadChatFile } from "@/lib/files/access";
import { noFile, privateFile } from "@/lib/files/respond";

// GET ?ruta=<path> → a photo or PDF of Mensajes, only for the two people of that conversation (docs/infra/archivos-r2.md).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await knownPerson(await createClient());
  if (!user) return noFile(401);
  const db = createAdminClient();
  return privateFile(db, CHAT_BUCKET, req, (path) => mayReadChatFile(db, user.id, path));
}
