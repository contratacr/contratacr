<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Branch and Worktree Policy

This repository has a fixed branch model. Do not create any additional local or remote branch, temporary branch, backup branch, detached task branch, or extra worktree unless Isaac explicitly authorizes that exact exception first.

The only remote branches are:

- `main`: production.
- `test`: regression environment. Its tracked code must remain exactly equal to `main`; regression-only differences belong in test data or external environment configuration, not divergent source commits.
- `mobile`: the mobile application. It must be based directly on `test` and contain only the native/mobile differences approved by Isaac.

The only local branches are those three plus:

- `local/pro-suite-no-push`: Pro/subscription, billing, quotes, inventory, and clients suite. It is local-only and must never be pushed or merged into `main`, `test`, or `mobile` without Isaac's explicit authorization.

All changes must be made directly in the appropriate existing branch and canonical worktree:

- Production: `C:\Users\isaac\OneDrive\Desktop\contratacr\contratacr-main` (`main`).
- Test: `C:\Users\isaac\OneDrive\Desktop\contratacr\contratacr-test` (`test`).
- Mobile: `C:\Users\isaac\OneDrive\Desktop\contratacr\contratacr\.codex-worktrees\mobile-canonical` (`mobile`).
- Pro local: `C:\Users\isaac\OneDrive\Desktop\contratacr\contratacr-test-plus` (`local/pro-suite-no-push`).

Do not use the default repository folder `C:\Users\isaac\OneDrive\Desktop\contratacr\contratacr` for implementation work while it is a detached preservation worktree.

On macOS, the exact parent directory may differ. The canonical layout is one checkout for `main` plus sibling worktrees named `contratacr-test` and `contratacr-mobile`; record their absolute paths in the local Codex workspace instructions. Do not recreate the detached Windows preservation worktree. See `docs/mac-migration-handoff.md` for the bootstrap commands.

Before pushing:

- Run `git status --short --branch` in the target canonical worktree and confirm the branch is the intended one.
- Confirm `main` and `test` resolve to the same commit whenever source changes are shared.
- Confirm `mobile` is based directly on `test` and that its diff contains only mobile-specific files or behavior.
- Confirm `supabase/migrations` matches the target branch and do not create migrations on top of stale numbering.
- Never push `local/pro-suite-no-push`.

## Service suggestion review

For every service suggestion, inspect the live catalogue (including hidden entries), approved/rejected suggestion history and existing search vocabulary before recommending approval, rejection, naming or grouping. Prefer the shortest clear service name; put trades, synonyms, regional terms, qualified specialties and English equivalents in `src/lib/data/service-search-aliases.ts` rather than lengthening the visible name. For rejected duplicates, map useful wording to the existing service. Do not map ambiguous requests, customer types, work arrangements or multi-service descriptions to a single service. Review search results and neighbouring services to avoid collisions. Preserve service IDs and existing professional associations. Adding aliases must not publish pending services or send decision notifications. Keep this review process for future suggestions as well as the current history.

Validate changes with `node scripts/verify-service-search-aliases.mjs`, plus targeted live search checks after deployment. Historical approvals without an active catalogue entry and test suggestions are not permission to recreate services. Ambiguous historical rejections (for example "Audio", "Pymes", "Certificaciones", "Freelance") require context, not an automatic synonym.

## Mobile release history

Isaac requires a saved release history for every future App Store and Google Play release. Before submitting an update, record its public version, native build number, platform, source commit, actual release date/status, validation and the exact localized store notes in `docs/mobile-release-history.md`. Keep notes concise and user-facing; only describe changes included in that release. Distinguish shared web deployments from native store releases. Never invent missing historical dates, builds or notes, or renumber an already published version for appearance.

## Test selection and reuse (required)

Before running or dispatching tests, compare the changed inputs with compatible successful evidence and record the baseline, affected behavior/dependencies, selected checks and reason. Follow `docs/test-selection-policy.md`. Do not dispatch a full suite merely because a commit SHA changed, a store upload is pending, documentation changed, or another equivalent run has already passed. This rule supersedes older instructions requiring an exhaustive dispatch after every candidate commit.

Use focused checks for the affected behavior and its consumers. Broaden coverage for cross-cutting changes or uncertain impact; never silently skip unmapped runtime changes. Reuse evidence only when relevant source, tests, fixtures/schema, configuration, dependencies/toolchain and browser/platform inputs are compatible. A focused pass is not a full-suite pass. External state (store processing, signing, domain association, deployment and physical behavior) needs its own current evidence.

Documentation-only changes need a diff/content check, not an application rebuild or E2E run, provided those documents are not runtime/build inputs. Test-only fixes need the changed tests and relevant validation, not an automatic restart of previously successful unrelated checks. Infrastructure failures before tests are not test failures: diagnose and retry the failed stage/job when possible. Never weaken assertions, hide flakiness or seed production to make a gate pass.

Retain periodic exhaustive coverage and explicit risk-based full runs. Do not change workflow gates, required checks or deployment triggers as an incidental optimization. The automatic selector in `ci-test-plan.yml` uses reviewed documents, independent specs, isolated planner unit-test edits and the reviewed section/dependency map in `scripts/ci/section-impact.mjs`. Preserve broad coverage for unresolved imports, unknown/global route consumers, security/native infrastructure and mixed or unmapped inputs. Runtime section selection still retains security and deployment gates; see the policy for exact limits. Do not use blanket `[skip ci]` for functional changes or where required checks would remain pending.

## Logo stability (required brand contract)

Reuse `ContrataCRLogo` / `ContrataCRMark` from `src/components/landing/landing-navbar.tsx` for navbar, drawer, footer and account headers. Never recreate the brand name using HTML text, a different font, SVG `<text>`, or per-page typography. The approved wordmarks are `public/brand/wordmark-light.svg` and `wordmark-dark.svg`: outlined paths, independent of web-font loading. Use only the principal navy/cyan version (`wordmark-light.svg`) on every active surface, including exports. Email uses the principal on light backgrounds and the transparent white/cyan variant on dark backgrounds, without a white backing. Exception approved by Isaac: the dark admin sidebar and mobile admin header use the reversed/secondary version (`tone="dark"`) without a white backing. Exception approved by Isaac (2026-12-26): the pictures of shared links (`src/lib/seo/tarjeta.tsx`) carry the full white/cyan logo directly on their navy background, without a white backing. On other dark backgrounds, give the principal logo a white backing instead of switching to the reversed/secondary version. Do not alter lettering, proportions or spacing without Isaac explicitly requesting a brand change. Raster exports must be generated from these same assets using `scripts/generate-primary-brand.mjs`. First-run prepaint must reference the same asset as the hydrated logo. Keep the visible symbol-to-wordmark gap between 4 and 6 CSS pixels, including transparent image padding; the shared component and prepaint use zero added flex gap. This same navbar spacing is mandatory everywhere the symbol and ContrataCR name appear together, including download notices, cards and promotional surfaces. Keep them in one shared logo component; never let a parent row gap or flexible spacer separate the symbol from the wordmark. Section-name headers must use `SectionBrand` from `src/components/layout/section-brand.tsx`: the same 32px mark and zero added symbol/title gap as the home lockup. All navbar titles, including interior/back headers, dashboard, conversation/support headers and form/sheet headers, must reuse `CABECERA_TITULO` (19px, weight 800, line-height 24px) without breakpoint size/weight overrides. Body/document headings and ordinary centered dialog headings are not navbar titles. Keep spacing to menu/account controls outside that group. Mobile search sheets share the row, 40px leading slot and input inset from `src/components/search/search-field-layout.ts`; Back and location icons must reserve equal width so service/location text aligns, including filled and cleared states.

For changes touching shared headers, branding or font loading, run `node scripts/ci/verify-brand-wordmark.mjs` and `tests/e2e/navbar-brand-consistency.spec.ts` in desktop Chromium, mobile Chromium and mobile WebKit. Keep this regression in push smoke and Safari runs; do not remove or weaken it to accommodate a font-dependent logo. The cold-load test intentionally blocks WOFF2 requests.

## Carga inmediata y sin parpadeos (required)

Owner rule (Isaac, 2026-11-29): everything loads at once, and nothing flickers. Report: `docs/qa/carga-inmediata-2026-11-29.md`.

- Above-the-fold images, starting with the hero, are self-hosted under `public/`. They are preloaded from the `<head>` with the same `type`, `imagesrcset` and `imagesizes` the `<img>`/`<picture>` will pick, and carry `fetchPriority="high"`. Never load a remote URL (Unsplash, Cloudinary, R2) on first paint. Media that is hidden at a breakpoint must not download there.
- First-screen content is never behind a `<Suspense>` that waits for the database. It also never starts at opacity 0, and it is never gated on hydration or `mounted` state. Animate only later changes.
- Data that has to load does so exactly once, and shows the existing prod skeleton while it does (`Skeleton`, `PanelListSkeleton`, `PanelSkeleton` or `LienzoNeutro` from `src/components/ui/`). Do not use spinners or "Cargando..." text as section loading. Never go content -> skeleton -> content, and never show an empty state ("No hay...") before the data arrives.
- A skeleton has the size of the final content, so nothing jumps when it is replaced.
- Three Workers on test, and on production once promoted (`docs/infra/prod-worker-split.md`). The Pro space (`/dashboard/pro`, `/pro-preview`) runs in the Pro Worker. The aux Worker serves the routes that draw no page: `/api/pro`, the social images (`opengraph-image`) and the server PDFs (public CV, application document, own CV). New Pro pages or APIs go under those paths; otherwise `PRO_PATH`/`AUX_PATH` in `cloudflare-worker.js` and `scripts/cloudflare/select-worker-routes.mjs` must be updated in the same change (`tests/ci/worker-routes.test.mjs` compares them). A new `opengraph-image` must keep `size`/`alt`/`contentType` as literals, because the main build replaces it with a stub. Do not import heavy Pro code from non-Pro pages without the `NEXT_PUBLIC_CCR_WORKER === "main"` switch.
- The Worker upload has a gzip budget per environment (`scripts/ci/worker-size-budget.json`, checked before every deploy). A script that is too big starts a new isolate on every request, which costs about 1 s before the first byte. Keep large static data (geometry, catalogues, seeds) out of the bundle: put it in `public/` or the database. Load heavy libraries only inside the routes that use them. `node scripts/ci/worker-size-report.mjs` lists what fills a built Worker and what is repeated. Raise a budget only with Isaac's OK.
- Every new page or first-screen section calls `expectInstantLoad(page, url)` from `tests/e2e/instant-load.ts` in its spec. `node scripts/ci/verify-instant-paint.mjs` (Security checks) guards the home's first-paint components, and `tests/e2e/carga-inmediata.spec.ts` runs in the push smoke and as an entry suite.

## Trato en español

Spanish UI copy (screens, notices, notifications, e-mails and questions the AI asks the person) addresses people with "usted", never vos or tú. Text the person writes in their own voice (CV, cover letter) stays in first person. Decided by Isaac on 2026-11-19.

## Client-facing quotation style

Use straight ASCII double quotes (") around names and quoted text shown to people, in both languages. Do not use guillemets, smart double quotes or double angle brackets. Keep interpolation syntax intact. Apply this to new notifications, support questions and their historical display; never rewrite an already-applied migration to change copy. Run `node scripts/verify-display-quotes.mjs` after copy changes.
