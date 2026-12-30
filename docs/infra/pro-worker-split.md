# Split Workers: main and Pro (test only)

Approved by Isaac on 2026-11-29. The full analysis is in `docs/qa/carga-inmediata-2026-11-29.md`, sections 8 to 10.

**Update 2026-12-14:** there is now a third Worker, **aux** (`contratacr-aux-preview` on test). It serves the routes that draw no page: `/api/pro/*`, the social images (`…/opengraph-image`) and the two server PDFs. The same three-Worker split is ready for production, but only from the main branch. See `docs/infra/prod-worker-split.md`, in Spanish; where it differs from this page, that page is current.

**Update 2026-12-29:** «Mi negocio» is a panel of its own at `/dashboard/pro` (`src/components/pro/negocio-panel.tsx`). Mi panel no longer draws any business section, in any build: it only opens that address with a page load. The Pro Worker no longer carries Mi panel. The frame, the menu and the home are in the server's HTML; the sections (`negocio-secciones.tsx`) are drawn in the browser only, to keep the server bundle small. Where the text below says that a section of Mi panel is replaced by `OpenInProSpace`, that now applies only to a quote shown inside another screen.

## Why

Built as one Worker, test reached 59 MB (12.4 MB gzip). That is twice production (31 MB / 6.9 MB), and Cloudflare started a new isolate on every page request. That meant about 1 s before the first byte, plus 0.2-0.5 s of CPU per request.

Pro is about 40 % of the application code. With Pro in its own Worker:

| Worker | Upload | gzip |
| --- | --- | --- |
| Main (`contratacr-preview`) | 35 260 KiB | 7 383 KiB |
| Pro (`contratacr-pro-preview`) | 31 367 KiB | 6 593 KiB |
| Production (main branch), for reference | 31 053 KiB | 6 850 KiB |

## What each Worker serves on test.contratacr.com

The **Pro Worker** serves these paths:

- `/dashboard/pro` and everything under it, `/pro-preview` and everything under it, with or without the `/es` and `/en` prefixes;
- `/api/pro/*` (moved to the aux Worker on 2026-12-14);
- `/_pro/*`: the Pro build's own files. `next.config.ts` sets `assetPrefix: "/_pro"` when `NEXT_PUBLIC_CCR_WORKER=pro`, and `cloudflare-worker-pro.js` maps `/_pro/_next/...` to its assets.

The **main Worker** keeps the existing catch-all route `test.contratacr.com/*` and serves everything else. `/dashboard/profesional` and `/dashboard/proyectos` stay on it.

**Routing.** The main Worker forwards the Pro paths to the Pro Worker through the service binding `PRO_WORKER` (the `PRO_PATH` constant in `cloudflare-worker.js`).

- First design: zone routes for the Pro Worker. The CI token has no permission for Workers Routes on the zone ("No access", run 46359321804). A service binding needs no zone permission.
- The test deploy adds the binding to the runner's copy of `wrangler.jsonc`. Production and local runs have no binding, so nothing is forwarded there.
- The Pro Worker has no public URL (`workers_dev: false`).
- The extra hop costs very little: Cloudflare runs a bound Worker in the same location.

**Session.** Both Workers answer on the same host, so they share the session cookies (`sb-*-auth-token`), `NEXT_LOCALE` and consent. Both run the same middleware (authentication gate, MFA, Pro workspace gate, security headers).

**Secrets and crons.** Both Workers get the same runtime secrets. Only the main Worker runs the crons; `wrangler.pro.jsonc` has no `triggers`.

**Links between the two.** A link from one Worker to the other is a full page load: Next sees a different build and navigates as a normal document.

## How one codebase gives two bundles

All of this is CI-only, in `cloudflare-compatibility.yml`, and runs only when `EFFECTIVE_PRO_ENABLED` is true, which means the test Worker `contratacr-preview`.

1. After `npm ci`, the checkout is copied to `$RUNNER_TEMP/pro-build`. `node_modules` is hard-linked rather than copied.
2. **Main build.** `scripts/cloudflare/select-worker-routes.mjs main` deletes the Pro route folders from the checkout, and `NEXT_PUBLIC_CCR_WORKER=main` is exported. In that build, the Pro sections of Mi panel are replaced by `OpenInProSpace` (`src/components/pro/open-in-pro-space.tsx`). Those sections are ProWorkspace (agenda, clients, inventory, expenses, overview), ProTools and SalesWorkspace. Selecting the tab opens the same section at `/dashboard/pro?tab=...`, which the Pro Worker serves:
   - Mi panel's `pro` opens `pro_tools`.
   - `pro_social` has no Pro-space section, so it also opens `pro_tools`.
   - The other tab names are the same in both.

   A ProWorkspace shown inside another screen (connected quotes) becomes a link instead of a redirect. The switch is a written-out `process.env.NEXT_PUBLIC_CCR_WORKER === "main"` condition at each import site, so the bundler drops the `import()` and that code is not in the main Worker at all.
3. **Pro build.** In the copy, `select-worker-routes.mjs pro` deletes every route file outside the Pro paths and keeps the shared root, `[locale]` and dashboard layouts. It builds with `NEXT_PUBLIC_CCR_WORKER=pro`.
   - Type checking is skipped in that build, because files that import types from the deleted routes would not resolve. The same source is type-checked by the main and unsplit builds.
   - The guide-route check of `check-text-encoding.mjs` is also skipped there.
4. **Size guard.** `worker-size-budget.mjs` checks the main build against `test` and the Pro build against `test-pro`.
5. **Deploy order.** The Pro Worker is deployed first, then the main Worker with the `PRO_WORKER` binding. Secrets are synced to both.
6. **Smoke test.** "Split Workers (test): smoke both Workers" asks which Worker answered each path (Server-Timing `isolate;desc="main …"` or `"pro …"`) and checks that a `/_pro` file returns 200.

Where the split does not apply, nothing changes:

- local `next dev` and `next start`;
- the Pro Local and Regression suites;
- production.

Those all run the unsplit app with every route, and the variable is unset. Those suites therefore prove the source, not the split. The split is proven by the workflow smoke test and the live checks on test.

## How production would adopt it later

Only when Pro is launched in production, and with Isaac's OK. Nothing in this setup runs for `main` today.

1. Add `wrangler.pro.prod.jsonc` with the name `contratacr-pro`. In the production deploy, give the main Worker the `PRO_WORKER` binding to it.
2. Let the split steps run for the production target. Today they are gated on `EFFECTIVE_PRO_ENABLED`, which is false in production.
3. Add a `production-pro` size budget.
4. Do the first production deploy as a reviewed cutover:
   - deploy the Pro Worker;
   - deploy the pruned main Worker with the binding;
   - keep the previous main version ready for `wrangler rollback`.

## Rollback on test

- **Fastest:** `wrangler rollback --name contratacr-preview` (or Deployments → Rollback in the dashboard) to the version before the split change. The Pro and aux Workers can stay; nothing reaches them without the bindings.
- **By workflow:** the split steps key on `EFFECTIVE_SPLIT` (since 2026-12-14), not `EFFECTIVE_PRO_ENABLED`; forcing it to false for one run deploys an unsplit main Worker with no bindings, which serves everything again.
- **Note:** the `test` size budget (7 200 KiB since 2026-12-14) only fits the split main Worker. An unsplit test deploy needs about 11 200 KiB.
