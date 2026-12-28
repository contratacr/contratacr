// The loader of every day (../load-prod-daily.mjs) for real, with made-up businesses and only on this computer, and the copy of D1 following behind
// (docs/infra/directorio-d1.md, section 12):
//   node scripts/directory/d1/load-real.mjs [--first=200] [--second=1000] [--cuts=4] [--store=r2|supabase]
// With photos and logos too: made-up pictures, the lists of the screener, and a local store. `r2` (what a hosted load uses) is the real route of the Worker with a local R2;
// `supabase` is the program of its storage. Besides those cuts, one in the middle of a photo, one of a logo, and one before and one after a photo is written down.
// It loads one batch whole and another one that is stopped twice: once asking for it, and then `cuts` times without warning. After that it goes on until the end, is run once
// more, and the second batch is undone. It makes its own Postgres and PostgREST (`carga-real-*`) and deletes them at the end. From the local stack it takes the structure and
// the lists of sections and zones, never a business or a person. It takes no address and no key, and the loader only gets the ones made here: it cannot reach a hosted database.
import assert from 'node:assert/strict';
import {execFileSync,spawn} from 'node:child_process';
import {createHash,createHmac,randomUUID} from 'node:crypto';
import {createServer,request} from 'node:http';
import {Readable} from 'node:stream';
import {mkdirSync,mkdtempSync,rmSync,writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {build} from 'esbuild';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import sharp from 'sharp';

const odd=process.argv.slice(2).filter(a=>!/^--(first|second|cuts)=\d+$|^--store=(r2|supabase)$/.test(a));if(odd.length)throw new Error('I do not know '+odd.map(x=>x.replace(/=.*/,'=…')).join(' '));
const arg=(k,or)=>Number(process.argv.find(a=>a.startsWith(`--${k}=`))?.split('=')[1]??or),FIRST=arg('first',200),SECOND=arg('second',1000),CUTS=arg('cuts',4),STORE=process.argv.find(a=>a.startsWith('--store='))?.slice(8)??'r2';
const FROM='supabase_db_contratacr-local',NET='carga-real-net',NAME='carga-real-db',REST='carga-real-rest',FILES='carga-real-files',PORT=55997,DOOR=55998,FILE_PORT=55999,SECRET=createHash('sha256').update(randomUUID()).digest('hex'),root=resolve(import.meta.dirname,'../../..');
const docker=(args,input)=>execFileSync('docker',args,{encoding:'utf8',input,maxBuffer:2**29,stdio:['pipe','pipe','pipe']}).trim(),pause=ms=>new Promise(r=>setTimeout(r,ms));
const sql=(q,db='d1_bench')=>docker(['exec','-i','-e','PGPASSWORD=carga',NAME,'psql','-X','-U','supabase_admin','-d',db,'-v','ON_ERROR_STOP=1','-qAt'],q),rows=q=>JSON.parse(sql(`select coalesce(json_agg(t),'[]') from(${q}) t`));
const down=()=>{for(const a of [['rm','-f','-v',FILES],['rm','-f','-v',REST],['rm','-f','-v',NAME],['network','rm',NET]])try{docker(a);}catch{/* not there */}};
const folder=mkdtempSync(join(tmpdir(),'carga-real-')),archive=join(folder,'archivo'),base=join(folder,'base'),stateFile=join(folder,'estado.json');
Object.assign(process.env,{D1_BENCH_CONTAINER:NAME,D1_BENCH_DB:'d1_bench'});
const {SOURCE,benchDb,benchRpc,loadCode,localD1}=await import('./load.mjs');

async function prepare(){
 down();docker(['network','create',NET]);docker(['run','-d','--name',NAME,'--network',NET,'--memory','3g','-e','POSTGRES_PASSWORD=carga','public.ecr.aws/supabase/postgres:15.8.1.085']);
 for(let i=0;;i++){try{if(docker(['exec','-e','PGPASSWORD=carga',NAME,'psql','-U','supabase_admin','-h','127.0.0.1','-d','postgres','-Atc','select 1'])==='1')break;}catch{/* not yet */}if(i>120)throw new Error('the database did not start');await pause(500);}
 await pause(3_000);sql('create database d1_bench','postgres');
 const copy=what=>execFileSync('bash',['-c',`docker exec ${FROM} pg_dump -U postgres -Fc ${what} postgres | docker exec -i -e PGPASSWORD=carga ${NAME} pg_restore -U supabase_admin -d d1_bench ${what.includes('--data-only')?'--disable-triggers':''} 2>&1; test "\${PIPESTATUS[0]}" = 0`],{encoding:'utf8',maxBuffer:2**26});
 copy('--schema-only');copy(['dir_verticals','provincias','cantones','distritos','dir_data_sources'].reduce((s,t)=>s+` -t public.${t}`,'--data-only'));copy('--data-only -t storage.migrations -t storage.buckets');
 if(sql('select count(*) from dir_places')!=='0'||Number(sql('select count(*) from dir_verticals'))<20)throw new Error('the structure did not arrive as expected');
 sql("insert into dir_sync_state(one) values(true) on conflict do nothing;alter role authenticator password 'carga'");
 docker(['run','-d','--name',REST,'--network',NET,'-p',`127.0.0.1:${PORT}:3000`,'-e',`PGRST_DB_URI=postgres://authenticator:carga@${NAME}:5432/d1_bench`,'-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e',`PGRST_JWT_SECRET=${SECRET}`,'public.ecr.aws/supabase/postgrest:v16.5']);
 // The table only takes https addresses, and the ones of the logos are of this computer.
 sql("alter table dir_place_media drop constraint dir_place_media_url_check;alter role supabase_storage_admin with login password 'carga'");
 docker(['run','-d','--name',FILES,'--network',NET,'-p',`127.0.0.1:${FILE_PORT}:5000`,...Object.entries({ANON_KEY:KEY,SERVICE_KEY:KEY,AUTH_JWT_SECRET:SECRET,DATABASE_URL:`postgres://supabase_storage_admin:carga@${NAME}:5432/d1_bench`,FILE_SIZE_LIMIT:20_971_520,STORAGE_BACKEND:'file',FILE_STORAGE_BACKEND_PATH:'/mnt',TENANT_ID:'stub',STORAGE_S3_REGION:'local',GLOBAL_S3_BUCKET:'stub',ENABLE_IMAGE_TRANSFORMATION:'false'}).flatMap(([k,v])=>['-e',`${k}=${v}`]),docker(['inspect','-f','{{.Config.Image}}',FROM.replace('_db_','_storage_')])]);
}
/** The route of the Worker that takes the photos, as it is, over a local R2. */
let mf,bucket,photoRoute;async function openR2(){
 mf=new Miniflare(convertV4MiniflareOptions({workers:[{name:'x',modules:true,script:'export default{fetch(){return new Response()}}',compatibilityDate:'2026-07-29',r2Buckets:{FOTOS:'carga-fotos'}}]}));bucket=await mf.getR2Bucket('FOTOS');globalThis.__cargaFotos=bucket;
 const out=await build({entryPoints:[join(root,'src/app/api/internal/place-photo-put/route.ts')],bundle:true,write:false,format:'esm',platform:'node',alias:{'@':join(root,'src')},plugins:[{name:'x',setup(b){b.onResolve({filter:/^(next\/server|@opennextjs\/cloudflare)$/},a=>({path:a.path,namespace:'x'}));b.onLoad({filter:/.*/,namespace:'x'},()=>({contents:'export const NextResponse=Response,getCloudflareContext=()=>({env:{PLACE_PHOTOS:globalThis.__cargaFotos}});'}));}}]});
 Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${DOOR}`,SUPABASE_SERVICE_ROLE_KEY:KEY});photoRoute=await import(`data:text/javascript;base64,${Buffer.from(out.outputFiles[0].text).toString('base64')}`);
}
/** Twelve pictures that are not of anybody, and four logos. */
async function pictures(){
 const draw=(w,h,i)=>sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="hsl(${i*29},60%,45%)"/>${Array.from({length:40},(_,k)=>`<circle cx="${(k*97+i*31)%w}" cy="${(k*61+i*17)%h}" r="${12+(k*7+i)%40}" fill="hsl(${(k*23+i*41)%360},70%,60%)"/>`).join('')}</svg>`));
 return {photos:await Promise.all(Array.from({length:12},(_,i)=>draw(900,700,i).jpeg({quality:85}).toBuffer())),logos:await Promise.all([20,21,22,23].map(i=>draw(300,300,i).png().toBuffer()))};
}
/** The archive of the owner, made up: the places of an export, and what the collector found of one of every three, already reviewed. */
function makeUp(count,art){
 const kinds=rows("select id from dir_verticals where active and not requires_license and id in('restaurant','cafe_bar','retail','grocery','beauty','fitness') order by id").map(r=>r.id),zones=rows('select p.name province,c.name canton from cantones c join provincias p on p.id=c.provincia_id order by c.id limit 40'),out={places:[],hours:[],prov:[],decisions:{},want:new Map()},accepted={},rejected={files:{},sha:{}};assert.ok(kinds.length&&zones.length);
 for(const d of [base,join(archive,'collector','data'),join(archive,'collector','review')])mkdirSync(d,{recursive:true});
 for(let i=1;i<=count;i++){
  const id=`c0000000-0000-4000-8000-${String(i).padStart(12,'0')}`,n=String(i).padStart(5,'0'),slug=`negocio-inventado-${n}`,z=zones[i%zones.length],at='2026-12-01T12:00:00+00:00',found=i%3===0,shut=i%40===0;
  out.places.push({id,slug,vertical_id:kinds[i%kinds.length],name:`Negocio Inventado ${n}`,country_code:'CR',currency:'CRC',address_line:null,locality:z.canton,admin_area_1:z.province,admin_area_2:z.canton,admin_area_3:null,lat:9.5+(i%100)/100,lng:-84.5+(i%90)/100,location_precision:'exact',phone:found?null:`+5062200${String(i%10000).padStart(4,'0')}`,website:null,email:null,attributes:{},status:shut?'closed_permanently':'published',revision:1,updated_at:at});
  out.prov.push({id:i*2,place_id:id,field:'name',source_id:'osm',source_ref:`node/${i}`,observed_at:at});
  if(i%2&&!found){for(let d=1;d<6;d++)out.hours.push({place_id:id,weekday:d,seq:0,opens:'08:00:00',closes:'17:00:00'});out.prov.push({id:i*2+1,place_id:id,field:'hours',source_id:'osm',source_ref:`node/${i}`,observed_at:at});}
  if(found){
   // From one to four photos. One of every nine has eight different ones (three fit, as for the ones with four), one repeated and one that the screener did not take: those two are never loaded. Half have a logo.
   const folder=join(archive,'collector','img',slug),kept=[],keep={},many=i%9===0,all=many?8:1+i%4,put=(name,bytes,kind)=>{const file=`img/${slug}/${name}`;writeFileSync(join(folder,name),bytes);kept.push({file,origin:'google-maps',kind,sourceUrl:`https://www.google.com/maps/place/inventado-${n}`,author:null});keep[Number.parseInt(name,10)]=kind;return `collector/${file}`;},sha=b=>createHash('sha256').update(b).digest('hex');
   mkdirSync(folder,{recursive:true});for(let k=0;k<all;k++){const b=art.photos[(i+k)%12];accepted[put(`${k+1}-foto.jpg`,b,k===1?'menu':'interior')]=sha(b);}
   if(many){const b=art.photos[(i+1)%12];accepted[put('9-repetida.jpg',b,'menu')]=sha(b);const no=art.photos[(i+9)%12];rejected.files[put('10-rechazada.jpg',no,'menu')]={sha:sha(no),reason:'persona',at};}
   if(i%2===0){const b=art.logos[i%4];accepted[put('11-logo.png',b,'logo')]=sha(b);}
   if(!shut)out.want.set(slug,{photos:many?[2,3]:[Math.min(all,3)],logo:i%2===0?1:0});
   const day=d=>`${d}, De 9 a. m. a 6 p. m.`;writeFileSync(join(archive,'collector','data',`${slug}.json`),JSON.stringify({slug,name:`Negocio Inventado ${n}`,collectedAt:at,priority:1,match:{confidence:'alta',nameScore:1,phoneMatch:false,distanceM:5},google:{placeUrl:`https://www.google.com/maps/place/inventado-${n}`,phone:`2201 ${String(i%10000).padStart(4,'0')}`,website:`https://inventado-${n}.example/`,hours:['lunes','martes','miércoles','jueves','viernes','sábado','domingo'].map(day),kept},web:[],images:[]}));out.decisions[slug]={keep,match:'alta'};}
 }
 for(const [f,l] of [['dir_places',out.places],['dir_place_hours',out.hours],['dir_field_provenance',out.prov],['dir_data_sources',rows('select * from dir_data_sources')]])writeFileSync(join(base,`${f}.jsonl.gz`),gzipSync(l.map(r=>JSON.stringify(r)).join('\n')+'\n'));
 writeFileSync(join(archive,'collector','review','inventado.decisions.json'),JSON.stringify({places:out.decisions}));
 mkdirSync(join(archive,'filtro-fotos'));writeFileSync(join(archive,'filtro-fotos','aceptadas.json'),JSON.stringify({version:1,files:accepted}));writeFileSync(join(archive,'filtro-fotos','rechazadas.json'),JSON.stringify({version:1,...rejected}));return out;
}
const token=()=>{const b=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),x=`${b({alg:'HS256',typ:'JWT'})}.${b({role:'service_role',iss:'carga-real',exp:Math.floor(Date.now()/1000)+86_400})}`;return `${x}.${createHmac('sha256',SECRET).update(x).digest('base64url')}`;};
/** The address that the loader is given: the PostgREST made here, with the paths of Supabase. It counts what it is asked. */
let asked=0;
/** What goes wrong next, once: `when` says with which request (`nth` of them), and it is cut with half of it sent, or its answer is lost. `then`: also the loader is stopped. */
let trap=null;const kinds={foto:q=>/place-photo-put|\/object\/dir-place-photos\//.test(q.url)&&q.method!=='DELETE'&&q.method!=='GET',logo:q=>/\/object\/dir-logos\//.test(q.url)&&q.method==='POST',registro:q=>/^\/rest\/v1\/dir_place_media/.test(q.url)&&q.method==='POST'};
const door=createServer(async(req,res)=>{
 const mine=trap&&kinds[trap.when](req)&&--trap.nth===0?trap:null;if(mine){trap=null;mine.done=true;}
 const cut=()=>{mine.then?.();req.destroy();res.destroy();},half=async function*(){let n=0;const all=Number(req.headers['content-length']??0);for await(const c of req){if(n+c.length>=all/2){yield c.subarray(0,Math.max(0,Math.floor(all/2)-n));cut();throw new Error('cut');}n+=c.length;yield c;}},body=mine?.how==='half'?Readable.from(half()):req;
 if(req.url.startsWith('/api/internal/place-photo-put')&&['GET','PUT'].includes(req.method)){
  try{const r=await photoRoute[req.method](new Request(`http://127.0.0.1:${DOOR}${req.url}`,{method:req.method,headers:{authorization:req.headers.authorization??'','content-length':req.headers['content-length']??''},...(req.method==='PUT'?{body:Readable.toWeb(body),duplex:'half'}:{})}));if(mine)return cut();res.writeHead(r.status,{'content-type':'application/json'}).end(await r.text());}catch{res.destroy();}return;
 }
 const files=req.url.startsWith('/storage/v1/');if(!files&&!req.url.startsWith('/rest/v1/')){res.writeHead(501).end();return;}asked++;const port=files?FILE_PORT:PORT;
 const to=request({host:'127.0.0.1',port,path:req.url.slice(files?11:8),method:req.method,headers:{...req.headers,host:`127.0.0.1:${port}`}},r=>{if(mine){r.resume();r.on('end',cut);return;}res.writeHead(r.statusCode,r.headers);r.pipe(res);});to.on('error',()=>res.destroy());res.on('close',()=>{if(mine?.how!=='lose')to.destroy();});body.on('error',()=>to.destroy());body.pipe(to);
});
const KEY=token();
/** The loader itself, as another process. `cut`: after how many batches it is stopped, and with which signal. */
function load(args,cut,fault){
 const child=spawn(process.execPath,[join(root,'scripts/directory/load-prod-daily.mjs'),'--base',base,'--archive',archive,'--state',stateFile,'--audit-dir',join(folder,'bitacora'),...(STORE==='r2'?['--r2-via',`http://127.0.0.1:${DOOR}`]:[]),'--db-limit-mb','5000','--concurrency','5',...args],{cwd:root,env:{PATH:process.env.PATH,HOME:folder,NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${DOOR}`,SUPABASE_SERVICE_ROLE_KEY:KEY}});
 if(fault)trap={...fault,then:fault.kill?()=>child.kill('SIGKILL'):null};let out='',due=false;const read=d=>{out+=d;if(cut&&!due&&(out.match(/avance/g)??[]).length>=cut.after){due=true;setTimeout(()=>child.kill(cut.signal),cut.wait??0);}};child.stdout.on('data',read);child.stderr.on('data',read);
 return new Promise(ok=>child.on('close',(code,signal)=>{trap=null;ok({code,signal,out});}));
}
const places=where=>rows(`select p.slug,p.status,p.phone,p.website,p.revision,(select count(*) from dir_place_hours h where h.place_id=p.id) hours,(select count(*) from dir_field_provenance f where f.place_id=p.id and f.field='name') names from dir_places p where ${where} order by p.slug`);
/** Every business of the archive once, and as the archive has it: open or closed, with its phone and its hours. What is wrong, in words. */
function wrong(list){
 const live=new Map(places('true').map(p=>[p.slug,p])),hours=new Map();for(const h of made.hours)hours.set(h.place_id,(hours.get(h.place_id)??0)+1);const bad=[];
 for(const p of list){const l=live.get(p.slug),found=!!made.decisions[p.slug]&&p.status==='published';if(!l){bad.push('no llegó');continue;}if(l.status!==p.status)bad.push(`quedó en ${l.status} y es ${p.status}`);if(l.names!==1)bad.push('repetido');if((l.phone!==null)!==(p.phone!==null||found))bad.push('teléfono');if((l.website!==null)!==found)bad.push('sitio web');if(l.hours!==(found?7:hours.get(p.id)??0))bad.push('horario');}
 return Object.entries(bad.reduce((m,x)=>({...m,[x]:(m[x]??0)+1}),{})).map(([w,n])=>`${n} ${w}`);
}
const media=where=>rows(`select p.slug,m.id,m.kind,m.status,m.url,m.photo_store store,m.sha256 sha,array[m.path_1600,m.path_800,m.path_320] paths,m.width from dir_place_media m join dir_places p on p.id=m.place_id where ${where} order by p.slug,m.id`);
/** Every stored object, with its size. */
async function stored(){const out=new Map(rows("select bucket_id||'/'||name k,(metadata->>'size')::int n from storage.objects").map(r=>[r.k,r.n]));let cursor;do{const l=await bucket.list({cursor});for(const o of l.objects)if(!o.key.includes('/dir-archive/'))out.set(`r2/${o.key.replace(/^[^/]+\//,'')}`,o.size);cursor=l.truncated?l.cursor:undefined;}while(cursor);return out;}
/** Each business has its photos and its logo once, each one whole in the store, and nothing is stored that nobody shows. */
async function wrongPictures(list){
 const by=new Map(),bad=[],all=await stored(),used=new Set(),where=STORE==='r2'?'r2/':'dir-place-photos/',read=async k=>k.startsWith('r2/')?Buffer.from(await(await bucket.get(`127.0.0.1/${k.slice(3)}`)).arrayBuffer()):Buffer.from(await(await fetch(`http://127.0.0.1:${FILE_PORT}/object/authenticated/${k}`,{headers:{authorization:`Bearer ${KEY}`}})).arrayBuffer());
 for(const m of media('true'))(by.get(m.slug)??by.set(m.slug,[]).get(m.slug)).push(m);
 for(const p of list){const w=made.want.get(p.slug)??{photos:[0],logo:0},l=by.get(p.slug)??[],photos=l.filter(m=>m.kind==='photo');if(!w.photos.includes(photos.length))bad.push(`tiene ${photos.length} fotos y son ${w.photos.join(' o ')}`);if(l.length-photos.length!==w.logo)bad.push('logo');if(new Set(photos.map(m=>m.sha)).size!==photos.length)bad.push('foto repetida');}
 for(const m of [...by.values()].flat())for(const [i,k] of (m.kind==='logo'?[`dir-logos/${m.url.split('/dir-logos/')[1]}`]:m.paths.map(x=>where+x)).entries()){
  if(used.has(k))continue;used.add(k);if(!all.has(k)){bad.push('falta un archivo');continue;}const bytes=await read(k);if(bytes.length!==all.get(k))bad.push('archivo de otro tamaño');try{const {info}=await sharp(bytes,{failOn:'truncated'}).raw().toBuffer({resolveWithObject:true});if(m.kind==='photo'&&i===0&&info.width!==m.width)bad.push('foto de otro ancho');}catch{bad.push('archivo a medias');}
 }
 const extra=[...all.keys()].filter(k=>!used.has(k)).length;if(extra)bad.push(...Array(extra).fill('archivo que nadie muestra'));
 return Object.entries(bad.reduce((m,x)=>({...m,[x]:(m[x]??0)+1}),{})).map(([w,n])=>`${n} ${w}`);
}
const made={},times=[],say=(what,detail)=>{times.push(what);console.log(`ok  ${what} · ${detail}`);};
async function run(){
 await prepare();await openR2();Object.assign(made,makeUp(FIRST+SECOND,await pictures()));await new Promise(ok=>door.listen(DOOR,'127.0.0.1',ok));for(let i=0;;i++){if(await fetch(`http://127.0.0.1:${DOOR}/rest/v1/dir_verticals?select=id&limit=1`,{headers:{authorization:`Bearer ${KEY}`}}).then(r=>r.ok,()=>false))break;if(i>60)throw new Error('PostgREST did not start');await pause(500);}
 for(let i=0;!await fetch(`http://127.0.0.1:${FILE_PORT}/bucket`,{headers:{authorization:`Bearer ${KEY}`}}).then(r=>r.ok,()=>false);i++){if(i>120)throw new Error('the storage did not start');await pause(500);}
 const code=await loadCode(),pg=benchDb(),rpc=benchRpc(pg),{db,close}=await localD1(join(folder,'d1'));let skew=0,going=null,failed=[],worst=0;const clock=()=>Date.now()+skew,state=async k=>Number(await db.prepare('select v from state where k=?1').bind(k).first('v'));
 /** The copy of each minute, without waiting for it. */
 const minute=async()=>{skew+=60_000;const before=await state('fresh_at'),r=await code.syncDirectoryCopy(db,rpc,SOURCE,clock);if(before)worst=Math.max(worst,clock()-before);if(r.reason||r.pagesReason)failed.push(r.reason??r.pagesReason);return r;};
 const behind=async work=>{let on=true;going=(async()=>{while(on){await minute();await pause(700);}})();try{return await work();}finally{on=false;await going;}};
 const catchUp=async()=>{for(let i=1;;i++){const from=clock();await minute();if(await state('fresh_at')>=from&&!await db.prepare('select count(*) n from page_todo').first('n'))return i;if(i>60)throw new Error('the copy does not catch up');}};
 /** The copy has the published ones, with their last change, and a page for each; nothing else. */
 const same=async()=>{assert.deepEqual(failed,[]);const a=sql("select slug||' '||floor(extract(epoch from updated_at)*1000)::bigint from dir_places where status='published'").split('\n').filter(Boolean).sort(),b=(await db.prepare("select slug||' '||src_ms x from place").all()).results.map(r=>r.x).sort();assert.deepEqual(b,a);const pages=(await db.prepare('select slug from page').all()).results.map(r=>r.slug).sort();assert.deepEqual(pages,b.map(x=>x.split(' ')[0]));return b.length;};
 try{
  let i=0;while(!(await minute()).complete)if(++i>60)throw new Error('the empty copy does not finish');
  const go=(tag,n,cut,fault,more=[])=>load(['--include-unreviewed','--n',String(n),'--apply','--tanda',tag,...more],cut,fault),good=r=>{assert.equal(r.code,0,r.out.slice(-1500));assert.doesNotMatch(r.out,/ ! |DETENIDO/,r.out.slice(-1500));return r;};
  // The order of the loader: what was collected goes first.
  const order=[...made.places].sort((a,b)=>(made.decisions[a.slug]?1:99)-(made.decisions[b.slug]?1:99)||a.slug.localeCompare(b.slug)),one=order.slice(0,FIRST),two=order.slice(FIRST);
  let from=Date.now();await behind(async()=>good(await go('primera',FIRST)));assert.deepEqual(wrong(one),[]);assert.deepEqual(await wrongPictures(one),[]);let runs=await catchUp();say(`Tanda de ${FIRST}`,`${((Date.now()-from)/1000).toFixed(0)} s, ${asked} consultas; ${await same()} publicados en D1, ${runs} corridas después de terminar`);
  asked=0;from=Date.now();let stops=0,left=()=>SECOND+FIRST-Number(sql('select count(*) from dir_places'));
  await behind(async()=>{
   const r=await go('segunda',SECOND,{after:3,signal:'SIGINT'});assert.match(r.out,/Parada pedida/);assert.ok(left()>0);say('Pararla a la mitad',`terminó su lote y se detuvo; faltan ${left()}`);
   // The limit of R2: it stops by itself before passing it, with every business that it started whole except for the photos that did not fit, and goes on with more room.
   if(STORE==='r2'){const inR2=async()=>[...await stored()].reduce((s,[k,v])=>k.startsWith('r2/')?s+v:s,0),limit=await inR2()+600_000,had=left(),x=await go('segunda',SECOND,null,null,['--r2-limit-gb',String(limit/1e9)]);assert.equal(x.code,4,x.out.slice(-800));assert.match(x.out,/DETENIDO: la siguiente foto/);const now=await inR2();assert.ok(now<=limit&&now>limit-600_000,`${now} of ${limit}`);assert.ok(left()<had&&left()>0);assert.equal(places("status='draft'").length,0);
    const again=await go('segunda',SECOND,null,null,['--r2-limit-gb',String(limit/1e9)]);assert.equal(again.code,4);assert.ok(await inR2()<=limit);say('Tope de R2',`se detuvo solo con ${had-left()} negocios más y ${limit-now} bytes libres; otra corrida con el mismo tope tampoco lo pasa`);}
   // Cut in the middle of a photo and of a logo, before and after writing one down; and the same without stopping the loader.
   const faults=[['foto','half',7],['registro','half',5],['registro','lose',4],['logo','half',3]].flatMap(([when,how,nth])=>[{when,how,nth,kill:true},{when,how,nth:nth+2}]);let hit=0;
   for(const f of faults){const x=await load(['--include-unreviewed','--n',String(12),'--apply','--tanda','segunda'],null,f);if(f.kill){assert.equal(x.signal,'SIGKILL',`${f.when} ${f.how}: ${x.out.slice(-800)}`);}else assert.equal(x.code,0,x.out.slice(-800));hit++;}
   assert.equal(hit,faults.length,'the second batch is too small for every fault');say('Cortar fotos y logos',`${hit} fallas: a mitad de una foto o un logo, y antes o después de anotarla; la mitad, deteniendo el cargador`);
   for(let k=0;k<CUTS&&left()>0;k++){const x=await go('segunda',left(),{after:2,signal:'SIGKILL',wait:60+k*45});if(x.signal==='SIGKILL')stops++;}
   const half=places("status='draft'").length;good(await go('segunda',SECOND));say('Cortarla sin aviso y seguir',`${stops} cortes; ${half} negocios habían quedado a medias`);
  });
  assert.deepEqual(wrong(made.places),[],'after going on');assert.deepEqual(await wrongPictures(made.places),[],'pictures, after going on');{const all=await stored(),n=media("true"),kb=x=>`${(x/1024).toFixed(0)} KB`;let photos=0,logos=0;for(const [k,v] of all)if(k.startsWith('dir-logos/'))logos+=v;else photos+=v;say('Fotos y logos',`${n.filter(m=>m.kind==='photo').length} fotos (${kb(photos)}) y ${n.filter(m=>m.kind==='logo').length} logos (${kb(logos)}), ${all.size} archivos; cada uno una vez, entero, y ninguno de sobra`);}runs=await catchUp();say(`Tanda de ${SECOND}, completa`,`${((Date.now()-from)/1000).toFixed(0)} s, ${asked} consultas; ${await same()} publicados en D1; la copia nunca estuvo más de ${(worst/60_000).toFixed(1)} min vieja`);
  const before=sql('select count(*),max(revision),sum(revision) from dir_places'),pics=JSON.stringify(media('true')),files=(await stored()).size;const again=good(await go('segunda',SECOND));assert.match(again.out,/Siguiente lote: 0/);assert.equal(sql('select count(*),max(revision),sum(revision) from dir_places'),before);assert.equal(JSON.stringify(media('true')),pics);assert.equal((await stored()).size,files);say('Correrla otra vez','nada por cargar, nada cambió');
  // One of them has an owner by now: it is not taken away.
  const kept=two.find(p=>p.status==='published').slug;sql(`update dir_places set claim_status='claimed' where slug='${kept}'`);await catchUp();
  const dry=good(await load(['--deshacer','segunda']));assert.equal(sql("select count(*) from dir_places where status='hidden'"),'0');assert.match(dry.out,/no se escribió nada/);
  await behind(async()=>{const cut=await load(['--deshacer','segunda','--apply'],{after:2,signal:'SIGKILL'});assert.equal(cut.signal,'SIGKILL');const half=Number(sql("select count(*) from dir_places where status='hidden'"));assert.ok(half>0&&half<SECOND-1);good(await load(['--deshacer','segunda','--apply']));});
  const names=new Set(two.map(p=>p.slug)),hidden=places("status='hidden'").map(p=>p.slug);assert.deepEqual(hidden,two.map(p=>p.slug).filter(s=>s!==kept).sort());assert.deepEqual(wrong(one),[]);await catchUp();const n=await same(),inCopy=(await db.prepare('select slug from place').all()).results.map(r=>r.slug).filter(s=>names.has(s));assert.deepEqual(inCopy,[kept]);
  // What the address of a photo answers from: nothing for a hidden business, and still the photo of the others.
  const open=rows("select p.status='published' up,dir_place_photo_object(m.id,false) is not null seen,count(*) n from dir_place_media m join dir_places p on p.id=m.place_id where m.kind='photo' group by 1,2");assert.ok(open.length>1&&open.every(x=>x.up===x.seen),JSON.stringify(open));
  say('Fotos de lo deshecho',`${open.find(x=>!x.up).n} dejan de mostrarse; ${open.find(x=>x.up).n} siguen`);
  say('Deshacerla, también cortada y seguida',`${hidden.length} ocultos y fuera de D1; queda el que ya tiene dueño; de la primera, los ${n-1} publicados siguen`);
  good(await go('tercera',SECOND));assert.equal(places("status='hidden'").length,hidden.length);say('Cargar después de deshacer','lo deshecho no vuelve solo');
 }finally{pg.end();await close();await mf.dispose();}
}
process.on('SIGINT',()=>{down();rmSync(folder,{recursive:true,force:true});process.exit(130);});
try{await run();console.log('Carga de verdad: todo bien.');}catch(e){console.error(times.length?`Antes, bien: ${times.join(' · ')}`:'');console.error(String(e.stack??e).slice(0,3000),String(e.stderr??'').slice(0,600));process.exitCode=1;}finally{door.closeAllConnections();door.close();down();rmSync(folder,{recursive:true,force:true});}
process.exit();
