-- Copies of what people did, of the state of what was sent and of the costs (docs/infra/actividad-d1.md). PRIVATE: accounts and e-mail
-- addresses; read only by the server. No message, token or payload. Same names and columns as the source (src/lib/data-d1/tables.ts).
create table interaction_events(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text,created_at text,event_type text,professional_id text,viewer_user_id text,visitor_hash text,source text,locale text,category_id text,metadata text,legacy_source text) without rowid;
create index interaction_events_id on interaction_events(id);
create index interaction_events_created_at on interaction_events(created_at);
create index interaction_events_professional_id_created_at on interaction_events(professional_id,created_at);
create index interaction_events_viewer_user_id on interaction_events(viewer_user_id);
create index interaction_events_event_type_created_at on interaction_events(event_type,created_at);
create table app_journey_events(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 event_id text,action text,target text,section text,value integer,viewer_user_id text,visitor_hash text,runtime text,created_at text) without rowid;
create index app_journey_events_created_at on app_journey_events(created_at);
create table growth_conversion_events(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 event_id text,is_baseline integer,action text,audience text,actor_hash text,attribution text,status text,attempts integer,next_attempt_at text,locked_at text,sent_at text,delivery_mode text,created_at text) without rowid;
create index growth_conversion_events_event_id on growth_conversion_events(event_id);
create index growth_conversion_events_created_at on growth_conversion_events(created_at);
create table email_deliveries(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text,event_key text,recipient text,purpose text,level text,user_id text,professional_id text,verification_sequence integer,campaign text,status text,attempts integer,available_at text,expires_at text,created_at text,lease_until text,reserved_day text,provider_id text,accepted_at text,delivered_at text,bounced_at text,opened_at text,clicked_at text,last_error text) without rowid;
create index email_deliveries_status_created_at on email_deliveries(status,created_at);
create table email_delivery_suppressions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 recipient text,reason text,created_at text) without rowid;
create table email_cuota_diaria(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 dia text,nivel text,enviados integer,actualizado_en text) without rowid;
create table admin_campaign_sends(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text,campana text,email text,enviado_en text,entregado_en text,abierto_en text,click_en text,rebote_en text,status text,profile_id text) without rowid;
create index admin_campaign_sends_id on admin_campaign_sends(id);
create table admin_cost_services(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 service_id text,monthly_usd real,annual_usd real,since text,usage_note text,usage_updated_at text,notes text,updated_at text) without rowid;
create table admin_cost_entries(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text,kind text,service_id text,vendor text,description text,amount real,currency text,spent_on text,quantity integer,notes text,created_by text,created_at text) without rowid;
create index admin_cost_entries_spent_on on admin_cost_entries(spent_on);
insert into copy_state(area,k,v) select a.value,s.key,s.value
 from json_each('["actividad","envios","costos"]') a,json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
