import { readFileSync } from "node:fs";
import { expect, test } from "playwright/test";
import { orderHead, orderTail, fixedSortValues, type StoredCard } from "../../src/lib/directory/d1/encode";
import { facetsFromCopy, searchFromCopy, statsFromCopy, type D1Database, type SearchArgs } from "../../src/lib/directory/d1/read";
import { placeSection } from "../../src/lib/directory/place-verticals";
import type { DirectoryFacets, DirectorySearchResult } from "../../src/lib/directory/search-schemas";
import type { SectionFilterStats } from "../../src/lib/directory/section-filters";
import { cacheArgs, readWithShared, type ReadResult } from "../../src/lib/directory/shared-kinds";
import { feedFacets, paginateFeed, type FeedItem } from "../../src/lib/marketplace/feed";
import { opcionesDeCategoria } from "../../src/lib/marketplace/opciones-de-tablero";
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

function copyWith(places: Record<string, unknown>[], cards: { slug: string; j: string }[] = []): D1Database {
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
  for (const c of cards) put("card", c);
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

test("tableros: dos categorías con el mismo nombre son una sola opción que filtra por las dos", () => {
  const items = [
    job("a", { service_category_id: "plomeria" }), job("b", { service_category_id: "fontaneria" }), job("c", { service_category_id: "ventas" }),
    // Dos ids distintos que se leen igual, sin ser un alias del catálogo.
    job("d", { service_category_id: "sg_corte_laser" }), job("e", { service_category_id: "corte_laser" }),
  ];
  const facets = feedFacets("empleos", items, {}, NOW);
  expect(facets.categoria.plomeria).toBe(2);
  const { options } = opcionesDeCategoria(facets, "all", "es");
  const labels = options.map((o) => o.label);
  expect(new Set(labels).size, labels.join(", ")).toBe(labels.length);
  const ids = (categoria: string) => paginateFeed(items, "empleos", { categoria }, new Date(NOW).toISOString()).items.map((x) => x.id).sort();
  expect(ids("plomeria")).toEqual(["a", "b"]);
  expect(ids("fontaneria"), "un enlace viejo muestra lo mismo").toEqual(["a", "b"]);
  const laser = options.find((o) => o.label === "Corte laser")!;
  expect(laser.value).toBe("corte_laser,sg_corte_laser");
  expect(ids(laser.value)).toEqual(["d", "e"]);
  expect(opcionesDeCategoria(facets, "fontaneria", "es").chosen, "la opción puesta se ve marcada").toBe("plomeria");
  // Si juntas son toda la lista, no cambian nada y no se ofrecen.
  expect(opcionesDeCategoria(feedFacets("empleos", items.slice(0, 2), {}, NOW), "all", "es").options).toEqual([]);
});

test("Tours: cada tipo que hay en la sección tiene su opción", () => {
  const values = placeSection("tours")!.kinds.map((k) => k.value);
  for (const kind of ["attraction", "zoo", "water_park", "theme_park", "aquarium"]) expect(values).toContain(kind);
});

test("Lavacar muestra también los lavacar de Talleres, con sus conteos y sus páginas", async () => {
  test.skip(!sqlite, "Este Node no trae SQLite.");
  const rows: Record<string, unknown>[] = [], cards: { slug: string; j: string }[] = [];
  const put = (sec: string, v: string, kind: string, p1: string, ra: number | null, rc: number) => {
    const slug = `${sec}-${String(rows.length).padStart(3, "0")}`;
    const stored = { card: { kind: "place", key: `p:${slug}`, slug, name: slug, vertical: { id: v }, attributes: { kind } }, band: 0, unt: 0, nl: 0, ms: 0, cred: ((ra ?? 0) * rc + 12) / (rc + 3), rc, ra, ver: 0, ds: 0, compl: 0, price: null, info: null, createdAt: null, updatedAt: null, owner: false, team: false } as unknown as StoredCard;
    rows.push({ slug, sec, v, kind, p1, a1: p1, a2: p1, p2: p1, ra, rc, hh: 0, lat: 9.9, lng: -84.1, o_best: orderHead("best_rated", fixedSortValues("best_rated", stored)) + orderTail(`p:${slug}`) });
    cards.push({ slug, j: JSON.stringify(stored) });
  };
  for (let i = 0; i < 25; i++) put("talleres", "auto_services", "car_wash", i % 5 ? "heredia" : "limon", 3 + (i % 20) / 10, 10);
  for (let i = 0; i < 6; i++) put("talleres", "auto_services", "repair", "heredia", 5, 90);
  const o = { now: NOW, source: "x", maxAgeMs: 1000 };
  const reader = (db: D1Database) => async (name: string, args: Record<string, unknown>): Promise<ReadResult | null> => {
    const data = name === "dir_search" ? await searchFromCopy(db, args as SearchArgs, o) : name === "dir_facets" ? await facetsFromCopy(db, args as SearchArgs, o) : await statsFromCopy(db, String(args.p_vertical), o);
    return data ? { data, error: null } : null;
  };
  const list = async (db: D1Database, extra: Record<string, unknown> = {}) => (await readWithShared(reader(db), "dir_search", { p_vertical: "lavacar", p_filters: {}, p_sort: "best_rated", p_limit: 20, ...extra }))!.data as DirectorySearchResult;
  const count = async (db: D1Database, p_filters: Record<string, unknown> = {}) => (await readWithShared(reader(db), "dir_facets", { p_vertical: "lavacar", p_filters }))!.data as DirectoryFacets;

  let db = copyWith(rows, cards);
  const first = await list(db), second = await list(db, { p_cursor: first.nextCursor });
  expect(first.vertical).toBe("lavacar");
  const all = [...first.items, ...second.items].map((x) => x.key);
  expect(first.items).toHaveLength(20);
  expect(new Set(all).size).toBe(25);
  expect(all).toHaveLength(25);
  expect(second.nextCursor).toBeNull();
  const facets = await count(db);
  expect(facets.total).toBe(25);
  expect(facets.facets.kind, "ningún tipo de Talleres se cuela").toEqual([{ value: "car_wash", count: 25 }]);
  expect(facets.facets.vertical).toEqual([{ value: "car_wash", count: 25 }]);
  expect((await count(db, { province: "Limón" })).total).toBe(5);
  expect((await count(db, { kind: ["detailing"] })).total).toBe(0);
  expect((await list(db, { p_filters: { vertical: ["car_wash"] } })).items).toHaveLength(20);

  // Los que se agreguen en la propia sección salen con los demás, una sola vez y en su orden.
  put("lavacar", "car_wash", "detailing", "heredia", 5, 200);
  put("lavacar", "car_wash", "car_wash", "limon", 1, 200);
  db = copyWith(rows, cards);
  const mixed = await list(db), rest = await list(db, { p_cursor: mixed.nextCursor });
  expect(mixed.items[0]!.key).toBe("p:lavacar-031");
  expect(mixed.items.at(-1)!.key).toBe("p:lavacar-032");
  expect(new Set([...mixed.items, ...rest.items].map((x) => x.key)).size).toBe(27);
  expect(mixed.items.length + rest.items.length).toBe(27);
  const joined = await count(db);
  expect(joined.total).toBe(27);
  expect(joined.facets.kind).toEqual([{ value: "car_wash", count: 26 }, { value: "detailing", count: 1 }]);
  expect(joined.facets.options?.base.priceLevel).toBe(27);

  // Talleres no cambia; sin copia o con un fallo, la respuesta pasa tal cual.
  const talleres = (await readWithShared(reader(db), "dir_facets", { p_vertical: "talleres", p_filters: {} }))!.data as DirectoryFacets;
  expect(talleres.total).toBe(31);
  expect(((await readWithShared(reader(db), "dir_section_filter_stats", { p_vertical: "lavacar" }))!.data as SectionFilterStats).total).toBe(2);
  expect(await readWithShared<ReadResult | null>(async () => null, "dir_search", { p_vertical: "lavacar" })).toBeNull();
  const failed = { data: null, error: { code: "57014" } };
  expect(await readWithShared<ReadResult>(async () => failed, "dir_facets", { p_vertical: "lavacar" })).toEqual(failed);
  // La respuesta guardada de antes (vacía) no se vuelve a usar.
  expect(cacheArgs("dir_facets", { p_vertical: "lavacar" })).not.toEqual({ p_vertical: "lavacar" });
  expect(cacheArgs("dir_facets", { p_vertical: "talleres" })).toEqual({ p_vertical: "talleres" });
});
