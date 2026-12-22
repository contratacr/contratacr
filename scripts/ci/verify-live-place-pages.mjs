// Place pages on a deployed site (2026-11-30: every place on test answered 503 for about a minute). Runs after the test
// deploy, against the live URL: the pre-deploy Worker smoke has no database key, so it cannot render a place.
// A real place (from the directory search), in Spanish and English, must answer 200 with a title and no server-render error; a
// slug that does not exist must answer 404 (never 503 or 500). Retries a few times while the new version propagates.
const base = process.argv[2] || 'https://test.contratacr.com';
const attempts = Number(process.env.LIVE_PLACE_ATTEMPTS || 6);
const pause = Number(process.env.LIVE_PLACE_PAUSE_MS || 10000);
const UA = { 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15 ContrataCR-deploy-check' };
const fresh = () => `ccr-check=${Date.now()}`; // its own cache key: a fresh render, never an earlier copy

async function round() {
  const results = [];
  // A real published place: the first restaurant of the public directory search (the section page loads its list in the browser).
  const list = await fetch(new URL('/api/directorio/search?vertical=restaurantes', base), { signal: AbortSignal.timeout(20000), headers: UA });
  const body = await list.json().catch(() => null);
  const slug = body?.items?.find((item) => item?.kind === 'place' && /^[a-z0-9](?:[a-z0-9-]{1,78}[a-z0-9])$/u.test(item.slug ?? ''))?.slug;
  if (!slug) results.push({ route: '/api/directorio/search', ok: false, detail: `HTTP ${list.status}, no place to check, reason: ${body?.reason ?? '-'}` });
  const checks = [...(slug ? [[`/negocios/${slug}`, 200], [`/en/negocios/${slug}`, 200]] : []), ['/negocios/zz-lugar-que-no-existe-check', 404]];
  for (const [route, expected] of checks) {
    const response = await fetch(new URL(`${route}?${fresh()}`, base), { signal: AbortSignal.timeout(20000), headers: UA, redirect: 'manual' });
    const html = await response.text();
    const ok = response.status === expected && (expected !== 200 || (!html.includes(':E{') && /<title>[^<]+<\/title>/u.test(html)));
    results.push({ route, ok, detail: `HTTP ${response.status} (expected ${expected}), edge ${response.headers.get('x-ccr-edge-cache') ?? '-'}, origin ${response.headers.get('x-ccr-origin-status') ?? '-'}/${response.headers.get('x-ccr-origin-supabase') ?? '-'}${ok ? '' : `, failed: ${response.headers.get('x-ccr-origin-failed') ?? '-'}, reads: ${response.headers.get('x-ccr-reads') ?? '-'}`}` });
  }
  return results;
}

let last = [];
for (let attempt = 1; attempt <= attempts; attempt++) {
  try { last = await round(); } catch (error) { last = [{ route: '(request)', ok: false, detail: String(error?.message ?? error) }]; }
  for (const r of last) console.log(`${r.ok ? 'PASS' : 'FAIL'} ${r.route}: ${r.detail}${attempt > 1 ? ` (attempt ${attempt})` : ''}`);
  if (last.every((r) => r.ok)) process.exit(0);
  if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, pause));
}
console.error(`::error::place pages on ${base} failed after ${attempts} attempts`);
process.exit(1);
