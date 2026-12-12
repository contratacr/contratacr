"use client";
// Mi panel lives in mi-panel.tsx (not a route file), so the Pro Worker on test can draw it at /dashboard/pro in the
// browser only, without carrying it in its server bundle (scripts/cloudflare/select-worker-routes.mjs, size budget).
export { default } from "./mi-panel";
