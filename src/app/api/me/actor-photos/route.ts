import { readBoundedBody } from "@/lib/pro/bounded-body";
import { isSameOriginRequest } from "@/lib/security/write-guard";
import { idList, isObject, ownDbFail, ownFail, ownJson, ownReader } from "@/lib/session/own-rows";

export const dynamic = "force-dynamic";

/**
 * The photos beside a person's notices. POST only so that a long list of ids travels in the body: it reads.
 *
 * POST {proposals?, professionals?, profiles?} (ids) → {photos: {<any of those ids>: <photo url>}}
 *
 * Asked with the person's own session, so a proposal that is not theirs gives nothing; only the three public columns are read.
 */
const MAX = 200;

export async function POST(req: Request) {
  if (!isSameOriginRequest(req)) return ownFail(403, "Origen no autorizado.", req);
  const mio = await ownReader({ sensitive: false, req });
  if (mio instanceof Response) return mio;
  const { db } = mio;
  let body: unknown;
  try { body = JSON.parse(new TextDecoder().decode(await readBoundedBody(req, 32_768))); } catch { return ownFail(400, "Solicitud inválida.", req); }
  if (!isObject(body)) return ownFail(400, "Solicitud inválida.", req);
  const lists = [body.proposals, body.professionals, body.profiles].map((value) => (value === undefined || (Array.isArray(value) && !value.length) ? [] : idList(value, MAX)));
  const [proposals, professionals, profiles] = lists;
  if (!proposals || !professionals || !profiles) return ownFail(400, "Solicitud inválida.", req);

  const professionalOfProposal = new Map<string, string>();
  if (proposals.length) {
    const { data, error } = await db.from("proposals").select("id, professional_id").in("id", proposals);
    if (error) return ownDbFail(error, req);
    for (const row of data) if (row.professional_id) professionalOfProposal.set(row.id, row.professional_id);
  }
  const profileOfProfessional = new Map<string, string>();
  const wanted = [...new Set([...professionals, ...professionalOfProposal.values()])];
  if (wanted.length) {
    const { data, error } = await db.from("professionals").select("id, profile_id").in("id", wanted);
    if (error) return ownDbFail(error, req);
    for (const row of data) if (row.profile_id) profileOfProfessional.set(row.id, row.profile_id);
  }
  const photos: Record<string, string> = {};
  const people = [...new Set([...profiles, ...profileOfProfessional.values()])];
  if (people.length) {
    const { data, error } = await db.from("profiles").select("id, avatar_url").in("id", people);
    if (error) return ownDbFail(error, req);
    for (const row of data) if (row.avatar_url) photos[row.id] = row.avatar_url;
  }
  for (const [professional, profile] of profileOfProfessional) if (photos[profile]) photos[professional] = photos[profile];
  for (const [proposal, professional] of professionalOfProposal) if (photos[professional]) photos[proposal] = photos[professional];
  return ownJson({ photos });
}
