#!/usr/bin/env bash
# Import bookkeeping archive (owner 2026-12-21, docs/infra/directory-lean.md). Called by the «Supabase migrations» workflow
# input bookkeeping_archive, for test AND production. Touches ONLY import bookkeeping, never dir_places, dir_place_hours,
# dir_place_media or user tables:
#   dir_import_rows, dir_import_extra_rows          all rows            → TRUNCATE
#   dir_place_actions, dir_place_history            system importer actor rows only (owner/user/staff rows stay) → DELETE
#   dir_field_provenance                            rows whose place no longer exists (orphans) → DELETE
# Phases (the workflow uploads <out_dir> to the artifact and R2 BETWEEN export and apply):
#   count  <out_dir>  read-only session: rows per set + sizes (dry_run=true runs only this).
#   export <out_dir>  one repeatable-read snapshot → <table>.jsonl.gz, counts.tsv (rows + key fingerprint), manifest.tsv
#                     (lines = rows, every line JSON).
#   apply  <out_dir>  ONE transaction: lock the 5 tables (+ dir_places SHARE, so no place disappears) → recount each set and
#                     compare rows AND key fingerprint with the export (any difference = abort, nothing deleted) → disable
#                     the dir_immutable() triggers by name → TRUNCATE / DELETE (deleted rows must equal exported rows) →
#                     re-enable → commit. Then VACUUM FULL of the 5 tables and sizes after.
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

mkdir -p "$OUT"
PSQL=(psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1)

# The ONE definition of each set (table#where#key). Used by count, export, the locked recount and the delete.
SETS=(
  "dir_import_rows#true#t.batch_id::text||':'||t.row_no"
  "dir_import_extra_rows#true#t.batch_id::text||':'||t.row_no"
  "dir_place_actions#t.actor_id='$SYS'::uuid#t.action_id::text"
  "dir_place_history#t.actor_id='$SYS'::uuid#t.id::text"
  "dir_field_provenance#not exists(select 1 from public.dir_places p where p.id=t.place_id)#t.id::text"
)
TABLES="dir_import_rows dir_import_extra_rows dir_place_actions dir_place_history dir_field_provenance"
fp_sql() { # table where key → "select 'table', count(*), md5(sorted keys)"
  echo "select '$1', count(*), md5(coalesce(string_agg(k, ',' order by k), '')) from (select $3 as k from public.\"$1\" t where $2) z;"
}
SIZES_SQL="select pg_size_pretty(pg_database_size(current_database())) as database, pg_database_size(current_database()) as bytes;
select c.relname as tabla, pg_size_pretty(pg_total_relation_size(c.oid)) as total, pg_total_relation_size(c.oid) as bytes,
 (select count(*) from public.dir_places) as places_info
 from pg_class c join pg_namespace n on n.oid=c.relnamespace
 where n.nspname='public' and c.relname in('$(echo $TABLES | sed "s/ /','/g")') order by pg_total_relation_size(c.oid) desc;"

if [ "$PHASE" = "count" ]; then
  export PGOPTIONS="${PGOPTIONS:-} -c default_transaction_read_only=on -c statement_timeout=600000"
  echo "== Sizes now (read only)"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-now.txt"
  echo "== Rows that would be archived and deleted (table, rows)"
  { for s in "${SETS[@]}"; do IFS='#' read -r t w k <<<"$s"; echo "select '$t' as tabla, count(*) as archivar, (select count(*) from public.\"$t\") as total from public.\"$t\" t where $w;"; done; } \
    | "${PSQL[@]}" -q | tee "$OUT/counts-now.txt"
  echo "== Kept rows by kind (info): actions/history by other actors stay; provenance FK into dir_places"
  "${PSQL[@]}" -c "select 'dir_place_actions' tabla, count(*) filter(where actor_id<>'$SYS'::uuid) otros_actores from public.dir_place_actions
    union all select 'dir_place_history', count(*) filter(where actor_id<>'$SYS'::uuid) from public.dir_place_history;
    select conname, convalidated from pg_constraint where conrelid='public.dir_field_provenance'::regclass and contype='f'
     and confrelid='public.dir_places'::regclass;" | tee -a "$OUT/counts-now.txt"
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
  echo 'create temp table bk_export(tbl text primary key, n bigint not null, fp text not null) on commit drop;'
  echo "\\copy bk_export from '$OUT/counts.tsv'"
  echo 'create temp table bk_now(tbl text primary key, n bigint not null, fp text not null) on commit drop;'
  echo '-- Writers wait (reads go on); no place can be deleted while we decide which provenance is orphaned.'
  echo 'lock table public.dir_import_rows, public.dir_import_extra_rows, public.dir_place_actions, public.dir_place_history, public.dir_field_provenance in exclusive mode;'
  echo 'lock table public.dir_places in share mode;'
  for s in "${SETS[@]}"; do IFS='#' read -r t w k <<<"$s"; echo "insert into bk_now $(fp_sql "$t" "$w" "$k" | sed 's/;$//');"; done
  echo '\echo == Locked check: exported vs now (rows and key fingerprint)'
  echo 'select e.tbl, e.n exported, n.n now, e.fp=n.fp same_keys from bk_export e left join bk_now n using(tbl) order by 1;'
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
if ! "${PSQL[@]}" -f "$OUT/apply.psql" 2>&1 | tee "$OUT/apply.log"; then
  echo "::error::Apply failed: the transaction rolled back, nothing deleted."; exit 1
fi

# Actions and history first (they shrink most), provenance last (keeps nearly all rows; briefly needs its size again).
echo "== VACUUM FULL"
for t in dir_import_rows dir_import_extra_rows dir_place_actions dir_place_history dir_field_provenance; do
  echo "vacuum full $t"; PGOPTIONS="$PGOPTIONS -c lock_timeout=60000" "${PSQL[@]}" -qc "vacuum (full, analyze) public.\"$t\";"
done
echo "== Sizes after"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-after.txt"
