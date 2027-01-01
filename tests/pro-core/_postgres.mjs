// The Postgres half of the comparator (docs/infra/negocio-en-objetos.md): the shipped migrations of Pro, in their order, on an in-memory Postgres. Never a hosted database.
import { readFile, readdir } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const root = new URL("../../", import.meta.url), text = (path) => readFile(new URL(path, root), "utf8");
/** The directory migrations that Pro stands on; the rest of the site is the small foundation below. */
const directory = /^(269|27\d|28\d|290)_/;
/** Not called `pro`, but they change its functions: the code of a conflict, what whoever leaves a business loses, the days with other hours, and whose WhatsApp the page of a job gives, the first appointment of a business. */
const ALSO = new Set([740, 842, 929, 930, 935, 950, 951]);
/** About the support of the site, over tables that are not here. */
const NOT = new Set([431]);

export async function postgres() {
  const db = new PGlite();
  // The same foundation as scripts/pro/verify-pro-migrations-db.mjs.
  const base = await text("scripts/pro/verify-direct-project-quotes-db.mjs"), from = base.indexOf("await db.exec(`") + 15;
  await db.exec(base.slice(from, base.indexOf("`);", from)));
  await db.exec(`create table auth.users(id uuid primary key);create table auth.mfa_factors(user_id uuid,factor_type text,status text);alter table profiles add column email text;alter table profiles add column if not exists phone text;alter table profiles add column if not exists avatar_url text;alter table professionals add column if not exists whatsapp text,add column if not exists contact_email text,add column if not exists call_phone text,add column if not exists formatted_address text,add column if not exists address text;create function public.uuid_generate_v4() returns uuid language sql as $$select gen_random_uuid()$$;
   create function auth.role() returns text language sql as $$select current_user::text$$;
   create table projects(id uuid primary key,client_id uuid,title text,status text,allow_direct_contact boolean);
   create schema cron;create table cron.job(jobname text primary key,schedule text,command text);
   create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language plpgsql as $$begin insert into cron.job values(p_name,p_schedule,p_command) on conflict(jobname) do nothing;return 1;end$$;
   create schema storage;create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
   create table storage.objects(id uuid primary key default gen_random_uuid(),bucket_id text references storage.buckets(id),name text);alter table storage.objects enable row level security;`);
  const first = await text("supabase/migrations/002_sprint2.sql");
  await db.exec(first.slice(first.indexOf("CREATE TABLE IF NOT EXISTS public.notifications"), first.indexOf("-- SAVED PROFESSIONALS")));
  const names = (await readdir(new URL("supabase/migrations/", root))).sort((a, b) => parseInt(a) - parseInt(b));
  for (const name of names.filter((n) => !NOT.has(parseInt(n)) && (directory.test(n) || ALSO.has(parseInt(n)) || (parseInt(n) >= 292 && /^\d+_pro_/.test(n))))) {
    try { await db.exec((await text("supabase/migrations/" + name)).replace("create extension if not exists pg_cron;", "")); }
    catch (e) { throw new Error(`${name}: ${e.message}`); }
  }
  return db;
}
