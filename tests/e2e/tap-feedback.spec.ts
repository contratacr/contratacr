import { expect, test } from "playwright/test";
import { build } from "esbuild";

// QA 2026-12-22: the blue loading bar ran for 8 seconds after a tap that opened something on the same screen (the search tab of
// the app, a map pin on a phone). It must still run at once for a link that travels, even though <Link> prevents the default.
test("@contract the loading bar runs for links that travel, not for the ones that open something here", async ({ browser }) => {
  const bundle = (await build({
    stdin: { resolveDir: process.cwd(), loader: "tsx", contents: `import React from 'react';import{createRoot}from'react-dom/client';import{TapFeedback}from'./src/components/layout/tap-feedback';
      const stay=(e)=>e.preventDefault();
      createRoot(document.getElementById('root')).render(<><TapFeedback/><a id="link" href="/servicios" onClick={stay}>Link</a><a id="search" data-no-tap-bar="" href="/profesionales" onClick={stay}>Search</a><a id="pin" className="ccr-pin" href="/negocios/x" onClick={stay}>Pin</a></>);` },
    bundle: true, write: false, format: "iife", platform: "browser", jsx: "automatic", define: { "process.env.NODE_ENV": '"production"' },
    plugins: [{ name: "features", setup(b) {
      b.onResolve({ filter: /^@\/components\/site-features$/ }, () => ({ path: "features", namespace: "mock" }));
      b.onLoad({ filter: /.*/, namespace: "mock" }, () => ({ contents: `const f={directorySections:["restaurantes"]};export const useSiteFeatures=()=>f;` }));
    } }],
  })).outputFiles[0].text;
  for (const phone of [true, false]) {
    const context = await browser.newContext(phone ? { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true } : { viewport: { width: 1280, height: 800 }, hasTouch: false, isMobile: false });
    const page = await context.newPage();
    await page.route("**/tap-harness", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: `<!doctype html><meta charset="utf-8"><div id="root"></div>` }));
    // One page per tap: a bar left by an earlier tap says nothing about the next one.
    for (const [id, bar] of [["link", 1], ["search", 0], ["pin", phone ? 0 : 1]] as const) {
      await page.goto("http://127.0.0.1:3997/tap-harness");
      await page.addScriptTag({ content: bundle });
      await page.locator(`#${id}`).click();
      await page.waitForTimeout(150);
      await expect(page.locator(".ccr-tap-bar"), `${id} ${phone ? "phone" : "computer"}`).toHaveCount(bar);
    }
    await context.close();
  }
});
