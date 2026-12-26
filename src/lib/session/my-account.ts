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
      const { data } = await ownRequest<Row>("/api/me/professional?campos=cuenta", { userId });
      return data && "profile" in data && "professional" in data ? data : null;
    }) };
    asking = mine;
  }
  const mine = asking;
  // Asked twice for the same row: that one goes alone, as before.
  if (mine.rows.has(row)) return read(path, row, userId);
  mine.rows.add(row);
  const both = await mine.both;
  return both ? { data: both[row], error: null } : read(path, row, userId);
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
  return { error };
}

/** `id` is the profile the screen is editing: it only narrows the own rows. `data` are the rows that changed. */
export async function saveMyProfessional(id: string, values: Row, userId?: string): Promise<{ data: { id: string }[] | null; error: Error_ }> {
  const { data, error } = await ownRequest<{ rows: { id: string }[] }>("/api/me/professional", { userId, method: "PATCH", body: { id, values } });
  return { data: error ? null : data.rows, error };
}
