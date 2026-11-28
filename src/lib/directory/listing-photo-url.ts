// Multivertical V3/V4 (2026-11-28): URL of one stored listing photo. The bucket dir-listing-photos is private; photos are
// served by /api/anuncios/foto/<media id>?s=<320|800|1600>, which checks that the listing is public (or that the viewer
// is its seller). Storage keys are dir-listings/<media id>/<1600|800|320>.<webp|jpg|avif> (never the listing id).
const PATH_RE=/^dir-listings\/([0-9a-f-]{36})\/(1600|800|320)\.(webp|jpg|avif)$/;
export function listingPhotoUrl(path:string):string{
 const m=PATH_RE.exec(path);
 return m?`/api/anuncios/foto/${m[1]}?s=${m[2]}`:'';
}
