// The loader of every day (../load-prod-daily.mjs) for real, with made-up businesses and only on this computer, and the copy of D1 following behind
// (docs/infra/directorio-d1.md, section 12):
//   node scripts/directory/d1/load-real.mjs [--first=200] [--second=1000] [--cuts=4]
// It loads one batch whole and another one that is stopped twice: once asking for it, and then `cuts` times without warning. After that it goes on until the end, is run once
// more, and the second batch is undone. It makes its own Postgres and PostgREST (`carga-real-*`) and deletes them at the end. From the local stack it takes the structure and
// the lists of sections and zones, never a business or a person. It takes no address and no key, and the loader only gets the ones made here: it cannot reach a hosted database.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {createServer,request} from 'node:http';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';

const odd=process.argv.slice(2).filter(a=>!/^--(first|second|cuts)=\d+$/.test(a));if(odd.length)throw new Error('I do not know '+odd.map(x=>x.replace(/=.*/,'=…')).join(' '));
const arg=(k,or)=>Number(process.argv.find(a=>a.startsWith(`--${k}=`))?.split('=')[1]??or),FIRST=arg('first',200),SECOND=arg('second',1000),CUTS=arg('cuts',4);
const FROM='supabase_db_contratacr-local',NET='carga-real-net',NAME='carga-real-db',REST='carga-real-rest',PORT=55997,DOOR=55998,SECRET=createHash('sha256').update(randomUUID()).digest('hex'),root=resolve(import.meta.dirname,'../../..');
const docker=(args,input)=>execFileSync('docker',args,{encoding:'utf8',input,maxBuffer:2**29,stdio:['pipe','pipe','pipe']}).trim(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const sql=(q,db='d1_bench')=>docker(['exec','-i','-e','PGPASSWORD=carga',NAME,'psql','-X','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1','-qAt'],q),rows=q=>JSON.parse(sql(`select coalesce(json_agg(t),'[]') from(${q}) t`));
const down=()=>{for(const a of [['rm','-f','-v',REST],['rm','-f','-v',NAME],['network','rm',NET]])try{docker(a);}catch{/* not there */}};
const folder=mkdtempSync(join(tmpdir(),'carga-real-')),archive=join(folder,'archivo'),base=join(folder,'base'),stateFile=join(folder,'estado.json');
Object.assign(process.env,{D1_BENCH_CONTAINER:NAME,D1_BENCH_DB:'d1_bench'});
const {SOURCE,benchDb,benchRpc,loadCode,localD1}=await import('./load.mjs');

async function prepare(){
 down();docker(['network','create',NET]);docker(['run','-d','--name',NAME,'--network',NET,'--memory','3g','-e','POSTGRES_PASSWORD=carga','public.ecr.aws/supabase/postgres:15.8.1.085']);
 for(let i=0;;i++){try{if(docker(['exec','-e','PGPASSWORD=carga',NAME,'psql','-U','supabase_admin','-h','127.0.0.1','-d','postgres','-Atc','select 1'])==='1')break;}catch{/* not yet */}if(i>120)throw new Error('the database did not start');await pause(500);}
 await pause(3_000);sql('create database d1_bench','postgres');
 const copy=what=>execFileSync('bash',['-c',`docker exec ${FROM} pg_dump -U postgres -Fc ${what} postgres | docker exec -i -e PGPASSWORD=carga ${NAME} pg_restore -U supabase_admin -d d1_bench ${what.includes('--data-only')?'--disable-triggers':''} 2>&1; test "\${PIPESTATUS[0]}" = 0`],{encoding:'utf8',maxBuffer:2**26});
 copy('--schema-only');copy(['dir_verticals','provincias','cantones','distritos','dir_data_sources'].reduce((s,t)=>s+` -t public.${t}`,'--data-only'));
 if(sql('select count(*) from dir_places')!=='0'||Number(sql('select count(*) from dir_verticals'))<20)throw new Error('the structure did not arrive as expected');
 sql("insert into dir_sync_state(one) values(true) on conflict do nothing;alter role authenticator password 'carga'");
 docker(['run','-d','--name',REST,'--network',NET,'-p',`127.0.0.1:${PORT}:3000`,'-e',`PGRST_DB_URI=postgres://authenticator:carga@${NAME}:5432/d1_bench`,'-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e',`PGRST_JWT_SECRET=${SECRET}`,'public.ecr.aws/supabase/postgrest:v16.5']);
}
/** The archive of the owner, made up: the places of an export, and what the collector found of one of every three, already reviewed. */
function makeUp(count){
 const kinds=rows("select id from dir_verticals where active and not requires_license and id in('restaurant','cafe_bar','retail','grocery','beauty','fitness') order by id").map(r=>r.id),zones=rows('select p.name province,c.name canton from cantones c join provincias p on p.id=c.provincia_id order by c.id limit 40'),out={places:[],hours:[],prov:[],decisions:{}};assert.ok(kinds.length&&zones.length);
 for(const d of [base,join(archive,'collector','data'),join(archive,'collector','review')])mkdirSync(d,{recursive:true});
 for(let i=1;i<=count;i++){
  const id=`c0000000-0000-4000-8000-${String(i).padStart(12,'0')}`,n=String(i).padStart(5,'0'),slug=`negocio-inventado-${n}`,z=zones[i%zones.length],at='2026-12-01T12:00:00+00:00',found=i%3===0,shut=i%40===0;
  out.places.push({id,slug,vertical_id:kinds[i%kinds.length],name:`Negocio Inventado ${n}`,country_code:'CR',currency:'CRC',address_line:null,locality:z.canton,admin_area_1:z.province,admin_area_2:z.canton,admin_area_3:null,lat:9.5+(i%100)/100,lng:-84.5+(i%90)/100,location_precision:'exact',phone:found?null:`+5062200${String(i%10000).padStart(4,'0')}`,website:null,email:null,attributes:{},status:shut?'closed_permanently':'published',revision:1,updated_at:at});
  out.prov.push({id:i*2,place_id:id,field:'name',source_id:'osm',source_ref:`node/${i}`,observed_at:at});
  if(i%2&&!found){for(let d=1;d<6;d++)out.hours.push({place_id:id,weekday:d,seq:0,opens:'08:00:00',closes:'17:00:00'});out.prov.push({id:i*2+1,place_id:id,field:'hours',source_id:'osm',source_ref:`node/${i}`,observed_at:at});}
  if(found){const day=d=>`${d}, De 9 a. m. a 6 p. m.`;writeFileSync(join(archive,'collector','data',`${slug}.json`),JSON.stringify({slug,name:`Negocio Inventado ${n}`,collectedAt:at,priority:1,match:{confidence:'alta',nameScore:1,phoneMatch:false,distanceM:5},google:{placeUrl:`https://www.google.com/maps/place/inventado-${n}`,phone:`2201 ${String(i%10000).padStart(4,'0')}`,website:`https://inventado-${n}.example/`,hours:['lunes','martes','miércoles','jueves','viernes','sábado','domingo'].map(day)},web:[],images:[]}));out.decisions[slug]={keep:{},match:'alta'};}
 }
 for(const [f,l] of [['dir_places',out.places],['dir_place_hours',out.hours],['dir_field_provenance',out.prov],['dir_data_sources',rows('select * from dir_data_sources')]])writeFileSync(join(base,`${f}.jsonl.gz`),gzipSync(l.map(r=>JSON.stringify(r)).join('\n')+'\n'));
 writeFileSync(join(archive,'collector','review','inventado.decisions.json'),JSON.stringify({places:out.decisions}));return out;
}
const token=()=>{const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),x=`${b({alg:'HS256',typ:'JWT'})}.${b({role:'service_role',iss:'carga-real',exp:Math.floor(Date.now()/1000)+86_400})}`;return `${x}.${createHmac('sha256',SECRET).update(x).digest('base64url')}`;};
/** The address that the loader is given: the PostgREST made here, with the paths of Supabase. It counts what it is asked. */
let asked=0;const door=createServer((req,res)=>{
 if(!req.url.startsWith('/rest/v1/')){res.writeHead(501).end();return;}asked++;
 const to=request({host:'127.0.0.1',port:PORT,path:req.url.slice(8),method:req.method,headers:{...req.headers,host:`127.0.0.1:${PORT}`}},r=>{res.writeHead(r.statusCode,r.headers);r.pipe(res);});to.on('error',()=>res.destroy());res.on('close',()=>to.destroy());req.pipe(to);
});
const KEY=token();
/** The loader itself, as another process. `cut`: after how many batches it is stopped, and with which signal. */
function load(args,cut){
 const child=spawn(process.execPath,[join(root,'scripts/directory/load-prod-daily.mjs'),'--base',base,'--archive',archive,'--state',stateFile,'--audit-dir',join(folder,'bitacora'),'--no-images','--db-limit-mb','5000','--concurrency','5',...args],{cwd:root,env:{PATH:process.env.PATH,HOME:folder,NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${DOOR}`,SUPABASE_SERVICE_ROLE_KEY:KEY}});
 let out='',due=false;const read=d=>{out+=d;if(cut&&!due&&(out.match(/avance/g)??[]).length>=cut.after){due=true;setTimeout(()=>child.kill(cut.signal),cut.wait??0);}};child.stdout.on('data',read);child.stderr.on('data',read);
 return new Promise(ok=>child.on('close',(code,signal)=>ok({code,signal,out})));
}
const places=where=>rows(`select p.slug,p.status,p.phone,p.website,p.revision,(select count(*) from dir_place_hours h where h.place_id=p.id) hours,(select count(*) from dir_field_provenance f where f.place_id=p.id and f.field='name') names from dir_places p where ${where} order by p.slug`);
/** Every business of the archive once, and as the archive has it: open or closed, with its phone and its hours. What is wrong, in words. */
function wrong(list){
 const live=new Map(places('true').map(p=>[p.slug,p])),hours=new Map();for(const h of made.hours)hours.set(h.place_id,(hours.get(h.place_id)??0)+1);const bad=[];
 for(const p of list){const l=live.get(p.slug),found=!!made.decisions[p.slug]&&p.status==='published';if(!l){bad.push('no llegó');continue;}if(l.status!==p.status)bad.push(`quedó en ${l.status} y es ${p.status}`);if(l.names!==1)bad.push('repetido');if((l.phone!==null)!==(p.phone!==null||found))bad.push('teléfono');if((l.website!==null)!==found)bad.push('sitio web');if(l.hours!==(found?7:hours.get(p.id)??0))bad.push('horario');}
 return Object.entries(bad.reduce((m,x)=>({...m,[x]:(m[x]??0)+1}),{})).map(([w,n])=>`${n} ${w}`);
}
const made={},times=[],say=(what,detail)=>{times.push(what);console.log(`ok  ${what} · ${detail}`);};
async function run(){
 await prepare();Object.assign(made,makeUp(FIRST+SECOND));await new Promise(ok=>door.listen(DOOR,'127.0.0.1',ok));for(let i=0;;i++){if(await fetch(`http://127.0.0.1:${DOOR}/rest/v1/dir_verticals?select=id&limit=1`,{headers:{authorization:`Bearer ${KEY}`}}).then(r=>r.ok,()=>false))break;if(i>60)throw new Error('PostgREST did not start');await pause(500);}
 const code=await loadCode(),pg=benchDb(),rpc=benchRpc(pg),{db,close}=await localD1(join(folder,'d1'));let skew=0,going=null,failed=[],worst=0;const clock=()=>Date.now()+skew,state=async k=>Number(await db.prepare('select v from state where k=?1').bind(k).first('v'));
 /** The copy of each minute, without waiting for it. */
 const minute=async()=>{skew+=60_000;const before=await state('fresh_at'),r=await code.syncDirectoryCopy(db,rpc,SOURCE,clock);if(before)worst=Math.max(worst,clock()-before);if(r.reason||r.pagesReason)failed.push(r.reason??r.pagesReason);return r;};
 const behind=async work=>{let on=true;going=(async()=>{while(on){await minute();await pause(700);}})();try{return await work();}finally{on=false;await going;}};
 const catchUp=async()=>{for(let i=1;;i++){const from=clock();await minute();if(await state('fresh_at')>=from&&!await db.prepare('select count(*) n from page_todo').first('n'))return i;if(i>60)throw new Error('the copy does not catch up');}};
 /** The copy has the published ones, with their last change, and a page for each; nothing else. */
 const same=async()=>{assert.deepEqual(failed,[]);const a=sql("select slug||' '||floor(extract(epoch from updated_at)*1000)::bigint from dir_places where status='published'").split('\n').filter(Boolean).sort(),b=(await db.prepare("select slug||' '||src_ms x from place").all()).results.map(r=>r.x).sort();assert.deepEqual(b,a);const pages=(await db.prepare('select slug from page').all()).results.map(r=>r.slug).sort();assert.deepEqual(pages,b.map(x=>x.split(' ')[0]));return b.length;};
 try{
  let i=0;while(!(await minute()).complete)if(++i>60)throw new Error('the empty copy does not finish');
  const go=(tag,n,cut,more=[])=>load(['--include-unreviewed','--n',String(n),'--apply','--tanda',tag,...more],cut),good=r=>{assert.equal(r.code,0,r.out.slice(-1500));assert.doesNotMatch(r.out,/ ! |DETENIDO/,r.out.slice(-1500));return r;};
  // The order of the loader: what was collected goes first.
  const order=[...made.places].sort((a,b)=>(made.decisions[a.slug]?1:99)-(made.decisions[b.slug]?1:99)||a.slug.localeCompare(b.slug)),one=order.slice(0,FIRST),two=order.slice(FIRST);
  let from=Date.now();await behind(async()=>good(await go('primera',FIRST)));assert.deepEqual(wrong(one),[]);let runs=await catchUp();say(`Tanda de ${FIRST}`,`${((Date.now()-from)/1000).toFixed(0)} s, ${asked} consultas; ${await same()} publicados en D1, ${runs} corridas después de terminar`);
  asked=0;from=Date.now();let stops=0,left=()=>SECOND+FIRST-Number(sql('select count(*) from dir_places'));
  await behind(async()=>{
   const r=await go('segunda',SECOND,{after:3,signal:'SIGINT'});assert.match(r.out,/Parada pedida/);assert.ok(left()>0);say('Pararla a la mitad',`terminó su lote y se detuvo; faltan ${left()}`);
   for(let k=0;k<CUTS&&left()>0;k++){const x=await go('segunda',left(),{after:2,signal:'SIGKILL',wait:60+k*45});if(x.signal==='SIGKILL')stops++;}
   const half=places("status='draft'").length;good(await go('segunda',SECOND));say('Cortarla sin aviso y seguir',`${stops} cortes; ${half} negocios habían quedado a medias`);
  });
  assert.deepEqual(wrong(made.places),[],'after going on');runs=await catchUp();say(`Tanda de ${SECOND}, completa`,`${((Date.now()-from)/1000).toFixed(0)} s, ${asked} consultas; ${await same()} publicados en D1; la copia nunca estuvo más de ${(worst/60_000).toFixed(1)} min vieja`);
  const before=sql('select count(*),max(revision),sum(revision) from dir_places');const again=good(await go('segunda',SECOND));assert.match(again.out,/Siguiente lote: 0/);assert.equal(sql('select count(*),max(revision),sum(revision) from dir_places'),before);say('Correrla otra vez','nada por cargar, nada cambió');
  // One of them has an owner by now: it is not taken away.
  const kept=two.find(p=>p.status==='published').slug;sql(`update dir_places set claim_status='claimed' where slug='${kept}'`);await catchUp();
  const dry=good(await load(['--deshacer','segunda']));assert.equal(sql("select count(*) from dir_places where status='hidden'"),'0');assert.match(dry.out,/no se escribió nada/);
  await behind(async()=>{const cut=await load(['--deshacer','segunda','--apply'],{after:2,signal:'SIGKILL'});assert.equal(cut.signal,'SIGKILL');const half=Number(sql("select count(*) from dir_places where status='hidden'"));assert.ok(half>0&&half<SECOND-1);good(await load(['--deshacer','segunda','--apply']));});
  const names=new Set(two.map(p=>p.slug)),hidden=places("status='hidden'").map(p=>p.slug);assert.deepEqual(hidden,two.map(p=>p.slug).filter(s=>s!==kept).sort());assert.deepEqual(wrong(one),[]);await catchUp();const n=await same(),inCopy=(await db.prepare('select slug from place').all()).results.map(r=>r.slug).filter(s=>names.has(s));assert.deepEqual(inCopy,[kept]);
  say('Deshacerla, también cortada y seguida',`${hidden.length} ocultos y fuera de D1; queda el que ya tiene dueño; de la primera, los ${n-1} publicados siguen`);
  good(await go('tercera',SECOND));assert.equal(places("status='hidden'").length,hidden.length);say('Cargar después de deshacer','lo deshecho no vuelve solo');
 }finally{pg.end();await close();}
}
process.on('SIGINT',()=>{down();rmSync(folder,{recursive:true,force:true});process.exit(130);});
try{await run();console.log('Carga de verdad: todo bien.');}catch(e){console.error(times.length?`Antes, bien: ${times.join(' · ')}`:'');console.error(String(e.stack??e).slice(0,3000),String(e.stderr??'').slice(0,600));process.exitCode=1;}finally{door.closeAllConnections();door.close();down();rmSync(folder,{recursive:true,force:true});}
process.exit();
