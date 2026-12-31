// What else touches the tables of an area, before moving it (docs/infra/puerta-de-datos.md, section 7). Only reads the local base, or the one of another container:
//   node scripts/datos/dependencias.mjs dir_saved_lists,dir_saved_list_items [supabase_db_contratacr-local]
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";

const tables = (process.argv[2] ?? "").split(",").filter(Boolean), from = process.argv[3] ?? "supabase_db_contratacr-local";
if (!tables.length || tables.some((t) => !/^\w+$/.test(t)) || !/^[\w.-]+$/.test(from)) throw new Error("which tables, separated by commas");
const sql = (q) => execFileSync("docker", ["exec", "-i", from, "psql", "-X", "-U", "postgres", "-d", "postgres", "-At", "-F", " · ", "-c", q], { encoding: "utf8" }).trim().split("\n").filter(Boolean);
const di = (what, rows) => console.log(`\n${what}: ${rows.length}${rows.map((r) => `\n  ${r}`).join("")}`), list = tables.map((t) => `'${t}'`).join(","), word = `\\m(${tables.join("|")})\\M`;
di("Functions of Postgres that name them (each one goes to the area, or stops naming them)", sql(`select p.proname,case when p.prosrc ~* '(insert into|update|delete from)\\s+(public\\.)?(${tables.join("|")})\\M' then 'writes' else 'reads' end,case when prorettype='trigger'::regtype then 'trigger of '||coalesce((select string_agg(distinct tgrelid::regclass::text,', ') from pg_trigger where tgfoid=p.oid),'nothing') else '' end from pg_proc p where pronamespace='public'::regnamespace and prosrc ~ '${word}' order by 2 desc,1`));
di("Their triggers (each one becomes antes, despues, or nothing)", sql(`select tgrelid::regclass,tgname,p.proname from pg_trigger t join pg_proc p on p.oid=t.tgfoid where not tgisinternal and tgrelid::regclass::text in(${list}) order by 1,2`));
di("Tables of others that point to them, and theirs that point to others", sql(`select conrelid::regclass,conname,confrelid::regclass,case confdeltype when 'c' then 'cascade' when 'n' then 'set null' else 'no action' end from pg_constraint where contype='f' and (conrelid::regclass::text in(${list})) <> (confrelid::regclass::text in(${list}))`));
di("Views that read them", sql(`select distinct c.relname from pg_depend d join pg_rewrite r on r.oid=d.objid join pg_class c on c.oid=r.ev_class where d.refobjid::regclass::text in(${list}) and c.relkind in('v','m')`));
di("Policies of other tables that look at them", sql(`select polrelid::regclass,polname from pg_policy where pg_get_expr(polqual,polrelid) ~ '${word}' or pg_get_expr(polwithcheck,polrelid) ~ '${word}'`));
const files = (d) => readdirSync(d, { withFileTypes: true }).flatMap((f) => (f.name === "node_modules" ? [] : f.isDirectory() ? files(`${d}/${f.name}`) : /\.(tsx?|m?js)$/.test(f.name) ? [`${d}/${f.name}`] : [])), re = new RegExp(`\\b(${tables.join("|")})\\b`);
di("Files of the site that name them (an embed from another table does not go through the area)", files("src").filter((f) => !f.startsWith("src/lib/datos/")).flatMap((f) => readFileSync(f, "utf8").split("\n").flatMap((l, i) => (re.test(l) && !/^\s*(\/\/|\*)/.test(l) ? [`${f}:${i + 1}`] : []))));
di("Scripts that name them (with the area in D1 they would see the mirror, and could not write)", files("scripts").filter((f) => !f.startsWith("scripts/datos/") && re.test(readFileSync(f, "utf8"))));
