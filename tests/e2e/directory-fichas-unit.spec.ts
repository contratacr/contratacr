import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "playwright/test";
import { branchArea } from "../../src/lib/directory/place-features";
import { categoryLabel, hasCategoryLabel, priceItemName } from "../../src/lib/directory/price-compare";
import { tarjetaSocial } from "../../src/lib/seo/imagen-social";

// Directory pages, pure rules (no browser): names in both languages, area of a branch, share card.

test("every product category of the catalogue has its Spanish and English name", () => {
  const basket = readFileSync(path.join(__dirname, "../../scripts/directory/prices/basket.json"), "utf8");
  const categories = [...new Set([...basket.matchAll(/"category":\s*"([^"]+)"/g)].map((m) => m[1]!))];
  expect(categories.length).toBeGreaterThan(40);
  expect(categories.filter((c) => !hasCategoryLabel(c))).toEqual([]);
  expect(categoryLabel("alimento_para_gato", true)).toBe("Cat food");
  expect(categoryLabel("alimento_para_gato", false)).toBe("Alimento para gato");
});

test("the regulated fuels read in English on /en and stay as stored in Spanish", () => {
  expect(priceItemName({ slug: "fuel-super", name: "Gasolina súper (RON 95)" }, true)).toBe("Super gasoline (RON 95)");
  expect(priceItemName({ slug: "fuel-diesel", name: "Diésel" }, true)).toBe("Diesel");
  expect(priceItemName({ slug: "fuel-diesel", name: "Diésel" }, false)).toBe("Diésel");
  expect(priceItemName({ slug: "arroz-tio-pelon", name: "Arroz Tío Pelón" }, true)).toBe("Arroz Tío Pelón");
});

test("the area of a branch never repeats the same name in a row, and the province stays last", () => {
  expect(branchArea("San José, San José, San José")).toBe("San José");
  expect(branchArea("Liberia, Guanacaste")).toBe("Liberia, Guanacaste");
  expect(branchArea("Heredia, Heredia")).toBe("Heredia");
  expect(branchArea("")).toBe("");
});

test("directory screens carry the brand card when shared", () => {
  const card = tarjetaSocial("en", "Restaurants", "Restaurants in Costa Rica");
  expect(card.openGraph.images[0]!.url).toContain("/en/opengraph-image");
  expect(card.twitter.images).toHaveLength(1);
  expect(tarjetaSocial("es", "Restaurantes", "x", "/categorias/restaurantes").openGraph.images[0]!.url).toContain("/es/categorias/restaurantes/opengraph-image");
});
