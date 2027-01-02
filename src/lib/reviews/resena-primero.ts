import "server-only";
import { createHash } from "node:crypto";
import { areaWrite, refreshAreas, settleArea } from "@/lib/data-d1";
import { fueraDeSupabase } from "@/lib/datos/puerta";
import { database, saveFirst } from "@/lib/data-d1/copy";
import { AREAS } from "@/lib/data-d1/areas";
import { arg, withoutPendingTable, type Act } from "@/lib/data-d1/first";
import { renewDirectoryPage } from "@/lib/directory/d1";
import { ACTIVE_MANAGER, PUBLIC } from "@/lib/directory/d1/private-copy";
import { notifyReviewReceived } from "@/lib/directory/owner-notices";
import { SCOPE } from "@/lib/directory/review-votes-write";
import { sinSancion } from "@/lib/moderation/sanciones-copia";
import { avisarNoSeGuardo } from "@/lib/notifications/no-se-guardo";
import { withPromiseTimeout } from "@/lib/promise-timeout";
import type { createAdminClient } from "@/lib/supabase/admin";
import { contarResena, refrescarFicha } from "./contar-resena";

// A review with an account, new or corrected, saved first in D1, and Supabase right after (docs/infra/votos-d1.md, section 6). The same way as the proposals
// (projects/propuesta-primero.ts), with the queue of `votos`, which is by person.
//  · D1 takes it only when its recent copy says that it is clearly allowed. Anything else goes the usual way, with the usual answer. Supabase decides again (905).
//  · Of a place, D1 has the review itself: it is seen at once. Of a professional it only has that there is one, not published until Supabase has it; its text is seen
//    by whoever wrote it (enEspera).
//  · Never the e-mail or the phone of anybody: Supabase puts its own when it receives it. Without an account, a review is of a contact: always in Supabase.
//  · `review_tells`: what follows it, told once Supabase has it. What a request could not finish, the job of every minute does.
const AREA = "votos", ESPERA_MS = 2_500, MINUTO = 60_000, TANDA = 10, /** About six hours. */ INTENTOS = 16, /** New ones in a day, as 274. */ POR_DIA = 10;
type Admin = ReturnType<typeof createAdminClient>;
type Fila = Record<string, unknown>;
type Tipo = "place" | "pro";
/** `huella`: null when it was written again the usual way since then; any review of theirs that is there is good. */
type Nota = { nueva: boolean | number; huella: string | null; slug: string; nombre: string | null; contactId?: string | null };

const momento = (ms: number) => new Date(ms).toISOString().replace(/\.?0*Z$/, "+00:00");
const huellaDe = (rating: unknown, comment: unknown) => createHash("sha256").update(JSON.stringify([Number(rating), comment])).digest("hex").slice(0, 32);
const leer = async (sql: string, ...values: unknown[]) => (await withPromiseTimeout((await database())!.prepare(sql).bind(...values).all<Fila>(), ESPERA_MS, "read timeout")).results;
const EN_COLA = (tabla: string, target: string) => `exists(select 1 from pending_writes w where w.area='${AREA}' and w.k=json_array('${tabla}',?1,${target}))`;
const WALK = (area: string) => `(select cast(v as integer) from copy_state where area='${area}' and k='walk_run')`;

/** What is left to tell. A correction of one that was not told yet is still a new one. */
const apuntar = (kind: Tipo, propia: string) => (done: string) => `insert into review_tells(kind,owner,target,id,data,at,next) select '${kind}',?1,${arg("target")},${arg("tell")},json_set(${arg("data")},'$.nueva',json(case when ${propia} then 'false' else 'true' end)),${arg("ms")},${arg("next")} where ${done}
  on conflict(owner,kind,target) do update set id=excluded.id,data=case when json_extract(review_tells.data,'$.nueva') then json_set(excluded.data,'$.nueva',json('true')) else excluded.data end,at=excluded.at,next=excluded.next,tries=0`;
/** For `answer`: whether what this action leaves noted is a review that nobody was told about yet, also when it only corrects it. */
const SIN_CONTAR = (kind: Tipo) => `(select json_extract(t.data,'$.nueva') from review_tells t where t.kind='${kind}' and t.owner=?1 and t.target=${arg("target")})`;
const quitar = async (kind: Tipo, owner: string, target: string, id: string) => { await (await database())!.prepare("delete from review_tells where owner=?1 and kind=?2 and target=?3 and id=?4").bind(owner, kind, target, id).run(); };

export type ResenaDeLugar = { actionId: string; placeId: string; slug: string; placeName: string | null; userId: string; authorName: string; rating: number; comment: string };
type Guardada = { reviewId: string; revision: number; status: string };
type Resultado = { data: Guardada; error: null } | { data: null; error: { code?: string; message: string } };

/** Null: not by this way, and nothing is left saved; the database decides. */
export async function resenarLugarPrimero(admin: Admin, r: ResenaDeLugar): Promise<Resultado | null> {
  if (!areaWrite(AREA)) return null;
  const userId = r.userId.toLowerCase(), placeId = r.placeId.toLowerCase(), ahora = Date.now(), at = momento(ahora), act = `resena:${r.actionId}`.toLowerCase(), huella = huellaDe(r.rating, r.comment);
  const SUYA = `r.author_id=?1 and r.place_id=${arg("target")}`, HAY = `exists(select 1 from dir_reviews r where ${SUYA})`;
  const nota: Omit<Nota, "nueva"> = { huella, slug: r.slug, nombre: r.placeName };
  const cambio: Act = {
    act, input: JSON.stringify([placeId, r.rating, r.comment]), wait: true,
    args: { target: placeId, slug: r.slug, id: crypto.randomUUID(), tell: act, name: r.authorName, rating: r.rating, comment: r.comment, at, ms: ahora, next: ahora + MINUTO, day: momento(ahora - 86_400_000), data: nota },
    // A public place that is not of whoever writes. One that the team hid is not changed here. A few a day, only when it is new.
    when: `${SCOPE} and exists(select 1 from dir_places p where p.id=${arg("target")} and p.slug=${arg("slug")} and ${PUBLIC}) and not ${ACTIVE_MANAGER(arg("target"), "?1")}
      and not exists(select 1 from dir_reviews r where ${SUYA} and r.moderation_status<>'published') and(${HAY} or (select count(*) from dir_reviews r where r.author_id=?1 and r.created_at>${arg("day")})<${POR_DIA})${sinSancion("?1", undefined, ahora)}`,
    keys: [`json_array('dir_reviews',?1,${arg("target")})`],
    steps: [
      apuntar("place", HAY),
      (done) => `update dir_reviews as r set _h='',rating=${arg("rating")},comment=${arg("comment")},author_name_snapshot=${arg("name")},revision=r.revision+1,updated_at=${arg("at")} where ${SUYA} and ${done}`,
      (done) => `insert into dir_reviews(_k,_h,_at,_seen,id,place_id,author_id,author_name_snapshot,rating,comment,moderation_status,revision,created_at,updated_at) select json_array(${arg("id")}),'',0,${WALK("resenas")},${arg("id")},${arg("target")},?1,${arg("name")},${arg("rating")},${arg("comment")},'published',1,${arg("at")},${arg("at")} where not ${HAY} and ${done}`,
    ],
    answer: `select json_object('reviewId',r.id,'revision',r.revision,'status',r.moderation_status,'nueva',${SIN_CONTAR("place")}) from dir_reviews r where ${SUYA}`,
  };
  const saved = await saveFirst(AREA, userId, cambio);
  if (saved === "failed") return { data: null, error: { message: "write pending" } };
  if (saved === "database") return null;
  if ("error" in saved) return { data: null, error: saved.error };
  if (!("value" in saved)) return null;
  const { nueva, ...vista } = saved.value as Guardada & { nueva: number | null };
  const fin = await contarLugar(admin, { owner: userId, target: placeId, id: act }, { ...nota, nueva: nueva === 1 }, vista).catch(() => null);
  // Supabase did not take it: the usual way says so, and ends the note (terminarNota).
  if (fin === "no") return null;
  if (fin === null) await renewDirectoryPage(r.slug);
  return { data: fin ?? vista, error: null };
}

type Cual = { owner: string; target: string; id: string };
/** The review as it was left. Null: Supabase does not have it yet, or it could not be told now; the job of every minute goes on. "no": Supabase did not take it. */
async function contarLugar(admin: Admin, c: Cual, nota: Nota, vista?: Guardada): Promise<Guardada | "no" | null> {
  const [r] = await leer(`select r.id,r.rating,r.comment,r.revision,r.moderation_status,${EN_COLA("dir_reviews", "?2")} espera from (select 1) o left join dir_reviews r on r.author_id=?1 and r.place_id=?2`, c.owner, c.target);
  if (r?.espera) return null;
  if (!r?.id || (nota.huella && huellaDe(r.rating, r.comment) !== nota.huella)) return r?.id && vista && Number(r.revision) > vista.revision ? /* The same action asked again, and corrected since. */ vista : "no";
  // The average of the place changed too.
  await refreshAreas("resenas");
  await renewDirectoryPage(nota.slug);
  if (await notifyReviewReceived(admin, String(r.id), !!nota.nueva)) await quitar("place", c.owner, c.target, c.id).catch(() => {});
  return { reviewId: String(r.id), revision: Number(r.revision), status: String(r.moderation_status) };
}

export type ResenaDeProfesional = { proId: string; owner: string; slug: string; proName: string | null; userId: string; userName: string | null; rating: number; comment: string; contactId: string | null; /** writeSourceColumns. */ from: Record<string, unknown> };

/** Null: not by this way, and nothing is left saved; the database decides. "espere": D1 did not confirm, and nothing else must be written. */
export async function resenarProfesionalPrimero(admin: Admin, r: ResenaDeProfesional): Promise<{ id: string; nueva: boolean } | null | "espere"> {
  if (!areaWrite(AREA) || r.owner === r.userId) return null;
  // With these reviews out of Supabase nothing new is queued for them: the usual way goes through the door of the data.
  if (await fueraDeSupabase("resenas_pro")) return null;
  const userId = r.userId.toLowerCase(), proId = r.proId.toLowerCase(), ahora = Date.now(), act = `resena:${crypto.randomUUID()}`;
  const SUYA = `r.client_id=?1 and r.professional_id=${arg("target")}`, HAY = `exists(select 1 from pro_review_states r where ${SUYA})`, SU_ID = `(select r.id from pro_review_states r where ${SUYA} limit 1)`;
  // Corrected before it arrived: it still answers the same contact.
  const contacto = r.contactId ?? (await enCola(userId).catch(() => [])).find((x) => x.professional_id === proId)?.contact ?? null;
  const nota: Omit<Nota, "nueva"> = { huella: huellaDe(r.rating, r.comment), slug: r.slug, nombre: r.proName, contactId: contacto };
  const saved = await saveFirst(AREA, userId, {
    // `input` is what goes to Supabase (tables.ts): what it says, and the number of the contact it answers. Each call is another one: that there is only one for each professional is in the condition.
    act, input: JSON.stringify({ rating: r.rating, comment: r.comment, contact: contacto, at: momento(ahora), from: r.from }), wait: true,
    args: { target: proId, id: crypto.randomUUID(), tell: act, owner: r.owner.toLowerCase(), ms: ahora, next: ahora + MINUTO, data: nota },
    // One that the team hid or withdrew is not changed here; one that is not published only because Supabase does not have it yet, is.
    when: `${SCOPE} and not exists(select 1 from pro_review_states r where ${SUYA} and(r.held=1 or(r.published=0 and not ${EN_COLA("pro_review_states", arg("target"))})))${sinSancion("?1", { tipo: "review", id: SU_ID }, ahora)}`,
    keys: [`json_array('pro_review_states',?1,${arg("target")})`],
    steps: [
      apuntar("pro", HAY),
      (done) => `insert into pro_review_states(_k,_h,_at,_seen,id,professional_id,client_id,owner_id,published,held) select json_array(${arg("id")}),'',0,${WALK("votos")},${arg("id")},${arg("target")},?1,${arg("owner")},0,0 where not ${HAY} and ${done}`,
    ],
    answer: `select json_object('id',r.id,'nueva',r.id=${arg("id")},'avisar',${SIN_CONTAR("pro")}) from pro_review_states r where ${SUYA}`,
  });
  if (saved === "failed") return "espere";
  if (saved === "database" || !("value" in saved)) return null;
  const { id, nueva, avisar } = saved.value as { id: string; nueva: number; avisar: number | null }, cual = { owner: userId, target: proId, id: act };
  const fin = await contarProfesional(admin, cual, { ...nota, nueva: avisar === 1 }, { owner: r.owner, slug: r.slug }, nueva === 1 ? { id, rating: r.rating, nombre: r.userName } : undefined).catch((error) => { console.error("[reviews] left to the next minute", error instanceof Error ? error.message.slice(0, 160) : "failed"); return null; });
  if (fin === "no") return null;
  return { id: fin ?? id, nueva: nueva === 1 };
}

/** The review, as contarLugar. Its text is only in Supabase: a new one that came back with its own identifier was taken as it was sent (`suya`); of any other, it is looked at.
 * `perfil`: whose the profile is, when it was read just now. */
async function contarProfesional(admin: Admin, c: Cual, nota: Nota, perfil?: { owner: string | null; slug: string | null }, suya?: { id: string; rating: number; nombre: string | null }): Promise<string | "no" | null> {
  const [fila] = await leer(`select r.id,${EN_COLA("pro_review_states", "?2")} espera from (select 1) o left join pro_review_states r on r.client_id=?1 and r.professional_id=?2`, c.owner, c.target);
  if (fila?.espera) return null;
  let r = suya && fila?.id === suya.id ? suya : null;
  if (!r) {
    const { data, error } = await admin.from("reviews").select("id,rating,comment,client_name_snapshot").eq("client_id", c.owner).eq("professional_id", c.target).maybeSingle();
    if (error) return null;
    const esta = data as { id: string; rating: number; comment: string; client_name_snapshot: string | null } | null;
    if (!esta || (nota.huella && huellaDe(esta.rating, esta.comment) !== nota.huella)) return "no";
    r = { id: esta.id, rating: Number(esta.rating), nombre: esta.client_name_snapshot };
  }
  // It may have changed hands since it was written: whoever has the profile now is told, never the one before.
  if (!perfil && nota.nueva) {
    const { data, error } = await admin.from("professionals").select("profile_id,slug").eq("id", c.target).maybeSingle();
    if (error) return null;
    perfil = { owner: data?.profile_id ?? null, slug: data?.slug ?? null };
  }
  const slug = perfil?.slug ?? nota.slug, owner = perfil?.owner && perfil.owner !== c.owner ? perfil.owner : null;
  await refrescarFicha(slug);
  if (!nota.nueva || await contarResena(admin, { id: r.id, userId: c.owner, proId: c.target, owner, slug, nombre: r.nombre, rating: r.rating, contactId: nota.contactId ?? null }))
    await quitar("pro", c.owner, c.target, c.id).catch(() => {});
  return r.id;
}

/** Before this person writes the same review the usual way, with nothing of theirs left in the queue: what D1 saved is told, if it arrived. What is still noted no longer looks
 * at what the review says, which is about to change. False: D1 does not say, and nothing must be written. */
export async function terminarNota(admin: Admin, kind: Tipo, userId: string, targetId: string): Promise<boolean> {
  const owner = userId.toLowerCase(), target = targetId.toLowerCase();
  try {
    const [t] = await leer("update review_tells set data=json_set(data,'$.huella',null) where owner=?1 and kind=?2 and target=?3 returning id,data", owner, kind, target);
    if (!t) return true;
    const c = { owner, target, id: String(t.id) }, nota = JSON.parse(String(t.data)) as Nota;
    // One that is not there was refused: the answer of what is written now says how it ends.
    if (await (kind === "place" ? contarLugar : contarProfesional)(admin, c, nota) === "no") await quitar(kind, owner, target, c.id);
    return true;
  } catch (error) {
    if (withoutPendingTable(error)) return true;
    console.error("[reviews] note not ended", error instanceof Error ? error.message.slice(0, 160) : "failed");
    // As settleFirst (data-d1/copy.ts): where D1 was never first there is no note.
    return !process.env[AREAS[AREA].write!];
  }
}

/** It was said to be saved, and it is not as it was sent: whoever wrote it hears it, unless the database has it, or one they wrote later. The copy may be off, or behind. False: not now. */
async function decirSinResena(admin: Admin, t: Cual & { kind: Tipo; at: number }, nota: Nota): Promise<boolean> {
  const { data, error } = t.kind === "place"
    ? await admin.from("dir_reviews").select("rating,comment,updated_at,created_at").eq("author_id", t.owner).eq("place_id", t.target).maybeSingle()
    : await admin.from("reviews").select("rating,comment,edited_at,created_at").eq("client_id", t.owner).eq("professional_id", t.target).maybeSingle();
  if (error) return false;
  const esta = data as { rating: number; comment: string; updated_at?: string | null; edited_at?: string | null; created_at: string } | null;
  if (esta && (!nota.huella || huellaDe(esta.rating, esta.comment) === nota.huella || Date.parse(esta.updated_at ?? esta.edited_at ?? esta.created_at) > t.at)) return true;
  return avisarNoSeGuardo(admin, { que: "resena", llave: `${t.kind}:${t.target}:${t.id}`, userId: t.owner, nombre: nota.nombre, link: t.kind === "place" ? `/negocios/${encodeURIComponent(nota.slug)}#resenas` : `/profesionales/${nota.slug}?tab=resenas#resenas` });
}

/** What was saved and could not be finished in its own request (projects/propuestas-minuto.ts). How many were told. */
export async function contarResenasEnEspera(admin: Admin, ahora = Date.now()): Promise<number> {
  const db = await database();
  if (!db) return 0;
  let contadas = 0;
  const { results } = await db.prepare("select kind,owner,target,id,data,at,tries from review_tells where next<=?1 order by at limit ?2").bind(ahora, TANDA).all<Cual & { kind: Tipo; data: string; at: number; tries: number }>();
  for (const t of results) {
    // Taken by one at a time, and tried again later each time, up to half an hour.
    const mia = await db.prepare("update review_tells set tries=tries+1,next=?5+min(1800000,60000*(1<<min(tries,5))) where owner=?1 and kind=?2 and target=?3 and id=?4 and next<=?5").bind(t.owner, t.kind, t.target, t.id, ahora).run() as { meta?: { changes?: number } };
    if (!mia.meta?.changes || !await settleArea(AREA, [t.owner])) continue;
    const nota = JSON.parse(t.data) as Nota, r = await (t.kind === "place" ? contarLugar : contarProfesional)(admin, t, nota);
    // Whoever wrote it was told that it was saved.
    if (r === "no" ? await decirSinResena(admin, t, nota) : t.tries >= INTENTOS) await quitar(t.kind, t.owner, t.target, t.id);
    if (r !== null && r !== "no") contadas++;
  }
  return contadas;
}

type EnCola = { id: string; professional_id: string; publicada: boolean; rating: number; comment: string; at: string; contact: string | null };
const enCola = async (userId: string): Promise<EnCola[]> => (await leer(`select r.id,r.professional_id,r.published,x.input from pending_writes w join first_actions x on x.area=w.area and x.owner=w.owner and x.n=w.n join pro_review_states r on r.client_id=?1 and r.professional_id=json_extract(w.k,'$[2]')
  where w.owner=?1 and w.area='${AREA}' and json_extract(w.k,'$[0]')='pro_review_states'`, userId.toLowerCase())).map((r) => ({ ...(JSON.parse(String(r.input)) as Pick<EnCola, "rating" | "comment" | "at" | "contact">), id: String(r.id), professional_id: String(r.professional_id), publicada: r.published === 1 }));

export type EnEspera = { id: string; professional_id: string; rating: number; comment: string; edited_at: string | null };
/** The reviews of professionals that this person wrote and Supabase does not have yet, as `reviews` would give them. Empty also when D1 does not say. */
export async function enEspera(userId: string): Promise<EnEspera[]> {
  if (!(await database())) return [];
  try {
    return (await enCola(userId)).map((r) => ({ id: r.id, professional_id: r.professional_id, rating: r.rating, comment: r.comment, edited_at: r.publicada ? r.at : null }));
  } catch (error) {
    console.warn("[reviews] pending ones not read", error instanceof Error ? error.message.slice(0, 160) : "failed");
    return [];
  }
}
