-- The switches of the rules of the publications and what their round did, whole (src/lib/datos/rondas, docs/infra/reglas-de-publicaciones.md). No names, texts nor contact.
create table datos_publication_rules(rule text primary key,state text not null check(state in('off','on')),since text,updated_at text not null,check(state='off' or since is not null)) without rowid;
create table datos_publication_round_log(id text primary key,rule text not null,action text not null,ref_id text not null,episode text not null,person_id text not null,via text not null,at text not null) without rowid;
create unique index publication_round_log_rule_action_ref_id_episode_person_id_key on datos_publication_round_log(rule,action,ref_id,episode,person_id);
create index datos_publication_round_log_at on datos_publication_round_log(at);
create index datos_publication_round_log_person on datos_publication_round_log(person_id,at);
insert into datos_areas(area) values('rondas');
