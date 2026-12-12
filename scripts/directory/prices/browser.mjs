// Renders a public search page in a plain headless browser (default settings, no stealth, no login, no stored cookies)
// and reads the JSON the page itself loads. Used for stores whose prices only arrive through the site's own search
// call (Auto Mercado, PriceSmart): ContrataCR never calls those search services directly nor keeps their site keys.
import { BlockedError, WindowClosedError, detectBlock, insideCollectionWindow, DEFAULT_GAP_MS } from './lib.mjs';

export async function openBrowserSession(store, { gapMs = DEFAULT_GAP_MS * 2, ignoreWindow = false } = {}) {
  const { chromium } = await import('playwright');
  const browser = await chromium.launch({ headless: true });
  let last = 0;
  async function capture(url, responseMatch, { timeoutMs = 25000 } = {}) {
    if (!ignoreWindow && !insideCollectionWindow()) throw new WindowClosedError();
    const wait = last + gapMs - Date.now();
    if (last && wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    const ctx = await browser.newContext({ locale: 'es-CR' });
    try {
      const page = await ctx.newPage();
      const bodies = [];
      page.on('response', async (r) => {
        if (!responseMatch.test(r.url())) return;
        try { bodies.push(await r.json()); } catch { /* not JSON */ }
      });
      const resp = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 45000 });
      const status = resp?.status() ?? 0;
      const head = await page.content();
      const why = detectBlock(status, head);
      if (why) throw new BlockedError(store, why);
      const until = Date.now() + timeoutMs;
      while (!bodies.length && Date.now() < until) await page.waitForTimeout(500);
      await page.waitForTimeout(1000);
      const after = detectBlock(200, await page.content());
      if (after) throw new BlockedError(store, after);
      return bodies;
    } finally { await ctx.close(); }
  }
  return { capture, close: () => browser.close() };
}
