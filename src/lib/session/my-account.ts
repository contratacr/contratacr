import { ownRequest } from "@/lib/session/own-fetch";

/**
 * The browser side of /api/me: the signed-in person's own account and professional profile. Same `{ data, error }` shape as
 * the database client; never throws. `userId` is the account of the screen (never sent): see own-fetch.ts.
 */
type Row = Record<string, unknown>;
// The rows are read as before, untyped: each screen knows the columns it uses.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Loose = any;
type Error_ = { code: string; message: string } | null;

/**
 * The whole rows as this document last read them, with the mark the server gave (docs/infra/ficha-propia-d1.md). Sent back, the server may say that nothing
 * changed and they are used again. Only in memory, only with the account of the screen, and only while the server gives a mark.
 */
type Kept = { userId: string; rev: string; rows: Partial<Record<Rows, string>> };
let kept: Kept | null = null;
/** Signing out. */
export const forgetMyRows = () => { kept = null; };
async function readKept(path: string, wanted: readonly Rows[], userId?: string): Promise<{ data: Row | null; error: Error_ }> {
  const had = kept && kept.userId === userId && wanted.every((row) => row in kept!.rows) ? kept : null;
  const { data, error } = await ownRequest<Row>(had ? `${path}${path.includes("?") ? "&" : "?"}rev=${had.rev}` : path, { userId });
  if (error) { if (error.message.endsWith("http 401")) kept = null; return { data: null, error }; }
  if (had && data.igual === true) return { data: Object.fromEntries(wanted.map((row) => [row, JSON.parse(had.rows[row]!)])), error: null };
  const rev = typeof data.rev === "string" ? data.rev : null, rows = Object.fromEntries(wanted.filter((row) => row in data).map((row) => [row, JSON.stringify(data[row] ?? null)]));
  kept = userId && rev ? { userId, rev, rows: { ...(kept?.userId === userId && kept.rev === rev ? kept.rows : {}), ...rows } } : null;
  return { data, error: null };
}

async function read(path: string, key: string, userId?: string): Promise<{ data: Loose; error: Error_ }> {
  const { data, error } = await ownRequest<Row>(path, { userId });
  return { data: error ? null : data[key], error };
}

type Rows = "profile" | "professional";
type Asked = { userId?: string; rows: Set<Rows>; both: Promise<Row | null> };
let asking: Asked | null = null;
/**
 * The two whole rows asked for in the same instant (Mi panel, its warm-up) travel in one request, which confirms the person once. Only in the
 * same instant: a reading that began before a change never answers one that comes after it. If the two together fail, each asks by itself.
 */
async function whole(row: Rows, path: string, userId?: string): Promise<{ data: Loose; error: Error_ }> {
  if (!asking || asking.userId !== userId) {
    const mine: Asked = { userId, rows: new Set(), both: Promise.resolve().then(async () => {
      if (asking === mine) asking = null;
      if (mine.rows.size < 2) return null;
      const { data } = await readKept("/api/me/professional?campos=cuenta", ["profile", "professional"], userId);
      return data && "profile" in data && "professional" in data ? data : null;
    }) };
    asking = mine;
  }
  const mine = asking;
  // Asked twice for the same row: that one goes alone, as before.
  const alone = async () => { const { data, error } = await readKept(path, [row], userId); return { data: error ? null : data![row], error }; };
  if (mine.rows.has(row)) return alone();
  mine.rows.add(row);
  const both = await mine.both;
  return both ? { data: both[row], error: null } : alone();
}

/** The whole own account row (with identity number and phone). */
export const readMyProfile = (userId?: string) => whole("profile", "/api/me/profile", userId);
/** Only the photo of the account. */
export const readMyAvatar = (userId?: string) => read("/api/me/profile?campos=avatar", "profile", userId);
/** The whole own professional row; null data without error: the account has none. */
export const readMyProfessional = (userId?: string) => whole("professional", "/api/me/professional", userId);
/** `id`, `business_name` and `verification_status` of the own professional row. */
export const readMyProfessionalSummary = (userId?: string) => read("/api/me/professional?campos=resumen", "professional", userId);
/** What the bar needs of its own account: the role and the summary of the professional row. */
export async function readMyBar(userId?: string): Promise<{ data: { role: string | null; professional: { id: string; business_name: string | null; verification_status: string | null } | null } | null; error: Error_ }> {
  return ownRequest("/api/me/professional?campos=barra", { userId });
}

export async function saveMyProfile(values: Row, userId?: string): Promise<{ error: Error_ }> {
  const { error } = await ownRequest("/api/me/profile", { userId, method: "PATCH", body: { values } });
  kept = null;
  return { error };
}

/** `id` is the profile the screen is editing: it only narrows the own rows. `data` are the rows that changed. */
export async function saveMyProfessional(id: string, values: Row, userId?: string): Promise<{ data: { id: string }[] | null; error: Error_ }> {
  const { data, error } = await ownRequest<{ rows: { id: string }[] }>("/api/me/professional", { userId, method: "PATCH", body: { id, values } });
  kept = null;
  return { data: error ? null : data.rows, error };
}
