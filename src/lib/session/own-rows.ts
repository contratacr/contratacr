import type { SupabaseClient } from "@supabase/supabase-js";
import { idiomaDeLaPeticion } from "@/lib/api-errors";
import { readBoundedBody } from "@/lib/pro/bounded-body";
import { refuseClosed } from "@/lib/session/closed";
import { enforceRateLimit } from "@/lib/rate-limit";
import { isSameOriginRequest } from "@/lib/security/write-guard";
import { knownPerson, livePerson, readingPerson, type Person } from "@/lib/session/gateway";
import { createClient } from "@/lib/supabase/server";

// Routes where a person reads and changes only their own rows; the browser used to ask the database directly
// (docs/infra/salida-de-supabase.md, section 8). Every query carries the owner filter with the person of the session, and
// the rows still go through that session: RLS and the second factor of the database stay as a second lock.
// A 200 always means it was done: the screens keep what they show on anything else.

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
export const ownJson = (data: unknown, status = 200) => Response.json(data, { status, headers });
// The messages of these routes, in English for a request made from /en (`req` tells the language; without it, Spanish).
const EN: Record<string, string> = {
  "No se pudo completar la operación.": "The action could not be completed.",
  "Inicie sesión.": "Log in.",
  "Origen no autorizado.": "Origin not allowed.",
  "Solicitud inválida.": "Invalid request.",
  "Documento no disponible.": "Document not available.",
  "Complete la verificación en dos pasos.": "Complete two-step verification.",
};
const inLanguage = (error: string, req?: Request) => (req && idiomaDeLaPeticion(req) === "en" ? EN[error] ?? error : error);
export const ownFail = (status: number, error = "No se pudo completar la operación.", req?: Request) => ownJson({ error: inLanguage(error, req) }, status);

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (value: unknown): value is string => typeof value === "string" && UUID.test(value);
export const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);
/** Between 1 and `max` ids, all of them valid; null if not. */
export const idList = (value: unknown, max: number): string[] | null =>
  Array.isArray(value) && value.length > 0 && value.length <= max && value.every(isUuid) ? value : null;

/** `open`: D1 said in this request that the account is open and lacks no second factor (gateway.ts). */
export type Own = { db: SupabaseClient; userId: string; open?: true; /** The mark that goes with their whole rows (own-stamp.ts). */ rev?: string };

/** The person who reads. `sensitive: true` always asks the accounts server (the own account); false, only for what may be painted from a
 * locally checked token; without it, knownPerson (gateway.ts). */
export async function ownReader({ sensitive, req }: { sensitive?: boolean; req?: Request } = {}): Promise<Own | Response> {
  const db = await createClient();
  const person = await (sensitive ? livePerson : sensitive === false ? readingPerson : knownPerson)(db);
  return person ? { db, userId: person.id, ...("open" in person && person.open ? { open: true as const } : {}) } : ownFail(401, "Inicie sesión.", req);
}

/** Whoever reads their whole rows, confirmed by the accounts server. With OWN_ROWS_D1 on, a browser that already has them may be told that nothing changed. */
export async function ownRowsReader(req: Request): Promise<Own | Response> {
  if (process.env.OWN_ROWS_D1_SYNC !== "1" || process.env.OWN_ROWS_D1_READ !== "1") return ownReader({ sensitive: true, req });
  return (await import("@/lib/session/own-stamp")).readerWithStamp(req);
}

/** The person who writes, with the JSON object they sent. `closedToo`: also a closed account, for what is only its own and nobody else sees. `sensitive`: always confirmed by the accounts server (the own account). */
export async function ownWriter(req: Request, bucket: string, { limit = 120, maxBytes = 16_384, sensitive = false, closedToo = false } = {}): Promise<(Own & { body: Record<string, unknown>; person: Person }) | Response> {
  if (!isSameOriginRequest(req)) return ownFail(403, "Origen no autorizado.", req);
  const db = await createClient();
  const live = sensitive ? await livePerson(db) : null, person: Person | null = sensitive ? live && { id: live.id, live } : await knownPerson(db);
  if (!person) return ownFail(401, "Inicie sesión.", req);
  const limited = await enforceRateLimit(req, `${bucket}-${person.id}`, limit, 60_000);
  if (limited) return limited;
  const closed = closedToo ? null : await refuseClosed(person, req);
  if (closed) return closed;
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(await readBoundedBody(req, maxBytes)));
  } catch (error) {
    return ownFail(error instanceof RangeError ? 413 : 400, "Solicitud inválida.", req);
  }
  return isObject(body) ? { db, userId: person.id, body, person } : ownFail(400, "Solicitud inválida.", req);
}

/** The answer to a database error, without its text. */
export function ownDbFail(error: { code?: string; message?: string }, req?: Request): Response {
  if (error.message === "MFA_REQUIRED") return ownJson({ error: inLanguage("Complete la verificación en dos pasos.", req), code: "MFA_REQUIRED" }, 403);
  const code = error.code ?? "";
  return ownFail(code === "42501" ? 403 : code === "23505" ? 409 : /^2[23]/.test(code) ? 400 : 503, undefined, req);
}

/** For a write whose screen tells one database error from another: the answer of ownDbFail plus its code, never its text. */
export async function ownDbFailWithCode(error: { code?: string; message?: string }, req?: Request): Promise<Response> {
  const answer = ownDbFail(error, req);
  const body = await answer.json() as Record<string, unknown>;
  return ownJson({ code: error.code ?? "", ...body }, answer.status);
}

/** The `values` a person sends to change their row: a non-empty object with only the columns in `allowed`. */
export function ownValues(body: Record<string, unknown>, allowed: ReadonlySet<string>, req: Request): Record<string, unknown> | Response {
  const { values } = body;
  if (!isObject(values) || !Object.keys(values).length) return ownFail(400, "Solicitud inválida.", req);
  // The database refuses the whole change when one column is not allowed; so does the route, before asking.
  return Object.keys(values).every((column) => allowed.has(column)) ? values : ownJson({ error: inLanguage("No se pudo completar la operación.", req), code: "42501" }, 403);
}
