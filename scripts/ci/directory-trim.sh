#!/usr/bin/env bash
# Directory trim on TEST (owner 2026-12-14, docs/infra/directory-lean.md). Called by the «Supabase migrations» workflow input
# directory_trim. Steps: guard → sizes before → gzip JSONL export of the directory and its bookkeeping in ONE repeatable-read
# snapshot, verified (lines = rows) → scripts/ci/directory-trim.sql (dry run = same deletes + ROLLBACK) → only with APPLY=true:
# VACUUM FULL of the touched tables → sizes after.
#   SUPABASE_DB_URL=… TARGET_ENV=test scripts/ci/directory-trim.sh export <out_dir>
#   SUPABASE_DB_URL=… TARGET_ENV=test APPLY=false TRIM_TARGET=300 scripts/ci/directory-trim.sh trim <out_dir>
# The workflow uploads <out_dir> (artifact + R2 dir-archive/) BETWEEN the two phases; trim refuses without a clean manifest.
# Hard refusal: TARGET_ENV must be test and the URL must name the test project (never production). TRIM_LOCAL_OK=1 allows
# a 127.0.0.1/localhost database only (local rehearsal against a copy).
set -euo pipefail
PHASE="${1:?export|trim}"
OUT="${2:?out dir}"
case "$PHASE" in export|trim) ;; *) echo "::error::phase must be export or trim"; exit 1 ;; esac
TEST_REF=oqheayqqprpciqdvdaqo
PROD_REF=kskueodxaksxvjrysouw
APPLY="${APPLY:-false}"
TRIM_TARGET="${TRIM_TARGET:-300}"
DIR="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$DIR/../.." && pwd)"

[ -n "${SUPABASE_DB_URL:-}" ] || { echo "::error::Missing SUPABASE_DB_URL"; exit 1; }
case "$SUPABASE_DB_URL" in *"$PROD_REF"*) echo "::error::directory_trim never runs against production."; exit 1 ;; esac
if [ "${TRIM_LOCAL_OK:-}" = "1" ]; then
  case "$SUPABASE_DB_URL" in *@127.0.0.1:*|*@localhost:*) ;; *) echo "::error::TRIM_LOCAL_OK only for a local database."; exit 1 ;; esac
else
  [ "${TARGET_ENV:-}" = "test" ] || { echo "::error::directory_trim only runs with TARGET_ENV=test."; exit 1; }
  case "$SUPABASE_DB_URL" in *"$TEST_REF"*) ;; *) echo "::error::The database URL is not the test project."; exit 1 ;; esac
fi
case "$APPLY" in true|false) ;; *) echo "::error::APPLY must be true or false"; exit 1 ;; esac
[[ "$TRIM_TARGET" =~ ^[0-9]+$ ]] && [ "$TRIM_TARGET" -ge 50 ] && [ "$TRIM_TARGET" -le 2000 ] || { echo "::error::TRIM_TARGET 50..2000"; exit 1; }

mkdir -p "$OUT"
export PGOPTIONS="${PGOPTIONS:-} -c statement_timeout=0 -c lock_timeout=60000"
PSQL=(psql "$SUPABASE_DB_URL" -X -v ON_ERROR_STOP=1)

SIZES_SQL="select pg_size_pretty(pg_database_size(current_database())) as database, pg_database_size(current_database()) as bytes;
select c.relname, pg_size_pretty(pg_total_relation_size(c.oid)) total, c.reltuples::bigint est_rows from pg_class c
 join pg_namespace n on n.oid=c.relnamespace where c.relkind='r' and n.nspname in('public','storage','auth')
 order by pg_total_relation_size(c.oid) desc limit 15;"
if [ "$PHASE" = "trim" ]; then
  [ -s "$OUT/manifest.tsv" ] && [ -s "$OUT/counts.tsv" ] || { echo "::error::No verified export in $OUT: run the export phase first."; exit 1; }
  if awk -F'\t' '$2!=$3' "$OUT/manifest.tsv" | grep -q .; then echo "::error::The export manifest has mismatches."; exit 1; fi
  for t in dir_places dir_place_actions dir_field_provenance dir_place_history dir_import_rows dir_import_extra_rows; do
    grep -q "^$t"$'\t' "$OUT/manifest.tsv" || { echo "::error::$t missing from the export."; exit 1; }
  done
fi

if [ "$PHASE" = "export" ]; then
echo "== Sizes before"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-before.txt"

# Tables to export: bookkeeping, the places, every table with an FK into dir_places, batches and sources.
mapfile -t TABLES < <("${PSQL[@]}" -Atc "
 select distinct t from (
  select unnest(array['dir_places','dir_place_actions','dir_field_provenance','dir_place_history','dir_import_rows',
   'dir_import_extra_rows','dir_import_batches','dir_import_extra_batches','dir_data_sources']) t
  union select c.conrelid::regclass::text from pg_constraint c where c.contype='f' and c.confrelid='public.dir_places'::regclass
 ) z where to_regclass('public.'||regexp_replace(t,'^public\.','')) is not null order by 1")
echo "Exporting ${#TABLES[@]} tables"

{
  echo '\set ON_ERROR_STOP 1'
  echo '\pset pager off'
  echo '\pset format unaligned'
  echo '\pset tuples_only on'
  echo '\pset fieldsep_zero off'
  echo "\\pset fieldsep '\\t'"
  echo '\set FETCH_COUNT 20000'
  echo 'begin isolation level repeatable read read only;'
  echo 'set local statement_timeout=0;'
  echo "\\o $OUT/counts.tsv"
  for t in "${TABLES[@]}"; do b="${t#public.}"; echo "select '$b', count(*) from public.\"$b\";"; done
  for t in "${TABLES[@]}"; do
    b="${t#public.}"
    echo "\\o | gzip -6 > '$OUT/$b.jsonl.gz'"
    echo "select row_to_json(t)::text from public.\"$b\" t;"
  done
  echo '\o'
  echo 'commit;'
} > "$OUT/export.psql"
"${PSQL[@]}" -q -f "$OUT/export.psql"

# Verify: every file has exactly as many lines as rows counted in the same snapshot, and every line is JSON.
echo "== Export check"
bad=0
: > "$OUT/manifest.tsv"
while IFS=$'\t' read -r t n; do
  [ -n "$t" ] || continue
  lines=$(gzip -dc "$OUT/$t.jsonl.gz" | wc -l | tr -d ' ')
  if [ "$n" != "0" ]; then first=$( (gzip -dc "$OUT/$t.jsonl.gz" | head -c 1) 2>/dev/null || true); else first='{'; fi
  sha=$(sha256sum "$OUT/$t.jsonl.gz" | cut -d' ' -f1)
  bytes=$(stat -c %s "$OUT/$t.jsonl.gz")
  ok=ok; { [ "$lines" = "$n" ] && [ "$first" = "{" ]; } || { ok=MISMATCH; bad=1; }
  printf '%s\t%s\t%s\t%s\t%s\n' "$t" "$n" "$lines" "$bytes" "$sha" >> "$OUT/manifest.tsv"
  printf '%-36s rows=%-8s lines=%-8s gz=%-10s %s\n' "$t" "$n" "$lines" "$bytes" "$ok"
done < "$OUT/counts.tsv"
[ "$bad" = 0 ] || { echo "::error::Export check failed: nothing is trimmed."; exit 1; }
echo "Export verified: $OUT"
exit 0
fi

# Slugs named by the repo (e2e tests, Pro demo, CI scripts): those places are always kept.
grep -rhoE '\b[a-z0-9]+(-[a-z0-9]+)*-[0-9a-f]{6,8}\b' "$ROOT/tests" "$ROOT/scripts/pro" "$ROOT/scripts/ci" 2>/dev/null | sort -u > "$OUT/pinned.txt" || true
echo "Pinned slug candidates: $(wc -l < "$OUT/pinned.txt")"

mapfile -t TABLES < <(cut -f1 "$OUT/manifest.tsv")
echo "== Trim (apply=$APPLY, target=$TRIM_TARGET)"
"${PSQL[@]}" -v apply="$APPLY" -v target="$TRIM_TARGET" -v counts="$OUT/counts.tsv" -v pinned="$OUT/pinned.txt" \
  -f "$DIR/directory-trim.sql" 2>&1 | tee "$OUT/trim.log"
[ "${PIPESTATUS[0]}" = 0 ] || exit 1

if [ "$APPLY" = "true" ]; then
  echo "== VACUUM FULL"
  for t in "${TABLES[@]}"; do
    b="${t#public.}"
    echo "vacuum full $b"; "${PSQL[@]}" -qc "vacuum (full, analyze) public.\"$b\";"
  done
  echo "== Sizes after"; "${PSQL[@]}" -c "$SIZES_SQL" | tee "$OUT/sizes-after.txt"
else
  echo "DRY RUN: exports written and verified; the database is unchanged."
fi
