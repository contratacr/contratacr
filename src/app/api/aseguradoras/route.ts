import { NextResponse } from "next/server";
import { readArea } from "@/lib/data-d1";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** Approved insurers, for the filters and the profile form: what the browser used to read from the table itself. Public, and
 * only these two columns of the approved rows (who suggested each one stays with the panel, /api/admin/insurers). */
export async function GET() {
  const { data, error } = await readArea("catalogo", createAdminClient()).from("insurers").select("id, label").eq("approved", true);
  if (error) return NextResponse.json({ error: "unavailable" }, { status: 503, headers: { "Cache-Control": "no-store" } });
  return NextResponse.json({ insurers: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
