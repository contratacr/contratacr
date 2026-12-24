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

/** The whole own account row (with identity number and phone). */
export const readMyProfile = (userId?: string) => read("/api/me/profile", "profile", userId);
/** Only the photo of the account. */
export const readMyAvatar = (userId?: string) => read("/api/me/profile?campos=avatar", "profile", userId);
/** The whole own professional row; null data without error: the account has none. */
export const readMyProfessional = (userId?: string) => read("/api/me/professional", "professional", userId);
/** `id`, `business_name` and `verification_status` of the own professional row. */
export const readMyProfessionalSummary = (userId?: string) => read("/api/me/professional?campos=resumen", "professional", userId);

export async function saveMyProfile(values: Row, userId?: string): Promise<{ error: Error_ }> {
  const { error } = await ownRequest("/api/me/profile", { userId, method: "PATCH", body: { values } });
  return { error };
}

/** `id` is the profile the screen is editing: it only narrows the own rows. `data` are the rows that changed. */
export async function saveMyProfessional(id: string, values: Row, userId?: string): Promise<{ data: { id: string }[] | null; error: Error_ }> {
  const { data, error } = await ownRequest<{ rows: { id: string }[] }>("/api/me/professional", { userId, method: "PATCH", body: { id, values } });
  return { data: error ? null : data.rows, error };
}
