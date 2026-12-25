import { NextRequest, NextResponse } from "next/server";
import { respuestaDeFallo } from "@/lib/api-failure";
import { mensajeDeError } from "@/lib/api-errors";
import { noResponseRulesOn } from "@/lib/contact/no-response";
import { contactPaused, reactivateOwn } from "@/lib/contact/no-response-server";
import { enforceRateLimit } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { knownPerson } from "@/lib/supabase/get-user";
import { createClient } from "@/lib/supabase/server";

// Whether the contact button of MY profile is paused, and «Sigo activo», which brings it back. The professional is always the
// one of the session: nothing in the request says whose, so nobody reads or changes somebody else's.
const PRIVATE = { headers: { "Cache-Control": "no-store, private" } };

async function ownProfessional(): Promise<{ signedIn: boolean; id: string | null }> {
  const user = await knownPerson(await createClient());
  if (!user) return { signedIn: false, id: null };
  const { data, error } = await createAdminClient().from("professionals").select("id, profiles(is_disabled)").eq("profile_id", user.id).maybeSingle();
  if (error) throw error;
  const row = data as { id: string; profiles: { is_disabled?: boolean | null } | { is_disabled?: boolean | null }[] | null } | null;
  const account = Array.isArray(row?.profiles) ? row.profiles[0] : row?.profiles;
  return { signedIn: true, id: row && !account?.is_disabled ? row.id : null };
}

export async function GET(req: NextRequest) {
  if (!noResponseRulesOn()) return NextResponse.json({ paused: false }, PRIVATE);
  try {
    const own = await ownProfessional();
    if (!own.signedIn) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión.", en: "Sign in." }) }, { status: 401, ...PRIVATE });
    return NextResponse.json({ paused: own.id ? await contactPaused(own.id) : false }, PRIVATE);
  } catch (error) {
    return respuestaDeFallo(req, "contact/active", error);
  }
}

export async function POST(req: NextRequest) {
  if (!noResponseRulesOn()) return NextResponse.json({ paused: false }, PRIVATE);
  const limited = await enforceRateLimit(req, "contact-active", 10, 3_600_000);
  if (limited) return limited;
  try {
    const own = await ownProfessional();
    if (!own.signedIn) return NextResponse.json({ error: mensajeDeError(req, { es: "Inicie sesión.", en: "Sign in." }) }, { status: 401, ...PRIVATE });
    if (!own.id) return NextResponse.json({ error: mensajeDeError(req, { es: "Su cuenta no tiene un perfil profesional.", en: "Your account has no professional profile." }) }, { status: 403, ...PRIVATE });
    const { error } = await reactivateOwn(createAdminClient(), own.id);
    if (error) return respuestaDeFallo(req, "contact/active", error);
    return NextResponse.json({ paused: false }, PRIVATE);
  } catch (error) {
    return respuestaDeFallo(req, "contact/active", error);
  }
}
