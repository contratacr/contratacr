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
