import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test } from "playwright/test";
import { HOME_TILE_MAX, homeTileName } from "../../src/lib/data/home-tile-names";
import { categoryImageUrl } from "../../src/lib/data/category-images";
import { categoryMenu } from "../../src/lib/directory/group-tree";
import { PLACE_SECTIONS } from "../../src/lib/directory/place-verticals";
import { sectionPhotoId } from "../../src/lib/visuals/section-visuals";

// Home photo tiles (owner 2026-12-22): one line per name. Any category that has a photo can become a tile, so all are checked.
const CATALOGUE: { id: string; label: string; labelEn: string; groupId: string }[] = JSON.parse(readFileSync(path.join(__dirname, "../fixtures/catalogo-servicios.json"), "utf8"));
const names = new Map(CATALOGUE.map((c) => [c.id, c]));
const MENU = categoryMenu(CATALOGUE, PLACE_SECTIONS.map((s) => s.section));

test("every category that can be a home tile has a name of one line", () => {
  const long: string[] = [];
  for (const r of MENU.flatMap((h) => h.rows)) {
    if (r.type === "title" || r.key === "p-restaurantes" || r.key === "p-tiendas") continue;
    const filter = r.row.kind ?? r.row.cuisine;
    const id = r.type === "service" ? r.service : r.row.link ?? (filter ? `${r.section}:${filter}` : r.section);
    if (!(r.type === "service" ? categoryImageUrl(id) : sectionPhotoId(id))) continue;
    const es = r.type === "service" ? names.get(id)!.label : r.label.es, en = r.type === "service" ? names.get(id)!.labelEn : r.label.en;
    for (const n of [homeTileName(id, es, false), homeTileName(id, en, true)]) if (n.length > HOME_TILE_MAX) long.push(`${id}: ${n}`);
  }
  expect(long).toEqual([]);
});

test("no row of the menu says «Todas las…»", () => {
  expect(MENU.flatMap((h) => h.rows).filter((r) => r.type === "place" && /^(Tod[oa]s|All) /.test(r.label.es + r.label.en)).map((r) => r.key)).toEqual([]);
});
