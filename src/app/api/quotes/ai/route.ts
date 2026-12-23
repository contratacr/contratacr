import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { safeGetUser } from "@/lib/supabase/get-user";
import { enforceRateLimitKey } from "@/lib/rate-limit";
import { proBoundedJson } from "@/lib/pro/route-common";
import { hayIa, pedirJsonIa } from "@/lib/cv/ia-servidor";
import { MODELO_IA_CV } from "@/lib/cv/ia";
import { LIMITE_COTIZACION_IA, MAX_DETALLE, MIN_DETALLE, promptCotizacion, validarCotizacion } from "@/lib/quote-ai";

/**
 * Cotización con IA: del mensaje de la persona al borrador del formulario. No
 * guarda ni envía nada. Misma puerta que crear cotizaciones (profesional con
 * sesión), mismo modelo y mismos errores que la IA del currículum.
 */
const Cuerpo = z.object({ detalle: z.string().trim().min(MIN_DETALLE).max(MAX_DETALLE) });
const sinCache = { "Cache-Control": "no-store, private" };
const fallo = (status: number, error: string) => Response.json({ error }, { status, headers: sinCache });

export async function POST(req: Request) {
  const user = await safeGetUser(await createClient());
  if (!user) return fallo(401, "sesion");
  const { data: pro, error } = await createAdminClient().from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (error) return fallo(503, "sin-datos");
  if (!pro) return fallo(403, "sesion");

  let crudo: unknown;
  try { crudo = await proBoundedJson(req, 16_000); } catch { return fallo(400, "invalido"); }
  const cuerpo = Cuerpo.safeParse(crudo);
  if (!cuerpo.success) return fallo(400, "invalido");
  if (!(await hayIa())) return fallo(503, "no_disponible");

  // Se cuenta antes de llamar al modelo: un intento fallido también gasta.
  const limitado = await enforceRateLimitKey(`quote-ai:${user.id}`, LIMITE_COTIZACION_IA, 86_400_000);
  if (limitado) return limitado.status === 429 ? fallo(429, "limite") : fallo(503, "no_disponible");

  const { detalle } = cuerpo.data;
  const inicio = Date.now();
  let r: Awaited<ReturnType<typeof pedirJsonIa<NonNullable<ReturnType<typeof validarCotizacion>>>>> = null;
  try {
    r = await pedirJsonIa(promptCotizacion(detalle), 1500, (j) => validarCotizacion(j, detalle));
  } catch (error) {
    console.warn("[cotizacion-ia] modelo no disponible", error instanceof Error ? error.message.split("\n")[0] : "desconocido");
    return fallo(503, "no_disponible");
  }
  // Sin el texto ni la identidad: solo lo que hace falta para costo y calidad.
  console.log(JSON.stringify({ evento: "cotizacion-ia", modelo: MODELO_IA_CV, ms: Date.now() - inicio, intentos: r?.intentos ?? 0, ok: !!r?.valido, neuronas: Math.round((r?.uso.neurons ?? 0) * 10) / 10 }));
  if (!r?.valido) return fallo(502, "respuesta");
  return Response.json(r.valido, { headers: sinCache });
}
