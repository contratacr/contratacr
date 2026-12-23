// The sync and the safety rules of the directory copy, against the real triggers of the local database d1_bench
// (docs/infra/directorio-d1.md). It edits synthetic places there: run it after compare.mjs, with the same folder.
//   node scripts/directory/d1/sync-check.mjs <folder that keeps the local D1>
import assert from 'node:assert/strict';
import {SOURCE,benchDb,benchRpc,lit,loadCode,localD1} from './load.mjs';

const code=await loadCode(),{db,close}=await localD1(process.argv[2]),pg=benchDb(),rpc=benchRpc(pg);
let now=Date.now();
const tick=async(r=rpc)=>{now+=60_000;return code.syncDirectoryCopy(db,r,SOURCE,()=>now++);};
const row=slug=>db.prepare('select * from place where slug=?1').bind(slug).first();
const state=async k=>db.prepare('select v from state where k=?1').bind(k).first('v');
const options={source:SOURCE,maxAgeMs:30*60_000};
const search=(a={},o={})=>code.searchFromCopy(db,{p_vertical:'restaurantes',p_filters:{},p_limit:20,...a},{...options,now,...o});
const slugs=async n=>(await pg.text(`select slug from dir_places where status='published' and vertical_id='restaurant' order by md5(slug) limit ${n}`));
const run=sql=>pg.text(sql+';select 1');
let done=0;const ok=name=>{done++;console.log('ok',name);};

assert.equal((await tick()).complete,true);
await pg.text('select count(dir_sync_changes())');
const s=await slugs(12);

// ---- every path is noted by the triggers
const actor=(await pg.text("select md5('u')::uuid"))[0];
const mutate=(slug,extra)=>pg.json(`select dir_place_mutate(${lit(actor)}::uuid,jsonb_build_object('actionId',gen_random_uuid(),'placeId',id,'revision',revision)||${lit(extra)}::jsonb) from dir_places where slug=${lit(slug)}`);
assert.equal((await mutate(s[0],{action:'status',status:'hidden'})).status,'hidden');
await tick();assert.equal(await row(s[0]),null);
for(const t of ['card','open_at','offer'])assert.equal(await db.prepare(`select count(*) n from ${t} where slug=?1`).bind(s[0]).first('n'),0);
ok('a hidden place leaves the copy in the next run');
await mutate(s[0],{action:'status',status:'published'});await tick();assert.ok(await row(s[0]));ok('published again, it comes back');
await run(`update dir_places set status='removed' where slug=${lit(s[1])}`);await tick();assert.equal(await row(s[1]),null);ok('a change by plain SQL counts too');
await mutate(s[2],{action:'hours',hours:[0,1,2,3,4,5,6].map(weekday=>({weekday,opens:'00:00',closes:'23:59'}))});await tick();assert.equal((await row(s[2])).is24,1);ok('opening hours');
await run(`update dir_places set slug=slug||'-n' where slug=${lit(s[3])}`);await tick();assert.equal(await row(s[3]),null);assert.ok(await row(s[3]+'-n'));ok('a new address replaces the old one');
await run(`insert into dir_place_offers(id,place_id,title,terms,starts_on,ends_on,created_by) select gen_random_uuid(),id,'Oferta','Condiciones',date '2026-12-01',date '2027-01-31',${lit(actor)}::uuid from dir_places where slug=${lit(s[4])}`);
await tick();assert.ok(await db.prepare('select count(*) n from offer where slug=?1').bind(s[4]).first('n')>0);ok('offers');
await run(`delete from dir_place_media where place_id=(select id from dir_places where slug=${lit(s[5])});update dir_places set website=null,rating_avg=4.75,rating_count=812 where slug=${lit(s[5])}`);
await tick();{const c=JSON.parse(await db.prepare('select j from card where slug=?1').bind(s[5]).first('j'));assert.equal(c.rc,812);assert.ok(c.ds<=5);}ok('photos and rating');
await run("update dir_verticals set requires_license=true where id='parking'");await tick();
assert.equal(await db.prepare("select count(*) n from place where v='parking'").first('n'),Number((await pg.text("select count(*) from dir_places where vertical_id='parking' and status='published' and verification_level='license_verified'"))[0]));
await run("update dir_verticals set requires_license=false where id='parking'");await tick();ok('a section that starts to need a licence');

// ---- cards and pages (migration 783): any change takes the old one away at once, and the same run writes the new one
const page=async slug=>{const r=await db.prepare('select c,p from page where slug=?1').bind(slug).first();return r&&{c:JSON.parse(r.c),p:JSON.parse(r.p)};};
for(let i=0;i<120&&await db.prepare('select count(*) n from page_todo').first('n');i++)await tick();
assert.equal(await db.prepare('select count(*) n from page').first('n'),await db.prepare('select count(*) n from place').first('n'));assert.equal(await page(s[1]),null);ok('every place has its page; a removed one has none');
const id=x=>`(select id from dir_places where slug=${lit(x)})`;
await run(`insert into dir_place_about(place_id,about,updated_by) values(${id(s[10])},'Texto nuevo',${lit(actor)}::uuid) on conflict(place_id) do update set about=excluded.about`);await tick();assert.equal((await page(s[10])).p.about,'Texto nuevo');ok('the text of the business');
await run(`insert into dir_events(id,place_id,title,starts_at,created_by) values(gen_random_uuid(),${id(s[10])},'Feria de prueba',now()+interval '5 days',${lit(actor)}::uuid)`);await tick();assert.ok((await page(s[10])).p.events.some(e=>e.title==='Feria de prueba'));
await run(`alter table dir_events disable trigger dir_events_guard;update dir_events set moderation_status='hidden',moderation_reason='Motivo interno' where place_id=${id(s[10])}`);await tick();assert.ok(!(await page(s[10])).p.events.length);ok('an event appears, and leaves when it is hidden');
await run(`set session_replication_role=replica;delete from dir_reviews where place_id=${id(s[11])};set session_replication_role=origin;insert into dir_reviews(id,place_id,author_id,author_name_snapshot,rating,comment) values(gen_random_uuid(),${id(s[11])},gen_random_uuid(),'Persona',5,'Excelente servicio')`);
await tick();{const x=await page(s[11]);assert.equal(x.p.live.reviews,true);assert.equal(x.c.snippet,'Excelente servicio');}ok('a review: the page asks the database for it');
{const read=(await rpc('dir_sync_pages',{p_slugs:[s[11]]})).places,readAt=now;now+=50;await db.batch(code.renewStatements(db,s[11],now));assert.equal(await page(s[11]),null);
 await code.storePages(db,[s[11]],read,readAt);assert.equal(await page(s[11]),null);assert.ok(await row(s[11]));now+=50;await tick();assert.ok(await page(s[11]));ok('after a visitor writes, an older read is not kept');}
{const r=await (async()=>{await db.prepare('insert or ignore into page_todo values(?1)').bind(s[11]).run();return tick(async(n,a)=>{if(n==='dir_sync_pages')throw new Error('dir_sync_pages 404');return rpc(n,a);});})();
 assert.match(r.pagesReason,/404/);assert.equal(r.reason,undefined);assert.equal(r.complete,true);assert.ok(await search());now+=300_000;await tick();ok('a failure of the pages does not stop the lists');}

// ---- the application hides a place while the cron holds an older read of it
{const [place]=(await rpc('dir_sync_places',{p_slugs:[s[6]]})).places,readAt=now;now+=50;
 await db.batch(code.removalStatements(db,[s[6]],now));assert.equal(await row(s[6]),null);assert.equal(await page(s[6]),null);
 await code.storePlaces(db,[place],1,readAt);assert.equal(await row(s[6]),null);
 assert.equal(await db.prepare('select count(*) n from open_at where slug=?1').bind(s[6]).first('n'),0);
 await code.storePlaces(db,[place],1,now+10);assert.ok(await row(s[6]));ok('an older read cannot bring a hidden place back');}

// ---- when the copy is not used
assert.ok(await search());
assert.equal(await search({},{now:now+31*60_000}),null);ok('too old: not used');
assert.equal(await search({},{source:'another-host'}),null);ok('of another database: not used');
await db.prepare("update state set v='0' where k='complete'").run();assert.equal(await search(),null);assert.equal(await code.facetsFromCopy(db,{p_vertical:'restaurantes'},{...options,now}),null);
assert.equal(await code.statsFromCopy(db,'restaurantes',{...options,now}),null);await db.prepare("update state set v='1' where k='complete'").run();ok('incomplete: not used');
for(const a of [{p_vertical:'vehiculos'},{p_vertical:'inmuebles'},{p_vertical:'farmacias',p_filters:{product:'acetaminofen'}},{p_vertical:'farmacias',p_sort:'price_asc'},{p_filters:{unknown:1}},{p_filters:{ratingMin:2}},{p_sort:'distance'},{p_limit:51},
 {p_lat:9.9},{p_vertical:'nada'},{p_cursor:{sort:'relevance',s:[0],k:'p:abc'}},{p_cursor:{sort:'best_rated',s:[0,0,0,0,0,0,0,0],k:'l:abc234'}},{p_filters:{openNow:'1'}},{p_q:'x'.repeat(101)}])assert.equal(await search(a),null,JSON.stringify(a));
ok('what the copy does not answer goes to the database');
assert.equal((await code.syncDirectoryCopy(db,rpc,'another-host',()=>now)).reason,'source');ok('two databases never mix');

// ---- errors, one run at a time
{let calls=0;const r=await tick(async()=>{calls++;throw new Error('dir_sync_changes 503');});assert.equal(calls,1);assert.match(r.reason,/503/);assert.equal((await tick(async()=>{calls++;})).reason,'paused');assert.equal(calls,1);now+=300_000;assert.equal((await tick()).reason,undefined);ok('one failure stops the run and waits five minutes');}
await db.prepare("update state set v=?1 where k='lease'").bind(String(now+90_000)).run();assert.equal((await tick()).reason,'busy');now+=120_000;assert.equal((await tick()).ran,true);ok('never two runs at once');

// ---- the daily comparison finds what nobody noted
await run(`set session_replication_role=replica;update dir_places set status='hidden' where slug=${lit(s[7])};update dir_places set name='Nombre Nuevo',updated_at=now() where slug=${lit(s[8])};set session_replication_role=origin`);
await tick();assert.ok(await row(s[7]));
await db.prepare("update state set v='0' where k='walk_done_at'").run();now+=86_400_000-((now-6*3_600_000)%86_400_000)+3*3_600_000;
for(let i=0;i<60;i++){await tick();if(await state('walk_done_at')!=='0')break;}
assert.equal(await row(s[7]),null);assert.equal((await row(s[8])).nm,'nombre nuevo');ok('the daily comparison removes and corrects');
assert.equal(await db.prepare('select count(*) n from place').first('n'),Number((await pg.text("select count(*) from dir_places where status='published'"))[0]));
// The database answers with almost nothing: not believed.
await db.prepare("update state set v='0' where k='walk_done_at'").run();now+=86_400_000;
await tick(async(name,a)=>name==='dir_sync_slugs'?{rows:[[s[8],0]],next:null}:rpc(name,a));
assert.equal(await state('complete'),'0');assert.ok(await db.prepare('select count(*) n from place').first('n')>20_000);assert.equal(await search(),null);ok('an implausible comparison switches the copy off and deletes nothing');
// Nobody read the changes for three days: everything is compared again before the copy is used.
now+=86_400_000;await db.prepare("update state set v='1' where k='complete'").run();await run("update dir_sync_state set read_at=now()-interval '3 days'");
await run(`update dir_places set status='hidden' where slug=${lit(s[9])}`);
await tick();assert.equal(await state('complete'),'0');for(let i=0;i<60&&await state('complete')!=='1';i++)await tick();
assert.equal(await state('complete'),'1');assert.equal(await row(s[9]),null);ok('after a gap everything is compared');

// ---- nothing private in the copy
for(const [name,sql] of [['licence numbers',"select count(*) n from card where j like '%LIC-SECRETA%'"],['e-mails',"select count(*) n from card where j like '%@ejemplo.test%'"],['e-mails in the text',"select count(*) n from place where hay like '%correo%' or lex like '%correo%'"],
 ['website addresses',"select count(*) n from card where j like '%https://ejemplo.test%'"],['places that are not published',"select count(*) n from card where slug not in(select slug from place)"]])assert.equal(await db.prepare(sql).first('n'),0,name);
const published=new Set(await pg.text("select slug from dir_places where status='published'"));
assert.ok((await db.prepare('select slug from place').all()).results.every(r=>published.has(r.slug)));ok('only published places and public fields');

// ---- dir_normalize, over every character of the basic plane
const wrong=[];
for(let from=1;from<0xffff;from+=4096){
 const chars=[];for(let c=from;c<Math.min(from+4096,0xffff);c++)if(c<0xd800||c>0xdfff)chars.push(c);
 if(!chars.length)continue;
 const want=await pg.json(`select jsonb_agg(dir_normalize('a'||chr(c)||'b') order by c) from jsonb_array_elements_text(${lit(chars)}::jsonb) x(t) cross join lateral(select t::int c) y`);
 chars.forEach((c,i)=>{if(code.dirNormalize('a'+String.fromCharCode(c)+'b')!==want[i])wrong.push(c.toString(16));});
}
assert.deepEqual(wrong,[]);ok('text is normalized like the database');
console.log(done+' checks passed');
pg.end();await close();
