/**
 * sharp, loaded only when a photo is actually processed (2026-11-29). A module-level `import sharp from 'sharp'`
 * makes the whole route fail to load in the Cloudflare Worker (native module), so even its GET answered 500
 * (company files, job files, takeoffs, catalog details, task discussion, delivery). Same rule as
 * src/lib/directory/photo-pipeline.ts and docs/security-review.md. In the Worker the call itself still throws, inside
 * the caller's existing try/catch; under Node (next dev, local suites) it behaves exactly as before.
 */
export async function loadSharp(){return (await import('sharp')).default;}
