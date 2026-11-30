# Split Workers: main and Pro (test only)

Approved by Isaac on 2026-11-29. The full analysis is in `docs/qa/carga-inmediata-2026-11-29.md`, sections 8 to 10.

## Why

Built as one Worker, test reached 59 MB (12.4 MB gzip). That is twice production (31 MB / 6.9 MB), and Cloudflare started a new isolate on every page request. That meant about 1 s before the first byte, plus 0.2-0.5 s of CPU per request.

Pro is about 40 % of the application code. With Pro in its own Worker:

| Worker | Upload | gzip |
| --- | --- | --- |
| Main (`contratacr-preview`) | 35 260 KiB | 7 383 KiB |
| Pro (`contratacr-pro-preview`) | 31 367 KiB | 6 593 KiB |
| Production (main branch), for reference | 31 053 KiB | 6 850 KiB |

## What each Worker serves on test.contratacr.com

The **Pro Worker** serves these paths. They are listed as routes in `wrangler.pro.jsonc`:

- `/dashboard/pro` and `/dashboard/pro/*`, each with and without the `/es` and `/en` prefixes. The bare path is listed exactly, plus the `/*` form, so that `/dashboard/profesional` stays on the main Worker. A pattern like `dashboard/pro*` would also match `/dashboard/profesional`.
- `/pro-preview` and `/pro-preview/*`, with and without the same prefixes.
- `/api/pro/*`
- `/_pro/*`: the Pro build's own files. `next.config.ts` sets `assetPrefix: "/_pro"` when `NEXT_PUBLIC_CCR_WORKER=pro`, and `cloudflare-worker-pro.js` maps `/_pro/_next/...` to its assets.

The **main Worker** serves everything else, through the existing route `test.contratacr.com/*`. A more specific route always wins over that catch-all.

- **Session:** both Workers are on the same host, so they share the session cookies (`sb-*-auth-token`), `NEXT_LOCALE` and consent. Both run the same middleware, with its authentication gate, MFA, Pro workspace gate and security headers.
- **Runtime secrets:** both Workers get the same secrets.
- **Crons:** only the main Worker runs them. `wrangler.pro.jsonc` has no `triggers`.
- **Moving between Workers:** a link from one to the other is a full page load. Next sees a different build and navigates as a normal document.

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
5. **Deploy order.** The Pro Worker is deployed first, with its routes, then the main Worker. Secrets are synced to both.
6. **Smoke test.** "Split Workers (test): smoke both Workers" asks which Worker answered each path (Server-Timing `isolate;desc="main …"` or `"pro …"`), checks that a `/_pro` file returns 200, and lists the zone's test routes.

Where the split does not apply, nothing changes:

- local `next dev` and `next start`;
- the Pro Local and Regression suites;
- production.

Those all run the unsplit app with every route, and the variable is unset. Those suites therefore prove the source, not the split. The split is proven by the workflow smoke test and the live checks on test.

## How production would adopt it later

Only when Pro is launched in production, and with Isaac's OK. Nothing in this setup runs for `main` today.

1. Add `wrangler.pro.prod.jsonc` with the name `contratacr-pro` and the same routes on `contratacr.com` and `www.contratacr.com`.
2. Let the split steps run for the production target. Today they are gated on `EFFECTIVE_PRO_ENABLED`, which is false in production.
3. Add a `production-pro` size budget.
4. Do the first production deploy as a reviewed cutover:
   - deploy the Pro Worker and check it under its `workers.dev` URL;
   - add the routes;
   - deploy the pruned main Worker;
   - keep the previous main version ready for `wrangler rollback`.

## Rollback on test

- **Fast:** delete the Pro routes, either in the dashboard or with `wrangler deploy -c wrangler.pro.jsonc` after removing them. Then re-run the Cloudflare workflow with the split steps off by unsetting `EFFECTIVE_PRO_ENABLED` for the run. The main Worker then serves everything again.
- **Note:** the `test` size budget (7 700 KiB) only fits the split main Worker. An unsplit test deploy needs the old budget (11 200 KiB) back.
