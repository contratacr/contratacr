// Equality test of the second half of the directory copy (docs/infra/directorio-d1.md): nearest places, places of a zone, site
// map, card extras and the public page. The application's own functions run twice, with the switch off (they read the local
// database through a PostgREST of this test) and on (they read the local D1); both answers must be the same. Same database and
// folder as compare.mjs. Usage: node scripts/directory/d1/compare-pages.mjs <folder that keeps the local D1>
import {createHmac} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createServer,request} from 'node:http';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {SOURCE,benchDb,benchRpc,lit,loadCode,localD1} from './load.mjs';

const root=fileURLToPath(new URL('../../../',import.meta.url)),dbName=process.env.D1_BENCH_DB??'d1_bench',REST=54991,PORT=54990,NAME='d1-bench-rest';
const docker=(...a)=>execFileSync('docker',a,{encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
const code=await loadCode(),{db,close}=await localD1(process.argv[2]),pg=benchDb();

// ---- the copy, complete
let runs=0,moved=0;
for(;runs<400;runs++){
 const at=Date.now()+runs*60_000,t=Date.now(),r=await code.syncDirectoryCopy(db,benchRpc(pg),SOURCE,()=>at+(Date.now()-t));
 if(r.reason&&r.reason!=='paused'||r.pagesReason)throw new Error(r.reason??r.pagesReason);
 moved+=r.pages;
 if(r.complete&&!await db.prepare('select count(*) n from page_todo').first('n'))break;
}
const places=await db.prepare('select count(*) n from place').first('n'),pages=await db.prepare('select count(*) n from page').first('n');
console.log(`${places} places, ${pages} pages in the copy (${moved} copied in ${runs+1} runs).`);
if(places!==pages)throw new Error('pages are missing');

// ---- the application's functions, bundled with this D1 as the Worker's
const secret='only-for-this-local-test-'+'x'.repeat(32),b64=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const head=b64({alg:'HS256',typ:'JWT'})+'.'+b64({role:'service_role',exp:Math.floor(Date.now()/1000)+7200}),token=head+'.'+createHmac('sha256',secret).update(head).digest('base64url');
try{docker('rm','-f',NAME);}catch{/* not there */}
docker('run','-d','--rm','--name',NAME,'--network','supabase_network_contratacr-local','-p',`127.0.0.1:${REST}:3000`,'-e',`PGRST_DB_URI=postgres://postgres:postgres@supabase_db_contratacr-local:5432/${dbName}`,
 '-e','PGRST_DB_SCHEMAS=public','-e','PGRST_DB_ANON_ROLE=anon','-e','PGRST_DB_MAX_ROWS=1000','-e','PGRST_JWT_SECRET='+secret,process.env.D1_BENCH_REST_IMAGE??'public.ecr.aws/supabase/postgrest:v16.5');
let asked=0;
const proxy=createServer((q,s)=>{asked++;const p=request({port:REST,host:'127.0.0.1',method:q.method,path:q.url.replace('/rest/v1',''),headers:q.headers},r=>{s.writeHead(r.statusCode,r.headers);r.pipe(s);});p.on('error',()=>{s.writeHead(502);s.end();});q.pipe(p);}).listen(PORT,'127.0.0.1');
Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:`http://127.0.0.1:${PORT}`,SUPABASE_SERVICE_ROLE_KEY:token,NEXT_PUBLIC_APP_URL:'https://contratacr.com',DIR_ENABLED:'true',DIR_HEALTH_ENABLED:'true'});
let rowsRead=0;
globalThis.__benchD1={prepare:s=>db.prepare(s),batch:async l=>{const r=await db.batch(l);rowsRead+=r.reduce((n,x)=>n+(x.meta?.rows_read??0),0);return r;}};
await db.prepare("update state set v=?1 where k='source'").bind('127.0.0.1').run();
const app=async imported=>{
 process.env.DIR_INDEX_IMPORTED=imported;
 const r=await build({stdin:{contents:"export {nearPlaces,zonePlaces} from './src/lib/directory/near-places';export {placeCardExtras} from './src/lib/directory/card-extras';export {default as sitemap} from './src/app/sitemap-directorio/sitemap';export {sitemapSections} from './src/lib/directory/sitemap-sections';",resolveDir:root,loader:'ts'},
  bundle:true,write:false,format:'esm',platform:'node',target:'es2022',tsconfig:root+'tsconfig.json',banner:{js:'// '+imported+"\nimport {createRequire} from 'node:module';const require=createRequire("+JSON.stringify(import.meta.url)+');'},
  plugins:[{name:'worker',setup(b){
   b.onResolve({filter:/^(server-only|@opennextjs\/cloudflare)$/},a=>({path:a.path,namespace:'stub'}));
   // The database's own read stops at 150 places in no special order: above that it may miss a nearer one, and the copy does not.
   b.onLoad({filter:/near-places\.ts$/},a=>{const text=readFileSync(a.path,'utf8'),all=text.replace('BOX_ROWS=150','BOX_ROWS=1000');if(all===text)throw new Error('BOX_ROWS');return {contents:all,loader:'ts'};});
   b.onLoad({filter:/.*/,namespace:'stub'},a=>({contents:a.path==='server-only'?'':'export const getCloudflareContext=()=>({env:{DIRECTORIO_D1:globalThis.__benchD1},ctx:{waitUntil(){}}});'}));}}]});
 return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
};
const live=await app('true'),strict=await app('false');
for(let i=0;i<50;i++){try{if((await fetch(`http://127.0.0.1:${PORT}/rest/v1/dir_verticals?limit=1`,{headers:{authorization:'Bearer '+token}})).ok)break;}catch{/* starting */}await new Promise(r=>setTimeout(r,200));}

const stable=v=>Array.isArray(v)?'['+v.map(stable).join(',')+']':v&&typeof v==='object'?'{'+Object.keys(v).filter(k=>v[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stable(v[k])).join(',')+'}':JSON.stringify(v??null);
const bad=[],stats={};
const note=(group,rows,ms,pgMs,same,label)=>{const x=stats[group]??={compared:0,'rows avg':0,'rows max':0,'d1 ms':0,'postgres ms':0};x.compared++;x['rows avg']+=rows;x['rows max']=Math.max(x['rows max'],rows);x['d1 ms']+=ms;x['postgres ms']+=pgMs;if(!same)bad.push(group+' '+label);};
async function both(group,label,work,shape=x=>x){
 process.env.DIRECTORY_D1_READ='0';let t=performance.now();const want=shape(await work()),pgMs=performance.now()-t;
 process.env.DIRECTORY_D1_READ='1';rowsRead=0;const before=asked;t=performance.now();const got=shape(await work()),ms=performance.now()-t;
 const a=stable(want),b=stable(got);let i=0;while(i<a.length&&a[i]===b[i])i++;
 note(group,rowsRead,ms,pgMs,a===b,`${label}\n   postgres ${a.slice(Math.max(0,i-80),i+160)}\n   d1       ${b.slice(Math.max(0,i-80),i+160)}`);
 if(asked!==before)bad.push(`${group} ${label}: the copy still asked the database ${asked-before} times`);
 return want;
}
const list=sql=>pg.text(sql);

// ---- nearest places: from places of every kind, dense and empty areas
let shown=0;
for(const row of await list("select vertical_id||'|'||slug||'|'||lat||'|'||lng from(select *,row_number() over(partition by vertical_id order by md5(slug)) n from dir_places where status='published' and lat is not null) x where n<=24")){
 const [v,slug,lat,lng]=row.split('|'),r=await both('near',row,()=>live.nearPlaces(v,{lat:+lat,lng:+lng},slug));shown+=r.length;
}
for(const [lat,lng] of [[8.0,-83.0],[11.2,-85.9],[9.9333,-84.0833],[5,-87]])for(const v of ['restaurant','health','mall'])await both('near',`${v} ${lat} ${lng}`,()=>live.nearPlaces(v,{lat,lng},'x'));

// ---- places of a zone
const kinds=(await list('select id from dir_verticals order by id')),groups=[kinds.slice(0,6),['restaurant','health','beauty'],['lodging','tours','attraction','cafe_bar']];
for(const z of await list("select distinct admin_area_1||'|'||coalesce(admin_area_2,'') from dir_places where admin_area_1 is not null order by 1"))for(const [i,g] of groups.entries()){
 const [province,canton]=z.split('|');await both('zone',z+' '+i,()=>live.zonePlaces(g,{province,...(canton?{canton}:{})},3));}
for(const province of await list('select name from provincias'))for(const g of groups)await both('zone',province,()=>live.zonePlaces(g,{province},4));

// ---- site map
for(const [m,x] of [[live,'imported'],[strict,'claimed only']])for(const s of m.sitemapSections())await both('sitemap',s.section+' '+x,()=>m.sitemap({id:Promise.resolve(s.section)}));

// ---- card extras: pages of 20, with some places that are hidden or closed. The database sends the hours in no special order.
const order=r=>Object.fromEntries(Object.entries(r).map(([k,e])=>[k,{...e,...(e.hours?{hours:[...e.hours].sort((a,b)=>a.weekday-b.weekday||a.opens.localeCompare(b.opens))}:{})}]));
const all=await list("select slug from dir_places where status='published' order by md5(slug)");let withExtras=0;
for(let i=0;i<all.length;i+=20){const r=await both('cards',`batch ${i}`,()=>live.placeCardExtras(all.slice(i,i+20)),order);withExtras+=Object.keys(r).length;}
const other=await list("select slug from dir_places where status<>'published' order by md5(slug) limit 60");
for(let i=0;i<60;i+=6){
 const ask=[...all.slice(i,i+10),...other.slice(i,i+6)],one=async on=>{process.env.DIRECTORY_D1_READ=on;const gone=new Set(),r=order(await live.placeCardExtras(ask,gone));return stable([r,[...gone].sort()]);};
 const a=await one('0'),b=await one('1');note('cards, some not public',0,0,0,a===b,`batch ${i}`);
}

// ---- the page: every block against the function that the page calls
const special="substr(md5(slug),1,1)='0' or exists(select 1 from dir_events e where e.place_id=p.id) or exists(select 1 from dir_reviews e where e.place_id=p.id) or exists(select 1 from dir_place_offers e where e.place_id=p.id) or exists(select 1 from pro_menu_settings e where e.place_id=p.id)"
 +' or exists(select 1 from dir_place_about e where e.place_id=p.id) or exists(select 1 from dir_place_attribute_answers e where e.place_id=p.id) or exists(select 1 from dir_place_brands e where e.place_id=p.id)';
const flags={photoMeta:0,reviews:0,prices:0,reservation:0,brand:0,menu:0},ids=await list(`select slug from dir_places p where status='published' and (${special}) order by slug`);let allCopy=0;
for(const slug of ids){
 let t=performance.now();
 const w=await pg.json(`select jsonb_build_object('place',dir_place_public(slug)#-'{attributes,licenseNumber}','claim',claim_status,'messages',claim_status='claimed' and dir_place_messaging_ok(id),'hoursSource',dir_place_hours_source(slug),'about',dir_place_about_public(slug),'order',dir_order_link_public(slug),
  'attributes',dir_place_attribute_state(slug,null),'offers',dir_place_offers_public(slug),'events',dir_place_events_public(slug),'reviews',dir_place_reviews_sorted(slug,'recientes',null,null),'prices',public_price_current(slug,null),'brand',dir_place_brand_public(slug),
  'menu',dir_place_menu_public(slug),'reservation',dir_reservation_public_config(slug),'photos',(select jsonb_agg(jsonb_build_array(url,category,origin)) from dir_place_media m where m.place_id=p.id and kind='photo' and m.status='active' and origin<>'seed')) from dir_places p where slug=${lit(slug)}`);
 const pgMs=performance.now()-t;rowsRead=0;t=performance.now();
 const g=await code.pageFromCopy(globalThis.__benchD1,{slug},{source:'127.0.0.1',maxAgeMs:Number.MAX_SAFE_INTEGER}),ms=performance.now()-t,L=g.live;
 for(const k in flags)flags[k]+=+L[k];if(!Object.values(L).some(Boolean))allCopy++;
 const want=[w.place,w.claim==='unclaimed',w.claim==='claimed',w.messages,w.hoursSource,w.about,w.order,w.attributes,w.offers,w.events,L.photoMeta||!w.photos?null:Object.fromEntries(w.photos.map(([u,category,o])=>[u,{category,owner:o==='owner',by:null}]))],
  got=[g.place,g.unclaimed,g.claimed,g.claimed&&g.messages,g.hoursSource,g.about,g.order,g.attributes,g.offers,g.events,L.photoMeta?null:g.photoMeta];
 // A block answered with «nothing» must be nothing there too.
 if(!L.reviews){want.push(w.reviews);got.push({summary:g.place.rating,sort:'recientes',canVote:false,items:[],nextCursor:null});}
 if(!L.prices){want.push(w.prices.items);got.push([]);}
 if(!L.brand){want.push(w.brand);got.push(null);}
 if(!L.reservation){want.push(w.reservation);got.push(null);}
 if(!L.menu){want.push(w.menu?.sections?.length??0);got.push(0);}
 const i=want.findIndex((x,k)=>stable(x)!==stable(got[k]));
 note('page',rowsRead,ms,pgMs,i<0,i<0?'':`${slug} block ${i}\n   postgres ${stable(want[i]).slice(0,300)}\n   d1       ${stable(got[i]).slice(0,300)}`);
}
// ---- nothing private
for(const [name,sql] of [['licence numbers',"p like '%LIC-SECRETA%' or p like '%licenseNumber%'"],['e-mails',"p like '%@ejemplo.test%' or c like '%@%'"],['moderation',"p like '%Motivo interno%' or c like '%Motivo interno%'"],['names of people',"p like '%Persona %' or c like '%Persona %'"]])
 if(await db.prepare('select count(*) n from page where '+sql).first('n'))bad.push('private data in the copy: '+name);

for(const x of Object.values(stats))for(const k of ['rows avg','d1 ms','postgres ms'])x[k]=+(x[k]/x.compared).toFixed(1);
console.table(stats);console.log({nearShown:shown,cardsWithExtras:withExtras,pagesOnlyFromTheCopy:allCopy,blocksLeftToTheDatabase:flags});
console.log('Different: '+bad.length);for(const b of bad.slice(0,10))console.log(' ',b);
await db.prepare("update state set v=?1 where k='source'").bind(SOURCE).run();
proxy.close();docker('stop',NAME);pg.end();await close();
process.exit(bad.length?1:0);
