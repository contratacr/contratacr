-- "Administrar mi negocio" in objects (docs/infra/negocio-en-objetos.md, section 5): where each business is. PRIVATE. Only ids, a state and hours.
-- A business without a row is in Supabase, as always. `object`: it is in its object. `to_object`: it is going there, and until it arrives it is read in Supabase. `to_base`: it is
-- coming back, and until it arrives it is read in its object. On the way nobody writes in either of the two. `token`: whose trip it is, so that another one does not end it.
create table pro_place(owner text primary key,place text not null check(place in('object','to_object','to_base')),token text not null,since integer not null) without rowid;
-- Everybody who had something in that business when it went. Its rows of before stay in Supabase: whoever is here is asked in the object, not there.
create table pro_place_people(person text not null,owner text not null,primary key(person,owner)) without rowid;
create index pro_place_people_owner on pro_place_people(owner);
