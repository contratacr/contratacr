import { expect, test, type Page } from "playwright/test";
import { expectNoHorizontalOverflow, gotoOK, waitForInteractivePage } from "./helpers";
import { local } from "./pro-round2-fixture";
import { dirDb, hideSeededPlaces, label, seedPlace } from "./pro-dir-fixture";

// Owner 2026-12-26: «si una persona quiere buscar solo panaderías, quiere buscar panaderías, no lo demás». On screen: what is
// written opens one category, and the header, the count, the tab, the cards and «Tipo» all say that one name.
test.afterEach(() => hideSeededPlaces());

const SHOPS = [["cafe", "Cafetería"], ["bakery", "Panadería"], ["bar", "Bar"], ["ice_cream", "Heladería"], ["pastry", "Pastelería"]] as const;
const items = (page: Page) => page.locator("[data-search-item]");

test("cada categoría abre sola, con su nombre en toda la pantalla", async ({ page }, info) => {
  test.setTimeout(420_000);
  local(info.project.use.baseURL);
  const db = dirDb(), tag = label(), phone = (page.viewportSize()?.width ?? 1280) < 1024, at = "province=Alajuela&canton=Atenas";
  const add = (key: string, vertical: "cafe_bar" | "beauty", kind: string, name: string) =>
    seedPlace(db, { slug: `e2e-ind-${key.replace("_", "-")}-${tag}`, vertical, name, adminArea1: "Alajuela", adminArea2: "Atenas", locality: "Atenas", attributes: { kind } });
  for (const [kind, name] of SHOPS) await add(kind, "cafe_bar", kind, `E2E ${name} ${tag}`);
  await add("barber", "beauty", "hairdresser", `E2E Barbería ${tag}`);
  await add("salon", "beauty", "hairdresser", `E2E Salón ${tag}`);
  const mine = (key: string) => page.locator(`[data-search-item="p:e2e-ind-${key.replace("_", "-")}-${tag}"]`);
  const shot = (name: string) => (process.env.CAPTURAS ? page.screenshot({ path: `${process.env.CAPTURAS}/${phone ? "tel" : "pc"}-${name}.png` }) : null);

  for (const [url, key, one, many] of [
    [`/cafes?kind=bakery&${at}`, "bakery", "panadería", "Panaderías"],
    [`/cafes?kind=cafe&${at}`, "cafe", "cafetería", "Cafeterías"],
    [`/cafes?kind=bar&${at}`, "bar", "bar", "Bares"],
    [`/belleza?q=barber&${at}`, "barber", "barbería", "Barberías"],
  ] as const) {
    await gotoOK(page, url);
    await expect(mine(key)).toBeVisible();
    for (const [other] of SHOPS) if (other !== key) await expect(mine(other)).toHaveCount(0);
    await expect(mine("salon")).toHaveCount(0);
    await expect(page).toHaveTitle(new RegExp(`^${many} en Atenas`));
    const n = await items(page).count();
    await expect(page.locator("body")).toContainText(new RegExp(`${n} ${n === 1 ? one : many.toLowerCase()} en Atenas`, "i"));
    // The card says what the place is, never the name of the page that mixes several.
    await expect(mine(key).locator("[data-place-kind]").filter({ visible: true }).first()).toHaveText(new RegExp(`^(?: · )?${one}$`, "i"));
    await expect(page.locator("main")).not.toContainText("Cafeterías, panaderías y bares");
    if (phone) await expect(page.locator("body")).toContainText(many);
    await expectNoHorizontalOverflow(page);
    await shot(key);
  }
  // «Tipo» offers them one by one.
  await gotoOK(page, `/cafes?${at}`);
  const panel = phone ? page.locator("[data-chip-sheet]") : page.locator("[data-results-sidebar] [data-filters-sidebar]");
  if (phone) await expect(async () => {
    if (!(await panel.isVisible())) await page.locator('[data-chip-row="places"] [data-chip="filters"]').filter({ visible: true }).first().click();
    await expect(panel).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 30_000 });
  for (const [kind, name] of [["cafe", "Cafeterías"], ["bakery", "Panaderías"], ["bar", "Bares"], ["ice_cream", "Heladerías"], ["pastry", "Pastelerías"]] as const)
    await expect(panel.locator(`[data-filter-group="kind"] [data-chip="kind-${kind}"]`)).toContainText(name);
  await shot("tipo");
  // An old address still opens, with the types it asked for.
  await gotoOK(page, `/cafes?kind=bakery,pastry,ice_cream&${at}`);
  await expect(mine("bakery")).toBeVisible();
  await expect(mine("bar")).toHaveCount(0);
  // A text link with the place written in it: the results screen keeps to the bakeries too.
  await gotoOK(page, `/buscar?q=${encodeURIComponent("panadería en Atenas")}`);
  await expect(page.locator("body")).toContainText(/panaderías? en Atenas/i);
  await expect(page.locator("body")).not.toContainText(`E2E Bar ${tag}`);
  await shot("buscar");
});

test("escribir la palabra en el buscador lleva a su categoría", async ({ page }, info) => {
  test.setTimeout(300_000);
  local(info.project.use.baseURL);
  const db = dirDb(), tag = label();
  await seedPlace(db, { slug: `e2e-pan-${tag}`, vertical: "cafe_bar", name: `E2E Pan ${tag}`, adminArea1: "Alajuela", adminArea2: "Atenas", locality: "Atenas", attributes: { kind: "bakery" } });
  await gotoOK(page, "/cafes?kind=bar");
  await waitForInteractivePage(page);
  const phone = (page.viewportSize()?.width ?? 1280) < 1024;
  const field = phone
    ? page.locator('input[aria-controls="native-service-suggestions"]:visible, input[role="combobox"]:visible').first()
    : page.locator('input[role="combobox"]:visible').first();
  if (phone) await expect(async () => {
    if (!(await field.isVisible())) await page.getByText("Bares", { exact: true }).filter({ visible: true }).first().click();
    await expect(field).toBeVisible({ timeout: 2000 });
  }).toPass({ timeout: 45_000 });
  else await expect(field).toHaveValue("Bares"); // the field names the category on screen
  await field.fill("panaderia");
  await field.press("Enter");
  await expect(page).toHaveURL(/\/cafes\?(?:.*&)?kind=bakery/, { timeout: 60_000 });
});
