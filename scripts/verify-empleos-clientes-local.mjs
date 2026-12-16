// Verifica la migración 775 (empleos de clientes) contra una base LOCAL de
// Supabase con todas las migraciones aplicadas, dentro de una transacción que
// se revierte. No toca ninguna base remota. Uso:
//   LOCAL_PG_CONTAINER=supabase_db_<proyecto> LOCAL_PG_DB=postgres node scripts/verify-empleos-clientes-local.mjs
// Sin LOCAL_PG_CONTAINER la verificación se omite (salida 0).
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";

const container = process.env.LOCAL_PG_CONTAINER;
if (!container) {
  console.log("verify-empleos-clientes-local: omitida (defina LOCAL_PG_CONTAINER).");
  process.exit(0);
}
const sql = readFileSync(new URL("./sql/verify-empleos-clientes.sql", import.meta.url), "utf8");
const run = spawnSync("docker", ["exec", "-i", container, "psql", "-U", "postgres", "-d", process.env.LOCAL_PG_DB || "postgres", "-v", "ON_ERROR_STOP=1", "-q"], { input: sql, encoding: "utf8" });
process.stdout.write(run.stdout ?? "");
process.stderr.write(run.stderr ?? "");
if (run.status !== 0 || /ERROR|assert/i.test(run.stderr ?? "")) {
  console.error("verify-empleos-clientes-local: FALLÓ");
  process.exit(1);
}
console.log("verify-empleos-clientes-local: OK");
