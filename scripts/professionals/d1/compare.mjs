// Equality test of the professionals' copy (docs/infra/profesionales-d1.md). The application's own functions run twice: with the
// switch off (they read the throwaway local database through a PostgREST of this test) and on (they read the local D1).
// What an anonymous visitor receives must be the same: search, order, page of each professional, offers, jobs, hours, phone.
//   1. a database d1_bench_prof with the schema of the local one, provincias, cantones and categories, migration 793 and
//      scripts/professionals/d1/bench-seed.sql   2. node scripts/professionals/d1/compare.mjs
import {createHmac} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createServer,request} from 'node:http';
import {build} from 'esbuild';
import {benchDb,benchRpc,fill,loadSync,localD1,root} from './load.mjs';

const REST=54981,PORT=54980,NAME='d1-bench-prof-rest',dbName=process.env.D1_BENCH_DB;
const docker=(...a)=>execFileSync('docker',a,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const code=await loadSync(),{db,close}=await localD1(),pg=benchDb(),rpc=benchRpc(pg);
const runs=await fill(code,db,rpc,'127.0.0.1'),profiles=await db.prepare('select count(*) n from pro').first('n');
console.log(`${profiles} profiles in the copy, ${runs} runs, ${rpc.calls} calls, ${(rpc.bytes/1e6).toFixed(2)} MB.`);

const secret='only-for-this-local-test-'+'x'.repeat(32),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const jwt=role=>{const head=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role,exp:Math.floor(Date.now()/1000)+7200});return head+'.'+createHmac('sha256',secret).update(head).digest('base64url');};
try{docker('rm','-f',NAME);}catch{/* not there */}
docker('run','-d','--rm','--name',NAME,'--network','supabase_network_contratacr-local','-p',`127.0.0.1:${REST}:3000`,'-e',`PGRST_DB_URI=postgres://postgres:postgres@supabase_db_contratacr-local:5432/${dbName}`,
 '-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_DB_MAX_ROWS=1000','-e','PGRST_JWT_SECRET='+secret,process.env.D1_BENCH_REST_IMAGE??'public.ecr.aws/supabase/postgrest:v16.5');
let asked=0,sent=0;const askedFor=new Map();
const proxy=createServer({maxHeaderSize:200_000},(q,s)=>{asked++;const table=/rest\/v1\/([\w/]+)/.exec(q.url)?.[1];askedFor.set(table,(askedFor.get(table)??0)+1);
 const p=request({port:REST,host:'127.0.0.1',method:q.method,path:q.url.replace('/rest/v1',''),headers:q.headers},r=>{s.writeHead(r.statusCode,r.headers);r.on('data',d=>{sent+=d.length;});r.pipe(s);});p.on('error',()=>{s.writeHead(502);s.end();});q.pipe(p);}).listen(PORT,'127.0.0.1');
Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${PORT}`,NEXT_PUBLIC_SUPABASE_ANON_KEY:jwt('anon'),SUPABASE_SERVICE_ROLE_KEY:jwt('service_role'),NEXT_PUBLIC_APP_URL:'https://contratacr.com',NODE_ENV:'production'});
let rowsRead=0;
globalThis.__benchD1={prepare:s=>db.prepare(s),batch:async l=>{const r=await db.batch(l);rowsRead+=r.reduce((n,x)=>n+(x.meta?.rows_read??0),0);return r;}};
// Without the caches of the application: every question reaches its source. No session: an anonymous visitor.
const STUBS={'server-only':'','@opennextjs/cloudflare':'export const getCloudflareContext=()=>({env:{DIRECTORIO_D1:globalThis.__benchD1},ctx:{waitUntil(){}}});',
 'next/headers':'export const cookies=async()=>({getAll:()=>[],get:()=>undefined,set(){}});export const headers=async()=>new Headers();',
 'next/cache':'export const unstable_cache=f=>f;export const revalidateTag=()=>{};','react':'export const cache=f=>f;export default {cache};',
 '@/lib/edge-cache/clean-cache':'export const cleanCache=f=>f;','@/lib/edge-cache/live-or-kept':'export const liveOrKept=(k,read)=>read();','@/lib/edge-cache/public-rpc':'export const publicValue=(k,read)=>read();',
 '@/lib/cache/professional-revision':"export const professionalRevision=async()=>'node';export const invalidateProfessionalCache=async()=>{};",
 '@/lib/data/server-category-catalog':'export const ensureServerCategoryCatalog=async()=>{};'};
const r=await build({stdin:{contents:"export * from './src/lib/queries/professionals';export {publicacionesDelProfesional,publicacionesVigentes} from './src/lib/queries/publicaciones-del-profesional';export {profileWorkHours,workHoursIndex} from './src/lib/work-hours-server';export {redactContact,redactContactEnListado} from './src/lib/contact/redact';",resolveDir:root,loader:'ts'},
 bundle:true,write:false,format:'esm',platform:'node',target:'es2022',tsconfig:root+'tsconfig.json',banner:{js:"import {createRequire} from 'node:module';const require=createRequire("+JSON.stringify(import.meta.url)+');'},
 plugins:[{name:'worker',setup(b){b.onResolve({filter:/.*/},a=>Object.hasOwn(STUBS,a.path)?{path:a.path,namespace:'stub'}:undefined);b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:STUBS[a.path]}));}}]});
const app=await import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
for(let i=0;i<60;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/rest/v1/provincias?limit=1`,{headers:{authorization:'Bearer '+jwt('anon')}})).ok)break;}catch{/* starting */}await new Promise(x=>setTimeout(x,200));}

const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v??null);
const bad=[],stats={};
async function both(group,label,work,{leaves=false,shape=x=>x}={}){
 const one=async on=>{process.env.PROFESSIONALS_D1_READ=on;rowsRead=0;const before=asked,b=sent,t=performance.now();const v=await work();return {v,ms:performance.now()-t,asked:asked-before,kb:(sent-b)/1024,rows:rowsRead};};
 const want=await one('0'),got=await one('1'),a=stable(shape(want.v)),b=stable(shape(got.v));let i=0;while(i<a.length&&a[i]===b[i])i++;
 const x=stats[group]??={compared:0,'db calls before':0,'db calls with copy':0,'KB before':0,'KB max':0,'D1 rows avg':0,'postgres ms':0,'d1 ms':0};
 x.compared++;x['db calls before']+=want.asked;x['db calls with copy']+=got.asked;x['KB before']+=want.kb;x['KB max']=Math.max(x['KB max'],Math.round(want.kb));x['D1 rows avg']+=got.rows;x['postgres ms']+=want.ms;x['d1 ms']+=got.ms;
 if(a!==b)bad.push(`${group} ${label}\n   database ${a.slice(Math.max(0,i-120),i+160)}\n   copy     ${b.slice(Math.max(0,i-120),i+160)}`);
 if(got.asked&&!leaves)bad.push(`${group} ${label}: the copy still asked the database ${got.asked} times`);
 return want.v;
}

// ---- searches: every filter and order, alone and together
const list=sql=>pg.text(sql),search=f=>()=>app.searchProfessionals(f,{throwOnError:true}).then(l=>l.map(app.redactContactEnListado));
let found=0;
// Reviews and price have ties, and the database returns ties in no particular order (the copy: newest first): the value at each
// place must be the same, and the same profiles (a list cut at 500 inside a tie may differ in whom it leaves out).
const ties=f=>['reviews','priceAsc','priceDesc'].includes(f.sortBy)?l=>[l.map(p=>f.sortBy==='reviews'?p.reviewCount:p.pricing?.[0]?.amount??null),l.length<400?[...l].sort((a,b)=>a.id.localeCompare(b.id)):l.length]:x=>x;
const S=async(f,label=JSON.stringify(f))=>{if(process.env.VERBOSE)console.log(label);found+=(await both('search',label,search(f),{shape:ties(f)})).length;};
const orders=[undefined,'rating','reviews','priceAsc','priceDesc','newest','cercania'],categories=await list('select distinct category_id from professionals order by 1'),cantons=(await list("select id||'|'||provincia_id from cantones order by id")).map(x=>x.split('|'));
for(const sortBy of orders)await S({sortBy});
for(const categoryId of categories)for(const sortBy of ['rating','priceAsc'])await S({categoryId,sortBy});
for(let i=0;i<categories.length;i+=4)await S({categoryIds:categories.slice(i,i+9),sortBy:'rating'});
await S({categoryIds:await list('select id from categories order by id limit 60'),sortBy:'rating'},'60 categories');
for(const provinceId of await list('select id from provincias')){await S({provinceId,sortBy:'rating'});for(const categoryId of categories.slice(0,8))for(const modalities of [undefined,['video'],['in_person']])await S({provinceId,categoryId,modalities,sortBy:'rating'});}
for(const [cantonId,provinceId] of cantons){await S({cantonId,provinceId,sortBy:'rating'});await S({cantonId,provinceId,categoryId:categories[3],sortBy:'newest'});}
for(const query of ['pintura','PINTURAS ágiles','ágiles','ñandú','ÑANDÚ','construcción','taller ñoño 1','plomero en san josé','electricista alajuela','escazú','heredia','soda & café','a','s.a.','100%_*','"x"','número 12','zzzz','abogado guanacaste','persona','José Pérez'])for(const extra of [{},{sortBy:'rating'},{provinceId:'sj'},{modalities:['in_person']}])await S({query,...extra});
for(const f of [{verifiedOnly:true},{insurerIds:['ins']},{insurerIds:['ins','otra'],verifiedOnly:true},{languageIds:['en']},{priceType:'visible'},{priceType:'quote'},{priceUnits:['por_hora']},{modalities:['video']},{modalities:['in_person']}])await S({...f,sortBy:'rating'});
for(const [nearLat,nearLng] of [[9.93,-84.08],[10.02,-84.21],[10.63,-85.44],[8.5,-83.3]])for(const sortBy of ['cercania','rating'])for(const categoryId of [undefined,categories[2]])await S({nearLat,nearLng,sortBy,categoryId});
for(const bounds of [{north:10,south:9.8,east:-84,west:-84.3},{north:11.3,south:8,east:-82.5,west:-86}])await S({bounds,sortBy:'rating'});

// ---- pages: by the profile's own address, by the old ones and by the short one; and addresses that the copy leaves to the database
const byDate=l=>[...l].sort((a,b)=>a.createdAt.localeCompare(b.createdAt)||a.id.localeCompare(b.id));
const page=slug=>async()=>{
 const pro=await app.getProfessionalBySlug(slug);if(!pro)return null;
 const copy=await app.copiedProfile(slug),hours=copy?copy.horario:await app.profileWorkHours(pro.id);
 return {pro:{...app.redactContact(pro,false),reviews:byDate(pro.reviews)},posts:copy?app.publicacionesVigentes(copy.ofertas,copy.empleos):await app.publicacionesDelProfesional(pro.id),hours:hours?.hours??null};
};
const all=(await list("select p.id||'|'||p.slug||'|'||(p.id in(select prof_sync_public(array[p.id]))) from professionals p order by p.slug")).map(x=>x.split('|'));
for(const [,slug,listed] of all)await both(listed==='true'?'page':'page, not listed',slug,page(slug),{leaves:listed!=='true'});
for(const slug of await list("select distinct slug from professional_slug_aliases where slug like 'antes-%' or slug like 'compartida-%' order by 1"))await both('old address',slug,page(slug),{leaves:true});
for(const slug of (await list("select distinct prof_sync_base(slug) from professionals where slug like 'persona-%' order by 1")).slice(0,120))await both('short address',slug,page(slug),{leaves:true});
for(const slug of ['no-existe','no-existe-12345678','PERSONA-2-'+'x'.repeat(8),'%E0%A4%A','a'])await both('unknown address',slug,page(slug),{leaves:true});

// ---- the phone that the page prints for everybody (telefonoVisible in the page) and the business that moved
const digits=v=>(v??'').replace(/\D/g,'').replace(/^506(?=\d{8}$)/,'');let phones=0;
process.env.PROFESSIONALS_D1_READ='1';
for(const [id,slug,listed] of all)if(listed==='true'){
 const p=await pg.json(`select jsonb_build_object('w',whatsapp,'c',call_phone,'a',allow_phone_call,'m',exists(select 1 from dir_place_legacy_links l where l.professional_id=p.id and status='confirmed')) from professionals p where id='${id}'`),d=digits(p.c||p.w),want=p.a&&/^\d{8}$/.test(d)?d:null,got=await app.copiedProfile(slug);
 if(want)phones++;if(got?.telefono!==want||got?.moved!==p.m)bad.push('phone or move '+slug);
}
// ---- hours of the profiles that the search lists
{const listed=new Set(all.filter(x=>x[2]==='true').map(x=>x[0]));await both('hours','all',async()=>Object.fromEntries(Object.entries(await app.workHoursIndex()).filter(([id])=>listed.has(id))));}
// ---- a row changed on purpose is noticed
{await db.prepare("update pro set s=replace(s,'Trabajo en','Trabajo de')").run();const n=bad.length;await S({sortBy:'rating'},'altered on purpose');if(bad.length===n)bad.push('an altered copy was not noticed');else bad.length=n;}

for(const x of Object.values(stats))for(const k of Object.keys(x))if(k!=='compared'&&k!=='KB max')x[k]=+(x[k]/x.compared).toFixed(1);
console.table(stats);console.log({cardsCompared:found,publicPhones:phones,databaseCalls:Object.fromEntries([...askedFor].sort((a,b)=>b[1]-a[1]))});
console.log('Different: '+bad.length);for(const b of bad.slice(0,12))console.log(' ',b);
proxy.close();docker('stop',NAME);pg.end();await close();
process.exit(bad.length?1:0);
