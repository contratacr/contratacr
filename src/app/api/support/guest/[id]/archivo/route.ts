import type { NextRequest } from "next/server";
import { SUPPORT_BUCKET, mayReadSupportFile } from "@/lib/files/access";
import { noFile, privateFile } from "@/lib/files/respond";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { guestAccessEligible, validGuestAccess } from "@/lib/support/guest-access";

// GET ?ruta=<path> → an attachment of a case opened without an account. It lives under the path of that case's cookie.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const limited = await enforceRateLimit(req, "support-guest-file", 120, 60_000);
  if (limited) return limited;
  const { id } = await params;
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id)) return noFile(404);
  const db = createAdminClient();
  const { data: ticket, error } = await db.from("support_tickets").select("email, topic, user_id").eq("id", id).maybeSingle();
  if (error) return noFile(503);
  if (!ticket || !guestAccessEligible(ticket) || !validGuestAccess(id, ticket.email, req.cookies.get(`support_guest_${id}`)?.value || "")) return noFile(403);
  return privateFile(db, SUPPORT_BUCKET, req, (path) => mayReadSupportFile(db, { guestOf: id }, path));
}
