import { readFileSync } from "node:fs";
import { expect, test } from "playwright/test";
import { facetsFromCopy, type D1Database } from "../../src/lib/directory/d1/read";
import { feedFacets, type FeedItem } from "../../src/lib/marketplace/feed";
import { opcionesUtiles } from "../../src/lib/marketplace/filtros-por-volumen";
import { opcionesDeResultados } from "../../src/lib/search/opciones-de-filtro";

// Dueño, 22-dic-2026: un filtro solo ofrece lo que tiene resultados y cambia la lista. Pura lógica: sin servidor ni base.
const NOW = Date.parse("2026-12-22T18:00:00Z");
const daysAgo = (n: number) => new Date(NOW - n * 86_400_000).toISOString();
const job = (id: string, x: Record<string, unknown>) => ({ id, title: id, description: "", created_at: daysAgo(2), location_label: "Heredia, Heredia", service_category_id: "limpieza", employment_type: "full_time", workplace_type: "onsite", experience_level: null, ...x }) as unknown as FeedItem;

test("tableros: cada grupo se cuenta con los demás filtros puestos y sin el propio", () => {
  const items = [
    job("a", {}),
    job("b", { location_label: "Escazú, San José", service_category_id: "ventas", experience_level: "senior" }),
    job("c", { location_label: "Limón, Limón", service_category_id: "ventas", employment_type: "part_time", created_at: daysAgo(20) }),
    job("d", { workplace_type: "remote", location_label: null, service_category_id: "ventas" }),
  ];
  const all = feedFacets("empleos", items, {}, NOW);
  expect(all.categoria).toEqual({ limpieza: 1, ventas: 3 });
  expect(all.zona).toEqual({ Heredia: 1, "San José": 1, "Limón": 1 });
  expect(all.published).toEqual({ "7": 3, "30": 4 });
  const heredia = feedFacets("empleos", items, { location: "Heredia" }, NOW);
  expect(heredia.categoria, "la remota pasa cualquier zona").toEqual({ limpieza: 1, ventas: 1 });
  expect(heredia.employment).toEqual({ full_time: 2 });
  expect(opcionesUtiles(heredia.employment, heredia.base.employment), "la comparten todas: no se ofrece").toEqual([]);
  expect(heredia.zona, "la zona no se cuenta a sí misma").toEqual(all.zona);
  expect(heredia.categorias.sort()).toEqual(["limpieza", "ventas"]);
});

test("promociones: un orden solo se ofrece si cambia algo", () => {
  const offer = (id: string, x: Record<string, unknown>) => ({ id, title: id, created_at: daysAgo(1), location_label: null, service_category_id: null, offer_type: "discount", price_now: null, price_before: null, valid_until: null, ...x }) as unknown as FeedItem;
  expect(feedFacets("promociones", [offer("a", {}), offer("b", {})], {}, NOW).orden).toEqual([]);
  expect(feedFacets("promociones", [offer("a", { price_now: 5000, price_before: 10000 }), offer("b", { valid_until: "2026-12-30" })], {}, NOW).orden).toEqual(["descuento", "vence"]);
});

test("profesionales: idioma, aseguradora y atención salen de la lista", () => {
  const lista = [
    { languages: ["es", "en"], insuranceNetworks: ["ins", "otra: X"], videoconsulta: true, aqui: false, meses: 0 },
    { languages: [], insuranceNetworks: ["ins", "sagicor"], videoconsulta: false, aqui: true, meses: 12 },
  ];
  const o = opcionesDeResultados(lista, { presencial: (p) => p.aqui, experiencia: (p) => p.meses > 0 });
  expect(o).toEqual({ languages: ["en"], insurers: ["sagicor"], modalities: ["in_person", "video"], experience: true });
  expect(opcionesDeResultados([], { presencial: () => true, experiencia: () => true })).toEqual({ languages: [], insurers: [], modalities: [], experience: false });
});

type Sqlite = { exec(sql: string): void; prepare(sql: string): { run(...values: unknown[]): unknown; all(...values: unknown[]): Record<string, unknown>[] } };
/** The SQLite of Node itself (22.13 and later); its types are not in this project's @types/node. */
const sqlite = (process as unknown as { getBuiltinModule?(id: string): { DatabaseSync: new (path: string) => Sqlite } | undefined }).getBuiltinModule?.("node:sqlite");

function copyWith(places: Record<string, unknown>[]): D1Database {
  const db = new sqlite!.DatabaseSync(":memory:");
  db.exec(readFileSync("cloudflare/d1/directorio/migrations/0001_directory.sql", "utf8"));
  const put = (table: string, row: Record<string, unknown>) => {
    const keys = Object.keys(row);
    db.prepare(`insert into ${table}(${keys.join(",")}) values(${keys.map(() => "?").join(",")})`).run(...Object.values(row));
  };
  db.exec("delete from state");
  const schema = /D1_SCHEMA='([^']+)'/.exec(readFileSync("src/lib/directory/d1/encode.ts", "utf8"))![1]!;
  for (const [k, v] of Object.entries({ schema, complete: "1", source: "x", fresh_at: String(NOW) })) put("state", { k, v });
  const columns = db.prepare("pragma table_info(place)").all() as unknown as { name: string; type: string; notnull: number; dflt_value: unknown }[];
  places.forEach((p, i) => {
    const base = Object.fromEntries(columns.filter((c) => c.notnull && c.dflt_value == null).map((c) => [c.name, /int|real/i.test(c.type) ? 0 : ""]));
    put("place", { ...base, slug: `p-${i}`, ...p });
  });
  const statement = (sql: string, params: unknown[] = []) => ({ sql, params, bind: (...values: unknown[]) => statement(sql, values) });
  return {
    prepare: (sql: string) => statement(sql),
    batch: async (list: { sql: string; params: unknown[] }[]) => list.map(({ sql, params }) => {
      return { results: db.prepare(sql).all(...params) };
    }),
  } as unknown as D1Database;
}

test("secciones: comida, precio y servicios se cuentan en la zona elegida y sin su propio filtro", async () => {
  test.skip(!sqlite, "Este Node no trae SQLite.");
  const place = (p1: string, cuisines: string[], x: Record<string, unknown> = {}) => ({ sec: "restaurantes", v: "restaurant", p1, p2: p1, a1: p1, a2: p1, cuis: cuisines.length ? JSON.stringify(cuisines) : null, brand: null, plv: null, price: null, kind: null, ...x });
  const db = copyWith([place("limon", ["pizza"], { plv: "1" }), place("limon", ["pizza", "china"], { plv: "2" }), place("limon", [], { soda: 1 }), place("heredia", ["peruana"], { plv: "3" })]);
  const read = async (p_filters: Record<string, unknown>) => (await facetsFromCopy(db, { p_vertical: "restaurantes", p_filters }, { now: NOW, source: "x", maxAgeMs: 1000 }))!.facets.options!;
  const limon = await read({ province: "Limón" });
  expect(limon.cuisine).toEqual([{ value: "pizza", count: 2 }, { value: "china", count: 1 }]);
  expect(limon.soda).toBe(1);
  expect(limon.base.cuisine).toBe(3);
  expect(limon.priceLevel.map((x) => x.value).sort()).toEqual(["1", "2"]);
  const china = await read({ province: "Limón", cuisine: ["china"] });
  expect(china.cuisine, "la comida elegida no esconde las demás").toEqual(limon.cuisine);
  expect(china.soda).toBe(1);
  expect(china.priceLevel).toEqual([{ value: "2", count: 1 }]);
  const cheap = await read({ priceLevel: [1] });
  expect(cheap.cuisine).toEqual([{ value: "pizza", count: 1 }]);
  expect(cheap.base.priceLevel).toBe(4);
});
