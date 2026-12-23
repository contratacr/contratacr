import { expect, test } from "playwright/test";
import { fullListHref, sectionSearchText } from "../../src/lib/directory/full-list-link";
import { recibePropuesta } from "../../src/lib/projects/solicitud-view";
import { listaAbierta } from "../../src/lib/modal-focus";

const params = (href: string) => new URLSearchParams(href.split("?")[1]);

test("«Ver los N resultados» keeps the typed text and opens the list", () => {
  const p = params(fullListHref("restaurantes", "restaurante", {}));
  expect(p.get("q")).toBe("restaurante");
  expect(p.get("vista")).toBe("lista");
  expect(sectionSearchText("restaurantes", "restaurante")).toBe("");
});

test("«Ver los N resultados» carries the filters that are on, and only those", () => {
  const p = params(fullListHref("restaurantes", "pizza", {}, { openNow: "1", kind: undefined }));
  expect(p.get("q")).toBe("pizza");
  expect(p.get("openNow")).toBe("1");
  expect(p.has("kind")).toBe(false);
});

test("a proposal can be sent or changed only while the request is open and it was not answered", () => {
  const own = (status: string) => ({ status }) as never;
  expect(recibePropuesta({ status: "open", own: null })).toBe(true);
  expect(recibePropuesta({ status: "open", own: own("pending") })).toBe(true);
  expect(recibePropuesta({ status: "open", own: own("accepted") })).toBe(false);
  expect(recibePropuesta({ status: "open", own: own("declined") })).toBe(false);
  expect(recibePropuesta({ status: "closed", own: own("pending") })).toBe(false);
});

test("Escape belongs to an open list, not to the window behind it", async ({ page }) => {
  await page.setContent('<div role="dialog"><button aria-haspopup="listbox" aria-expanded="true">x</button></div>');
  const abierta = () => page.evaluate(`(${listaAbierta.toString()})(document)`);
  expect(await abierta()).toBe(true);
  await page.evaluate(() => document.querySelector("button")!.setAttribute("aria-expanded", "false"));
  expect(await abierta()).toBe(false);
});
