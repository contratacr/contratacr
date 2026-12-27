import { writeArea } from "@/lib/data-d1";
import { cambiandoHilosDe } from "@/lib/direct-chat/hilo-objeto";
import { barAccount } from "@/lib/session/bar-copy";
import { ownDbFail, ownDbFailWithCode, ownJson, ownReader, ownRowsReader, ownValues, ownWriter } from "@/lib/session/own-rows";

export const dynamic = "force-dynamic";

/**
 * MY ACCOUNT ROW (`profiles`), always the one of the session.
 *
 * GET                → {profile}: the whole row, as get_my_profile() gives it
 * GET ?campos=avatar → {profile: {avatar_url} | null}
 * The whole row may come with `rev`, and ?rev= may be answered {igual: true}: see /api/me/professional.
 * PATCH {values}     → only the columns the database lets a person change; its trigger keeps the rest of the rules
 */
const EDITABLE = new Set(["full_name", "avatar_url", "phone", "cedula", "confirmaciones_de_lectura"]);

export async function GET(req: Request) {
  const avatar = new URL(req.url).searchParams.get("campos") === "avatar";
  const mio = await (avatar ? ownReader({ sensitive: false, req }) : ownRowsReader(req));
  if (mio instanceof Response) return mio;
  const { db, userId, open } = mio;
  // The copy (docs/infra/barra-d1.md) checks nothing by itself: only for an account that was just confirmed open.
  const copied = avatar && open ? await barAccount(userId) : null;
  if (copied) return ownJson({ profile: { avatar_url: copied.avatar_url } });
  const { data, error } = avatar
    ? await db.from("profiles").select("avatar_url").eq("id", userId).maybeSingle()
    : await db.rpc("get_my_profile");
  return error ? ownDbFail(error, req) : ownJson({ profile: data, ...(mio.rev ? { rev: mio.rev } : {}) });
}

export async function PATCH(req: Request) {
  const mio = await ownWriter(req, "mi-cuenta", { sensitive: true });
  if (mio instanceof Response) return mio;
  const { db, userId, body } = mio;
  const values = ownValues(body, EDITABLE, req);
  if (values instanceof Response) return values;
  const update = () => db.from("profiles").update(values).eq("id", userId);
  // Their conversations show or hide the read receipts from now on, also the ones kept to be read again (docs/infra/mensajes-do.md, section 11).
  const save = () => ("confirmaciones_de_lectura" in values ? cambiandoHilosDe(userId, null, update) : update());
  const { error } = await writeArea("avatar_url" in values ? ["barra", "personas", "propia"] : "full_name" in values ? ["personas", "propia"] : "propia", save);
  return error ? ownDbFailWithCode(error, req) : ownJson({ ok: true });
}
