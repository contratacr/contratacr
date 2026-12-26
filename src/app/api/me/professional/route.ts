import { refreshAreas } from "@/lib/data-d1";
import { barAccount } from "@/lib/session/bar-copy";
import { isUuid, ownDbFail, ownDbFailWithCode, ownFail, ownJson, ownReader, ownValues, ownWriter } from "@/lib/session/own-rows";

export const dynamic = "force-dynamic";

/**
 * MY PROFESSIONAL ROW (`professionals`), always the one of the session.
 *
 * GET                 → {professional}: the whole row, as get_my_professional() gives it, or null
 * GET ?campos=resumen → {professional: {id, business_name, verification_status} | null}
 * PATCH {id, values}  → {rows}: `id` only narrows the own rows. The columns are the ones the profile screens edit, all of
 *                       them among the ones the database lets a person change.
 */
const EDITABLE = new Set([
  "bio", "business_name", "category_id", "professions", "services", "languages", "certifications", "cv_profile",
  "insurance_networks", "social_links", "portfolio_urls", "portfolio_items", "whatsapp", "call_phone", "allow_phone_call",
  "contact_email", "provincia_id", "canton_id", "address", "lat", "lng", "service_type", "workplaces", "coverage_areas",
  "coverage_provincias", "coverage_country", "search_provincias", "search_cantones", "videoconsulta",
]);

export async function GET(req: Request) {
  const summary = new URL(req.url).searchParams.get("campos") === "resumen";
  const mio = await ownReader({ sensitive: !summary, req });
  if (mio instanceof Response) return mio;
  const { db, userId, open } = mio;
  // See /api/me/profile: only for an account that was just confirmed open.
  const copied = summary && open ? await barAccount(userId) : null;
  if (copied) return ownJson({ professional: copied.professional });
  const { data, error } = summary
    ? await db.from("professionals").select("id,business_name,verification_status").eq("profile_id", userId).maybeSingle()
    : await db.rpc("get_my_professional").maybeSingle();
  return error ? ownDbFail(error, req) : ownJson({ professional: data });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "mi-ficha", { maxBytes: 2_097_152, sensitive: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  if (!isUuid(body.id)) return ownFail(400, "Solicitud inválida.", req);
  const values = ownValues(body, EDITABLE, req);
  if (values instanceof Response) return values;
  const { data, error } = await db.from("professionals").update(values).eq("profile_id", userId).eq("id", body.id).select("id");
  // The database gives a business a new address when its name changes.
  if (!error && "business_name" in values) await refreshAreas("enlaces", "barra", "personas");
  else if (!error && "whatsapp" in values) await refreshAreas("personas");
  return error ? ownDbFailWithCode(error, req) : ownJson({ rows: data });
}
