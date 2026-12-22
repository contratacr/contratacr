import { test, expect } from "playwright/test";
import { build } from "esbuild";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { NextRequest } from "next/server";

let temporary: string;
let middleware: (request: NextRequest) => Promise<Response>;
test.beforeAll(async () => {
  temporary = mkdtempSync(join(process.cwd(), '.tmp-share-locale-'));
  const file = join(temporary, 'middleware.cjs');
  await build({ entryPoints:['src/middleware.ts'], outfile:file, bundle:true, platform:'node', format:'cjs', external:['next/*','react','react-dom','@supabase/ssr'], tsconfig:'tsconfig.json' });
  middleware = createRequire(join(process.cwd(), 'package.json'))(file).middleware;
});
test.afterAll(() => { if (temporary) rmSync(temporary, {recursive:true,force:true}); });

for (const path of ['/isaac-alberto-sanchez-monge?tab=resenas', '/@isaac-alberto-sanchez-monge', '/e/abcd1234', '/p/abcd1234', '/o/abcd1234']) {
  test(`shared ${path} stays Spanish with English browser and saved locale`, async () => {
    const response = await middleware(new NextRequest(`https://contratacr.com${path}`, { headers: { 'accept-language':'en-US,en;q=0.9', cookie:'NEXT_LOCALE=en; ccr_locale_elegido=1' } }));
    const target = new URL(response.headers.get('x-middleware-rewrite')!);
    expect(target.pathname).toMatch(/^\/es\//);
    expect(response.headers.get('x-middleware-request-x-next-intl-locale')).toBe('es');
    expect(target.search).toBe(new URL(`https://contratacr.com${path}`).search);
  });
}

test('explicit English profile keeps English metadata routing', async () => {
  const request = new NextRequest('https://contratacr.com/en/profesionales/isaac-sanchez-monge-12345678', { headers:{'accept-language':'es-CR'} });
  const response = await middleware(request);
  expect(request.headers.get('x-ccr-locale')).toBe('en');
  expect(response.headers.get('location')).toBeNull();
  expect(response.status).toBe(200);
});

// QA 2026-12-22: an English search is served by an internal rewrite, which did not carry the language the root layout reads:
// the HTML said <html lang="es"> over English content.
for (const [path, locale] of [['/en/profesionales/electricidad', 'en'], ['/en/profesionales', 'en'], ['/profesionales/electricidad', 'es']] as const) {
  test(`rewritten search ${path} is served marked as ${locale}`, async () => {
    const response = await middleware(new NextRequest(`https://contratacr.com${path}`));
    expect(response.headers.get('x-middleware-rewrite')).toContain(`/${locale}/buscar`);
    expect(response.headers.get('x-middleware-request-x-ccr-locale')).toBe(locale);
  });
}

// Launch fixes (2026-11-17): the URL locale wins. An English visit cookie no longer sends
// unprefixed (Spanish) addresses to /en/…; the document navigation renders Spanish and
// rewrites the visit cookie to Spanish.
for (const path of ['/dashboard/pro?tab=pro_social', '/dashboard/pro/trabajo/00000000-0000-4000-8000-000000000000/bids', '/profesionales', '/como-funciona']) {
  test(`unprefixed ${path} stays Spanish after an English visit`, async () => {
    const request = new NextRequest(`https://contratacr.com${path}`, { headers: { 'accept-language':'en-US,en;q=0.9', 'sec-fetch-dest':'document', cookie:'NEXT_LOCALE=en' } });
    const response = await middleware(request);
    // With PRO_ENABLED off (the launch default) Pro pages are rewritten to the Spanish
    // "not available" page before any locale rule, so no cookie is written.
    const proOff = response.headers.get('x-middleware-rewrite');
    if (path.startsWith('/dashboard/pro') && proOff && new URL(proOff).pathname.endsWith('/pro-no-disponible')) {
      expect(new URL(proOff).pathname).toBe('/es/pro-no-disponible');
      return;
    }
    const location = response.headers.get('location');
    if (location) expect(new URL(location).pathname).not.toMatch(/^\/en(\/|$)/);
    else {
      const rewrite = response.headers.get('x-middleware-rewrite');
      if (rewrite) expect(new URL(rewrite).pathname).toMatch(/^\/es(\/|$)/);
      else expect(request.headers.get('x-ccr-locale')).toBe('es');
    }
    if (!path.startsWith('/profesionales')) expect(response.headers.get('set-cookie') ?? '').toMatch(/NEXT_LOCALE=es/);
  });
}

test('explicit /en address still renders English with a Spanish cookie', async () => {
  const request = new NextRequest('https://contratacr.com/en/como-funciona', { headers: { 'sec-fetch-dest':'document', cookie:'NEXT_LOCALE=es' } });
  const response = await middleware(request);
  expect(response.headers.get('location')).toBeNull();
  expect(request.headers.get('x-ccr-locale')).toBe('en');
});
