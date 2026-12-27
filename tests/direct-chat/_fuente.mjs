// The database that the copies are made from, for the tests that build it out of the definitions of the copy: with what the copies carried until 926
// (docs/infra/datos-personales-en-d1.md), which is still in the tables and which 808 to 834 name.
import { readFileSync } from "node:fs";

const spec = (text) => Object.fromEntries(text.trim().split(/\s+/).map((x) => x.split(":")));
export const LEFT = {
  email_bajas: spec("correo:text motivo:text dado_de_baja_en:id"),
  user_action_audit: spec(`id:id created_at:id actor_user_id:id actor_role:text action:text entity_table:text entity_id:text entity_owner_user_id:id request_method:text request_path:text
    request_host:text request_ip:text user_agent:text referer:text app_environment:text supabase_project_ref:text source:text before_data:json after_data:json metadata:json`),
  email_delivery_suppressions: spec("recipient:text reason:text created_at:id"),
  admin_campaign_sends: spec("id:id campana:text email:text enviado_en:id entregado_en:id abierto_en:id click_en:id rebote_en:id status:text profile_id:id"),
};
const AREAS_THAT_LEFT = { correo: ["email_bajas"], auditoria: ["user_action_audit"] };
/** The columns of a table where it comes from. */
export const enLaFuente = (TABLES, WITHDRAWN, t) => {
  if (LEFT[t]) return LEFT[t];
  const own = { ...TABLES[t] }; if (t === "dir_saved_lists") delete own.shared;
  return { ...own, ...Object.fromEntries((WITHDRAWN?.[t] ?? []).map((c) => [c, "text"])) };
};
/** The tables of an area where they come from. */
export const tablasDe = (AREAS, a) => AREAS_THAT_LEFT[a] ?? [...AREAS[a].tables, ...(a === "envios" ? ["email_delivery_suppressions", "admin_campaign_sends"] : [])];
/** A row of the source as the copy has it. */
export const sinLoRetirado = (WITHDRAWN, t, row) => Object.fromEntries(Object.entries(row).filter(([c]) => !WITHDRAWN[t]?.includes(c)));
export const SQL926 = readFileSync("supabase/migrations/926_copies_with_less.sql", "utf8"), SQL0071 = readFileSync("cloudflare/d1/datos/migrations/0071_copies_with_less.sql", "utf8");
/** 0071 on a D1 that only has some of the migrations: only about the tables and columns that are there. */
export const aplicar0071 = (sql) => {
  const have = new Set(sql.prepare("select name from sqlite_master").all().map((r) => r.name));
  for (const s of SQL0071.replace(/^--.*$/gm, "").split(";").map((x) => x.trim()).filter(Boolean)) {
    const about = /^(?:drop (?:table|index)|alter table|delete from|update) (\w+)/.exec(s)[1];
    if (!have.has(about)) continue;
    const [, how, column] = /^alter table \w+ (drop|add) column (\w+)/.exec(s) ?? [], there = column && sql.prepare(`select 1 from pragma_table_info('${about}') where name='${column}'`).get();
    if (!column || !!there === (how === "drop")) sql.exec(s);
  }
};
