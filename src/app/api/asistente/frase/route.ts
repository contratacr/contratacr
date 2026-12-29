import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { REQUEST_SENTENCE_ENABLED } from "@/lib/directory/feature-flags";
import { leerFrase } from "@/lib/solicitudes/de-una-frase";
import { PEDIDO_MAX } from "@/lib/solicitudes/texto-del-pedido";

/**
 * La propuesta de servicio y cantón para la frase de una solicitud o de «Cotizar». Sin modelo y sin guardar nada: los
 * reconocedores del asistente viven en su mismo Worker, por eso la ruta está aquí.
 */
export async function POST(req: NextRequest) {
  if (!REQUEST_SENTENCE_ENABLED) return new NextResponse(null, { status: 404 });
  const limited = await enforceRateLimit(req, "frase-de-solicitud", 120, 60_000);
  if (limited) return limited;
  const body = (await req.json().catch(() => null)) as { texto?: unknown; locale?: unknown } | null;
  const texto = typeof body?.texto === "string" ? body.texto.slice(0, PEDIDO_MAX) : "";
  const idioma = (["es", "en"] as const).find((l) => l === body?.locale) ?? "es";
  return NextResponse.json(leerFrase(texto, idioma), { headers: { "Cache-Control": "no-store" } });
}
