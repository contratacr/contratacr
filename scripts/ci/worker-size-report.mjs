// What fills a Worker (docs/infra/prod-worker-split.md, "Ver qué ocupa el espacio"). Reads a finished `npm run cloudflare:build`
// and says which files and libraries take the space, and which are repeated: Turbopack writes the shared modules again in
// the chunks of many routes. Read only; it needs .open-next/ (the bundle) and .next/ (the source maps of the server chunks).
// The gzip column is an estimate: each chunk compressed on its own, shared out by source file. The size that counts is the
// "Total Upload" line of `wrangler deploy --dry-run`.
// Usage: node scripts/ci/worker-size-report.mjs [build folder, default .] [rows, default 30]
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { pathToFileURL } from "node:url";

const CODES = new Map([..."ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"].map((c, i) => [c, i]));

/** Characters of the generated code that come from each source of a source map (what no segment covers is not counted). */
export function charsPerSource(code, map) {
  const out = new Map();
  const lines = code.split("\n");
  let source = 0;
  map.mappings.split(";").forEach((segments, row) => {
    let column = 0;
    let from = 0;
    let owner = null;
    const add = (to) => { if (owner !== null && to > from) out.set(owner, (out.get(owner) ?? 0) + to - from); };
    for (const segment of segments ? segments.split(",") : []) {
      const fields = [];
      let value = 0;
      let shift = 0;
      for (const char of segment) {
        const digit = CODES.get(char);
        value += (digit & 31) << shift;
        if (digit & 32) { shift += 5; continue; }
        fields.push(value & 1 ? -(value >> 1) : value >> 1);
        value = 0;
        shift = 0;
      }
      column += fields[0];
      if (fields.length > 1) source += fields[1];
      add(column);
      from = column;
      owner = fields.length > 1 ? map.sources[source] : null;
    }
    add(lines[row]?.length ?? 0);
  });
  return out;
}

/** "node_modules/x/…" or "src/…" out of a source path as Turbopack or esbuild write it. */
export function shortName(path) {
  const clean = decodeURIComponent(path).replace(/^turbopack:\/\/\/\[project\]\//, "");
  const at = clean.lastIndexOf("node_modules/");
  if (at >= 0) return clean.slice(at);
  const own = /(?:^|\/)((?:src|messages)\/.*)$/.exec(clean);
  return own ? own[1] : clean.replace(/^(\.\.\/)+/, "");
}

/** The library a file belongs to, or null for our own code. */
export const libraryOf = (name) => /^node_modules\/((?:@[^/]+\/)?[^/]+)/.exec(name)?.[1] ?? null;

export function report(dir) {
  const base = join(dir, ".open-next/server-functions/default");
  const meta = JSON.parse(readFileSync(join(base, "handler.mjs.meta.json"), "utf8"));
  const inputs = Object.values(meta.outputs).sort((a, b) => b.bytes - a.bytes)[0].inputs;
  const files = new Map(); // name -> { copies, bytes, gzip }
  const add = (name, bytes, gzip) => {
    const entry = files.get(name) ?? { copies: 0, bytes: 0, gzip: 0 };
    entry.copies += 1; entry.bytes += bytes; entry.gzip += gzip;
    files.set(name, entry);
  };
  for (const [input, { bytesInOutput }] of Object.entries(inputs)) {
    if (!bytesInOutput) continue;
    const path = join(dir, input);
    if (!existsSync(path)) { add(shortName(input), bytesInOutput, bytesInOutput / 4); continue; }
    const code = readFileSync(path, "utf8");
    const gzip = gzipSync(code).length * Math.min(1, bytesInOutput / Buffer.byteLength(code));
    const mapFile = join(dir, input.replace(/^\.open-next\/server-functions\/default\//, "") + ".map");
    const map = /\.next\/server\//.test(input) && existsSync(mapFile) ? JSON.parse(readFileSync(mapFile, "utf8")) : null;
    const sources = map?.mappings ? charsPerSource(code, map) : new Map();
    const total = [...sources.values()].reduce((a, b) => a + b, 0);
    if (!total) { add(shortName(input), bytesInOutput, gzip); continue; }
    for (const [source, chars] of sources) add(shortName(source), (bytesInOutput * chars) / total, (gzip * chars) / total);
  }
  return files;
}

function group(files, keyOf) {
  const out = new Map();
  for (const [name, f] of files) {
    const key = keyOf(name);
    if (!key) continue;
    const g = out.get(key) ?? { copies: 0, bytes: 0, gzip: 0 };
    g.copies = Math.max(g.copies, f.copies); g.bytes += f.bytes; g.gzip += f.gzip;
    out.set(key, g);
  }
  return out;
}

function table(title, rows, limit) {
  console.log(`\n${title}\n${"KiB".padStart(8)} ${"~gzip".padStart(7)} ${"copies".padStart(6)}`);
  for (const [name, f] of rows.slice(0, limit)) console.log(`${(f.bytes / 1024).toFixed(0).padStart(8)} ${(f.gzip / 1024).toFixed(0).padStart(7)} ${String(f.copies).padStart(6)}  ${name}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const dir = process.argv[2] ?? ".";
  const limit = Number(process.argv[3] ?? 30);
  const files = report(dir);
  const sum = [...files.values()].reduce((a, f) => a + f.bytes, 0);
  // What would be saved if every module were written once.
  const repeated = [...files].map(([name, f]) => [name, { ...f, bytes: f.bytes * (1 - 1 / f.copies), gzip: f.gzip * (1 - 1 / f.copies) }]).filter(([, f]) => f.copies > 1);
  const extra = repeated.reduce((a, [, f]) => ({ bytes: a.bytes + f.bytes, gzip: a.gzip + f.gzip }), { bytes: 0, gzip: 0 });
  console.log(`Server bundle ${(sum / 1024).toFixed(0)} KiB in ${files.size} source files; repeated copies: ${(extra.bytes / 1024).toFixed(0)} KiB (about ${(extra.gzip / 1024).toFixed(0)} KiB gzip).`);
  const by = (key) => (a, b) => b[1][key] - a[1][key];
  table("Libraries", [...group(files, libraryOf)].sort(by("bytes")), limit);
  table("Our folders", [...group(files, (n) => (libraryOf(n) ? null : n.split("/").slice(0, 3).join("/")))].sort(by("bytes")), limit);
  table("Biggest files (all their copies)", [...files].sort(by("bytes")), limit);
  table("Repeated files (only the extra copies)", repeated.sort(by("bytes")), limit);
}
