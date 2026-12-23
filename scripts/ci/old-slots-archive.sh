#!/usr/bin/env bash
# Archive of past availability slots (2026-12-23, docs/infra/directory-lean.md «Segunda reducción»). Called by the «Supabase
# migrations» workflow, input old_slots_archive, for test AND production. Same pattern as bookkeeping-archive.sh; touches ONLY
# public.availability_slots, and in it only slots of more than 7 days ago: the rule cleanup_operational_retention() (146, 172)
# already sets for this table and that no job runs. No screen, route or SQL function reads the table today; bookings keep their
# own date and time. Future slots stay.
#   count  <out_dir>  read-only session: rows and sizes (dry_run=true runs only this).
#   export <out_dir>  availability_slots.jsonl.gz, counts.tsv (rows + key fingerprint + cut date), manifest.tsv.
#   apply  <out_dir>  ONE transaction: lock → recount with the SAME cut date and compare rows and fingerprint → delete
#                     (deleted = exported, else all rolls back) → commit. Then VACUUM FULL.
set -euo pipefail
PHASE="${1:?count|export|apply}"
OUT="${2:?out dir}"
case "$PHASE" in count|export|apply) ;; *) echo "::error::phase must be count, export or apply"; exit 1 ;; esac
TEST_REF=oqheayqqprpciqdvdaqo
PROD_REF=kskueodxaksxvjrysouw
T=availability_slots

[ -n "${SUPABASE_DB_URL:-}" ] || { echo "::error::Missing SUPABASE_DB_URL"; exit 1; }
case "${TARGET_ENV:-}" in
  test) case "$SUPABASE_DB_URL" in *"$PROD_REF"*) echo "::error::test run with a production URL."; exit 1 ;; *"$TEST_REF"*) ;; *) echo "::error::The database URL is not the test project."; exit 1 ;; esac ;;
  production) case "$SUPABASE_DB_URL" in *"$PROD_REF"*) ;; *) echo "::error::The database URL is not the production project."; exit 1 ;; esac
    [ "${CONFIRM_PRODUCTION:-}" = "ARCHIVAR-HORARIOS-PROD" ] || { echo "::error::production needs confirm_production=ARCHIVAR-HORARIOS-PROD."; exit 1; } ;;
  local) case "$SUPABASE_DB_URL" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "::error::TARGET_ENV=local only for a local database (rehearsal)."; exit 1 ;; esac ;;
  *) echo "::error::TARGET_ENV must be test or production."; exit 1 ;;
esac

mkdir -p "$OUT"
PSQL=(psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1)
SIZES_SQL="select pg_size_pretty(pg_database_size(current_database())) base, pg_size_pretty(pg_total_relation_size('public.$T')) tabla, pg_total_relation_size('public.$T') bytes, (select count(*) from public.$T) filas;"
FP_COLS="count(*) n, md5(coalesce(string_agg(id::text, ',' order by id), '')) fp"

if [ "$PHASE" = "count" ]; then
  # Settings said again in SQL: a pooler may drop PGOPTIONS.
  "${PSQL[@]}" -q <<SQL | tee "$OUT/counts-now.txt"
begin transaction read only;
set local statement_timeout='5min';
\echo == Now (read only)
$SIZES_SQL
\echo == Slots that would be archived and deleted (more than 7 days ago) and slots that stay
select slot_date < current_date - 7 archivar, count(*) filas, min(slot_date) desde, max(slot_date) hasta, max(created_at)::date ultima_escritura from public.$T group by 1 order by 1 desc;
\echo == Database functions that name the table (expected: audit_user_row_change, cleanup_operational_retention)
select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prosrc like '%$T%' order by 1;
\echo == Foreign keys that point to it (expected: none)
select conrelid::regclass tabla, conname from pg_constraint where confrelid='public.$T'::regclass;
commit;
SQL
  echo "DRY RUN: only counted; nothing exported, nothing changed."
  exit 0
fi

export PGOPTIONS="${PGOPTIONS:-} -c statement_timeout=0"

if [ "$PHASE" = "export" ]; then
  "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-before.txt"
  cut=$("${PSQL[@]}" -qAtc "select current_date - 7")
  [[ "$cut" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || { echo "::error::No cut date."; exit 1; }
  {
    echo '\pset format unaligned'
    echo '\pset tuples_only on'
    echo "\\pset fieldsep '\\t'"
    echo '\set FETCH_COUNT 20000'
    echo 'begin isolation level repeatable read read only;'
    echo "\\o $OUT/counts.tsv"
    echo "select '$T', n, fp, '$cut' from (select $FP_COLS from public.$T where slot_date < date '$cut') x;"
    echo "\\o | gzip -6 > '$OUT/$T.jsonl.gz'"
    echo "select row_to_json(t)::text from public.$T t where slot_date < date '$cut';"
    echo '\o'
    echo 'commit;'
  } > "$OUT/export.psql"
  "${PSQL[@]}" -q -f "$OUT/export.psql"
  IFS=$'\t' read -r t n fp cutdate < "$OUT/counts.tsv"
  lines=$(gzip -dc "$OUT/$T.jsonl.gz" | wc -l | tr -d ' ')
  notjson=$(gzip -dc "$OUT/$T.jsonl.gz" | grep -cv '^{.*}$' || true)
  printf '%s\t%s\t%s\t%s\t%s\n' "$t" "$n" "$lines" "$(stat -c %s "$OUT/$T.jsonl.gz")" "$(sha256sum "$OUT/$T.jsonl.gz" | cut -d' ' -f1)" > "$OUT/manifest.tsv"
  cat "$OUT/manifest.tsv"
  { [ "$lines" = "$n" ] && [ "$notjson" = "0" ]; } || { echo "::error::Export check failed (rows $n, lines $lines, not JSON $notjson): nothing is deleted."; exit 1; }
  echo "Export verified: $OUT"
  exit 0
fi

# ---- apply
[ -s "$OUT/manifest.tsv" ] && [ -s "$OUT/counts.tsv" ] || { echo "::error::No verified export in $OUT: run export first."; exit 1; }
IFS=$'\t' read -r t n fp cut < "$OUT/counts.tsv"
IFS=$'\t' read -r mt mn mlines _ msha < "$OUT/manifest.tsv"
{ [ "$t" = "$T" ] && [ "$mt" = "$T" ] && [ "$mn" = "$n" ] && [ "$mlines" = "$n" ] && [[ "$n" =~ ^[0-9]+$ ]] && [[ "$fp" =~ ^[0-9a-f]{32}$ ]] && [[ "$cut" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] \
  && [ "$(sha256sum "$OUT/$T.jsonl.gz" | cut -d' ' -f1)" = "$msha" ]; } || { echo "::error::The export and its manifest do not match: nothing deleted."; exit 1; }
if ! "${PSQL[@]}" <<SQL 2>&1 | tee "$OUT/apply.log"
begin;
set local lock_timeout='15s';
set local statement_timeout='120s';
lock table public.$T in exclusive mode;
\echo == Locked check, delete (deleted = exported)
do \$\$declare r record;cnt bigint;begin
 select $FP_COLS into r from public.$T where slot_date < date '$cut';
 if r.n<>$n or r.fp<>'$fp' then raise exception 'The slots changed since the export ($n exported, % now): nothing deleted, export again',r.n;end if;
 delete from public.$T where slot_date < date '$cut';
 get diagnostics cnt=row_count;
 if cnt<>$n then raise exception '$n exported but % deleted: rolled back',cnt;end if;
 raise notice 'deleted % rows',cnt;
end \$\$;
commit;
\echo APPLIED: committed.
SQL
then echo "::error::Apply failed: the transaction rolled back, nothing deleted."; exit 1; fi
PGOPTIONS="$PGOPTIONS -c lock_timeout=60000" "${PSQL[@]}" -qc "vacuum (full, analyze) public.$T;"
"${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-after.txt"
