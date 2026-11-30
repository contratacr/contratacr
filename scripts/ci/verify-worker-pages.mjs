// Run against the actual Worker runtime, not Next's Node development server.
// RSC rendering failures may be streamed with HTTP 200 and an error digest.
const base = process.argv[2] || 'http://127.0.0.1:8788';
const routes = ['/solicitudes', '/empleos', '/promociones', '/en/solicitudes', '/en/empleos', '/en/promociones', '/profesionales', '/login'];
let ready = false;
for (let attempt = 0; attempt < 30; attempt++) {
  try {
    await fetch(new URL('/robots.txt', base), { signal: AbortSignal.timeout(2000) });
    ready = true;
    break;
  } catch { await new Promise(resolve => setTimeout(resolve, 1000)); }
}
if (!ready) throw new Error('Worker did not become ready');
let failures = 0;
for (const route of routes) {
  const response = await fetch(new URL(route, base), { signal: AbortSignal.timeout(20000), headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1' } });
  const html = await response.text();
  const failed = !response.ok || html.includes(':E{') || !/<title>[^<]+<\/title>/u.test(html);
  console.log(`${failed ? 'FAIL' : 'PASS'} ${route}: HTTP ${response.status}, server render ${html.includes(':E{') ? 'failed' : 'ok'}`);
  if (failed) failures++;
}
// Place pages (2026-11-30: a change to their read answered 503 on every place). A real place from the section list, in Spanish
// and English, must render; a slug that does not exist must stay a 404 (never a 503 or a 500).
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15' };
const list = await fetch(new URL('/restaurantes', base), { signal: AbortSignal.timeout(20000), headers: UA });
const slug = (await list.text()).match(/\/negocios\/([a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9]))["?#/]/u)?.[1];
if (!slug) { console.log(`FAIL /restaurantes: HTTP ${list.status}, no place link to check`); failures++; }
for (const [route, expected] of [...(slug ? [[`/negocios/${slug}`, 200], [`/en/negocios/${slug}`, 200]] : []), ['/negocios/zz-lugar-que-no-existe-smoke', 404]]) {
  const response = await fetch(new URL(route, base), { signal: AbortSignal.timeout(20000), headers: UA, redirect: 'manual' });
  const html = await response.text();
  const failed = response.status !== expected || (expected === 200 && (html.includes(':E{') || !/<title>[^<]+<\/title>/u.test(html)));
  console.log(`${failed ? 'FAIL' : 'PASS'} ${route}: HTTP ${response.status} (expected ${expected}), origin ${response.headers.get('x-ccr-origin-status') ?? '-'}/${response.headers.get('x-ccr-origin-supabase') ?? '-'}`);
  if (failed) failures++;
}
if (failures) throw new Error(`${failures} Worker pages failed server rendering`);
