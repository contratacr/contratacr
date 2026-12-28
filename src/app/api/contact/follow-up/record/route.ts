import { refuseClosed } from "@/lib/session/closed";
import { respuestaDeFallo } from "@/lib/api-failure";
import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { contactCookieValue, hashContactToken, setContactCookie } from "@/lib/contact-followup";
import { limitTrimmedText } from "@/lib/text-limits";
import { formatPersonDisplayName } from "@/lib/display-name";
import { personaDelSeguimiento } from "@/lib/contact/seguimientos-copia";
import { contactosMandanEnD1, registrarContacto } from "@/lib/contact/seguimientos-escritura";

const CONTACT_METHODS = new Set(["whatsapp", "phone", "email"]);

async function currentUserId(req: NextRequest) {
  const supabase = await createClient();
  const user = await knownPerson(supabase);
  // A closed account is written down as somebody without an account.
  return user && !(await refuseClosed(user, req)) ? user.id : null;
}

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const professionalId = String(body.professionalId ?? "");
  const method = CONTACT_METHODS.has(String(body.method)) ? String(body.method) : "whatsapp";
  const contextTitle = limitTrimmedText(body.contextTitle, 160);
  if (!professionalId) return NextResponse.json({ error: "Falta el profesional." }, { status: 400 });

  const db = createAdminClient();
  const { data: professional, error: professionalError } = await db
    .from("professionals")
    .select("id, business_name, profiles(full_name)")
    .eq("id", professionalId)
    .maybeSingle();
  if (professionalError) return respuestaDeFallo(request, "contact/follow-up/record", professionalError);
  if (!professional) return NextResponse.json({ error: "Profesional no encontrado." }, { status: 404 });

  const profile = Array.isArray(professional.profiles) ? professional.profiles[0] : professional.profiles;
  const professionalName = professional.business_name || formatPersonDisplayName(profile?.full_name ?? "") || "Profesional";
  const token = contactCookieValue(request);
  const tokenHash = hashContactToken(token);
  // When D1 saves it first (docs/infra/seguimientos-d1.md) the account is checked live: nobody else does it after this.
  const persona = contactosMandanEnD1() ? await personaDelSeguimiento(request, { escribe: true }) : { userId: await currentUserId(request) };
  if (persona instanceof Response) return persona;
  const { userId } = persona;
  const { id: contactId, error } = await registrarContacto(db, { professionalId, professionalName, serviceName: contextTitle || null, method, userId, hash: tokenHash });
  if (error) return respuestaDeFallo(request, "contact/follow-up/record", error);

  const response = NextResponse.json({ ok: true, contactId });
  setContactCookie(response, token);
  return response;
}
