import { createAdminClient } from "@/lib/supabase/admin";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";
import { cuentaCerrada } from "@/lib/direct-chat/cuenta-cerrada";
import { CHAT_BUCKET, mayReadChatFile } from "@/lib/files/access";
import { noFile, privateFile } from "@/lib/files/respond";

// GET ?ruta=<path> → a photo or PDF of Mensajes, only for the two people of that conversation (docs/infra/archivos-r2.md).
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await knownPerson(await createClient());
  if (!user || (await cuentaCerrada(user))) return noFile(401);
  const db = createAdminClient();
  // Whose it is, from D1 when it says yes (docs/infra/mensajes-do.md, section 19). Off by default.
  const copia = process.env.CHAT_CHECK_D1 === "1" ? await import("@/lib/direct-chat/archivo-copia") : null;
  return privateFile(db, CHAT_BUCKET, req, (path) => (copia ? copia.puedeAbrirArchivo(db, user, path) : mayReadChatFile(db, user.id, path)));
}
