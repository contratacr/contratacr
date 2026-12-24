import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PGlite} from '@electric-sql/pglite';

// Migration 811: with the account end its lists, their links and its saved listings; those of other people stay.
const A='00000000-0000-4000-8000-00000000000a',B='00000000-0000-4000-8000-00000000000b',GONE='00000000-0000-4000-8000-00000000000c';
const id=n=>`10000000-0000-4000-8000-00000000000${n}`,link=c=>c.repeat(32);

test('the lists and saved listings of a deleted account end, others stay',async()=>{
 const db=new PGlite();
 const guard=readFileSync('supabase/migrations/286_dir_saved_lists.sql','utf8').match(/create or replace function public\.dir_saved_lists_guard\(\)[\s\S]*?end \$\$;/)[0];
 await db.exec(`create role anon;create role authenticated;
  create table public.profiles(id uuid primary key);
  create table public.dir_saved_lists(id uuid primary key,owner_id uuid not null,name text not null,status text not null default 'active',share_token text unique,revision int not null default 1,
   created_at timestamptz not null default now(),updated_at timestamptz not null default now(),check(status='active' or share_token is null));
  create table public.dir_listing_saves(listing_id uuid,profile_id uuid,primary key(listing_id,profile_id));
  ${guard}
  create trigger g before update or delete on public.dir_saved_lists for each row execute function public.dir_saved_lists_guard();
  insert into public.profiles values('${A}'),('${B}');
  insert into public.dir_saved_lists(id,owner_id,name,share_token) values('${id(1)}','${A}','Boda','${link('a')}'),('${id(2)}','${B}','Casa','${link('b')}'),('${id(3)}','${GONE}','Vieja','${link('c')}');
  insert into public.dir_saved_lists(id,owner_id,name,status) values('${id(4)}','${A}','Borrada antes','deleted');
  insert into public.dir_listing_saves values('${id(9)}','${A}'),('${id(9)}','${B}'),('${id(9)}','${GONE}');`);
 await db.exec(readFileSync('supabase/migrations/811_saved_lists_end_with_the_account.sql','utf8'));
 const lists=async()=>(await db.query('select id,name,status,share_token from public.dir_saved_lists order by id')).rows.map(r=>[r.id.at(-1),r.name,r.status,r.share_token]);
 const saves=async()=>(await db.query('select profile_id from public.dir_listing_saves order by 1')).rows.map(r=>r.profile_id);
 assert.deepEqual(await lists(),[['1','Boda','active',link('a')],['2','Casa','active',link('b')],['3','-','deleted',null],['4','Borrada antes','deleted',null]]);
 assert.deepEqual(await saves(),[A,B]);
 await db.query('delete from public.profiles where id=$1',[A]);
 assert.deepEqual(await lists(),[['1','-','deleted',null],['2','Casa','active',link('b')],['3','-','deleted',null],['4','Borrada antes','deleted',null]]);
 assert.deepEqual(await saves(),[B]);
});
