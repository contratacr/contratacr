// Production does not have every migration of this repository: what it has, and in which parts the rest goes, is in partes-produccion.json (docs/infra/produccion-por-partes.md).
//   node scripts/ci/partes-produccion.mjs --parte=visitas --plan=plan.log     in the workflow of the migrations: leaves in its copy of the repository only that part
// `--parte=sueltas`: only what is pending and in no part. Without a part, it stops if something of a part is pending: `supabase db push` would apply all of it.
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const DIR = "supabase/migrations";
export const readParts = () => JSON.parse(readFileSync(new URL("./partes-produccion.json", import.meta.url), "utf8"));
const number = (f) => Number(/^(\d+)_/.exec(f)?.[1]);
/** The files after `hasta`: [{n, text}], in order. */
export const readFiles = (hasta, dir = DIR) => readdirSync(dir).filter((f) => f.endsWith(".sql") && number(f) > hasta).sort((a, b) => number(a) - number(b)).map((f) => ({ n: number(f), text: readFileSync(join(dir, f), "utf8") }));

/** What a file says that it needs: the numbers after "Needs", up to the first ";" or ".". "Needs nothing of ..." is nothing. */
export function saidNeeds(text) {
  const head = text.split("\n").filter((l) => l.startsWith("--")).map((l) => l.replace(/^--\s*/, "")).join(" ");
  return [...head.matchAll(/\b(?:Needs|Necesita) (?!nothing|nada)([^.;]*)/g)].flatMap((m) => [...m[1].matchAll(/\b\d{3}\b/g)].map((x) => Number(x[0])));
}
const code = (text) => text.replace(/^\s*--.*$/gm, "").replace(/\s--\s.*$/gm, "");
const created = (text, kinds) => [...code(text).matchAll(new RegExp(`create\\s+(or\\s+replace\\s+)?(?:${kinds})\\s+(?:if\\s+not\\s+exists\\s+)?(?:public\\.)?"?(\\w+)"?`, "gi"))].map((m) => ({ name: m[2].toLowerCase(), replaces: !!m[1] }));

/** What would fail, or be left older than it should, in production. Empty: nothing. `aplicadas`: the parts that production already has. */
export function problems(files, { hasta, sueltas, aplicadas, partes, esperan }) {
  const out = [], place = new Map(), waiting = new Map(Object.entries(esperan).flatMap(([k, l]) => l.map((n) => [n, k])));
  // The order in which each one arrives. What is in no part goes as soon as it is ready, over what production has today.
  const done = aplicadas.length; if (aplicadas.some((x, i) => partes[i]?.nombre !== x)) out.push("aplicadas: the parts go in order");
  sueltas.forEach((n) => place.set(n, 0)); partes.forEach((p, i) => p.sql.forEach((n) => { if (place.has(n) || waiting.has(n)) out.push(`${n} is in two places`); place.set(n, i < done ? 0 : i + 1); }));
  const free = (n) => !place.has(n) && !waiting.has(n), at = (n) => (free(n) ? 0.5 : place.get(n) ?? Infinity);
  const before = (a, b) => at(a) < at(b) || (at(a) === at(b) && at(a) !== Infinity && a < b), where = (n) => (waiting.has(n) ? `it waits (${waiting.get(n)})` : place.get(n) ? `it goes in "${partes[place.get(n) - 1].nombre}"` : "it is not there before");
  const there = new Set(files.map((f) => f.n)); for (const n of [...partes.flatMap((p) => p.sql), ...waiting.keys()]) if (!there.has(n)) out.push(`${n} is in the list and has no file`);
  const born = new Map(), functions = new Map();
  for (const f of files) {
    for (const { name, replaces } of created(f.text, "function|view|materialized\\s+view|table|type")) if (!replaces && !born.has(name)) born.set(name, f.n);
    for (const { name } of created(f.text, "function")) (functions.get(name) ?? functions.set(name, new Set()).get(name)).add(f.n);
  }
  for (const f of files) {
    if (waiting.has(f.n)) continue;
    const text = code(f.text), needs = new Map(saidNeeds(f.text).filter((n) => n > hasta).map((n) => [n, "it says so"]));
    for (const [name, n] of born) if (n < f.n && !needs.has(n) && new RegExp(`\\b${name}\\b`, "i").test(text)) needs.set(n, `it uses ${name}`);
    // The same function in two files: the one with the higher number was written over the other, and goes after it.
    for (const [name, all] of functions) if (all.has(f.n)) for (const n of all) if (n < f.n && !needs.has(n)) needs.set(n, `both define ${name}`);
    for (const [n, why] of needs) if (n !== f.n && !before(n, f.n)) out.push(`${f.n} needs ${n} (${why}), and ${where(n)}`);
  }
  return out;
}

/** The pending files that go now, or why nothing goes. `pending`: names of files. */
export function choose(pending, part, { partes, esperan }) {
  const all = new Set([...partes.flatMap((p) => p.sql), ...Object.values(esperan).flat()]), inPart = pending.filter((f) => all.has(number(f)));
  if (!part) { if (inPart.length) throw new Error(`Pending, and of a part: ${inPart.join(" ")}. Say which one goes with "parte".`); return pending; }
  if (part === "sueltas") return pending.filter((f) => !all.has(number(f)));
  const i = partes.findIndex((p) => p.nombre === part); if (i < 0) throw new Error(`There is no part "${part}": ${partes.map((p) => p.nombre).join(", ")}, sueltas`);
  const early = partes.slice(0, i).filter((p) => pending.some((f) => p.sql.includes(number(f)))); if (early.length) throw new Error(`Before "${part}": ${early.map((p) => p.nombre).join(", ")}`);
  const go = pending.filter((f) => partes[i].sql.includes(number(f))); if (!go.length) throw new Error(`Nothing of "${part}" is pending`); return go;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) try {
  const arg = (k) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3) ?? "", dir = arg("dir") || DIR;
  const pending = [...new Set(readFileSync(arg("plan"), "utf8").match(/\b\d{3}_[\w.-]+\.sql\b/g) ?? [])].sort(), go = choose(pending, arg("parte"), readParts());
  // Only the ones that are pending may leave: the CLI refuses when the database has one that the folder does not.
  for (const f of pending) if (!go.includes(f)) rmSync(join(dir, f));
  console.log(`Pending: ${pending.length}. Now: ${go.join(" ") || "none"}`);
} catch (e) { console.error(`::error::${e.message}`); process.exit(1); }
