// A big load of businesses while the copy runs (docs/infra/directorio-d1.md, section 11), with made-up places and only on this computer:
//   node scripts/directory/d1/load-size.mjs [--base=30400] [--sizes=200,1000,5000] [--speeds=normal,slow] [--total=27900 --batch=1000 --pause=5] [--rate=2,10] [--old-triggers]
// It makes its own Postgres (container `carga-directorio-db`) and local D1 folders, and deletes them at the end. From the local stack it takes the structure and the lists of sections and
// zones, never a business or a person. It takes no address and no key: it cannot reach a hosted database.
// The minutes are not waited for: the clock of the copy jumps to the next one, and each call adds the time that it would take far from here (SPEEDS).
import {execFileSync} from 'node:child_process';
import {cpSync,mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const known=/^--(base|total|batch|pause)=\d+$|^--(sizes|rate)=[\d,.]+$|^--speeds=[a-z,]+$|^--old-triggers$/,odd=process.argv.slice(2).filter(a=>!known.test(a));
if(odd.length)throw new Error('I do not know '+odd.map(x=>x.replace(/=.*/,'=…')).join(' '));
const arg=(k,or)=>process.argv.find(a=>a.startsWith(`--${k}=`))?.slice(k.length+3)??or,numbers=s=>String(s).split(',').filter(Boolean).map(Number);
const NAME='carga-directorio-db',FROM='supabase_db_contratacr-local',root=resolve(import.meta.dirname,'../../..');
const BASE=Number(arg('base',30_400)),SIZES=numbers(arg('sizes','200,1000,5000')),TOTAL=Number(arg('total',0)),BATCH=Number(arg('batch',1000)),PAUSE=Number(arg('pause',5)),RATES=numbers(arg('rate',''));
// What each call takes: what it took here by `x`, and `ms` more. `slow`: a small hosted database that is busy. They are suppositions, on the slow side.
const SPEEDS={here:{rpc:[1,0],d1:[1,0]},normal:{rpc:[3,150],d1:[2,50]},slow:{rpc:[10,500],d1:[5,200]}},speeds=arg('speeds','normal,slow').split(',');
if(speeds.some(s=>!Object.hasOwn(SPEEDS,s)))throw new Error('speeds: '+Object.keys(SPEEDS));
Object.assign(process.env,{D1_BENCH_CONTAINER:NAME});
const {SOURCE,benchDb,benchRpc,loadCode,localD1}=await import('./load.mjs');

const docker=(args,input)=>execFileSync('docker',args,{encoding:'utf8',input,maxBuffer:2**29,stdio:['pipe','pipe','pipe']}).trim();
const sql=(q,db='d1_bench')=>docker(['exec','-i','-e','PGPASSWORD=carga',NAME,'psql','-X','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1','-qAt'],q);
const down=()=>{try{docker(['rm','-f','-v',NAME]);}catch{/* not there */}},pause=ms=>new Promise(r=>setTimeout(r,ms));
const folder=mkdtempSync(join(tmpdir(),'carga-directorio-')),MINUTE=60_000,MAX_AGE=30*MINUTE;
const n0=x=>Math.round(x).toLocaleString('es-CR'),mins=ms=>`${(ms/MINUTE).toFixed(1)} min`;

/** `count` more published places, copied from the made-up ones with another address; the ones of a load come without hours nor photo, as the loader does. */
let columns='';
const more=(tag,from,count,whole)=>`insert into dir_places(${columns}) select ${columns.split(',').map(c=>`(r).${c}`)} from(select jsonb_populate_record(p,jsonb_build_object('id',md5('${tag}'||x.g)::uuid,'slug',left(p.slug,60)||'-${tag}'||x.g,'name',p.name||' '||x.g,'updated_at',clock_timestamp(),'created_at',clock_timestamp())) r
  from(select g,1+(g*7919)%(select count(*) from sample) i from generate_series(${from+1},${from+count}) g) x join sample s on s.i=x.i join dir_places p on p.id=s.id) q;${whole?details(tag,from,count):''}`;
const details=(tag,from,count)=>`with x as(select g,1+(g*7919)%(select count(*) from sample) i from generate_series(${from+1},${from+count}) g),y as(select md5('${tag}'||x.g)::uuid id,s.id old from x join sample s using(i)),
  h as(insert into dir_place_hours(place_id,weekday,seq,opens,closes) select y.id,h.weekday,h.seq,h.opens,h.closes from y join dir_place_hours h on h.place_id=y.old returning 1)
  insert into dir_place_media(id,place_id,kind,url,source_id,status,origin) select md5(y.id||m.url)::uuid,y.id,m.kind,m.url||'-'||y.id,m.source_id,m.status,m.origin from y join dir_place_media m on m.place_id=y.old;`;
const touch=(tag,from,count,what)=>`update dir_places set ${what},updated_at=clock_timestamp() where id in(select md5('${tag}'||g)::uuid from generate_series(${from+1},${from+count}) g);`;

async function prepare(){
 down();docker(['run','-d','--name',NAME,'--memory','3g','-e','POSTGRES_PASSWORD=carga','public.ecr.aws/supabase/postgres:15.8.1.085']);
 for(let i=0;;i++){try{if(docker(['exec','-e','PGPASSWORD=carga',NAME,'psql','-U','supabase_admin','-h','127.0.0.1','-d','postgres','-Atc','select 1'])==='1')break;}catch{/* not yet */}if(i>120)throw new Error('the database did not start');await pause(500);}
 await pause(3_000);sql('create database d1_bench','postgres');
 const errors=out=>out.split('\n').filter(x=>/error: /i.test(x)).length;
 const copy=what=>errors(execFileSync('bash',['-c',`docker exec ${FROM} pg_dump -U postgres -Fc ${what} postgres | docker exec -i -e PGPASSWORD=carga ${NAME} pg_restore -U supabase_admin -d d1_bench ${what.includes('--data-only')?'--disable-triggers':''} 2>&1; test "\${PIPESTATUS[0]}" = 0`],{encoding:'utf8',maxBuffer:2**26}));
 copy('--schema-only');copy(['dir_verticals','provincias','cantones','distritos','dir_data_sources'].reduce((s,t)=>s+` -t public.${t}`,'--data-only'));
 if(Number(sql('select count(*) from dir_verticals'))<20||sql('select count(*) from dir_places')!=='0')throw new Error('the structure did not arrive as expected');
 columns=sql("select string_agg(column_name,',' order by ordinal_position) from information_schema.columns where table_schema='public' and table_name='dir_places' and is_generated='NEVER'");
 sql('insert into dir_sync_state(one) values(true) on conflict do nothing');
 // Only the notes for this copy: the ones of the other copies are not measured here, and the history of moderation has nobody to sign it.
 sql(`do $$ declare r record;begin for r in select tgrelid::regclass t,tgname from pg_trigger where not tgisinternal and tgname not like 'dir\\_sync%' and tgrelid in('dir_places'::regclass,'dir_place_hours'::regclass,'dir_place_media'::regclass) loop execute format('alter table %s disable trigger %I',r.t,r.tgname);end loop;end $$`);
 sql(readFileSync(join(import.meta.dirname,'bench-seed.sql'),'utf8'));
 sql(`create table sample as select row_number() over(order by p.id) i,p.id from dir_places p join dir_verticals v on v.id=p.vertical_id where p.status='published' and not v.requires_license and v.active;create unique index on sample(i);analyze`);
 const now=Number(sql("select count(*) from dir_places where status='published'"));if(BASE>now)sql(more('b',0,BASE-now,true));
 sql('grant all on all tables in schema public to postgres;grant execute on all functions in schema public to postgres;analyze');
 return Number(sql("select count(*) from dir_places where status='published'"));
}

const code=await loadCode();
/** One copy with its database. `speed`: of SPEEDS. */
async function world(name,speed){
 process.env.D1_BENCH_DB=name;const pg=benchDb(),here=benchRpc(pg),{db:real,close}=await localD1(join(folder,name)),[far,farD1]=[SPEEDS[speed].rpc,SPEEDS[speed].d1];
 const w={real,read:0,written:0,calls:0,skew:0,at:Date.now(),worst:0,busy:0,failed:[],onCall:null},start=Date.now();
 const clock=()=>w.at+(Date.now()-w.began)+w.skew;w.began=start;
 const add=r=>{for(const x of [r].flat()){w.read+=x.meta?.rows_read??0;w.written+=x.meta?.rows_written??0;}return r;};
 const timed=async([x,ms],f)=>{const t=Date.now(),r=await f(),took=Date.now()-t;w.skew+=took*(x-1)+ms;if(took*x+ms>15_000&&far===SPEEDS[speed].rpc)w.failed.push('a call of more than 15 s');return r;};
 const wrap=s=>({bind:(...v)=>wrap(s.bind(...v)),raw:s,run:()=>timed(farD1,()=>s.run()).then(add),all:()=>timed(farD1,()=>s.all()).then(add),
  first:async k=>{const r=add(await timed(farD1,()=>s.all())).results[0]??null;return k&&r?r[k]:r;}});
 const db={prepare:q=>wrap(real.prepare(q)),batch:l=>timed(farD1,()=>real.batch(l.map(s=>s.raw))).then(add)};
 const rpc=async(n,a)=>{await w.onCall?.(n,clock());w.calls++;const r=await timed(far,()=>here(n,a));return r;};
 const state=async k=>Number(await real.prepare('select v from state where k=?1').bind(k).first('v'));
 const todo=()=>real.prepare('select count(*) n from page_todo').first('n'),places=()=>real.prepare('select count(*) n from place').first('n');
 /** The run of the next minute; the one that lasts longer keeps the following ones waiting. */
 async function minute(){
  const now=clock();let next=w.at0??now;while(next<now){next+=MINUTE;}w.at0=next+MINUTE;
  w.at=next;w.began=Date.now();w.skew=0;const before=await state('fresh_at'),r=await code.syncDirectoryCopy(db,rpc,SOURCE,clock),end=clock();
  if(before)w.worst=Math.max(w.worst,end-before);if(r.reason||r.pagesReason)w.failed.push(r.reason??r.pagesReason);w.busy=Math.max(w.busy,end-next);return {...r,start:next,end};
 }
 return Object.assign(w,{clock,state,todo,places,minute,rpc,reset(){Object.assign(w,{read:0,written:0,calls:0,worst:0,busy:0,failed:[]});},close:async()=>{pg.end();await close();}});
}
/** The same start for every measure: the database and the folder of D1 are copied. */
const again=(name)=>{sql(`create database ${name} template d1_bench`,'postgres');cpSync(join(folder,'d1_bench'),join(folder,name),{recursive:true});};
const drop=name=>{sql(`drop database ${name} with(force)`,'postgres');rmSync(join(folder,name),{recursive:true,force:true});};
/** Both sides have the same places, with the last change of each one, and a page for every one. */
async function same(w,name){
 const a=sql("select p.slug||' '||floor(extract(epoch from p.updated_at)*1000)::bigint from dir_places p join dir_verticals v on v.id=p.vertical_id where p.status='published' and v.active and(not v.requires_license or p.verification_level='license_verified')",name).split('\n').sort();
 const b=(await w.real.prepare("select slug||' '||src_ms x from place").all()).results.map(r=>r.x).sort(),pages=await w.real.prepare('select count(*) n from page').first('n');
 const c=new Set(b);if(a.length!==b.length||a.some(x=>!c.has(x))||pages!==b.length)throw new Error(`the copy is not the same: ${a.length} places, ${b.length} copied, ${pages} pages`);
 const hours=Number(sql("select count(distinct h.place_id) from dir_place_hours h join dir_places p on p.id=h.place_id join dir_verticals v on v.id=p.vertical_id where p.status='published' and v.active and(not v.requires_license or p.verification_level='license_verified')",name)),kept=await w.real.prepare('select sum(hh) n from place').first('n');
 if(hours!==kept)throw new Error(`hours: ${hours} places, ${kept} copied`);
}
const table=(head,rows)=>console.log(`\n| ${head.join(' | ')} |\n|${head.map(()=>'---').join('|')}|\n${rows.map(r=>`| ${r.join(' | ')} |`).join('\n')}\n`);

async function run(){
 const total=await prepare();
 {const w=await world('d1_bench','normal');let i=0;for(;i<400;i++){const r=await w.minute();if(r.complete&&!await w.todo())break;}
  if(w.failed.length)throw new Error(w.failed[0]);await same(w,'d1_bench');console.log(`${n0(total)} negocios publicados; ${n0(await w.places())} en la copia, completa en ${i+1} corridas. Filas de D1: ${n0(w.read)} leídas, ${n0(w.written)} escritas.`);
  // The day-to-day cost of a minute with nothing new.
  w.reset();await w.minute();console.log(`Una corrida sin cambios: ${w.calls} llamada, ${n0(w.read)} filas leídas, ${n0(w.written)} escritas.`);await w.close();}

 const out=[];
 for(const speed of speeds)for(const size of SIZES)for(const times of [1,3]){
  again('d1_bench_x');const w=await world('d1_bench_x',speed),name='d1_bench_x';
  if(process.argv.includes('--old-triggers'))await w.real.batch(readFileSync(join(root,'docs/infra/rollback/d1_dir_0004_page_todo.sql'),'utf8').split('\n').filter(x=>!/^\s*--/.test(x)).join('\n').split(/;\s*\n/).map(x=>x.trim()).filter(Boolean).map(x=>w.real.prepare(x)));
  await w.minute();w.reset();const start=w.clock();let last=start;
  // Everything at once: worse than any loader. With 3 changes, the second one falls inside the copy of the first, and the third while its pages wait.
  sql(more('t',0,size,times===1),name);let left=times-1,listed=0,done=0,seen=0,lists=0,i=0;
  if(left)w.onCall=(n,now)=>{const had=left;if(n==='dir_sync_places'&&left===2&&++seen===Math.max(1,Math.ceil(size/200))){left--;sql(details('t',0,size),name);}else if(n==='dir_sync_pages'&&left===1){left--;sql(touch('t',0,size,"phone='+506 22220000',rating_avg=4.5,rating_count=9"),name);}if(left!==had)last=now;};
  for(;i<120;i++){const r=await w.minute();if(!listed&&await w.real.prepare("select count(*) n from place where slug glob '*-t[0-9]*'").first('n')===size)listed=r.end-start;if(!left&&!await w.todo()&&await w.state('fresh_at')>last){done=r.end-start;lists=i+1;break;}if(w.failed.length>5)break;}
  if(done)await same(w,name);
  out.push([speed,n0(size),times,listed?mins(listed):'no llega',done?mins(done):`se detiene: ${w.failed[0]}`,lists||'—',mins(w.worst),w.worst>MAX_AGE?'sí':'no',n0(w.calls),n0(w.read),n0(w.written)]);console.log(out.at(-1).join(' · '));
  await w.close();drop(name);
 }
 if(out.length)table(['Velocidad','Tanda','Veces que cambia','Todos en las listas','Todas las fichas','Corridas','Lo más vieja que estuvo','Pregunta a Supabase','Llamadas','Filas leídas','Filas escritas'],out);

 // A loader that writes little by little and does not stop: each place in three goes, as load-prod-daily.mjs does.
 const flow=[];
 for(const speed of speeds)for(const rate of RATES){
  again('d1_bench_x');const w=await world('d1_bench_x',speed),name='d1_bench_x';await w.minute();w.reset();const start=w.clock();let sent=0,most=0;
  w.onCall=(n,now)=>{if(n!=='dir_sync_changes')return;const due=Math.floor((now-start)/1000*rate);if(due>sent){sql(more('t',sent,due-sent,false)+details('t',sent,due-sent)+touch('t',sent,due-sent,"rating_avg=4.5,rating_count=9"),name);sent=due;}};
  for(let i=0;i<45;i++){await w.minute();most=Math.max(most,await w.todo());}
  // What it has not said yet counts too.
  const age=w.clock()-await w.state('fresh_at');flow.push([speed,rate,n0(sent),mins(Math.max(w.worst,age)),Math.max(w.worst,age)>MAX_AGE?'sí':'no',n0(most),w.failed[0]??'—']);console.log(flow.at(-1).join(' · '));await w.close();drop(name);
 }
 if(flow.length)table(['Velocidad','Negocios por segundo','Cargados en 45 min','Lo más vieja que estuvo','Pregunta a Supabase','Fichas en espera, máximo','Error'],flow);

 if(TOTAL){
  again('d1_bench_x');const w=await world('d1_bench_x',speeds[0]),name='d1_bench_x';await w.minute();w.reset();const start=w.clock();let sent=0,most=0,last=-Infinity;
  for(let i=0;i<2_000;i++){
   const now=w.clock();if(sent<TOTAL&&now-last>=PAUSE*MINUTE){const c=Math.min(BATCH,TOTAL-sent);last=now;sql(more('t',sent,c,false),name);sql(details('t',sent,c),name);sql(touch('t',sent,c,"rating_avg=4.5,rating_count=9"),name);sent+=c;}
   await w.minute();const t=await w.todo();most=Math.max(most,t);if(w.failed.length)throw new Error(w.failed[0]);if(sent>=TOTAL&&!t&&!await w.real.prepare("select 1 from state where k='fresh_at' and cast(v as integer)<?1").bind(last).first())break;
  }
  const loaded=[w.clock()-start,w.read,w.written,w.calls,w.worst];await same(w,name);
  // The comparison of the following night, over everything.
  w.reset();await w.real.prepare("update state set v='0' where k in('walk_done_at','complete')").run();let i=0;for(;i<200;i++){const r=await w.minute();if(r.complete)break;}
  table(['Carga completa','Valor'],[['Negocios',n0(TOTAL)],['Tanda y pausa',`${n0(BATCH)} cada ${PAUSE} min`],['Tiempo',mins(loaded[0])],['Filas leídas',n0(loaded[1])],['Filas escritas',n0(loaded[2])],['Llamadas a Supabase',n0(loaded[3])],['Lo más vieja que estuvo la copia',mins(loaded[4])],['Fichas en espera, máximo',n0(most)],
   ['Negocios en la copia al final',n0(await w.places())],['Comparación diaria con todos',`${i+1} corridas, ${n0(w.read)} leídas, ${n0(w.written)} escritas`],['Tamaño de la copia',`${n0((await w.real.prepare('select 1').all()).meta.size_after/2**20)} MB`]]);
  await w.close();drop(name);
 }
}
process.on('SIGINT',()=>{down();rmSync(folder,{recursive:true,force:true});process.exit(130);});
try{await run();}catch(e){console.error(String(e.stack??e).slice(0,3000),String(e.stderr??'').slice(0,600));process.exitCode=1;}finally{down();rmSync(folder,{recursive:true,force:true});}
process.exit();
