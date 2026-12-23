import { NextResponse, type NextRequest } from "next/server";
import { getApiAdmin } from "@/lib/auth/admin";
import { leerEnVivo } from "@/lib/en-vivo/leer";
import { MAINTENANCE_BYPASS_COOKIE } from "@/lib/maintenance";
import { privateHeaders as headers } from "@/lib/moderation/admin";
import { timingSafeSecretEqual } from "@/lib/push/worker-auth";

export const dynamic = "force-dynamic";

// GET /api/admin/en-vivo: how many people are using the site now (docs/infra/prod-worker-split.md, "Contador en vivo"). Totals only.
// Administrators, or whoever runs a deploy with the maintenance bypass secret (same cookie the deploy check sends): that way
// it can be read from a terminal, without the database. A short secret is not accepted here.
export async function GET(request: NextRequest) {
  const secret = process.env.MAINTENANCE_BYPASS ?? "";
  const maintainer = secret.length >= 20 && timingSafeSecretEqual(request.cookies.get(MAINTENANCE_BYPASS_COOKIE)?.value ?? null, secret);
  if (!maintainer && !(await getApiAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403, headers });
  return NextResponse.json(await leerEnVivo(), { headers });
}
