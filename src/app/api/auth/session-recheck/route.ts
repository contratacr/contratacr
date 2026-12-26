import { isSameOriginRequest } from "@/lib/security/write-guard";
import { ownFail, ownJson, ownReader } from "@/lib/session/own-rows";
import { askSupabaseAbout } from "@/lib/session/session-copy";

export const dynamic = "force-dynamic";

/**
 * Before this person signs out, changes the password or the second factor, which the browser still tells the accounts server directly: from now
 * on, on every device, the accounts server is asked until the copy in D1 has the change (docs/infra/sesion-en-d1.md). Only about themselves.
 */
export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return ownFail(403, "Origen no autorizado.", req);
  const mine = await ownReader({ sensitive: true, req });
  if (mine instanceof Response) return mine;
  return await askSupabaseAbout(mine.userId) ? ownJson({ ok: true }) : ownFail(503, undefined, req);
}
