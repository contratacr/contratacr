import { NextResponse } from "next/server";
import { AdminCheckUnavailable, getAdminAccess } from "@/lib/auth/admin";
export async function GET() {
  let state: Awaited<ReturnType<typeof getAdminAccess>>;
  try { state = await getAdminAccess(); } catch (error) {
    if (!(error instanceof AdminCheckUnavailable)) throw error;
    return NextResponse.json({ error: "No se pudo comprobar la seguridad de la sesión." }, { status: 503, headers: { "Cache-Control": "private, no-store" } });
  }
  return NextResponse.json({
    authenticated: state.authenticated,
    isAdmin: Boolean(state.admin || state.mfaRequired),
    required: state.mfaRequired,
    enrolled: state.enrolled,
  }, { headers: { "Cache-Control": "private, no-store" } });
}
