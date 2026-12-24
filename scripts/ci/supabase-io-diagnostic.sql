-- Supabase IO diagnostic (2026-11-29, docs/infra/supabase-io-budget.md). READ ONLY: run by the «Supabase migrations»
-- workflow input io_diagnostic (test only) with PGOPTIONS default_transaction_read_only=on and a statement timeout.
-- Never resets statistics, never creates an extension: a missing view is reported, not installed.
\pset pager off
\pset footer off
\timing off
select now() at time zone 'UTC' as utc_now, current_setting('server_version') as pg, current_setting('shared_buffers') as shared_buffers,
       current_setting('work_mem') as work_mem, current_setting('default_transaction_read_only') as read_only_session;

\echo '== Running now: oldest first, who blocks whom, connections (for when the database does not answer)'
select pid,usename,application_name app,state,wait_event_type wt,wait_event we,now()-xact_start xact_age,now()-query_start query_age,pg_blocking_pids(pid) blocked_by,left(regexp_replace(query,'\s+',' ','g'),200) query
 from pg_stat_activity where pid<>pg_backend_pid() and state<>'idle' order by xact_start nulls last limit 25;
select usename,state,count(*) from pg_stat_activity group by 1,2 order by 3 desc;
select l.relation::regclass rel,l.mode,l.granted,l.pid from pg_locks l where l.mode in('AccessExclusiveLock','ExclusiveLock','ShareRowExclusiveLock') and l.relation is not null or not l.granted limit 30;

\echo '== Database: cache hit ratio, temp files, rows written since the last stats reset'
select datname, stats_reset, blks_read, blks_hit,
       round(100.0*blks_hit/nullif(blks_hit+blks_read,0),2) as cache_hit_pct,
       temp_files, pg_size_pretty(temp_bytes) as temp_bytes,
       tup_inserted, tup_updated, tup_deleted, xact_commit
from pg_stat_database where datname=current_database();

\echo '== Tables by size (top 25)'
select c.relname, pg_size_pretty(pg_total_relation_size(c.oid)) as total, pg_size_pretty(pg_relation_size(c.oid)) as heap,
       pg_size_pretty(pg_indexes_size(c.oid)) as indexes, c.reltuples::bigint as est_rows
from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind='r' and n.nspname in ('public','auth','storage','cron','net')
order by pg_total_relation_size(c.oid) desc limit 25;

\echo '== Table IO: heap and index blocks read from disk (top 25)'
select relname, heap_blks_read, heap_blks_hit, idx_blks_read, idx_blks_hit, toast_blks_read,
       round(100.0*heap_blks_hit/nullif(heap_blks_hit+heap_blks_read,0),2) as heap_hit_pct
from pg_statio_user_tables order by coalesce(heap_blks_read,0)+coalesce(idx_blks_read,0)+coalesce(toast_blks_read,0) desc limit 25;

\echo '== Seq scans and write churn (top 25 by rows read sequentially)'
select relname, seq_scan, seq_tup_read, idx_scan, n_tup_ins, n_tup_upd, n_tup_hot_upd, n_tup_del, n_live_tup, n_dead_tup,
       last_autovacuum, autovacuum_count, last_autoanalyze, autoanalyze_count
from pg_stat_user_tables order by seq_tup_read desc limit 25;

\echo '== Most written tables (top 15)'
select relname, n_tup_ins, n_tup_upd, n_tup_del, n_dead_tup, autovacuum_count
from pg_stat_user_tables order by n_tup_ins+n_tup_upd+n_tup_del desc limit 15;

\echo '== Unused indexes larger than 1 MB'
select s.relname, s.indexrelname, s.idx_scan, pg_size_pretty(pg_relation_size(s.indexrelid)) as size
from pg_stat_user_indexes s where s.idx_scan=0 and pg_relation_size(s.indexrelid)>1024*1024
order by pg_relation_size(s.indexrelid) desc limit 20;

\echo '== Scheduled jobs (pg_cron)'
select exists(select 1 from pg_extension where extname='pg_cron') as has_cron \gset
\if :has_cron
select jobid, jobname, schedule, active, left(command,80) as command from cron.job order by jobid;
select j.jobname, count(*) as runs_24h, max(d.start_time) as last_run
from cron.job_run_details d join cron.job j on j.jobid=d.jobid
where d.start_time>now()-interval '24 hours' group by j.jobname order by runs_24h desc;
\else
\echo 'pg_cron is not installed.'
\endif

\echo '== pg_stat_statements'
select exists(select 1 from pg_extension where extname='pg_stat_statements') as has_pss \gset
\if :has_pss
\echo '-- Top 20 by blocks read from disk (shared_blks_read)'
select calls, round(total_exec_time::numeric/1000,1) as total_s, round(mean_exec_time::numeric,1) as mean_ms,
       shared_blks_read, shared_blks_hit, shared_blks_dirtied, shared_blks_written, temp_blks_read, temp_blks_written,
       rolname, left(regexp_replace(query,'\s+',' ','g'),160) as query
from extensions.pg_stat_statements s join pg_roles r on r.oid=s.userid
order by shared_blks_read desc limit 20;
\echo '-- Top 20 by total execution time'
select calls, round(total_exec_time::numeric/1000,1) as total_s, round(mean_exec_time::numeric,1) as mean_ms,
       shared_blks_read, temp_blks_written, rolname, left(regexp_replace(query,'\s+',' ','g'),160) as query
from extensions.pg_stat_statements s join pg_roles r on r.oid=s.userid
order by total_exec_time desc limit 20;
\echo '-- Top 15 by blocks written or dirtied (writes) and temp files'
select calls, shared_blks_dirtied, shared_blks_written, temp_blks_written, wal_bytes, rolname,
       left(regexp_replace(query,'\s+',' ','g'),160) as query
from extensions.pg_stat_statements s join pg_roles r on r.oid=s.userid
order by shared_blks_dirtied+shared_blks_written+temp_blks_written desc limit 15;
\echo '-- Top 15 by calls'
select calls, round(mean_exec_time::numeric,2) as mean_ms, shared_blks_read, rolname, left(regexp_replace(query,'\s+',' ','g'),160) as query
from extensions.pg_stat_statements s join pg_roles r on r.oid=s.userid
order by calls desc limit 15;
\else
\echo 'pg_stat_statements is not installed (not created here: this diagnostic is read only).'
\endif

\echo '== Directory size'
select status, count(*) from public.dir_places group by status order by 2 desc;
select relname, n_live_tup, n_tup_ins, n_tup_upd, n_tup_del from pg_stat_user_tables
where relname in ('dir_place_activity_seen','dir_place_activity_daily','app_rate_limit_buckets','app_journey_events','app_usage_events',
 'dir_place_history','dir_place_actions','dir_field_provenance','audit_log_entries')
order by relname;
