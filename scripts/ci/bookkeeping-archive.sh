#!/usr/bin/env bash
# Import bookkeeping archive (owner 2026-12-21, docs/infra/directory-lean.md). Called by the «Supabase migrations» workflow
# input bookkeeping_archive, for test AND production. Touches ONLY import bookkeeping, never dir_places, dir_place_hours,
# dir_place_media or user tables:
#   dir_import_rows, dir_import_extra_rows          all rows            → TRUNCATE
#   dir_place_actions, dir_place_history            → DELETE of (a) system importer actor rows and (b) the rows of the initial
#                                                   seed run, see «Initial seed» below. Owner/user/staff rows stay.
#   dir_field_provenance                            rows whose place no longer exists (orphans) → DELETE
# Phases (the workflow uploads <out_dir> to the artifact and R2 BETWEEN export and apply):
#   count  <out_dir>  read-only session: rows per set + sizes (dry_run=true runs only this).
#   export <out_dir>  one repeatable-read snapshot → <table>.jsonl.gz, counts.tsv (rows + key fingerprint), manifest.tsv
#                     (lines = rows, every line JSON).
#   apply  <out_dir>  ONE transaction: lock the 5 tables (+ dir_places SHARE, so no place disappears) → recount each set and
#                     compare rows AND key fingerprint with the export (any difference = abort, nothing deleted) → disable
#                     the dir_immutable() triggers by name → TRUNCATE / DELETE (deleted rows must equal exported rows) →
#                     re-enable → commit. Then VACUUM FULL of the tables that lost rows and sizes after.
# Hard refusals: TARGET_ENV test|production and the DB URL must name that environment's project.
set -euo pipefail
PHASE="${1:?count|export|apply}"
OUT="${2:?out dir}"
case "$PHASE" in count|export|apply) ;; *) echo "::error::phase must be count, export or apply"; exit 1 ;; esac
TEST_REF=oqheayqqprpciqdvdaqo
PROD_REF=kskueodxaksxvjrysouw
SYS=c0a7f0e5-0000-4000-8000-000000000536

[ -n "${SUPABASE_DB_URL:-}" ] || { echo "::error::Missing SUPABASE_DB_URL"; exit 1; }
case "${TARGET_ENV:-}" in
  test) case "$SUPABASE_DB_URL" in *"$PROD_REF"*) echo "::error::test run with a production URL."; exit 1 ;; *"$TEST_REF"*) ;; *) echo "::error::The database URL is not the test project."; exit 1 ;; esac ;;
  production) case "$SUPABASE_DB_URL" in *"$PROD_REF"*) ;; *) echo "::error::The database URL is not the production project."; exit 1 ;; esac
    [ "${CONFIRM_PRODUCTION:-}" = "ARCHIVAR-BITACORA-PROD" ] || { echo "::error::production needs confirm_production=ARCHIVAR-BITACORA-PROD."; exit 1; } ;;
  local) case "$SUPABASE_DB_URL" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "::error::TARGET_ENV=local only for a local database (rehearsal)."; exit 1 ;; esac ;;
  *) echo "::error::TARGET_ENV must be test or production."; exit 1 ;;
esac

# Initial seed (2026-12-22): the first load ran with a staff account as actor, so «actor = system importer» misses it. A row
# belongs to it only if ALL of this holds (never «rows of that account»):
#   * its action_id is one the import functions DERIVE from a batch: dir_derived_uuid(batch id, 'create:N' | 'publish:N') (271)
#     or 'hours:N' | 'website:N' | 'email:N' (278), N = 1..row_count, with the matching action (and source osm in the receipt);
#     or it is the staging receipt of that batch (same action id + batch id). A manual edit has a random action id.
#   * the batch is committed, from osm, created AND committed by that account inside the seed run's time window;
#   * the row has that actor and was written inside the same window.
# The ids come from the batch tables (they stay), not from dir_import_rows (emptied in the same transaction). The account is
# compared by md5 because this repository is public. Windows = the seed runs 44657486777 (production) and 44554528059 (test).
case "$TARGET_ENV" in
  production) SEED_MD5=47644ab88fc78cb7d511bd0474909c57; SEED_FROM='2026-11-20 01:58:52+00'; SEED_TO='2026-11-20 02:07:19+00' ;;
  *)          SEED_MD5=df5559a66b65a7565651f939b0dfefc0; SEED_FROM='2026-11-19 15:24:59+00'; SEED_TO='2026-11-19 15:28:14+00' ;;
esac
SEED_BATCH="b.status='committed' and b.source_id='osm' and md5(b.created_by::text)='$SEED_MD5' and b.committed_by=b.created_by and b.created_at>='$SEED_FROM' and b.committed_at<='$SEED_TO'"
SEED_IDS="select public.dir_derived_uuid(b.id,k.l||':'||n) id,k.a from public.dir_import_batches b cross join (values('create','create'),('publish','status')) k(l,a) cross join lateral generate_series(1,b.row_count) n where $SEED_BATCH union all select public.dir_derived_uuid(b.id,k.l||':'||n),k.a from public.dir_import_extra_batches b cross join (values('hours','hours'),('website','update'),('email','update')) k(l,a) cross join lateral generate_series(1,b.row_count) n where $SEED_BATCH"
SEED_STAGES="select b.action_id,b.id::text from public.dir_import_batches b where $SEED_BATCH union all select b.action_id,b.id::text from public.dir_import_extra_batches b where $SEED_BATCH"
SEED_ROW="md5(t.actor_id::text)='$SEED_MD5' and"
W_ACTIONS="(t.actor_id='$SYS'::uuid or ($SEED_ROW t.created_at between '$SEED_FROM' and '$SEED_TO' and ((t.action_id,t.input->>'action',t.input->'source'->>'id') in (select x.id,x.a,'osm' from ($SEED_IDS) x) or ((t.action_id,t.input->>'batchId') in ($SEED_STAGES) and jsonb_typeof(t.input->'rows')='array'))))"
W_HISTORY="(t.actor_id='$SYS'::uuid or ($SEED_ROW t.at between '$SEED_FROM' and '$SEED_TO' and (t.action_id,t.action) in ($SEED_IDS)))"
# Settings said again in SQL, only inside a transaction (a pooler may drop PGOPTIONS, and a plain SET could stay on a shared
# connection). work_mem lets the ~65,000 derived ids hash once.
BEGIN_RO="begin transaction read only; set local statement_timeout='10min'; set local work_mem='32MB';"

mkdir -p "$OUT"
PSQL=(psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1)

# The ONE definition of each set (table#where#key). Used by count, export, the locked recount and the delete.
SETS=(
  "dir_import_rows#true#t.batch_id::text||':'||t.row_no"
  "dir_import_extra_rows#true#t.batch_id::text||':'||t.row_no"
  "dir_place_actions#$W_ACTIONS#t.actor_id::text||':'||t.action_id"
  "dir_place_history#$W_HISTORY#t.id::text"
  "dir_field_provenance#not exists(select 1 from public.dir_places p where p.id=t.place_id)#t.id::text"
)
TABLES="dir_import_rows dir_import_extra_rows dir_place_actions dir_place_history dir_field_provenance"
fp_sql() { # table where key → "select 'table', count(*), md5(sorted keys)"
  echo "select '$1', count(*), md5(coalesce(string_agg(k, ',' order by k), '')) from (select $3 as k from public.\"$1\" t where $2) z;"
}
# What the app reads from these two tables, inside the sets (both must be 0, checked again before the delete):
#   place-request.ts, place-request-notice.ts, /api/negocio/solicitud: receipts of action create with source `owner`;
#   dir_email_change_trusted (272): history of a manager of the place whose action wrote provenance of an `owner` source.
NEEDED_SQL="select (select count(*) from public.dir_place_actions t where $W_ACTIONS and t.input->'source'->>'id'='owner') solicitudes_de_duenos,
 (select count(*) from public.dir_place_history t where $W_HISTORY and exists(select 1 from public.dir_place_managers m where m.place_id=t.place_id and m.user_id=t.actor_id)
  and exists(select 1 from public.dir_field_provenance f join public.dir_data_sources s on s.id=f.source_id where f.place_id=t.place_id and f.action_id=t.action_id and s.kind='owner')) cambios_de_duenos"
SIZES_SQL="select pg_size_pretty(pg_database_size(current_database())) as database, pg_database_size(current_database()) as bytes;
select c.relname as tabla, pg_size_pretty(pg_total_relation_size(c.oid)) as total, pg_total_relation_size(c.oid) as bytes,
 (select count(*) from public.dir_places) as places_info
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('$(echo $TABLES | sed "s/ /','/g")') order by pg_total_relation_size(c.oid) desc;"

if [ "$PHASE" = "count" ]; then
  export PGOPTIONS="${PGOPTIONS:-} -c default_transaction_read_only=on -c statement_timeout=600000"
  echo "== Sizes now (read only)"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-now.txt"
  echo "== Rows that would be archived and deleted (table, rows)"
  { echo "$BEGIN_RO"; for s in "${SETS[@]}"; do IFS='#' read -r t w k <<<"$s"; echo "select '$t' as tabla, count(*) as archivar, (select count(*) from public.\"$t\") as total from public.\"$t\" t where $w;"; done; echo 'commit;'; } \
    | "${PSQL[@]}" -q | tee "$OUT/counts-now.txt"
  echo "== Actions and history by origin (seed = initial load; stays = anything the two sets do not cover)"
  "${PSQL[@]}" -q <<SQL | tee -a "$OUT/counts-now.txt"
$BEGIN_RO
select 'dir_place_actions' tabla, case when borrar is not true then 'stays' when sistema then 'system importer' else 'seed' end origen,
 case when a in('create','update','status','hours','verify') then a else 'other receipt' end accion, count(*) filas, pg_size_pretty(sum(b)) datos, min(d)::date desde, max(d)::date hasta
 from (select $W_ACTIONS borrar, t.actor_id='$SYS'::uuid sistema, t.input->>'action' a, pg_column_size(t.*) b, t.created_at d from public.dir_place_actions t) z group by 1,2,3
union all
select 'dir_place_history', case when borrar is not true then 'stays' when sistema then 'system importer' else 'seed' end, a, count(*), pg_size_pretty(sum(b)), min(d)::date, max(d)::date
 from (select $W_HISTORY borrar, t.actor_id='$SYS'::uuid sistema, t.action a, pg_column_size(t.*) b, t.at d from public.dir_place_history t) z group by 1,2,3 order by 1,2,3;
\\echo == Rows of the sets that the app reads (both must be 0)
$NEEDED_SQL;
select conname, convalidated from pg_constraint where conrelid='public.dir_field_provenance'::regclass and contype='f'
 and confrelid='public.dir_places'::regclass;
commit;
SQL
  echo "== Database size audit (read only)"
  { echo "$BEGIN_RO"; cat "$(dirname "$0")/supabase-size-audit.sql"; echo 'commit;'; } | "${PSQL[@]}" -q | tee "$OUT/size-audit.txt"
  echo "DRY RUN: only counted; nothing exported, nothing changed."
  exit 0
fi

export PGOPTIONS="${PGOPTIONS:-} -c statement_timeout=0"

if [ "$PHASE" = "export" ]; then
  echo "== Sizes before"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-before.txt"
  {
    echo '\set ON_ERROR_STOP 1'
    echo '\pset pager off'
    echo '\pset format unaligned'
    echo '\pset tuples_only on'
    echo "\\pset fieldsep '\\t'"
    echo '\set FETCH_COUNT 20000'
    echo 'begin isolation level repeatable read read only;'
    echo "set local statement_timeout=0; set local work_mem='32MB';"
    echo "\\o $OUT/counts.tsv"
    for s in "${SETS[@]}"; do IFS='#' read -r t w k <<<"$s"; fp_sql "$t" "$w" "$k"; done
    for s in "${SETS[@]}"; do
      IFS='#' read -r t w k <<<"$s"
      echo "\\o | gzip -6 > '$OUT/$t.jsonl.gz'"
      echo "select row_to_json(t)::text from public.\"$t\" t where $w;"
    done
    echo '\o'
    echo 'commit;'
  } > "$OUT/export.psql"
  "${PSQL[@]}" -q -f "$OUT/export.psql"

  echo "== Export check (lines = rows of the same snapshot, every line JSON)"
  bad=0
  : > "$OUT/manifest.tsv"
  while IFS=$'\t' read -r t n fp; do
    [ -n "$t" ] || continue
    lines=$(gzip -dc "$OUT/$t.jsonl.gz" | wc -l | tr -d ' ')
    notjson=$(gzip -dc "$OUT/$t.jsonl.gz" | grep -cv '^{.*}$' || true)
    sha=$(sha256sum "$OUT/$t.jsonl.gz" | cut -d' ' -f1)
    bytes=$(stat -c %s "$OUT/$t.jsonl.gz")
    ok=ok; { [ "$lines" = "$n" ] && [ "$notjson" = "0" ]; } || { ok=MISMATCH; bad=1; }
    printf '%s\t%s\t%s\t%s\t%s\n' "$t" "$n" "$lines" "$bytes" "$sha" >> "$OUT/manifest.tsv"
    printf '%-24s rows=%-8s lines=%-8s gz=%-10s %s\n' "$t" "$n" "$lines" "$bytes" "$ok"
  done < "$OUT/counts.tsv"
  [ "$(wc -l < "$OUT/manifest.tsv")" = "5" ] || { echo "::error::Expected 5 exported sets."; bad=1; }
  [ "$bad" = 0 ] || { echo "::error::Export check failed: nothing is deleted."; exit 1; }
  echo "Export verified: $OUT"
  exit 0
fi

# ---- apply
[ -s "$OUT/manifest.tsv" ] && [ -s "$OUT/counts.tsv" ] || { echo "::error::No verified export in $OUT: run export first."; exit 1; }
if awk -F'\t' '$2!=$3' "$OUT/manifest.tsv" | grep -q .; then echo "::error::The export manifest has mismatches."; exit 1; fi
for t in $TABLES; do
  grep -q "^$t"$'\t' "$OUT/manifest.tsv" || { echo "::error::$t missing from the export."; exit 1; }
  grep -q "^$t"$'\t' "$OUT/counts.tsv" || { echo "::error::$t missing from counts.tsv."; exit 1; }
done

{
  echo '\set ON_ERROR_STOP 1'
  echo '\pset pager off'
  echo '\pset footer off'
  echo 'begin;'
  echo "set local lock_timeout='15s';"
  echo "set local work_mem='32MB';"
  echo "set local statement_timeout='120s';" # writers never wait longer than this per statement: past it, all rolls back
  echo 'create temp table bk_export(tbl text primary key, n bigint not null, fp text not null) on commit drop;'
  echo "\\copy bk_export from '$OUT/counts.tsv'"
  echo 'create temp table bk_now(tbl text primary key, n bigint not null, fp text not null) on commit drop;'
  echo '-- Writers wait (reads go on); no place can be deleted while we decide which provenance is orphaned.'
  echo 'lock table public.dir_import_rows, public.dir_import_extra_rows, public.dir_place_actions, public.dir_place_history, public.dir_field_provenance in exclusive mode;'
  echo 'lock table public.dir_places in share mode;'
  for s in "${SETS[@]}"; do IFS='#' read -r t w k <<<"$s"; echo "insert into bk_now $(fp_sql "$t" "$w" "$k" | sed 's/;$//');"; done
  echo '\echo == Locked check: exported vs now (rows and key fingerprint)'
  echo 'select e.tbl, e.n exported, n.n now, e.fp=n.fp same_keys from bk_export e left join bk_now n using(tbl) order by 1;'
  echo "do \$\$declare r record;begin for r in $NEEDED_SQL loop"
  echo " if r.solicitudes_de_duenos<>0 or r.cambios_de_duenos<>0 then raise exception 'The sets hold rows the app reads (% requests, % owner changes): nothing deleted',r.solicitudes_de_duenos,r.cambios_de_duenos;end if;"
  echo "end loop;end \$\$;"
  cat <<'SQL'
do $$declare r record;begin
 if (select count(*) from bk_export)<>5 then raise exception 'Expected 5 exported sets';end if;
 for r in select e.tbl,e.n en,e.fp efp,n.n nn,n.fp nfp from bk_export e left join bk_now n using(tbl) loop
  if r.nn is distinct from r.en or r.nfp is distinct from r.efp then
   raise exception 'Set % changed since the export (% exported, % now): nothing deleted, export again',r.tbl,r.en,r.nn;
  end if;
 end loop;
end $$;
-- Only the dir_immutable() triggers of these 5 tables, by name, inside this transaction.
create temp table bk_trg on commit drop as
select t.tgrelid::regclass::text tbl,t.tgname::text tg from pg_trigger t
where not t.tgisinternal and t.tgfoid='public.dir_immutable()'::regprocedure
 and t.tgrelid in('public.dir_import_rows'::regclass,'public.dir_import_extra_rows'::regclass,'public.dir_place_actions'::regclass,
  'public.dir_place_history'::regclass,'public.dir_field_provenance'::regclass);
\echo == Immutability triggers switched off inside the transaction
select * from bk_trg order by 1,2;
\echo == Other triggers on these tables (they stay on)
select t.tgrelid::regclass tbl,t.tgname,t.tgfoid::regproc fn from pg_trigger t where not t.tgisinternal
 and t.tgfoid<>'public.dir_immutable()'::regprocedure
 and t.tgrelid in('public.dir_import_rows'::regclass,'public.dir_import_extra_rows'::regclass,'public.dir_place_actions'::regclass,
  'public.dir_place_history'::regclass,'public.dir_field_provenance'::regclass);
do $$declare r record;begin for r in select * from bk_trg loop execute format('alter table %s disable trigger %I',r.tbl,r.tg);end loop;end $$;
create temp table bk_result(tbl text primary key, deleted bigint) on commit drop;
SQL
  echo "do \$\$declare cnt bigint;begin"
  echo " truncate public.dir_import_rows, public.dir_import_extra_rows;"
  echo " insert into bk_result select tbl,n from bk_export where tbl in('dir_import_rows','dir_import_extra_rows');"
  for s in "${SETS[@]}"; do
    IFS='#' read -r t w k <<<"$s"
    case "$t" in dir_import_rows|dir_import_extra_rows) continue ;; esac
    echo " delete from public.\"$t\" t where $w; get diagnostics cnt=row_count; insert into bk_result values('$t',cnt);"
  done
  echo "end \$\$;"
  cat <<'SQL'
do $$declare r record;begin
 if (select count(*) from public.dir_import_rows)+(select count(*) from public.dir_import_extra_rows)<>0 then raise exception 'Import rows not empty';end if;
 for r in select e.tbl,e.n,b.deleted from bk_export e join bk_result b using(tbl) loop
  if r.n<>r.deleted then raise exception 'Set %: % exported but % deleted: rolled back',r.tbl,r.n,r.deleted;end if;
 end loop;
 for r in select * from bk_trg loop execute format('alter table %s enable trigger %I',r.tbl,r.tg);end loop;
end $$;
\echo == Deleted (= exported)
select * from bk_result order by 1;
commit;
\echo APPLIED: committed.
SQL
} > "$OUT/apply.psql"
t0=$(date +%s%N)
if ! "${PSQL[@]}" -f "$OUT/apply.psql" 2>&1 | tee "$OUT/apply.log"; then
  echo "::error::Apply failed: the transaction rolled back, nothing deleted."; exit 1
fi

echo "delete transaction (locks held at most): $(( ($(date +%s%N)-t0)/1000000 )) ms"

# VACUUM FULL blocks READS of one table while it is rewritten. dir_field_provenance, read by every business page, is skipped
# when it lost no rows. The others always run (instant when small), so a second run finishes a vacuum that failed.
echo "== VACUUM FULL"
for t in dir_import_rows dir_import_extra_rows dir_place_actions dir_place_history dir_field_provenance; do
  n=$(awk -F'\t' -v t="$t" '$1==t{print $2}' "$OUT/manifest.tsv")
  if [ "$n" = "0" ] && [ "$t" = dir_field_provenance ]; then echo "skip $t (0 rows deleted)"; continue; fi
  s0=$(date +%s%N)
  PGOPTIONS="$PGOPTIONS -c lock_timeout=60000" "${PSQL[@]}" -qc "vacuum (full, analyze) public.\"$t\";"
  echo "vacuum full $t: $(( ($(date +%s%N)-s0)/1000000 )) ms"
done
echo "== Sizes after"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-after.txt"
