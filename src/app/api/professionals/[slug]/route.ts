import { refuseClosed } from "@/lib/session/closed";
import { NextRequest, NextResponse } from "next/server";
import { copiedProfile, getProfessionalBySlug } from "@/lib/queries/professionals";
import { publicacionesDelProfesional, publicacionesVigentes } from "@/lib/queries/publicaciones-del-profesional";
import { createClient } from "@/lib/supabase/server";
import { knownPerson } from "@/lib/supabase/get-user";
import { redactContact } from "@/lib/contact/redact";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  const { slug } = await params;
  const pro = await getProfessionalBySlug(slug).catch(() => undefined);
  if (pro === undefined) {
    return NextResponse.json(
      { error: "Unavailable" },
      { status: 503, headers: { "Cache-Control": "no-store" } }
    );
  }
  if (!pro) {
    return NextResponse.json(
      { error: "Not found" },
      { status: 404, headers: { "Cache-Control": "no-store" } }
    );
  }
  // Phone numbers and email travel only to signed-in viewers.
  const viewer = await createClient().then((supabase) => knownPerson(supabase)).then(async (person) => (person && !(await refuseClosed(person, req)) ? person : null)).catch(() => null);
  // The profile page asks for the offers and jobs too (?publicaciones=1): a visitor without an account gets them from the copy,
  // when it is on; otherwise they are read from the database. Somebody signed in still sees their own at once.
  const asked = req.nextUrl.searchParams.get("publicaciones") === "1";
  const copy = asked && !viewer ? await copiedProfile(slug) : null;
  const publicaciones = !asked ? {} : { publicaciones: copy ? publicacionesVigentes(copy.ofertas, copy.empleos) : await publicacionesDelProfesional(pro.id) };
  return NextResponse.json({ ...redactContact(pro, !!viewer), ...publicaciones }, { headers: { "Cache-Control": "no-store" } });
}
