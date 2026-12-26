import { switchesOf } from "./mirror";

// Logos of businesses: public, in the Storage bucket dir-logos, and named by the hash of their own bytes. Their address is
// saved whole in the database, so it is changed only when it is about to be shown (docs/infra/archivos-r2.md).
export const LOGO_BUCKET = "dir-logos";
export const LOGO_PATH = /^(?:collected\/)?[a-f0-9]{64}\.(?:webp|png)$/;
const SAVED = "/storage/v1/object/public/dir-logos/";

/** The address to show: the site's own route while the bucket is read from R2, otherwise the saved one. Server only. */
export function logoUrl(saved: string): string {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/$/, "");
  if (!base || !saved.startsWith(base + SAVED) || !switchesOf({ FILES_R2_READ: process.env.FILES_R2_READ }, LOGO_BUCKET).read) return saved;
  const path = saved.slice((base + SAVED).length);
  return LOGO_PATH.test(path) ? `/logos-negocio/${path}` : saved;
}
