// The sync and the safety rules of the professionals' copy, against the real triggers of the local throwaway database
// (docs/infra/profesionales-d1.md). It edits synthetic profiles there: load bench-seed.sql again before compare.mjs.
//   node scripts/professionals/d1/sync-check.mjs
import assert from 'node:assert/strict';
import {benchDb,benchRpc,fill,loadSync,localD1} from './load.mjs';

const code=await loadSync(),{db,close}=await localD1(),pg=benchDb(),rpc=benchRpc(pg),SOURCE='local-bench',options={source:SOURCE,maxAgeMs:10*60_000};
let now=Date.now()+10*60_000;const tick=(r=rpc)=>{now+=60_000;return code.syncProfessionalsCopy(db,r,SOURCE,()=>now++);};
const run=sql=>pg.text(sql+';select 1'),count=t=>db.prepare(`select count(*) n from ${t}`).first('n');
const page=slug=>code.profileRow(db,slug,{...options,now}),row=id=>db.prepare('select * from pro where id=?1').bind(id).first();
let done=0;const ok=name=>{done++;console.log('ok',name);};

// As the server writes (the rules of reviews and profiles ask for it).
await run(`set request.jwt.claims='{"role":"service_role"}';set request.jwt.claim.role='service_role'`);
await run('update prof_sync_state set read_at=null');const c0=await tick();assert.equal(c0.complete,false);assert.equal(await page('x'),null);ok('the first run waits a minute before it compares');
await fill(code,db,rpc,SOURCE);now=Date.now()+60*60_000;await tick();
const [first]=await pg.text("select count(*) from prof_sync_public(array(select id from professionals))");assert.equal(await count('pro'),+first);ok(`first load: ${first} profiles, ${(rpc.bytes/1e6).toFixed(2)} MB`);
rpc.bytes=0;rpc.calls=0;await tick();assert.equal(rpc.calls,1);const idle=rpc.bytes;ok(`a minute without changes: one call, ${idle} bytes`);

// ---- every path that takes a profile off the site
const some=(await pg.text("select p.id||'|'||p.slug from professionals p where id in(select prof_sync_public(array(select id from professionals))) and slug like 'persona-%' and slug not like 'persona-1-%' order by md5(slug) limit 14")).map(x=>x.split('|'));
const leaves=async(name,[id,slug],off,on)=>{
 await run(off);await tick();assert.equal(await row(id),null,name);assert.equal(await page(slug),null);
 for(const t of ['pro_tag','pro_name'])assert.equal(await db.prepare(`select count(*) n from ${t} where id=?1`).bind(id).first('n'),0);
 if(on){await run(on);await tick();assert.ok(await page(slug),name+': back');}ok(name);
};
const set=(id,x)=>`update professionals set ${x} where id='${id}'`;
await leaves('suspended',some[0],set(some[0][0],"is_banned=true,banned_reason='PRIVADO'"),set(some[0][0],'is_banned=false'));
await leaves('hidden from the search',some[1],set(some[1][0],'oculto_del_buscador=true'),set(some[1][0],'oculto_del_buscador=false'));
await leaves('rejected',some[2],set(some[2][0],"verification_status='rejected'"),set(some[2][0],"verification_status='pending'"));
await leaves('account closed by its owner',some[3],`update profiles set is_disabled=true where id=(select profile_id from professionals where id='${some[3][0]}')`,`update profiles set is_disabled=false where id=(select profile_id from professionals where id='${some[3][0]}')`);
await leaves('withheld by moderation',some[4],`insert into moderation_holds(target_type,target_id,previous_state,reason) values('professional','${some[4][0]}','{}','PRIVADO')`,`update moderation_holds set active=false where target_id='${some[4][0]}'`);
await leaves('deleted',some[5],`delete from professionals where id='${some[5][0]}'`);

// ---- what the page shows
const [id,slug]=some[6],rest=async()=>(await page(slug)).rest,card=async()=>(await page(slug)).card;
await run(set(id,"bio='Texto nuevo Ñ'"));await tick();assert.equal((await card()).bio,'Texto nuevo Ñ');ok('an edit');
await run(`update profiles set full_name='Nombre Nuevo' where id=(select profile_id from professionals where id='${id}')`);await tick();assert.equal((await card()).profiles.full_name,'Nombre Nuevo');ok('the name of the account');
await run(`insert into reviews(id,professional_id,client_id,rating,comment) values(md5('nueva')::uuid,'${id}',md5('cli9')::uuid,5,'Reseña nueva')`);await tick();assert.ok((await rest()).reviews.some(r=>r.comment==='Reseña nueva'&&r.name==='Cliente 9'));
await run("update profiles set full_name='Cliente Otro' where id=md5('cli9')::uuid");await tick();assert.ok((await rest()).reviews.some(r=>r.name==='Cliente Otro'));
await run("update reviews set moderation_status='hidden',moderation_reason='PRIVADO' where id=md5('nueva')::uuid");await tick();assert.ok(!(await rest()).reviews.some(r=>r.comment==='Reseña nueva'));ok('a review appears, follows the name of its author, and leaves when it is hidden');
const f=(await card()).followers;await run(`insert into professional_follows(follower_id,professional_id) values(md5('cli199')::uuid,'${id}')`);await tick();assert.equal((await card()).followers,f+1);ok('followers, only how many');
await run(`insert into professional_offers(id,professional_id,title,description,status) values(md5('of')::uuid,'${id}','Oferta nueva','Descripción larga de la oferta','published')`);await tick();assert.equal((await rest()).offers.length,1);
await run("update professional_offers set status='paused' where id=md5('of')::uuid");await tick();assert.equal((await rest()).offers.length,0);ok('an offer appears and leaves');
await run(`insert into professional_cv_files(professional_id,path,mime,size,visible) values('${id}','PRIVADO/n','application/pdf',9,true) on conflict(professional_id) do update set visible=true`);await tick();assert.equal((await rest()).cvFile,true);ok('there is a public CV');
await run(set(id,"allow_phone_call=true,call_phone='2222 3333'"));await tick();assert.equal((await rest()).phone,'22223333');
await run(set(id,'allow_phone_call=false'));await tick();assert.equal((await rest()).phone,null);assert.ok(!JSON.stringify(await row(id)).includes('22223333'));ok('the phone leaves with «accepts calls»');
rpc.bytes=0;await run(set(id,"flag_count=5,contact_email='otro@ejemplo.test',verification_reason='PRIVADO'"));await tick();assert.equal(rpc.bytes,idle);ok('private columns are not even noted');

// ---- addresses
const base=slug.replace(/-[a-z0-9]{8}$/,'');assert.equal((await page(base)).card.id,id);
await run(`set session_replication_role=replica;insert into profiles(id,email,full_name) values(md5('homonimo')::uuid,'h@ejemplo.test','Homónimo');set session_replication_role=origin;insert into professionals(id,profile_id,slug,whatsapp) values(md5('homonimo2')::uuid,md5('homonimo')::uuid,'${base}-zzzzzzzz','88000000')`);
await tick();assert.equal(await page(base),null);assert.ok(await page(slug));ok('a short address of two people belongs to nobody');
await run("delete from professionals where id=md5('homonimo2')::uuid");await tick();assert.equal((await page(base)).card.id,id);ok('and comes back with one');
await run(set(id,"slug='persona-nueva-12345678'"));await tick();assert.equal((await page('persona-nueva-12345678')).card.id,id);assert.equal((await page(slug)).card.id,id);ok('the old address still opens the profile');

// ---- the panel and the cron at the same time: an older answer never brings anybody back
{const [x]=some[7],old=await rpc('prof_sync_rows',{p_ids:[x]});await run(set(x,'is_banned=true'));
 const r=await code.takeChanges(db,rpc,1,()=>false,()=>now,false);assert.equal(r.removed,1);assert.equal(await row(x),null);
 await code.applyProfiles(db,old,1);assert.equal(await row(x),null);assert.equal(await db.prepare('select count(*) n from pro_name where id=?1').bind(x).first('n'),0);await tick();assert.equal(await row(x),null);
 await run(set(x,'is_banned=false'));await tick();assert.ok(await row(x));ok('an older answer cannot bring a suspended profile back');}
{const [x]=some[8],old=await rpc('prof_sync_rows',{p_ids:[x]});await run(set(x,"bio='Más nuevo'"));await tick();await code.applyProfiles(db,old,1);assert.equal(JSON.parse((await row(x)).s).bio,'Más nuevo');ok('nor an older text');}
{await run(`update professionals set years_experience=coalesce(years_experience,0)+1`);const r=await tick();assert.equal(r.written,await count('pro'));assert.equal(+(await pg.text('select count(*) from prof_sync_log'))[0],0);ok('a change of everybody is copied in pages');}

// ---- when the copy is not used
assert.ok(await page(some[9][1]));
assert.equal(await code.profileRow(db,some[9][1],{...options,now:now+11*60_000}),null);ok('too old: not used');
assert.equal(await code.profileRow(db,some[9][1],{source:'other',maxAgeMs:1e12}),null);ok('of another database: not used');
await db.prepare("update pro_state set v=?1 where k='hold'").bind(String(now)).run();assert.equal(await page(some[9][1]),null);await tick();assert.ok(await page(some[9][1]));ok('after a failed refresh: not used until the next complete run');
assert.equal((await code.syncProfessionalsCopy(db,rpc,'other',()=>now)).reason,'source');ok('two databases never mix');
{const r=await tick(async()=>{throw new Error('prof_sync_changes 503');});assert.match(r.reason,/503/);assert.equal((await tick()).reason,undefined);ok('after an error, the next minute tries again');}
await db.prepare("update pro_state set v=?1 where k='lease'").bind(String(now+90_000)).run();assert.equal((await tick()).reason,'busy');now+=120_000;assert.equal((await tick()).ran,true);ok('never two runs at once');

// ---- the daily comparison finds what nobody noted
const daily=async r=>{await db.prepare("update pro_state set v='0' where k='walk_done_at'").run();now+=86_400_000-((now-6*3_600_000)%86_400_000)+3*3_600_000;rpc.bytes=0;return tick(r);};
await run(`set session_replication_role=replica;${set(some[10][0],'is_banned=true')};${set(some[11][0],"bio='Sin nota'")};set session_replication_role=origin`);
await tick();assert.ok(await row(some[10][0]));await daily();assert.equal(await row(some[10][0]),null);assert.equal(JSON.parse((await row(some[11][0])).s).bio,'Sin nota');ok(`the daily comparison removes and corrects (${(rpc.bytes/1024).toFixed(0)} KB)`);
{const n=await count('pro');await daily(async(name,a)=>name==='prof_sync_list'?{at:1,rows:[],next:null}:rpc(name,a));assert.equal(await count('pro'),n);assert.equal(await page(some[9][1]),null);ok('an implausible comparison switches the copy off and deletes nothing');}
now+=86_400_000;await run("update prof_sync_state set read_at=now()-interval '3 days'");await run(set(some[12][0],'is_banned=true'));
await tick();assert.equal(await page(some[9][1]),null);for(let i=0;i<5;i++)await tick();assert.ok(await page(some[9][1]));assert.equal(await row(some[12][0]),null);ok('after a gap everything is compared before it is used again');

// ---- nothing private, in any column
const text=JSON.stringify((await db.prepare('select * from pro').all()).results);
for(const word of ['PRIVADO','@ejemplo.test','no_cr_id','banned','contact_email','call_phone','follower_id','client_id','moderation'])assert.ok(!text.includes(word),word);
{const numbers=(await pg.text("select right(regexp_replace(whatsapp,'\\D','','g'),8) from professionals where whatsapp<>'' and not(allow_phone_call and coalesce(call_phone,'')='')"));for(const n of numbers)assert.ok(!text.includes(n),'WhatsApp number');ok(`no private text and none of ${numbers.length} WhatsApp numbers`);}
assert.deepEqual(await pg.text("select has_function_privilege(r,f,'execute') from unnest(array['anon','authenticated']) r,unnest(array['prof_sync_changes(bigint[],integer)','prof_sync_rows(uuid[])','prof_sync_list(uuid,integer)','prof_sync_export(uuid[])']) f"),Array(8).fill('f'));
assert.deepEqual(await pg.text("select has_table_privilege(r,f,'select') from unnest(array['anon','authenticated']) r,unnest(array['prof_sync_log','prof_sync_state']) f"),Array(4).fill('f'));ok('only the server can ask');
console.log(done+' checks');pg.end();await close();process.exit(0);
