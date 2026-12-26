-- Table reservations and conversations with a business (docs/infra/contactos-d1.md): area `contactos`, same rules as 0001. PRIVATE: the name,
-- phone, e-mail and note of a reservation, only for who manages that business; the last message of each conversation, only for its two
-- sides. The device of a guest, the fingerprint of a private link and the rest of the messages stay in the source.
create table dir_reservation_book(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,kind text,reference text,day text,slot_time text,party_size integer,name text,phone text,email text,note text,customer_id text,has_link integer,status text,revision integer,created_at text) without rowid;
create index dir_reservation_book_place on dir_reservation_book(place_id,day);
create index dir_reservation_book_customer on dir_reservation_book(customer_id,day);
create table dir_reservation_revisions(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 place_id text not null,revision integer) without rowid;
create table dir_place_inbox(_k text primary key,_h text not null,_at integer not null,_seen integer not null,
 id text not null,place_id text not null,customer_id text not null,kind text,subject text,request_group text,last_message_at text,customer_name text,customer_unread integer,business_unread integer,last_sender text,last_body text) without rowid;
create index dir_place_inbox_customer on dir_place_inbox(customer_id,customer_unread);
create index dir_place_inbox_place on dir_place_inbox(place_id,business_unread);
-- Which businesses someone manages: the count of unread conversations asks it on every page.
create index dir_place_managers_user on dir_place_managers(user_id,status);
insert into copy_state(area,k,v) select 'contactos',s.key,s.value from json_each('{"schema":"1","complete":"0","fresh_at":"0","lease":"0","hold":"0","walk_on":"0","walk_run":"0","walk_done_at":"0"}') s;
