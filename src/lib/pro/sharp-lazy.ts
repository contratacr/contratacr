/**
 * sharp, loaded only when a photo is actually processed under Node (2026-11-29). A module-level
 * `import sharp from 'sharp'` makes the whole route fail to load in the Cloudflare Worker (native module), so even its
 * GET answered 500. Since 2026-11-30 only photo-canonical.ts calls this, and never inside the Worker (the browser
 * prepares the photo and the Worker checks it in pure JS). Same rule as src/lib/directory/photo-pipeline.ts and
 * docs/security-review.md.
 */
export async function loadSharp(){return (await import('sharp')).default;}
