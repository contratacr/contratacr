import { NextResponse } from "next/server";
import { z } from "zod";
import { moderationAccess } from "@/lib/moderation/admin";
import type { Resultado } from "@/lib/moderation/decision-d1";
import { createAdminClient } from "@/lib/supabase/admin";
import { proSameOrigin } from "@/lib/pro/route-common";
import { refrescarFicha } from "@/lib/reviews/contar-resena";

// The decision of the team about a photo of a review (migration 940), with the session of whoever decides, like the reviews themselves. The review stays as it is.
const schema = z.object({
  id: z.string().uuid(), decision: z.enum(["approve", "reject", "hide", "restore"]), expected: z.enum(["pending", "approved", "rejected", "hidden"]), reason: z.string().trim().max(1000).optional(),
}).strict().refine((v) => v.decision === "approve" || (v.reason?.length ?? 0) >= 5);

export async function PATCH(req: Request) {
  const access = await moderationAccess();
  if (!access) return NextResponse.json({ error: "No autorizado" }, { status: 403 });
  if (!proSameOrigin(req)) return NextResponse.json({ error: "Origen inválido" }, { status: 403 });
  const body = schema.safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Indique la foto, la acción y el motivo." }, { status: 400 });
  const { id, decision, expected, reason } = body.data;
  const guarda = () => access.db.rpc("review_photo_moderate", { p_id: id, p_decision: decision, p_expected: expected, p_reason: reason || null });
  // With the data door on, the reviews may be saved in D1 (docs/infra/puerta-de-datos.md).
  const { data, error }: Resultado = process.env.DATA_DOOR_D1 === "1" ? await (await import("@/lib/moderation/decision-d1")).decidirFoto(access.db, { id, decision, expected, reason: reason || null, actor: access.admin.id }, guarda) : await guarda();
  if (error?.status) return NextResponse.json({ error: error.message, aMedias: !!error.aMedias }, { status: error.status });
  if (error) {
    const text = error.code === "40001" || error.code === "PT409" ? "La foto cambió. Recargue la página." : error.code === "42501" ? "No puede decidir sobre una foto suya." : error.code === "54000" ? "La reseña ya tiene 5 fotos." : "No se guardó la decisión. Intente de nuevo.";
    return NextResponse.json({ error: text }, { status: error.code === "42501" ? 403 : 409 });
  }
  const { status, professionalId } = data as { status: string; professionalId: string };
  const { data: pro } = await createAdminClient().from("professionals").select("slug").eq("id", professionalId).maybeSingle();
  await refrescarFicha((pro as { slug?: string } | null)?.slug);
  return NextResponse.json({ ok: true, status });
}
