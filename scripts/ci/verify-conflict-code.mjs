#!/usr/bin/env node
/**
 * "The data changed, reload" has one code in the database: PT409 (docs/infra/codigo-de-conflicto.md, migration 842).
 *
 * 40001 (serialization_failure) belongs to PostgreSQL and the API may retry it instead of answering. Every migration after 842 is read here,
 * also the ones still waiting in docs/infra/por-aplicar and their undos, because a function is usually rewritten from the text of an old one.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

export const LAST_EXEMPT = 842;
const FOLDERS = ["supabase/migrations", "docs/infra/por-aplicar", "docs/infra/rollback"];

/** The lines (from 1) of `sql` that use the old code. A comment may name it. */
export function oldCodeLines(sql) {
  // Quoted text is kept whole, so that "--" inside it is not taken for a comment; function bodies ($$) are code and are read as such.
  const code = sql.replace(/'(?:[^']|'')*'|--[^\n]*|\/\*[\s\S]*?\*\//g, (part) => (part[0] === "'" ? part : part.replace(/[^\n]/g, " ")));
  return code.split("\n").flatMap((line, i) => (/'\s*40001\s*'|\bserialization_failure\b/i.test(line) ? [i + 1] : []));
}

export function findOldCode(root) {
  return FOLDERS.filter((folder) => existsSync(join(root, folder))).flatMap((folder) => readdirSync(join(root, folder))
    .filter((name) => name.endsWith(".sql") && Number.parseInt(name, 10) > LAST_EXEMPT)
    .flatMap((name) => oldCodeLines(readFileSync(join(root, folder, name), "utf8")).map((line) => `${folder}/${name}:${line}`)));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const found = findOldCode(new URL("../..", import.meta.url).pathname);
  if (found.length) {
    console.error(`These migrations use 40001 for a conflict. Use errcode='PT409' (docs/infra/codigo-de-conflicto.md):\n${found.join("\n")}`);
    process.exit(1);
  }
  console.log("Conflict code: no migration after 842 uses 40001.");
}
