// Client-side mirror of PRO_ENABLED (src/lib/pro/enabled.ts), for components that run in the browser (the server variable is not
// visible there). Build-time public variable NEXT_PUBLIC_PRO_ENABLED ('true' | 'false'); unset: ON in local development, OFF in any
// production build. UI only: every Pro API and page is still closed on the server by PRO_ENABLED (middleware, proApiAccess, per-route guards).
const PRO_UI_BUILD_ENABLED=process.env.NEXT_PUBLIC_PRO_ENABLED==='true'||(process.env.NEXT_PUBLIC_PRO_ENABLED!=='false'&&process.env.NODE_ENV==='development');
// Mirror of PRO_ACCESS (owner 2026-12-14): NEXT_PUBLIC_PRO_ACCESS ('all' | 'admins'); unset: 'all' in development, 'admins' in
// any production build (fail closed, same rule as the server). In 'admins' mode Pro UI in public pages stays hidden for everyone,
// and only the Pro space itself (Mi panel's «Administrar mi negocio», reached through the /api/pro/access probe) can show it.
const PRO_UI_ADMINS_ONLY=process.env.NEXT_PUBLIC_PRO_ACCESS==='admins'||(process.env.NEXT_PUBLIC_PRO_ACCESS!=='all'&&process.env.NODE_ENV!=='development');
/** Pro UI shown to everyone (public pages, menus, client views). Off when Pro is off or open to admins only. */
export const PRO_UI_ENABLED=PRO_UI_BUILD_ENABLED&&!PRO_UI_ADMINS_ONLY;
/** Pro UI that waits for the server's /api/pro/access answer (the «Administrar mi negocio» row, the project handoff) or that
 *  only renders inside the server-gated Pro space. On whenever Pro is built in, in either access mode. */
export const PRO_UI_GATED=PRO_UI_BUILD_ENABLED;
// Client mirror of PRO_DEMO_ENABLED (src/lib/pro/demo.ts): NEXT_PUBLIC_PRO_DEMO_ENABLED='true' only in the test build. Never on by default.
export const PRO_DEMO_UI_ENABLED=PRO_UI_ENABLED&&process.env.NEXT_PUBLIC_PRO_DEMO_ENABLED==='true';
