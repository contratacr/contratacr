import { NextResponse } from "next/server";
import { z } from "zod";
import { getApiAdmin } from "@/lib/auth/admin";
import { privateHeaders as headers } from "@/lib/moderation/admin";
import { coreThere } from "@/lib/pro/core/switch";
import { ACTIONS, transferBusiness } from "@/lib/pro/core/transfer-today";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

// POST /api/admin/negocio-en-objetos: the transfer of one business to its object (docs/infra/negocio-en-objetos.md, section 8). Administrators only, and only where the
// objects are deployed; anywhere else it is not there. It never writes in Supabase.
const schema = z.object({ owner: z.string().uuid(), action: z.enum(ACTIONS), anyway: z.union([z.boolean(), z.literal("everything")]).optional() }).strict();
export async function POST(request: Request) {
  if (!coreThere()) return new NextResponse(null, { status: 404, headers });
  if (!(await getApiAdmin())) return NextResponse.json({ error: "No autorizado" }, { status: 403, headers });
  if (request.headers.get("origin") !== new URL(request.url).origin) return NextResponse.json({ error: "Origen inválido" }, { status: 403, headers });
  const p = schema.safeParse(await request.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Datos inválidos" }, { status: 400, headers });
  try {
    const { status, body } = await transferBusiness(createAdminClient(), p.data.owner.toLowerCase(), p.data.action, p.data.anyway);
    return NextResponse.json(body, { status, headers });
  } catch (error) {
    // The name of a table and the code of an error: nothing of the business.
    return NextResponse.json({ error: "unavailable", message: error instanceof Error ? error.message.slice(0, 200) : "" }, { status: 503, headers });
  }
}
