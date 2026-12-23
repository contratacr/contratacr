import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";

const out = await build({ entryPoints: ["src/lib/robot-brake.ts"], bundle: true, write: false, format: "esm" });
const { brakeRobot } = await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString("base64")}`);

const visit = async (agent, path = "/negocios/soda", limiter) => (await brakeRobot(new Request(`https://contratacr.com${path}`, { headers: { "user-agent": agent } }), limiter))?.status ?? "pasa";
const full = { limit: async () => ({ success: false }) };
const META = "Mozilla/5.0 (Windows NT 10.0) Chrome/159.0.0.0 Safari/537.36 (compatible; meta-externalads/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler))";

test("people, search engines and link previews are never slowed down", async () => {
  for (const agent of [
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 ContrataCRMic/1",
    "Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 [FBAN/FBIOS;FBAV/500.0]",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/159.0.0.0 Safari/537.36",
    "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)", "Mozilla/5.0 (compatible; bingbot/2.0)",
    "facebookexternalhit/1.1 (+http://www.facebook.com/externalhit_uatext.php)", "WhatsApp/2.24", "",
  ]) assert.equal(await visit(agent, "/profesionales?q=pintor", full), "pasa", agent);
});
test("SEO tools are refused", async () => assert.equal(await visit("Mozilla/5.0 (compatible; AhrefsBot/7.0)"), 403));
test("heavy robots: a few pages a minute, never filters", async () => {
  assert.equal(await visit(META, "/negocios/soda", { limit: async () => ({ success: true }) }), "pasa");
  assert.equal(await visit(META, "/negocios/soda", full), 429);
  assert.equal(await visit(META, "/restaurantes?radiusKm=3"), 429);
  assert.equal(await visit(META, "/negocios/soda?utm_source=facebook&fbclid=abc", { limit: async () => ({ success: true }) }), "pasa");
  assert.equal(await visit("Mozilla/5.0 (compatible; PerplexityBot/1.0)", "/negocios/soda", full), 429);
});
test("robots can always read their rules and the site map", async () => {
  for (const path of ["/robots.txt", "/sitemap.xml", "/sitemap-directorio/sitemap/restaurantes.xml"]) assert.equal(await visit(META, path, full), "pasa");
});
