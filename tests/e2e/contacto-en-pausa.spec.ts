import { expect, test } from "playwright/test";

// Mi panel while the contact of the professional rests (src/lib/contact/no-response.ts). It needs a local server started with
// NO_RESPONSE_RULES=1 and a professional session (E2E_PRO_STATE, a storage state file); without them it is skipped. The
// answers of /api/contact/active are replaced here: nothing is written. The rules themselves: tests/direct-chat/sin-respuesta.test.mjs.
const STATE = process.env.E2E_PRO_STATE;
test.skip(!STATE || process.env.NO_RESPONSE_RULES !== "1", "needs a local server with the rules on and a professional session");
test.use({ storageState: STATE });

for (const { path, title, button, done } of [
  { path: "/dashboard/profesional?mode=offer", title: "Su botón de contacto está en pausa", button: "Sigo activo", done: "Su contacto ya está activo" },
  { path: "/en/dashboard/profesional?mode=offer", title: "Your contact button is paused", button: "I'm still active", done: "Your contact is active" },
]) {
  test(`the professional sees the notice and brings the contact back: ${path}`, async ({ page }) => {
    let body: string | null = null, fail = true;
    await page.route("**/api/contact/active", async (route) => {
      if (route.request().method() === "GET") return route.fulfill({ json: { paused: true } });
      body = route.request().postData();
      if (fail) { fail = false; return route.fulfill({ status: 500, json: { error: "x" } }); }
      return route.fulfill({ json: { paused: false } });
    });
    await page.goto(path);
    const notice = page.locator("[data-contact-paused-notice]");
    await expect(notice).toContainText(title);
    await expect(notice).not.toContainText(/report|queja|complain|no respond/i);
    const box = await notice.boundingBox();
    expect(box!.x + box!.width).toBeLessThanOrEqual(page.viewportSize()!.width);

    await notice.getByRole("button", { name: button }).click();
    await expect(notice.getByRole("alert")).toBeVisible();
    await notice.getByRole("button", { name: button }).click();
    await expect(notice).toContainText(done);
    await expect(notice.getByRole("button", { name: button })).toHaveCount(0);
    expect(body, "the request never says whose contact it is").toBeNull();
  });
}

test("nothing is shown when the contact is active", async ({ page }) => {
  await page.route("**/api/contact/active", (route) => route.fulfill({ json: { paused: false } }));
  const asked = page.waitForResponse("**/api/contact/active");
  await page.goto("/dashboard/profesional?mode=offer");
  await asked;
  await expect(page.locator("[data-contact-paused-notice]")).toHaveCount(0);
});
