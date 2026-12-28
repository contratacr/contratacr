import { recordServiceContact } from "@/lib/analytics/growth-server";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { mensajeDeError } from "@/lib/api-errors";
import { UNAVAILABLE_TEXT } from "@/lib/contact/unavailable";
import { CONTACT_PAUSED_TEXT } from "@/lib/contact/no-response";
import { contactPaused } from "@/lib/contact/no-response-server";
import { autorNoDisponible } from "@/lib/jobs/empleador";

// El teléfono y el correo de un profesional, para quien lo pide desde una ficha.
//
// Ya NO exige cuenta: el muro costaba tres de cada cuatro contactos (9,0% →
// 2,3% medido en producción) y no traía registros. Lo que protege contra el
// raspado es que estos datos no viajan en el listado ni en la API de resultados
// —ahí van solo banderas— más el tope de abajo: un humano pide uno o dos
// contactos, un raspador pide cincuenta.
export async function GET(req: Request) {
  const limited = await enforceRateLimit(req, "contact-reveal", 15, 3_600_000);
  if (limited) return limited;
  const professionalId = new URL(req.url).searchParams.get("professionalId") ?? "";
  if (!/^[0-9a-f-]{36}$/i.test(professionalId)) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional inválido.", en: "Invalid professional." }) }, { status: 400 });
  }
  const db = createAdminClient();
  const { data, error } = await db
    .from("professionals")
    .select("id, profile_id, whatsapp, call_phone, contact_email, allow_phone_call, is_banned, profiles(is_disabled)")
    .eq("id", professionalId)
    .maybeSingle();
  // A banned profile, or one of a closed account, is out of search AND out of reach: no contact reveal.
  if (data && autorNoDisponible({ professionals: data })) {
    return NextResponse.json({ error: mensajeDeError(req, UNAVAILABLE_TEXT.professional), unavailable: true }, { status: 404, headers: { "Cache-Control": "no-store" } });
  }
  if (error || !data) {
    return NextResponse.json({ error: mensajeDeError(req, { es: "Profesional no encontrado.", en: "Professional not found." }) }, { status: 404 });
  }

  if (await contactPaused(professionalId)) {
    return NextResponse.json({ error: mensajeDeError(req, CONTACT_PAUSED_TEXT), paused: true }, { status: 409, headers: { "Cache-Control": "no-store" } });
  }

  const row = data as { whatsapp?: string | null; call_phone?: string | null; contact_email?: string | null; allow_phone_call?: boolean | null };
  const digits = ((row.call_phone || row.whatsapp) ?? "").replace(/\D/g, "");
  const tel = row.allow_phone_call && digits ? `tel:+${digits.length === 8 ? `506${digits}` : digits}` : null;
  const email = (row.contact_email ?? "").trim() || null;
  const method = new URL(req.url).searchParams.get("method");
  const user = await knownPerson(await createClient());
  const available = method === "phone" ? Boolean(tel) : method === "email" ? Boolean(email) : false;
  const metaConversion = available && user?.id !== data.profile_id ? await recordServiceContact(req,professionalId,user?.id) : null;
  return NextResponse.json({ tel, email, metaConversion }, { headers: { "Cache-Control": "no-store" } });
}
