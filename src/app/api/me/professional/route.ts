import type { SupabaseClient } from "@supabase/supabase-js";
import { refreshAreas, writeArea } from "@/lib/data-d1";
import { barAccount } from "@/lib/session/bar-copy";
import { knownSession } from "@/lib/session/gateway";
import { isUuid, ownDbFail, ownDbFailWithCode, ownFail, ownJson, ownReader, ownRowsReader, ownValues, ownWriter } from "@/lib/session/own-rows";
import { createClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

/**
 * MY PROFESSIONAL ROW (`professionals`), always the one of the session.
 *
 * GET                 → {professional}: the whole row, as get_my_professional() gives it, or null
 * GET ?campos=resumen → {professional: {id, business_name, verification_status} | null}
 * GET ?campos=barra   → {role, professional}: what the bar needs, that same summary and the role
 * GET ?campos=cuenta  → {professional, profile}: the two whole rows, for the panel, confirming the person once
 * The whole rows may come with `rev`; a browser that sends it back (?rev=) gets {igual: true} while nothing changed (own-stamp.ts).
 * PATCH {id, values}  → {rows}: `id` only narrows the own rows. The columns are the ones the profile screens edit, all of
 *                       them among the ones the database lets a person change.
 */
const EDITABLE = new Set([
  "bio", "business_name", "category_id", "professions", "services", "languages", "certifications", "cv_profile",
  "insurance_networks", "social_links", "portfolio_urls", "portfolio_items", "whatsapp", "call_phone", "allow_phone_call",
  "contact_email", "provincia_id", "canton_id", "address", "lat", "lng", "service_type", "workplaces", "coverage_areas",
  "coverage_provincias", "coverage_country", "search_provincias", "search_cantones", "videoconsulta",
]);

const summaryOf = (db: SupabaseClient, userId: string) => db.from("professionals").select("id,business_name,verification_status").eq("profile_id", userId).maybeSingle();

/** The bar. The role is of the same question that says who this is: from D1 or, for the team and any doubt, the database. */
async function bar(req: Request) {
  const db = await createClient();
  const session = await knownSession(db).catch(() => undefined);
  if (session === undefined) return ownFail(503, undefined, req);
  if (!session) return ownFail(401, "Inicie sesión.", req);
  const { user, role, open } = session, copied = open ? await barAccount(user.id) : null;
  if (copied) return ownJson({ role, professional: copied.professional });
  const { data, error } = await summaryOf(db, user.id);
  return error ? ownDbFail(error, req) : ownJson({ role, professional: data });
}

export async function GET(req: Request) {
  const fields = new URL(req.url).searchParams.get("campos"), summary = fields === "resumen";
  if (fields === "barra") return bar(req);
  const mio = await (summary ? ownReader({ sensitive: false, req }) : ownRowsReader(req));
  if (mio instanceof Response) return mio;
  const { db, userId, open } = mio, rev = mio.rev ? { rev: mio.rev } : {};
  if (fields === "cuenta") {
    const [professional, profile] = await Promise.all([db.rpc("get_my_professional").maybeSingle(), db.rpc("get_my_profile")]);
    const error = professional.error ?? profile.error;
    return error ? ownDbFail(error, req) : ownJson({ professional: professional.data, profile: profile.data, ...rev });
  }
  // See /api/me/profile: only for an account that was just confirmed open.
  const copied = summary && open ? await barAccount(userId) : null;
  if (copied) return ownJson({ professional: copied.professional });
  const { data, error } = summary ? await summaryOf(db, userId) : await db.rpc("get_my_professional").maybeSingle();
  return error ? ownDbFail(error, req) : ownJson({ professional: data, ...rev });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "mi-ficha", { maxBytes: 2_097_152, sensitive: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  if (!isUuid(body.id)) return ownFail(400, "Solicitud inválida.", req);
  const values = ownValues(body, EDITABLE, req);
  if (values instanceof Response) return values;
  const { data, error } = await writeArea("propia", () => db.from("professionals").update(values).eq("profile_id", userId).eq("id", body.id).select("id"));
  // The database gives a business a new address when its name changes.
  if (!error && "business_name" in values) await refreshAreas("enlaces", "barra", "personas");
  else if (!error && "whatsapp" in values) await refreshAreas("personas");
  return error ? ownDbFailWithCode(error, req) : ownJson({ rows: data });
}
