import { test, expect } from "playwright/test";
import { gotoOK, expectNoHorizontalOverflow, waitForInteractivePage } from "./helpers";

test("native home shows its last section even if scroll observers never fire", async ({ page, context }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await context.addCookies([{ name: "ccr_platform", value: "native", url: test.info().project.use.baseURL as string }]);
  await page.addInitScript(() => {
    localStorage.setItem("ccr:native-first-run-onboarding:v12", "1");
    const runtime: Record<string, unknown> = { isNativePlatform: () => true };
    Object.defineProperty(window, "Capacitor", {
      configurable: true,
      get: () => runtime,
      set: (value) => {
        if (value && typeof value === "object") Object.assign(runtime, value);
        runtime.isNativePlatform = () => true;
      },
    });
    // Reproduce a suspended WebView that does not deliver scroll intersections.
    window.IntersectionObserver = class {
      observe() {} unobserve() {} disconnect() {} takeRecords() { return []; }
      root = null; rootMargin = "0px"; thresholds = [0];
    } as unknown as typeof IntersectionObserver;
  });
  await gotoOK(page, "/");
  // The end of the home is «Así funciona» since the province map left it (owner 2026-12-22, 81a6c77c): the zones are chosen in the
  // search itself. What this guards is the same: nothing down there waits for a scroll observer to be seen or tapped.
  const end = page.locator(".ccr-fin-de-portada");
  await end.scrollIntoViewIfNeeded();
  const heading = end.getByRole("heading", { name: /^Así funciona/ });
  await expect(heading).toBeVisible();
  const invisibleAncestors = (el: Element) => {
    for (let node: Element | null = el; node; node = node.parentElement) {
      if (getComputedStyle(node).opacity === "0") return true;
    }
    return false;
  };
  expect(await heading.evaluate(invisibleAncestors)).toBe(false);
  await waitForInteractivePage(page);
  // Phones show the four sections as tabs; wider screens, as buttons with their sentence.
  const section = (name: RegExp) => end.getByRole("tab", { name }).or(end.getByRole("button", { name })).filter({ visible: true });
  for (const name of [/^(Servicios$|Busque servicios)/, /^(Solicitudes$|Publique su solicitud)/, /^Promociones/, /^Empleos/]) {
    const tab = section(name);
    await expect(tab).toBeVisible();
    expect(await tab.evaluate(invisibleAncestors)).toBe(false);
  }
  await section(/^(Solicitudes$|Publique su solicitud)/).click();
  const finalControl = end.getByRole("link", { name: "Publicar una solicitud", exact: true }).filter({ visible: true });
  await finalControl.scrollIntoViewIfNeeded();
  await expect(finalControl).toBeVisible();
  await expect.poll(() => finalControl.evaluate((el) => {
    const rect = el.getBoundingClientRect();
    return el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
  })).toBe(true);
  await expectNoHorizontalOverflow(page);
});
