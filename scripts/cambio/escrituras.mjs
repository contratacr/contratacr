// Every place of the code that writes in Supabase (docs/infra/lo-que-queda-en-supabase.md): a table by its name, or a function that is not declared stable or immutable in its last migration.
// Read with the syntax tree, not by text: however it is written, a new one appears. tests/direct-chat/escrituras-a-supabase.test.mjs compares it with escrituras.json, where each one says whether it already has a way to Cloudflare.
//   node scripts/cambio/escrituras.mjs            what is missing in the list, and what is no longer in the code
//   node scripts/cambio/escrituras.mjs --todas    all of them
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = join(fileURLToPath(new URL(".", import.meta.url)), "../..");
const WRITES = new Set(["insert", "update", "upsert", "delete"]), READS = new Set(["select"]);
/** "Mi negocio" goes to objects by its own plan (pro-a-cloudflare.md): its folders are not counted, except the listings of a seller, which are of the directory. */
const OF_PRO = /^src\/(?:lib\/pro|app\/api\/(?:internal\/)?pro|app\/api\/admin\/pro|components\/pro|app\/\[locale\]\/(?:dashboard\/pro|admin\/pro|pro-preview))\//, LISTINGS = /^src\/app\/api\/pro\/dir-listing/;

/** The last definition of each function: false, it only reads. */
export function functionsThatWrite(root = ROOT) {
  const out = new Map();
  for (const f of readdirSync(join(root, "supabase/migrations")).filter((x) => x.endsWith(".sql")).sort()) {
    const sql = readFileSync(join(root, "supabase/migrations", f), "utf8").replace(/^\s*--.*$/gm, "");
    for (const m of sql.matchAll(/create\s+(?:or\s+replace\s+)?function\s+(?:public\.)?"?(\w+)"?\s*\(([\s\S]*?)(?:\$\w*\$|\bas\s*')/gi)) out.set(m[1], !/\b(?:stable|immutable)\b/i.test(m[2]));
  }
  return out;
}

const text = (node) => (ts.isStringLiteralLike(node) ? node.text : null);
/** `a ? 'x' : 'y'` names two. Null: it is not known until it runs. */
function names(node) {
  if (!node) return null;
  if (ts.isAsExpression(node) || ts.isParenthesizedExpression(node) || ts.isSatisfiesExpression?.(node)) return names(node.expression);
  if (ts.isConditionalExpression(node)) { const a = names(node.whenTrue), b = names(node.whenFalse); return a && b ? [...a, ...b] : null; }
  const one = text(node); return one === null ? null : [one];
}

/** `["tabla projects insert", "función dir_x", "función por variable", …]` of one file, once for each time it is written. */
export function writesOf(source, file, writes) {
  const found = [], tree = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const see = (node) => {
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const method = node.expression.name.text, arg = node.arguments[0];
      if (method === "rpc") {
        const called = names(arg);
        if (!called) found.push("función por variable"); else for (const n of called) if (writes.get(n) !== false) found.push(`función ${n}`);
      } else if (method === "from" && !/^(?:Array|Buffer|Uint8Array|Object|Uint8ClampedArray|storage)$/.test(node.expression.expression.getText(tree).split(".").at(-1))) {
        let up = node.parent; while (ts.isAsExpression(up) || ts.isParenthesizedExpression(up) || ts.isNonNullExpression(up)) up = up.parent;
        const next = ts.isPropertyAccessExpression(up) ? up.name.text : null, table = names(arg);
        if (next && READS.has(next)) { /* only reads */ } else if (next && WRITES.has(next)) for (const t of table ?? ["por variable"]) found.push(`tabla ${t} ${next}`);
        else if (table) for (const t of table) found.push(`tabla ${t} sin decir qué hace`);
      }
    }
    ts.forEachChild(node, see);
  };
  see(tree); return found;
}

export function writesInCode(root = ROOT) {
  const writes = functionsThatWrite(root), out = {};
  const walk = (dir) => {
    for (const e of readdirSync(join(root, dir), { withFileTypes: true })) {
      const path = `${dir}/${e.name}`;
      if (e.isDirectory()) { walk(path); continue; }
      if (!/\.tsx?$/.test(e.name) || /\.test\.tsx?$/.test(e.name) || (OF_PRO.test(path) && !LISTINGS.test(path))) continue;
      const source = readFileSync(join(root, path), "utf8"); if (!/\.(?:rpc|from)\b/.test(source)) continue;
      for (const w of writesOf(source, path, writes)) { out[w] ??= {}; out[w][path] = (out[w][path] ?? 0) + 1; }
    }
  };
  walk("src"); return Object.fromEntries(Object.entries(out).sort(([a], [b]) => a.localeCompare(b, "es")).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).sort(([a], [b]) => a.localeCompare(b)))]));
}
/** The list: groups, each with its writes and how many times each file makes them, so that one more in a file already listed is seen too. */
export const listed = (root = ROOT) => JSON.parse(readFileSync(join(root, "scripts/cambio/escrituras.json"), "utf8"));
export const pairs = (byWrite) => Object.entries(byWrite).flatMap(([w, files]) => Object.entries(files).map(([f, n]) => `${w} · ${f} · ${n}`));

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const code = pairs(writesInCode());
  if (process.argv.includes("--todas")) console.log(code.join("\n"));
  else {
    const known = listed().flatMap((g) => pairs(g.escrituras));
    for (const p of code) if (!known.includes(p)) console.log("no está así en la lista:", p);
    for (const p of known) if (!code.includes(p)) console.log("ya no está en el código:", p);
  }
}
