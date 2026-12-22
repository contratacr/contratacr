-- Database size audit (2026-12-22, docs/infra/directory-lean.md «Qué más ocupa espacio»). READ ONLY: run by
-- bookkeeping-archive.sh count (dry run), test and production. The logs are public: only relation names, sizes, row counts
-- and dates; never row contents, account ids or the command text of a cron job.
\pset pager off
\pset footer off
\echo '== Size by schema'
select n.nspname esquema, pg_size_pretty(sum(pg_total_relation_size(c.oid))) total from pg_class c join pg_namespace n on n.oid=c.relnamespace
where c.relkind in('r','m') group by 1 having sum(pg_total_relation_size(c.oid))>65536 order by sum(pg_total_relation_size(c.oid)) desc;
\echo '== Tables over 512 kB (dead = rows deleted or updated, space not returned)'
select n.nspname||'.'||c.relname tabla, pg_size_pretty(pg_total_relation_size(c.oid)) total, pg_size_pretty(pg_relation_size(c.oid)) datos,
 pg_size_pretty(pg_indexes_size(c.oid)) indices, pg_size_pretty(pg_total_relation_size(c.oid)-pg_relation_size(c.oid)-pg_indexes_size(c.oid)) toast,
 c.reltuples::bigint filas_aprox, s.n_dead_tup dead
from pg_class c join pg_namespace n on n.oid=c.relnamespace left join pg_stat_all_tables s on s.relid=c.oid
where c.relkind in('r','m') and n.nspname not in('pg_toast') and pg_total_relation_size(c.oid)>524288 order by pg_total_relation_size(c.oid) desc limit 60;
\echo '== Indexes over 256 kB with the fewest reads (unique/primary ones enforce a rule: never drop)'
select (select stats_reset from pg_stat_database where datname=current_database()) stats_desde, s.relname tabla, s.indexrelname indice, s.idx_scan lecturas,
 pg_size_pretty(pg_relation_size(s.indexrelid)) tamano, i.indisunique unico
from pg_stat_user_indexes s join pg_index i on i.indexrelid=s.indexrelid
where pg_relation_size(s.indexrelid)>262144 and s.idx_scan<50 order by i.indisunique, pg_relation_size(s.indexrelid) desc limit 40;
\echo '== Log tables: age and rows past 90 / 180 days'
select coalesce(string_agg(format('select %L tabla,pg_size_pretty(pg_total_relation_size(%L::regclass)) total,count(*) filas,min(created_at)::date desde,max(created_at)::date hasta,count(*) filter(where created_at<now()-interval ''90 days'') mas_de_90_dias,count(*) filter(where created_at<now()-interval ''180 days'') mas_de_180_dias from public.%I',t,'public.'||t,t),' union all '),'') q
from unnest(array['user_action_audit','app_usage_events','interaction_events','app_journey_events','notifications','growth_conversion_events']) t
where exists(select 1 from information_schema.columns c where c.table_schema='public' and c.table_name=t and c.column_name='created_at') \gset
select length(:'q')>0 as has_logs \gset
\if :has_logs
:q order by 1;
\endif
select to_regclass('public.user_action_audit') is not null as has_audit \gset
\if :has_audit
\echo '== user_action_audit by table'
select entity_table, count(*) filas, pg_size_pretty(sum(pg_column_size(a.*))) datos from public.user_action_audit a group by 1 order by sum(pg_column_size(a.*)) desc limit 12;
\endif
\echo '== dir_field_provenance: rows that are not the latest of their place and field'
select count(*) filas, count(*) filter(where not ultima) anteriores, pg_size_pretty(sum(b) filter(where not ultima)) datos_anteriores
from (select pg_column_size(f.*) b, row_number() over(partition by place_id,field order by id desc)=1 ultima from public.dir_field_provenance f) z;
\echo '== Scheduled jobs (is the 90/180-day cleanup scheduled?)'
select to_regclass('cron.job') is not null as has_cron \gset
\if :has_cron
select jobname, schedule, active, command ilike '%cleanup_operational_retention%' limpieza_operativa from cron.job order by jobname;
\endif
