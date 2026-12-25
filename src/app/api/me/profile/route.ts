import { ownDbFail, ownDbFailWithCode, ownJson, ownReader, ownValues, ownWriter } from "@/lib/session/own-rows";

export const dynamic = "force-dynamic";

/**
 * MY ACCOUNT ROW (`profiles`), always the one of the session.
 *
 * GET                → {profile}: the whole row, as get_my_profile() gives it
 * GET ?campos=avatar → {profile: {avatar_url} | null}
 * PATCH {values}     → only the columns the database lets a person change; its trigger keeps the rest of the rules
 */
const EDITABLE = new Set(["full_name", "avatar_url", "phone", "cedula", "confirmaciones_de_lectura"]);

export async function GET(req: Request) {
  const avatar = new URL(req.url).searchParams.get("campos") === "avatar";
  const mio = await ownReader({ sensitive: !avatar, req });
  if (mio instanceof Response) return mio;
  const { db, userId } = mio;
  const { data, error } = avatar
    ? await db.from("profiles").select("avatar_url").eq("id", userId).maybeSingle()
    : await db.rpc("get_my_profile");
  return error ? ownDbFail(error, req) : ownJson({ profile: data });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "mi-cuenta", { sensitive: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const values = ownValues(body, EDITABLE, req);
  if (values instanceof Response) return values;
  const { error } = await db.from("profiles").update(values).eq("id", userId);
  return error ? ownDbFailWithCode(error, req) : ownJson({ ok: true });
}
