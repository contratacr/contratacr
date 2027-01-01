import { NextResponse, type NextRequest } from "next/server";
import { peticionAutomatizada } from "@/lib/analytics/trafico-automatizado";
import { utmSourceValue, utmValue } from "@/lib/analytics/utm";
import { proSameOrigin } from "@/lib/pro/route-common";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";

// Anonymous arrival count (migration 965): day, source, campaign and ad. No IP address, cookie, identifier or user agent
// is saved. Always answers 204: without the migration, or when it fails, the visit is simply not counted.
export async function POST(req: NextRequest) {
  const done = () => new NextResponse(null, { status: 204 });
  if (!proSameOrigin(req) || !req.headers.get("user-agent") || peticionAutomatizada(req)) return done();
  // Generous: many phones in Costa Rica share an address.
  const limited = await enforceRateLimit(req, "arrival", 120, 600_000);
  if (limited) return limited;
  try {
    const text = await req.text();
    if (text.length > 600) return done();
    const body = JSON.parse(text) as Record<string, unknown>;
    const source = utmSourceValue(body.source);
    if (!source) return done();
    const { error } = await createAdminClient().rpc("record_arrival", { p_source: source, p_campaign: utmValue(body.campaign), p_content: utmValue(body.content) });
    if (error) console.warn("[arrival] not counted", error.code);
  } catch { /* not counted */ }
  return done();
}
