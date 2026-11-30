# Security review

Last reviewed: 2026-08-19

This is the launch-readiness security checklist for ContrataCR.

## Current strengths

- Environment files are ignored by Git (`.env*`), and `.env.local` is not tracked.
- Admin API routes use server-side admin checks through `getApiAdmin()`.
- Admin pages use `requireAdmin()` and confirm role from the database, not from client state.
- Service-role Supabase client is isolated in server code.
- Security headers are configured globally in `next.config.ts`:
  - HSTS
  - `X-Content-Type-Options`
  - `X-Frame-Options`
  - `Content-Security-Policy: frame-ancestors 'self'`
  - `Referrer-Policy`
  - `Permissions-Policy`
- Public abuse-prone endpoints have best-effort rate limiting:
  - password reset
  - auth method lookup
  - cedula lookup
  - contact/support
  - reports
  - portfolio likes
  - image uploads
- Facebook login is hidden to avoid Meta production/review friction before launch.
- Supabase migrations and Cloudflare D1 padrón refreshes are deployable from GitHub Actions with environment scoping.
- Encrypted daily Supabase logical backups are automated from GitHub Actions. Backup artifacts are encrypted before upload and exclude the rebuildable TSE padron data.
- High/critical dependency audit, build, template validation, and secret smoke checks are automated in GitHub Actions.

## Launch blockers to resolve before public traffic

1. Rotate any secrets that were pasted into chats, screenshots, local terminals, or temporary docs while setting up test/prod. A service-role key and a Cloudinary secret were found in tracked project context and have been redacted from the repo; still rotate them before public launch.
2. Add required reviewers to the GitHub `production` Environment.
3. Confirm Cloudflare Worker secrets and GitHub Environment secrets are scoped to the matching production/test Worker. Keep any temporary Vercel rollback project equally isolated while it exists.
4. Confirm Supabase redirect URLs:
   - production app URL
   - production `/auth/callback`
   - test app URL
   - test `/auth/callback`
5. Confirm Google Maps API restrictions include only production/test/local URLs actually used.
6. Confirm Cloudinary unsigned uploads are not enabled. Current server upload routes should keep using signed/server credentials.
7. Confirm `/api/cedula` reads the shared D1 padrón and does not silently depend on the removed Supabase tables.

## Recommended next hardening

- Move rate limiting from in-memory to a shared Cloudflare-compatible store before paid traffic or heavy launch campaigns.
- Add CAPTCHA or invisible bot protection to password reset, support/contact, and public suggestion endpoints if spam starts.
- Add a stricter full CSP after launch testing. Current CSP intentionally only locks framing to avoid breaking maps, Cloudinary, Supabase, and inline email-safe UI.
- Define and rehearse an R2/Cloudinary media inventory and restore plan once production portfolios/support images become business-critical. Database backups store URLs and metadata, not the original media binaries.
- Review Supabase RLS after every migration that adds a table, especially admin/support/payment tables.
- Keep production Supabase service-role key out of local `.env.local` unless actively needed.
- Clean existing full-project ESLint debt and then make `npm run lint` blocking in CI. It currently reports pre-existing React/Next lint errors unrelated to the release automation work.

## Dependency audit status

The launch check should pass:

```bash
npm audit --audit-level=high
```

Moderate framework advisories should be reviewed case by case. Do not blindly downgrade framework packages to satisfy an audit suggestion.

## Production rendering incident — 21 October 2026

Public marketplace pages returned HTTP 200 with a streamed Server Component error digest, so transport-only checks missed the outage. The shared OG helper imported native `sharp` at module evaluation; Next also loads image metadata while rendering the parent page. Removed that runtime import. PNG/JPEG dimensions are now checked from encoded headers with no native dependency; safe source bytes/transparency are preserved exactly, and malformed or excessive decoded images are omitted. Existing fetch time/encoded-size limits remain.

Validated 12 image-budget cases across WebKit/mobile Chromium/desktop Chromium and built the OpenNext Worker. Eight page renders (ES/EN marketplace lists, professionals and login) pass against local workerd. Added the same real-runtime smoke before Cloudflare deployment; it rejects streamed RSC errors even when HTTP status is 200. Store builds are not part of this incident fix.

## Pro photos in the Worker — 30 November 2026

On the test Worker every Pro route that imported `sharp` at module level answered 500, GETs included (company and job files, takeoffs, catalog details, task discussion, delivery). The import is now lazy, and since this date no Worker path needs `sharp`:

- **Browser first** (`src/lib/pro/photo-prep.ts`, used by every Pro photo upload: job and company files and their versions, library queue, daily logs, delivery, catalog details, task discussion, job messages, subcontractor comments, expense receipts, branding logo, lead files, takeoff plans, mood boards, bid portal, floor plan export). The photo is decoded with its EXIF orientation applied, fitted inside 1600 px, drawn on white and re-encoded to JPEG at 0.8. Canvas output has no EXIF/GPS/XMP/IPTC; any APP segment a browser adds is removed losslessly (`strip-image-metadata.ts`) and the result is re-checked before sending (fail closed). HEIC is converted where the browser decodes it; elsewhere the person sees a message asking for JPG. Documents and videos pass through untouched.
- **Worker check, no native modules** (`src/lib/pro/photo-canonical.ts`). Magic bytes, header dimensions and a metadata scan in pure JS (`photo-pipeline.ts`): only a JPEG that fits 1600 px, has at most 24 MP, carries no EXIF/GPS/XMP/IPTC/comment/APP segment (ICC allowed) and ends at its EOI marker is stored, byte for byte. Anything else is refused with a reason: `metadata`, `prepare` (PNG/WebP/oversize/trailing data), `heic`, `type` or `size`; the routes answer 400 with a "usted" message, never 500. A raw HEIC is no longer stored in the Worker (it would keep its GPS).
- **Node** (`next dev`, Pro Local suites) keeps the lazy `sharp` re-encode as before, so old clients and API tests behave the same.
- Evidence: `scripts/pro/photo-canonical.test.mjs` (unit), `tests/e2e/pro-photo-prep.spec.ts` (Pro Local: the request body itself is a 1600 px JPEG with no EXIF/GPS and orientation applied; HEIC message), `scripts/pro/demo/verify-photo-upload-http.mjs` (deployed test, demo owner: prepared JPEG stored byte for byte, EXIF/PNG/HEIC refused with 400, test file purged).
