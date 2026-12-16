-- Migration 774: guías de precios de servicios («¿Cuánto cuesta X en Costa Rica?»), BORRADOR 2026-12-16.
--
-- service_price_observations guarda cada evidencia de precio con su fuente, unidad, fecha y URL. Nunca guarda un precio
-- individual de un profesional o de un cliente: los datos propios entran ya agregados (p25–p75, sample_size).
-- Dos familias que no se mezclan:
--   kind = 'market'          → precios reales (perfiles, cotizaciones, presupuestos, listas públicas). Dan el rango.
--   kind = 'official_floor'  → pisos legales (salarios mínimos MTSS); 'official_tariff' → aranceles (CFIA, Colegios,
--                               ARESEP). Se muestran aparte como «Referencia oficial», nunca dentro del rango típico.
-- La tabla no se lee con la llave pública: solo la vista agregada service_price_guides, que publica un rango de
-- mercado únicamente con 5 o más aportantes distintos.
-- Idempotente. NO aplicar a mano: se despacha con el workflow «Supabase migrations» (target=test).

create table if not exists public.service_price_observations (
  id uuid primary key default gen_random_uuid(),
  source text not null,                       -- 'mtss_salarios_minimos', 'contratacr_perfiles', 'contratacr_cotizaciones', …
  kind text not null check (kind in ('market', 'official_floor', 'official_tariff')),
  service text not null,                      -- id de categoría del catálogo (electricidad, plomeria, …)
  variant text not null default '',           -- ocupación o variante (p. ej. «Albañil», «Limpieza profunda»)
  region text not null default 'CR',          -- 'CR' nacional, o id de provincia / cantón
  unit text not null check (unit in ('por_hora', 'por_dia', 'por_mes', 'por_visita', 'por_proyecto', 'por_m2', 'pct_obra', 'por_consulta')),
  low numeric not null check (low > 0),
  high numeric check (high is null or high >= low),
  typical numeric,
  currency text not null default 'CRC',
  observed_on date not null,
  valid_from date,                            -- fecha de vigencia del decreto o tarifa, si aplica
  evidence_url text,
  evidence_note text,
  sample_size integer check (sample_size is null or sample_size > 0),
  confidence numeric not null default 0.5 check (confidence between 0 and 1),
  created_at timestamptz not null default now(),
  constraint service_price_obs_official_has_evidence check (kind = 'market' or evidence_url is not null),
  constraint service_price_obs_unique unique (source, service, variant, region, unit, kind, observed_on)
);

comment on table public.service_price_observations is
  'Evidencias de precio de servicios para las guías «¿Cuánto cuesta…?». Datos propios solo agregados (sin precios individuales).';

create index if not exists idx_service_price_obs_service on public.service_price_observations (service, unit, kind, observed_on desc);

alter table public.service_price_observations enable row level security;
-- Sin políticas: anon y authenticated no leen ni escriben. Escribe el recolector con la llave de servicio.
revoke all on public.service_price_observations from anon, authenticated;

-- Vista pública agregada. Corre con los permisos de su dueño (sin security_invoker) A PROPÓSITO: expone solo agregados.
-- Mercado: últimos 365 días, la observación más reciente por fuente y variante, con su valor típico (o el punto medio)
-- y su sample_size.
-- Referencia oficial: la observación vigente más reciente de cada variante.
create or replace view public.service_price_guides as
with market as (
  -- Solo la observación más reciente de cada (fuente, servicio, variante, región, unidad): una corrida diaria no
  -- vuelve a sumar los mismos aportantes cada día ni infla el mínimo de 5.
  select distinct on (source, service, variant, region, unit)
         service, region, unit,
         coalesce(typical, (low + coalesce(high, low)) / 2) as value,
         coalesce(sample_size, 1) as contributors,
         observed_on, source
  from public.service_price_observations
  where kind = 'market' and observed_on >= current_date - 365
  order by source, service, variant, region, unit, observed_on desc
),
market_agg as (
  select service, region, unit,
         sum(contributors)::int as sample_size,
         round(percentile_cont(0.25) within group (order by value)) as low,
         round(percentile_cont(0.5) within group (order by value)) as typical,
         round(percentile_cont(0.75) within group (order by value)) as high,
         max(observed_on) as last_updated,
         array_agg(distinct source order by source) as sources
  from market
  group by service, region, unit
),
official as (
  select distinct on (service, variant, region, unit, kind)
         service, region, unit, kind, variant, low, valid_from, evidence_url, observed_on
  from public.service_price_observations
  where kind <> 'market' and (valid_from is null or valid_from <= current_date)  -- un decreto futuro no se muestra antes de regir
  order by service, variant, region, unit, kind, observed_on desc
)
select m.service, m.region, m.unit, 'market'::text as kind, ''::text as variant,
       m.low, m.typical, m.high, m.sample_size, m.last_updated, m.sources, null::date as valid_from, null::text as evidence_url
from market_agg m
where m.sample_size >= 5                       -- mínimo para publicar un rango
union all
select o.service, o.region, o.unit, o.kind, o.variant,
       o.low, null, null, null, o.observed_on, array[]::text[], o.valid_from, o.evidence_url
from official o;

comment on view public.service_price_guides is
  'Guías de precios: rango de mercado (p25, mediana, p75; solo con 5+ aportantes) y referencias oficiales aparte.';

grant select on public.service_price_guides to anon, authenticated;

-- Agregado server-side de datos privados propios (presupuestos de solicitudes y cotizaciones). Solo la llave de
-- servicio lo lee; el recolector lo copia como observación 'market' ya agregada. Un aportante = un cliente o un
-- profesional distinto; con menos de 5 la fila no aparece.
create or replace view public.service_price_own_aggregates as
with budgets as (
  select p.category_id as service, p.client_id as contributor,
         (coalesce(p.budget_min, p.budget_max) + coalesce(p.budget_max, p.budget_min)) / 2.0 as value
  from public.projects p
  where p.category_id is not null and coalesce(p.budget_min, p.budget_max) > 0
    and p.created_at >= now() - interval '365 days'
),
quotes as (
  select pr.category_id as service, q.professional_id as contributor, q.total::numeric as value
  from public.quotes q join public.projects pr on pr.id = q.project_id
  where pr.category_id is not null and q.total > 0 and q.status in ('sent', 'accepted')
    and q.created_at >= now() - interval '365 days'
)
select 'contratacr_presupuestos'::text as source, service, 'por_proyecto'::text as unit,
       count(distinct contributor)::int as sample_size,
       round(percentile_cont(0.25) within group (order by value)) as low,
       round(percentile_cont(0.5) within group (order by value)) as typical,
       round(percentile_cont(0.75) within group (order by value)) as high
from budgets group by service having count(distinct contributor) >= 5
union all
select 'contratacr_cotizaciones', service, 'por_proyecto',
       count(distinct contributor)::int,
       round(percentile_cont(0.25) within group (order by value)),
       round(percentile_cont(0.5) within group (order by value)),
       round(percentile_cont(0.75) within group (order by value))
from quotes group by service having count(distinct contributor) >= 5;

revoke all on public.service_price_own_aggregates from anon, authenticated;

notify pgrst, 'reload schema';
