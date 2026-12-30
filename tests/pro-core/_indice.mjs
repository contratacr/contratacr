// The index in D1 (cloudflare/d1/datos/migrations/0074_pro_index.sql) for the tests that look at it. Not a test.
import { readFileSync } from "node:fs";

const FILES = ["cloudflare/d1/datos/migrations/0074_pro_index.sql", "cloudflare/d1/datos/migrations/0075_pro_place.sql", "cloudflare/d1/datos/migrations/0076_pro_index_crew.sql"], BACK = ["docs/infra/rollback/d1_0076_pro_index_crew.sql", "docs/infra/rollback/d1_0075_pro_place.sql", "docs/infra/rollback/d1_0074_pro_index.sql"];
const run = async (db, file) => { for (const one of readFileSync(file, "utf8").replace(/^--.*$/gm, "").split(";").map((s) => s.trim()).filter(Boolean)) await db.prepare(one).run(); };
export const make = async (db) => { for (const f of FILES) await run(db, f); }, unmake = async (db) => { for (const f of BACK) await run(db, f); };
export const rows = async (db, sql, ...values) => (await db.prepare(sql).bind(...values).all()).results;
/** `down`: it is there and it does not answer. */
export const breakable = (db) => { const state = { down: false, asked: 0 }; return { state, db: { prepare(sql) { state.asked++; if (state.down) throw new Error("D1_ERROR: down"); return db.prepare(sql); }, batch: (all) => db.batch(all) } }; };
