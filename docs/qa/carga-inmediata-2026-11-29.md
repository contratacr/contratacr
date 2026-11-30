# Carga inmediata y sin parpadeos (2026-11-29)

Owner report (Isaac, iPhone/Safari, test.contratacr.com): "la primera sección de la portada solo muestra el fondo azul
(#162543) en cada refresco; la foto, el título y el botón llegan tarde". Rules: "todo tiene que cargar inmediato" and
no flicker anywhere. If something has to load, it loads once and shows the prod skeleton while it does.

Rule for everything new: AGENTS.md "Carga inmediata y sin parpadeos". Checks: `tests/e2e/instant-load.ts`
(`expectInstantLoad`), `tests/e2e/carga-inmediata.spec.ts`, `node scripts/ci/verify-instant-paint.mjs`.

## 0. Live result on test (after commit 652d25996, Cloudflare Compatibility run 46279810207)

- **Read this first:** test still takes **~3.7-4.4 s to send its first byte** (TTFB) on every page. The root layout waits for the database, and test Supabase is down (IO budget). See section 4.1. Until that is fixed, Isaac's refresh shows the previous screen or a white page for that long. That wait is no longer a navy box with the hero missing.
- iPhone user agent, `curl /`: `data-home-hero-slides` is now at byte 71 K (it was at 408 K), before `ccr-fin-de-portada` at 114 K. The slide-0 preload sits at byte 538 in the `<head>`: `imagesrcset=/hero/slides/electricidad-p-*.avif` with `media="(max-width: 639px)"`. The liniero preload now has `media="(min-width: 1024px)"`.
- `curl -I /hero/slides/electricidad-p-1280.avif`: the first request was `cf-cache-status: MISS` and the second `HIT`, with `cache-control: public, max-age=86400, stale-while-revalidate=604800`.
- Headless WebKit (iPhone 14) and Chromium (Pixel 7) on test: the headline (opacity 1) and the decoded hero photo (`/hero/slides/electricidad-p-1280.avif`) appear in the same frame, 543 ms (WebKit) and 150 ms (Chromium) after the first byte.
- WebKit on test also showed that a slide mounted later fetched the landscape WebP on a phone. Safari loads an `<img>` as soon as React sets `src`/`srcset` on the detached element. This is fixed in the follow-up commit (candidates are set once the `<img>` is inside its `<picture>`), and the spec now fails on any `-l-` slide request on phones.

## 1. Home hero (phone, directory on): fixed

| Problem | Evidence (before) | Fix |
| --- | --- | --- |
| The slides waited for the database. `HomeHeroSlidesServer` awaited `getSupplyCounts()` inside `<Suspense fallback={<div className="h-[500px] bg-[#162543]" />}>`. The navy box *was* the fallback. | iPhone UA on test: the fallback is at byte 70 K of the HTML, and `data-home-hero-slides` plus its preload are at byte 408 K of 412 K, after the footer. TTFB is 4.2 s, total 6.3 s. | The slide list is fixed and needs no database, and there is no Suspense. Electricidad, Restaurantes, Plomería, Hospedaje, Carpintería, Parqueos and Farmacias is exactly the order the counts gave on test today. **Change for Isaac:** the "services with the most professionals first" order is now fixed, no longer recalculated. Local production build: the hero is at byte 119 K, before `ccr-fin-de-portada` (168 K). |
| The first photo came from `images.unsplash.com` (`?w=900`) with no matching preload and no dimensions. The other slides had no `src` until JavaScript ran. | Test HTML: `<link rel="preload" href="https://images.unsplash.com/photo-1621905251189…">` streamed with the late chunk. | The same Unsplash photos (the licence allows self-hosting) are now self-hosted in `public/hero/slides/`, made by `scripts/generate-home-hero-slides.mjs` with sharp. Each has two cuts: a 4:5 portrait for phones (640/960/1280) and a 16:9 landscape for 640-1023 px (1280/2048), in AVIF and WebP. The crop keeps the cards' focus point (electricidad 58 %). The `<picture>` has `width`/`height` and `fetchPriority="high"`. `ReactDOM.preload` puts two `<link rel=preload as=image type=image/avif imagesrcset imagesizes media>` in the `<head>`; they match the `<source>` sets exactly. The electricidad portrait is 14-45 KB in AVIF. |
| The headline and button started at `opacity: 0` (`animate-[ccr-hero-text_600ms]`, globals.css `ccr-hero-text`). | Visible only after the 600 ms animation, and the animation only started after the late chunk arrived. | The first slide renders with no entry animation. `ccr-hero-text` runs only after a slide change (`changed` flag), and only under `motion-safe:`. `prefers-reduced-motion` is now CSS (`motion-safe:`) instead of `window.matchMedia` during render, which caused a hydration className mismatch. |
| Next-slide preloading used `new Image().src = <one URL>`. | That downloads a different file from the one the `<picture>` picks, so the photo was fetched twice. | The next slide's `<picture>` is mounted hidden once the current photo is ready, so the browser picks the same candidate. If a slide's time ends before the next photo is ready, the slide changes as soon as it loads instead of stopping. |
| On computers, the phone slides (`lg:hidden`) would download slide 0 (and then slide 1) inside `display:none`. | Found in review. | The first `<source media="(min-width: 1024px)">` is a 1-px gif, the same as `LandingHero`. The spec asserts zero `/hero/slides/` requests on desktop and zero `liniero` requests on phones. |
| On phones, the computer hero (`LandingHero`, `hidden lg:block`) still preloaded `/hero/liniero-*.avif` with `fetchPriority=high` and downloaded its `<img>` inside `display:none`. | Test HTML, iPhone UA: the liniero preload at byte 442, with no `media`. | `LandingHero soloPc` (when the directory is on): the preload carries `media="(min-width: 1024px)"`, and every photo has `<source media="(max-width: 1023px)" srcset="1-px gif">`. Below 1024 px the rotation does not start. With the directory off (prod) the output is unchanged. |

## 2. Home below the hero: fixed

| Page / section | Problem | Fix |
| --- | --- | --- |
| `/` "Los mejor calificados" (`HomeTopRated`) | It was behind `<Suspense fallback={null}>` and awaited `searchProfessionals` plus 6 `loadTopPlaces` (with a 2.5 s timeout). Nothing reserved its space, so everything below jumped when it arrived. | The fallback is `HomeTopRatedSkeleton`: the same title, the same 168/190 px cards with the house `Skeleton` (square photo and three lines), inside the same `ScrollRow`. |
| `/` Categorías (`HomeCategories`) | It was behind its own `Suspense fallback={null}` but needs no data. | The Suspense is removed, so it comes with the first HTML. |

## 3. Logged-in panels: fixed

| Page | Problem | Fix |
| --- | --- | --- |
| `/dashboard/pro` (refresh) | `RegistrationGuard` painted a line of text ("loadingPro"), then `loading.tsx` painted `PanelSkeleton`, then the content. That is two different loading looks. | The guard paints the same `<main aria-busy><PanelSkeleton/></main>` as `dashboard/pro/loading.tsx`. The text is kept as its `aria-label`. |
| `/dashboard/cliente` (old links) | It was a client page that showed a full-screen spinner (prod panels use skeletons) and then redirected in `useEffect`, which is an extra page mount. | Server redirect (`redirect` from `@/i18n/navigation`) with the same tab map. No spinner, no extra mount. |

## 4. Found, not fixed in this pass (and why)

Ordered by impact on a phone.

1. **Test TTFB is ~4.2 s on every page; prod is ~1.6 s.** The root layout awaits the database before the first byte (`ensureServerCategoryCatalog`, the session and its notification queries), and test Supabase is down (IO budget). Out of scope: changing the root layout is cross-cutting. It needs its own pass, for example serving the category catalogue from the build or a KV snapshot.
2. **The anonymous edge cache never stores anything.** `curl /restaurantes` twice returns `X-CCR-Edge-Cache: MISS` both times, with `set-cookie: NEXT_LOCALE=es`. `storable()` rejects any response with `Set-Cookie`, and next-intl sets `NEXT_LOCALE` on every cookie-less request. That is also why the home cannot simply be added to the cache. Isaac's phone already sends cookies, so it is always BYPASS and this is not his fix. It belongs to the IO-budget work (`src/lib/edge-cache/page-cache.ts`). Suggested fix: strip a `NEXT_LOCALE` cookie that matches the path's locale before storing.
3. **No `loading.tsx` for `/negocios/<slug>`, `/solicitudes`, `/promociones`, `/empleos`, `/vehiculos`, `/restaurantes`, `/yo`.** Each page awaits its data before sending any HTML. `/negocios/<slug>` is the worst: about 5 sequential stages (`page.tsx:121-189`). The fix is not a generic skeleton: these pages draw their own header, and a `loading.tsx` without the same header would make it jump. Each one needs a skeleton with its own header and shape. Those files are also being edited by the directory/Yelp agents right now.
4. **`place-reviews.tsx:45-64`**: the server-rendered reviews are fetched again on mount and after every `router.refresh()`, so the helpful count pops in. This is Yelp-parity work in progress.
5. **`use-marketplace-feed.ts:41-49`**: possible double load on boards opened with `?q=`/`?location=` if the filter state is not seeded from the URL. Not confirmed. The new spec passed on `/solicitudes`, `/promociones` and `/empleos` without parameters.
6. **`servicios-client.tsx:243`**: `/servicios?vista=negocios` hydrates on "servicios" and then switches tabs. With the directory on, `/servicios` redirects (308) to `/categorias`. The file is modified by another agent in the shared tree.
7. **Pro sub-panels** show plain "Cargando..." text: `team-space.tsx:33`, `team-shell.tsx:23`, `task-center.tsx:31`, `listing-requests-panel.tsx:46`, `work-file-organizer.tsx:159`, `company-team.tsx:38`, `round11-tasks.tsx:60`. Other places use `PanelListSkeleton`. Also: `lead-onboarding-tiles.tsx:12` pops in after hydration, and `client-fiscal-settings.tsx:13` has a mounted gate. Pro is flagged off and its files are being changed by other agents. A follow-up should swap them to `PanelListSkeleton compacto`.
8. **Installed app (`.ccr-native-app`):** the slides are hidden by CSS (the app opens on `HomeFeed`), but the head preload for phones and the hidden slide `<img>` are still in the HTML, so the app downloads slide 0. The server cannot tell the app from the browser before CSS applies (`ccr_platform` is a cookie). This needs a decision on gating by that cookie, so it was left alone.
9. **`FadeInUp` (`globals.css:1602`)** starts every child at opacity 0 until an IntersectionObserver reveals it. The inline script reveals what is above the fold. Below the fold this is by design (production behaviour), so it was left alone.
10. **Mensajes** (`direct-chat-inbox.tsx:1435`): the inbox skeleton uses `ccr-delayed-loading`, so on a cold load with no cache it is invisible for 180 ms. This is the deliberate prod pattern against flashing a skeleton on fast loads, so it was left alone.

## 5. No-flicker check (separate section requested by Isaac)

`tests/e2e/instant-load.ts` samples every animation frame for 5 s, which is shorter than the first slide change at 6 s. It records:
- any `main h1/h2/h3`, `[data-titular-portada]` or `main img` that goes visible -> hidden -> visible again (double load, remount, refetch that blanks);
- a skeleton (`.animate-pulse`, `[data-skeleton]`, `[aria-busy=true]` inside `main`) that comes back after it was gone;
- an empty state (`No hay`, `Sin resultados`, `No se encontr…`, `Todavía/Aún no hay`, `No tiene`) that is shown and then disappears;
- when the hero headline is first drawn (and its opacity at that moment) and when the hero photo is decoded.

Self-test: a synthetic page that hides a heading, re-shows a skeleton and removes a "No hay resultados" was caught on all three counts (`flickers: ["717ms H2:Contenido real"]`, `skeletonRuns: 1`, `emptySeen: ["No hay"]`).

`tests/e2e/carga-inmediata.spec.ts`:
- **JavaScript off (mobile and desktop):** the hero photo is decoded and comes from `/hero/…`, and the headline is opaque. On phones with the directory on, the button is visible, the hero comes before `ccr-fin-de-portada` in the HTML, the portrait AVIF preload has `media`, and no liniero preload is missing `media`.
- **JavaScript on:** the headline is opaque at its first frame, the hero photo is decoded in under 3 s from navigation start, and nothing flickers.
- **Pages:** `/directorio`, `/restaurantes`, `/solicitudes`, `/promociones`, `/empleos`, `/vehiculos`, `/profesionales` and one `/negocios/<slug>` are checked with `expectInstantLoad`. A page that is not a page on that server is skipped.

- **JavaScript on, network:** on desktop, no `/hero/slides/` requests; on phones (directory on), no `liniero` and no landscape (`-l-`) slide requests. The budget is measured from the first response byte (`responseStart`), so server TTFB is not counted as a slow hero.

Local evidence: production build of `origin/test` plus these changes, local Supabase, DIR and PRO on, `next start` on :3185. The spec ran in webkit-mobile, chromium-desktop and chromium-mobile: 27 passed and 3 skipped in 1.4 min. The 3 skipped are `/vehiculos`, which returns 404 on that local build, once per project. The run was repeated after each follow-up fix.

What CI covers. `regression-tests.yml` builds with `PLAYWRIGHT_LOCAL_PRODUCTION=1` and does **not** set `DIR_ENABLED`, so it runs with the directory off. There the spec checks the production hero (`LandingHero`, liniero self-hosted and opaque) and the no-flicker contract on the pages that exist. The phone-slide assertions (`mobile && directory`) are covered only by the local runs above and by the live check in section 0, not by CI.

CI: the spec is in the push smoke list and the Safari push list of `regression-tests.yml`, and it is an entry suite in `scripts/ci/section-impact.mjs`, so every section push runs it too. `verify-instant-paint.mjs` runs in Security checks next to `verify-brand-wordmark`. No required check, gate or trigger was changed. Security checks did gain one step that can fail (`verify-instant-paint.mjs`), so that job is stricter. The coordinator or Isaac can veto that step.

## Commits and runs

- `652d25996`: hero, skeletons, helper, spec, CI wiring, AGENTS rule, this report. Security checks 46279810212: success. Cloudflare Compatibility 46279810207: success (deployed). Regression Tests 46279810223: cancelled (superseded by the next push to test).
- Follow-up: phone slides never download on computers; Safari late-slide double download fixed; network and TTFB-relative assertions; live evidence in this report.

## 6. Second pass (same day): the items left alone in section 4

| # | Page / area | Problem | Fix |
| --- | --- | --- | --- |
| 4.1 | Every page (root layout) | The first byte waited for the database: the services catalogue (R2 snapshot of 20 s, then a database read of up to 3 s on every request once it had expired), the session check (6 s) and the navbar seed (6 s). That gave about 4 s on test while its database was down. | `approved-catalog-cache.ts`: an expired snapshot is served at once and refreshed after the response (`waitUntil`, at most one refresh per isolate every 10 s). Only a cold miss waits, and the layout bounds that wait at 1.5 s, falling back to the last value or the built-in catalogue. `layout.tsx`: without a Supabase session cookie there is no auth work at all (the middleware already did this). With a session, the session check is bounded at 3 s and the navbar seed at 2.5 s, and the browser provider reconciles afterwards. The middleware session check is bounded at 3 s (on timeout the page renders with the cookies intact, as before). |
| 4.2 | Anonymous edge cache (`src/lib/edge-cache/page-cache.ts`) | Nothing was ever stored, because every cookie-less request answered with `Set-Cookie: NEXT_LOCALE=<locale>` (middleware) and `storable()` rejected any Set-Cookie. | `onlyLocaleCookie()`: a response whose only Set-Cookie is `NEXT_LOCALE` for the URL's own language may be stored. The cookie is removed from the stored copy; the live answer still sends it. Any other cookie (session, consent, device) still blocks storing. A request carrying any Cookie header or Authorization still bypasses. A render that overlapped a Supabase failure is still not stored. `X-CCR-Edge-Cache` is kept. The home (`/`, `/en`) joined the cached paths (its HTML for a visitor without cookies depends only on the user-agent bucket, already in the key, and the query string). |
| 4.3 | `/solicitudes`, `/promociones`, `/empleos` | A refresh painted nothing below the navbar until the list was read. | `loading.tsx` in a `(lista)` route group, so it wraps only the list. Detail, publish and edit pages keep their real 404 and redirects. `MarketplaceListLoading` draws the board's real title (`SectionBrand` on phones, `CABECERA_TITULO` on computers) with the prod row skeleton (`MarketplaceRowSkeleton`) in the board's own grid. On phones the `/solicitudes` hub (directory on) has another shape, so it waits as before. |
| 4.3 | `/yo` | Two sequential waves of reads, and no loading state. | One `Promise.all` for the four reads. `loading.tsx` with the page's own `DirectoryShell` header and `PanelListSkeleton`. The session redirect (307) and the directory-off 404 moved to `yo/layout.tsx`, above the loading boundary, so they stay real HTTP answers. |
| 4.3 | `/negocios/<slug>` | About five sequential waves before the first byte. | One `Promise.all` for everything that needs only the place, the claim or the person: reply targets, managed places, photo meta, attribute state, street view, messaging check, distribution, brand and nearby. Only the card extras still wait for brand and nearby. No `loading.tsx`: the phone header ("<- Restaurantes") depends on the place's own section, which a loading file cannot know, so a skeleton would make the header jump. Anonymous visits are now edge-cached (4.2). |
| 4.3 | `/vehiculos` | The make chips read up to 2000 rows on every visit. | `unstable_cache` of 10 minutes; an error throws inside the cache, so an outage is never stored. No `loading.tsx`: listings are off (404) by owner decision, and a loading boundary would turn that 404, and the redirects of `/vehiculos/v/...`, into in-stream answers. |
| 4.3 | Section lists (`/restaurantes` and the others) | Not changed. | Their data already comes from the edge-cached RPCs (`public-rpc.ts`: `dir_search` 60 s, `dir_facets` 120 s) and cached filter stats. Anonymous pages are now edge-cached too (4.2). The phone layout is the map screen whose header position is fixed from the first paint (`search-first-paint-stable.spec.ts`); a loading skeleton would move it. |
| 4.4 | `place-reviews.tsx` | The server-rendered reviews were fetched again on mount and on every `router.refresh()`, so the "Util" counts and vote state popped in. | The page reads `dir_place_reviews_sorted('recientes', actor)`, the same RPC as the API, which includes helpful, votedByMe, mine and canVote, inside the existing `Promise.all`. It falls back to `dir_place_reviews_public` if that call fails, so reviews never vanish. The component starts from that data and fetches only when the sort changes. Professional profiles were not changed: they are ISR, and their per-viewer votes cannot go into the shared HTML. |
| 4.5 | `use-marketplace-feed.ts` `?q=` | Checked: **not a double load**. The boards seed `q`/`location` from the URL on the first render and the server uses the same filters, so the keys match. Only a redundant re-render was removed. Remaining edge case, not changed: an invalid `?workplace=foo` on `/empleos` makes the keys differ (the server uses the raw value, the client treats it as "all"). | |
| 4.6 | `/servicios` and `/categorias` `?vista=negocios` | The page hydrated on "Servicios" and then switched tabs. | The server reads `vista` and passes it as the client's initial tab (`/categorias` passes its searchParams through). |
| 4.7 | Pro sub-panels | "Cargando..." text as section loading. | `PanelListSkeleton compacto` in team-space, team-shell, task-center, listing-requests-panel, work-file-organizer, company-team and round11-tasks. `lead-onboarding-tiles` reads localStorage through `useSyncExternalStore`, with no hidden-until-mounted state. `client-fiscal-settings` no longer hides until mounted; its first paint is the skeleton. About 99 more "Cargando" spots remain in `src/components/pro`; they are listed for a follow-up, because the Pro agent is editing that folder. |

CI coverage with the directory on: `tests/e2e/pro-carga-inmediata.spec.ts` runs the same cases (`carga-inmediata-cases.ts`) in the Pro Local Regression, whose server has `DIR_ENABLED`. It is part of every full Pro run, and focused runs pick it when it changes. No workflow trigger was changed.

Local evidence (production build of `origin/test` f7b33be30 plus these changes, local Supabase, directory and Pro on):
- `carga-inmediata` and `navbar-brand-consistency` in webkit-mobile, chromium-desktop and chromium-mobile: 45 passed, 3 skipped.
- `verify-brand-wordmark` and `verify-instant-paint`: pass.
- `search-first-paint-stable`, `services`, `marketplace-progressive-loading`, `public-smoke`, `un-solo-panel` and `home-return-performance`: 168 passed. The same 15 failed on a pristine `origin/test` build with the same environment, so those failures come from the directory-on environment and are not caused by this change.
- Statuses: `/empleos/<missing>` 404, `/yo` without a session 307, `/vehiculos` 404 (listings off), `/dashboard/cliente` 307.

## 7. Third pass: test first byte, Pro loading states

**Where test's first byte goes.** A test-only `Server-Timing` header was added (`CCR_SERVER_TIMING`, set only by the test deploy; production config untouched). Workers Logs were turned on for the test Worker only, at 5 % head sampling.
- `/api/health`: `worker;dur=1` but a first byte of 1.2-1.6 s. `/terminos`: `worker;dur=300` and 1.7 s.
- The 300 ms is the root layout's bounded supply-count read (`src/app/layout.tsx`, 300 ms cap) while the test database is down. With the database up it is cached and costs nothing.
- **Every request reports `isolate n=1`** (25 sequential requests, never a reused isolate). Each request on test starts a fresh Worker isolate. The roughly 1 s before the Worker runs is the isolate start-up, which Server-Timing cannot see.
- Production answers `/api/health` in about 0.07 s with the same code, so its isolates are reused.
- A test-only diagnostic step in the Cloudflare workflow now tails the Worker during each test deploy and prints each invocation's outcome, CPU and wall time, to show why the isolate is discarded (for example an exceeded memory limit). Results of that step (Cloudflare Compatibility run 46287169536): six `/api/health` requests, outcome `ok`, **CPU 306-479 ms and wall 316-493 ms each**, no exceptions. A further header check (`globalThis` counter and the first-seen clock) gave `g=1 alive=0ms` on every request, so each request really starts a new isolate. The module is not being re-evaluated inside a live one. The cost is the cold start of a 59 MB script: `wrangler deploy` reports "Total Upload: 59434 KiB / gzip: 12406 KiB" on test, against 31053 / 6850 KiB on production (main).

Locally, the same bundle under `wrangler dev` reuses its isolate (`n` and `g` count up) and answers `/api/health` in about 10 ms warm. The workerd process grows from about 300 MB to about 420 MB after a few pages. The most likely reason Cloudflare never keeps a test isolate is that it goes over the 128 MB memory limit per isolate, so it is discarded after each request. This is not confirmed: no `exceededMemory` outcome was seen in the tail.

A webpack build is the same size (45.2 MB handler against 44.8 MB with Turbopack), and the handler is already minified. There is no cheap cut. The real fix is architectural: move Pro (its pages and `/api/pro`) to its own Worker, or otherwise roughly halve the script. That needs a decision; see the report back.

**Pro loading states.** About 183 plain "Cargando..." / "Loading..." section states in 141 files under `src/components/pro` now use the prod `PanelListSkeleton compacto`. Kept on purpose:
- button labels ("Guardando...", "Cargando..." on load-more buttons);
- combined error-or-loading status lines that carry a retry (`leads-workspace`, `quote-choices`);
- status strings that are not a body (`contact-form-builder`, `lead-log`);
- copy dictionaries.

Pro specs that asserted the old text now assert the skeleton (`[data-panel-loading]`): `pro-lazy-sections`, `pro-usability`, `pro-work-budget-journey`, `pro-manual-lead-work-journey`, `pro-private-estimates-journey`, `pro-header-parity`.

## 8. What is in the 59 MB test Worker (analysis, 2026-11-29)

**Method.** I built the same bundle as the test deploy locally: OpenNext with Turbopack, DIR, PRO, listings and assistant tools all on. `wrangler deploy --dry-run` reports 59432 KiB / 12406 KiB gzip, the same figures as CI. I then measured per file (raw and gzip) and per chunk group. I also made a webpack build with named server module ids to attribute modules.

**Where the size is** (gzip per file, summed; the whole-upload gzip is about 0.7 of this sum):

| Part | gzip | Notes |
| --- | --- | --- |
| App chunks (Turbopack `chunks` + `chunks/ssr`) | 10.9 MB | About 4.6 MB is Pro code: chunks that name `components/pro`, `lib/pro` or `/api/pro` routes, or call `/api/pro` at least 3 times. About 6.8 MB is everything else. |
| Next runtime (`node_modules/next`) | 4.0 MB | This includes `@vercel/og` (index + resvg.wasm, about 0.9 MB gzip), which is needed for the dynamic social images (`opengraph-image`). |
| Client reference manifests and app entries | 1.5 MB | One per route; there are 636 routes. |
| Other packages | about 0.7 MB | react-dom, google-auth-library, aws-sdk, firebase-admin. |

**Largest single items:**
- **The Pro workspace code three times.** `chunks/ssr` holds three almost identical chunk groups (3 x 1.37 MB plus 3 x 0.66 MB, about 1.6 MB gzip in all). They belong to the three pages that render `ProWorkspace`: `/dashboard/profesional`, `/dashboard/pro` and `/pro-preview`. Turbopack builds one SSR chunk group per page.
- **`src/lib/search/nearby.ts`, three times (3 x 0.89 MB, about 0.7 MB gzip).** It inlines `src/lib/data/cr-canton-boundaries.json` (868 KB of canton polygons).
- **jspdf and its dependencies in the SSR and RSC layers (2 x 0.88 MB, about 0.5 MB gzip).** The only server use is the CV PDF route (`/profesionales/[slug]/cv`). Every other use is a client click handler that already uses `import()`; Workers still upload those chunks.
- **pdfjs-dist in SSR (0.45 MB, 0.13 MB gzip).** It is client-only: reading the CV file.
- **Smaller items:** the Turbopack chunk map (2 x 0.77 MB), and the es/en messages (4 copies, 0.7 MB raw).

**Not found:** CAByS/Hacienda catalogues, OSM or directory seeds, vehicle make/model lists, GTIN or price tables, base64 fonts or images, maplibre, xlsx or docx generators, date-fns locales. maplibre is already client-only, and xlsx is a small in-house writer.

**What shrinking alone can reach.** Without moving Pro, the removable parts add up to about 2.2-3 MB gzip:
- the boundaries moved to `public/` (about -0.65);
- jspdf and pdfjs kept out of SSR (about -0.4);
- the three ProWorkspace copies merged into one (about -1.1);
- dropping `@vercel/og` (about -0.6). That would change the social images: static cards instead of per-profile ones.

That gives roughly 9.5-10 MB gzip, not production's 6.9 MB. Pro is about 40 % of the app chunks. The target needs the Pro split plus the items above. The plan went to the coordinator before any build work, as agreed.

**Guard.** `scripts/ci/worker-size-budget.mjs` with `worker-size-budget.json` (test 12800 KiB, production 7200 KiB gzip) runs `wrangler deploy --dry-run` before every deploy and fails above the budget. AGENTS.md has the rule. Lower the test budget as the bundle shrinks.

## 9. Step 0 of the Worker shrink (approved: items 1-3; static social images not approved)

| Change | Effect in the bundle |
| --- | --- |
| Canton polygons (868 KB) moved from `src/lib/data/` to `public/data/cr-canton-boundaries.json`. `ensureCantonBoundaries()` reads them once per isolate: through the `ASSETS` binding on Cloudflare, from the file in Node. `resolveSearchResults` and `searchProfessionals` await it before the synchronous helpers. | The three server copies of the polygons are gone. |
| `jspdf` and `pdfjs-dist` resolve to `src/lib/pdf/browser-only-stub.ts` in every server layer (`turbopack.resolveAlias`, with the real package for `browser`). The public CV route loads the Node build of jspdf by file path (`src/lib/cv/jspdf-node.ts`, passed to `pdfDelCvEnBytes`). | The SSR copy of jspdf and its dependencies (0.88 MB) and pdfjs (0.45 MB) are gone. Only the CV route's Node build of jspdf remains. |
| One loader for ProWorkspace (`src/components/pro/pro-workspace-lazy.tsx`), used by Mi panel, the Pro space and the connected quotes. The quotes used to import it statically, through sales and quotes. `/pro-preview` now redirects to `/dashboard/pro`. | The large Pro chunk went from 3 x 1.37 MB to 2 x 1.23 MB. The second copy comes from Turbopack splitting the same async group per parent page (Mi panel and the Pro space). Removing it needs those two pages merged, which is outside the approved scope. |

**Size** (`wrangler deploy --dry-run`, same flags as the test deploy):
- before: 59432 KiB / **12406 KiB gzip**;
- after: 53079 KiB / **10898 KiB gzip** (-1508 KiB gzip, -12 %).

The test budget in `scripts/ci/worker-size-budget.json` is now 11200 KiB.

## 10. Pro Worker split (approved 2026-11-29, live on test 2026-11-30)

Design: `docs/infra/pro-worker-split.md`.

**Bundles** (CI, Cloudflare Compatibility run 46360212482):

| Worker | Upload | gzip |
| --- | --- | --- |
| Main | 35 266 KiB | 7 387 KiB |
| Pro | 31 366 KiB | 6 592 KiB |
| Before the split (after step 0) | 53 085 KiB | 10 902 KiB |
| Production, for reference | 31 053 KiB | 6 850 KiB |

Size budgets: `test` 7 700 KiB, `test-pro` 6 900 KiB.

**Routing.**
- The first design used zone routes for the Pro Worker. That failed: the CI token has no Workers Routes permission (run 46359321804, "No access").
- The safest alternative in place: the main Worker keeps `test.contratacr.com/*` and forwards the Pro paths through the service binding `PRO_WORKER`.
- The workflow's smoke step checks that each path lands on the right Worker:
  - main: `/`, `/dashboard/profesional`;
  - pro: `/dashboard/pro`, `/es/dashboard/pro`, `/en/dashboard/pro`, `/api/pro/access` (401);
  - a `/_pro/_next/...` file returns 200.

**Live on test.contratacr.com** (2026-11-30):
- **Main Worker, anonymous pages:** the isolate is reused (`main n=2…6`). First byte 0.22-0.44 s on `/`, `/terminos` and `/solicitudes`; an edge-cache HIT takes 0.06 s. Before the split it was 1.6-2.0 s with a new isolate on every page.
- **Pro Worker** (owner account of the test Pro demo):
  - Login, then Mi panel `?tab=pro_clients`, opens `/dashboard/pro?tab=pro_clients` with a 200 from the Pro Worker.
  - `/api/pro/access` returns 200 from the Pro Worker. The page loads 47 scripts from `/_pro`.
  - Isolates are reused (`pro n` up to 163). First byte 0.74-1.0 s once warm, while logged in.
  - "Volver a Mi panel" opens `/dashboard/profesional` as a full page load from the main Worker, with no page errors.

**What the suites prove.** Pro Local and Regression run the unsplit app; they prove the source, not the split. Pro Local 46355693455 (on `abdd8835b`) passes all of `carga-inmediata`, desktop and mobile, with the directory on. `pro-usability` passes on desktop.

## 11. Place pages answering 500 for about a minute (2026-11-30, 06:33 UTC on test)

**Cause.** `negocios/[slug]/page.tsx` threw when `dir_place_public` failed, and that is the only read of the page that can throw. After three Supabase timeouts (or 503/504/52x) in 30 s, the isolate's breaker (`bounded-fetch.ts`) fails every call at once for 30 s, and one more timeout reopens it: 500s in milliseconds, about a minute in a row, from one isolate. Pages that tolerate a failed read (`/empleos`, `/profesionales`) stay 200. The page cache dropped any copy older than 10 minutes without trying it on an error.
Reproduced with the real main Worker bundle in `wrangler dev --local` against a fake Supabase that stalls: first place request 500 after 5 s, the next ones 500 in 0.05 s with no call leaving the isolate, `/empleos` 200. No log of the incident itself was available, so that the breaker was open at 06:33 is inferred.

**Change.** `src/lib/edge-cache/page-cache.ts` (rules in its header), `unavailable-page.ts` (light 503, Retry-After 30, house screen), `publicRpc` for `dir_place_public` (always live; the last good answer only when the database fails). Tests: `tests/e2e/edge-page-cache-rules.spec.ts` (with `public-rpc-core.ts`, the same rules without the server-only client).
A removed place stays removed: a clean 404/410 of the place marks its slug (no user agent, query, language or `/menu`); so does a clean 301/308 to another slug. An RSC navigation to a missing place answers 200 with the 404 only in its body (checked on test), so the read of the place leaves the mark itself (`gone-marks.ts`), whatever the request was: prefetches do not read the place. Every copy of the place or its menu that started rendering before the mark is dead. The mark is a time, so a republished place is kept again without reviving old variants. Marks live in one data center, so place copies and the kept `dir_place_public` answer stand in for a failure for at most 1 h (lists, `/` and the kept `dir_search` answer: 6 h; the mark lasts 12 h). The kept answer has its own mark.
Bugs stay visible: `X-CCR-Origin-Status` and `X-CCR-Origin-Supabase` (`failing`, `ok` = look for a bug, `unknown` = timeout) on copies and 503s, and a log line `[page-cache] origin failure` with the path (error when Supabase was fine). The Supabase part is per isolate, so another request's failure can label a bug as an outage.

| Same scenario | Before | After |
| --- | --- | --- |
| Place with a copy, database stalled | 500 | 200 from the copy (STALE-IF-ERROR) |
| Same place, visitor with cookies | 500 | 200 with the last known data (BYPASS, live render) |
| Place without a copy, ES and EN, with or without cookies | 500 | 503 with Retry-After and the house screen |
| `/restaurantes` | 200 (the list itself was not checked) | 200 from the copy |
| `/` | 200, 4 s to finish | 200 from the copy |
| Place removed, then a new outage | 404, then 500 | 404, then 503 (this run had a single variant; the other variants are covered by the spec) |

Also: a copy whose stylesheets or scripts are not in this Worker's assets (an earlier deploy) is never served, fresh or not.

## 12. Breaker lock-in and the home never kept (2026-11-30, test)

**Seen.** At 17:54 UTC four requests in a row on one isolate (alive about 12 s) failed in about 100 ms: its Supabase breaker was open. `/` answered MISS on every request (5.2 to 6.1 s at 14:58, 17:54, 17:59; 0.3 to 0.5 s at 18:00, still MISS), and places stayed STALE: their refresh was never kept either. Lists were kept (HIT).

**Why the home was never kept.** A page was kept only when no Supabase failure was stamped in its isolate while it rendered, and the stamp was isolate-wide. Every failure counted: one from another request, or from background work an earlier request left running (a stale `unstable_cache` revalidation that times out, say). Which call fails on test could not be read from here: the anon key cannot run these reads, and there is no observability access outside the deploy's tail step.

**Change.**
- `bounded-fetch.ts`: each failure is recorded in the request it belongs to (the per-request store of `gone-marks.ts`), with what failed (`timeout:rpc:<name>`, `503:table:<name>`, `out-of-time:home-places`…). The page cache keeps a page unless its own render failed.
- Pages that are not kept log `[page-cache] not kept {"path","what"}`. On the test Worker (`CCR_SERVER_TIMING=1`) the next answer for that address carries `X-CCR-Not-Kept`, and a copy or a 503 carries `X-CCR-Origin-Failed`; production only logs them.
- Breaker:
  - Only timeouts and 503/504/52x count (never a 500).
  - While open, nothing leaves the isolate.
  - After 30 s exactly one call probes while the others still fail at once. The probe owns that state until a deadline (timeout + 1 s), not until its `finally`: a probe that never settles cannot lock the isolate. Any answer, a 500 included, closes it; a timeout or 503/504/52x opens it again; a network error lets the next call probe.
- Cross-request caches. `searchProfessionalsUncached` catches a failure and returns `[]`, and `unstable_cache` kept that `[]` for 300 s, so every later home was "good" with an empty band. Every `unstable_cache` now goes through `cleanCache` (`clean-cache.ts`): a value computed while a Supabase failure was recorded in the request is returned to that request only, and is never stored. The root-layout catalogue's own R2 copy follows the same rule.
  - Audit: 15 cached readers. `companiesByProvince`, `prosByProvince`, `vehicleMakes`, the section filter stats, the work-hours index, the supply counts, the filter options, the AI assistant catalogue and the approved catalogue already throw on an error. `getZoneCoverage` throws on an empty result. Fixed: `searchProfessionalsUncached` (its catch also marks the render), the `servicios` professionals total (cached `null`), the search-suggestions categories (ignored `error`) and the catalogue's R2 copy (a 503 "schema cache" switched it to the reduced query). React `cache()` is per request; there are no module memos of data on public server pages.
- Tests: `tests/e2e/supabase-breaker-rules.spec.ts`, plus four cases in `edge-page-cache-rules.spec.ts`.

**Not proven.** If `/` stays MISS after this deploy, `X-CCR-Not-Kept` names the call that fails in its own render.
