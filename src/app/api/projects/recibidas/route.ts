import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { knownPerson } from "@/lib/supabase/get-user";
import { enforceRateLimit } from "@/lib/rate-limit";
import { getCantonById, getProvinceById } from "@/lib/data/cr-geography";
import { cuentaQueNoLeeSolicitudes, lectorDeSolicitudes } from "@/lib/projects/copia";
import { estadoDeRecibida, type SolicitudRecibida } from "@/lib/projects/recibidas";
import { repairVisibleText } from "@/lib/text/repair-visible-text";

/** Solicitudes de clientes de la cuenta que ofrece servicios: las pedidas solo a ella y las que respondió con una propuesta.
 *  Solo lo que la lista muestra: ni el nombre ni el teléfono del cliente. */
const json = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
type Fila = { id: string; title: string | null; status: string; category_id: string | null; created_at: string; client_id: string | null; target_professional_id: string | null; provincia_id?: string | null; canton_id?: string | null };
const PROPIAS = "id, title, status, category_id, created_at, client_id, target_professional_id, provincia_id, canton_id";
/** Without embedding the places: neither the copy nor the data door has them. Their names come from the same list that «Mis solicitudes» uses. */
const zona = (f: Fila) => [f.canton_id ? getCantonById(f.canton_id)?.name : "", f.provincia_id ? getProvinceById(f.provincia_id)?.name : ""].filter(Boolean).join(", ");

export async function GET(req: Request) {
  const limitado = await enforceRateLimit(req, "solicitudes-recibidas", 60, 60_000);
  if (limitado) return limitado;
  const user = await knownPerson(await createClient());
  if (!user) return json({ error: "Inicie sesión." }, 401);
  const negada = await cuentaQueNoLeeSolicitudes(req);
  if (negada) return negada;
  const db = createAdminClient();
  const { data: pro, error: errorPro } = await db.from("professionals").select("id").eq("profile_id", user.id).maybeSingle();
  if (errorPro) return json({ error: "No se pudieron cargar sus solicitudes." }, 503);
  if (!pro) return json({ requests: [] });

  const copia = lectorDeSolicitudes();
  const [directas, propuestas] = await Promise.all([
    copia.from("projects").select(PROPIAS).eq("target_professional_id", pro.id).order("created_at", { ascending: false }).limit(50),
    copia.from("proposals").select("project_id, status").eq("professional_id", pro.id).is("withdrawn_at", null).order("created_at", { ascending: false }).limit(50),
  ]);
  if (directas.error || propuestas.error) return json({ error: "No se pudieron cargar sus solicitudes." }, 503);
  const filas = (directas.data ?? []) as unknown as Fila[];
  const mias = new Map((propuestas.data ?? []).map((p) => [String(p.project_id), String(p.status)]));
  const faltan = [...mias.keys()].filter((id) => !filas.some((f) => f.id === id));
  if (faltan.length > 0) {
    const { data, error } = await copia.from("projects").select(PROPIAS).in("id", faltan);
    if (error) return json({ error: "No se pudieron cargar sus solicitudes." }, 503);
    filas.push(...((data ?? []) as unknown as Fila[]));
  }
  const requests: SolicitudRecibida[] = filas
    .filter((f) => f.client_id !== user.id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((f) => ({
      id: f.id,
      title: repairVisibleText(f.title ?? ""),
      categoryId: f.category_id,
      zone: zona(f),
      createdAt: f.created_at,
      direct: f.target_professional_id === pro.id,
      estado: estadoDeRecibida(f.status, mias.get(f.id) ?? null),
    }));
  return json({ requests });
}
