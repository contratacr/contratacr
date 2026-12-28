// A small database in memory for the rules of the publications (docs/infra/reglas-de-publicaciones.md): rows are plain objects, embeds are
// nested in them, and only the filters of PostgREST that the server uses exist; any other one fails. Never a hosted database.
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { build } from "esbuild";

const at = (row, path) => path.split(/->>|\./).reduce((x, k) => (Array.isArray(x) ? x[0] : x)?.[k], row);
const cmp = (a, b) => (/^\d{4}-\d\d-\d\dT/.test(String(a)) && /^\d{4}-\d\d-\d\d/.test(String(b)) ? Date.parse(a) - Date.parse(b) : a < b ? -1 : a > b ? 1 : 0);
/** `tables`: name → rows. `keys`: name → columns of its unique key (default id). `fails`: names that answer with an error. */
export function memory(tables, { keys = {}, fails = {} } = {}) {
  const asked = [], writes = [];
  let serial = 0;
  const from = (name) => {
    asked.push(name);
    const tests = [], order = []; let op = "select", value, options = {}, single = false, max = Infinity, start = 0;
    const add = (f) => { tests.push(f); return q; };
    const q = {
      select(_c, o) { if (op === "select") options = o ?? {}; return q; }, abortSignal: () => q,
      insert(v) { op = "insert"; value = [v].flat(); return q; }, upsert(v, o) { op = "upsert"; value = [v].flat(); options = o ?? {}; return q; },
      update(v) { op = "update"; value = v; return q; }, delete() { op = "delete"; return q; },
      eq: (c, v) => add((r) => at(r, c) === v), neq: (c, v) => add((r) => at(r, c) != null && at(r, c) !== v),
      in: (c, v) => { assert.ok(v.length <= 200, `${name}.${c}: too many at once`); return add((r) => v.includes(at(r, c))); },
      is: (c, v) => add((r) => (at(r, c) ?? null) === v),
      gte: (c, v) => add((r) => at(r, c) != null && cmp(at(r, c), v) >= 0), gt: (c, v) => add((r) => at(r, c) != null && cmp(at(r, c), v) > 0),
      lte: (c, v) => add((r) => at(r, c) != null && cmp(at(r, c), v) <= 0), lt: (c, v) => add((r) => at(r, c) != null && cmp(at(r, c), v) < 0),
      not(c, o, v) { assert.equal(o, "is"); return add((r) => (at(r, c) ?? null) !== v); },
      order: (c, { ascending = true } = {}) => { order.push([c, ascending]); return q; }, limit: (n) => { max = n; return q; }, range: (a, b) => { start = a; max = b - a + 1; return q; },
      maybeSingle: () => { single = true; return q; }, single: () => { single = true; return q; },
      then: (ok, no) => Promise.resolve().then(run).then(ok, no),
    };
    const run = () => {
      if (fails[name]) return { data: null, count: null, error: typeof fails[name] === "object" ? fails[name] : { code: "XX000", message: `${name} failed` } };
      const rows = (tables[name] ??= []), key = (r) => (keys[name] ?? ["id"]).map((k) => r[k]).join("|");
      let got;
      if (op === "insert" || op === "upsert") {
        got = [];
        for (const v of value) {
          const row = { ...v }; if (!keys[name] && row.id === undefined) row.id = `row-${++serial}`;
          const old = rows.find((r) => key(r) === key(row));
          if (old && op === "insert") return { data: null, error: { code: "23505", message: "duplicate" } };
          if (old && options.ignoreDuplicates) continue;
          if (old) Object.assign(old, row); else rows.push(row);
          got.push(old ?? row);
        }
        writes.push([op, name, got.length]);
      } else {
        got = rows.filter((r) => tests.every((t) => t(r)));
        if (op === "update") { got.forEach((r) => Object.assign(r, value)); writes.push([op, name, got.length]); }
        if (op === "delete") { tables[name] = rows.filter((r) => !got.includes(r)); writes.push([op, name, got.length]); }
        for (const [c, up] of order.reverse()) got = [...got].sort((a, b) => cmp(at(a, c), at(b, c)) * (up ? 1 : -1));
      }
      const count = got.length; got = got.slice(start, start + max);
      if (options.head) return { data: null, count, error: null };
      return { data: single ? structuredClone(got[0] ?? null) : structuredClone(got), count, error: null };
    };
    return q;
  };
  return { from, asked, writes, tables, rpc: async () => ({ data: null, error: null }) };
}

/** The real code with these modules replaced. */
export async function load(contents, stubs) {
  const all = { "server-only": "", ...stubs };
  const out = await build({ stdin: { contents, resolveDir: process.cwd(), loader: "ts" }, bundle: true, write: false, format: "esm", platform: "node", tsconfig: "tsconfig.json", external: ["next", "next/*", "react", "sharp"],
    plugins: [{ name: "stubs", setup(b) {
      b.onResolve({ filter: /.*/ }, (a) => (Object.hasOwn(all, a.path) ? { path: a.path, namespace: "stub" } : undefined));
      b.onLoad({ filter: /.*/, namespace: "stub" }, (a) => ({ contents: all[a.path], resolveDir: process.cwd() }));
    } }], banner: { js: `import{createRequire}from"node:module";const require=createRequire(${JSON.stringify(import.meta.url)});` } });
  const file = join(mkdtempSync(join(tmpdir(), "reglas-")), "app.mjs");
  writeFileSync(file, out.outputFiles[0].text.replace(/(from |import\()"(next\/[\w/]+|react(?:\/[\w-]+)?)"/g, (_, how, m) => `${how}"${import.meta.resolve(m.startsWith("react") ? m : `${m}.js`)}"`));
  return import(file);
}
