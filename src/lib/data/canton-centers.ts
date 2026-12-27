import { PROVINCES } from "@/lib/data/cr-geography";

/** Approximate centre of the main cantons: enough to say which ones are near and to open a map there. */
export const CANTON_CENTER_HINTS: Record<string, { lat: number; lng: number }> = {
  "sj-sj": { lat: 9.932, lng: -84.08 },
  "sj-es": { lat: 9.918, lng: -84.139 },
  "sj-de": { lat: 9.899, lng: -84.061 },
  "sj-sa": { lat: 9.932, lng: -84.182 },
  "sj-go": { lat: 9.948, lng: -84.056 },
  "sj-ti": { lat: 9.958, lng: -84.079 },
  "sj-mo2": { lat: 9.963, lng: -84.048 },
  "sj-mu": { lat: 9.936, lng: -84.051 },
  "sj-cu": { lat: 9.911, lng: -84.034 },
  "al-al": { lat: 10.016, lng: -84.214 },
  "al-at": { lat: 9.979, lng: -84.379 },
  "al-gr": { lat: 10.073, lng: -84.312 },
  "al-sa": { lat: 10.088, lng: -84.47 },
  "al-sc": { lat: 10.323, lng: -84.428 },
  "ca-ca": { lat: 9.864, lng: -83.919 },
  "ca-lu": { lat: 9.907, lng: -83.987 },
  "ca-pa": { lat: 9.838, lng: -83.865 },
  "he-he": { lat: 9.998, lng: -84.117 },
  "he-be": { lat: 9.978, lng: -84.183 },
  "he-fl": { lat: 10.0, lng: -84.158 },
  "he-sa2": { lat: 10.456, lng: -84.016 },
  "gu-li": { lat: 10.635, lng: -85.437 },
  "gu-ni": { lat: 10.148, lng: -85.452 },
  "gu-sc": { lat: 10.262, lng: -85.586 },
  "pu-pu": { lat: 9.977, lng: -84.833 },
  "pu-es": { lat: 9.994, lng: -84.665 },
  "pu-ag": { lat: 9.431, lng: -84.162 },
  "li-li": { lat: 9.991, lng: -83.036 },
  "li-po": { lat: 10.217, lng: -83.785 },
  "li-si": { lat: 9.991, lng: -83.67 },
};

type Box = { w: number; s: number; e: number; n: number };

/** What a map shows for a place without results: its canton or, if its centre is not known, the main city of the province with more around it. */
export function boxOfPlace(provinceName?: string, cantonName?: string): Box | null {
  const province = PROVINCES.find((p) => p.name === provinceName) ?? (cantonName ? PROVINCES.find((p) => p.cantons.some((c) => c.name === cantonName)) : undefined);
  if (!province) return null;
  const canton = cantonName ? province.cantons.find((c) => c.name === cantonName) : undefined;
  const own = canton && CANTON_CENTER_HINTS[canton.id], center = own ?? province.cantons.map((c) => CANTON_CENTER_HINTS[c.id]).find(Boolean);
  if (!center) return null;
  const r = own ? 0.05 : 0.15;
  return { w: center.lng - r, s: center.lat - r, e: center.lng + r, n: center.lat + r };
}
