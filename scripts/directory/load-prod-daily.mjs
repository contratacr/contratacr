// Daily directory loader (owner 2026-12-14, docs/infra/directory-lean.md). Prod gets the directory day by day, lean, from the
// owner's archive; test can be refilled the same way. Each run takes the next N places that are NEW or UPDATED since the last
// run against that database (state file per host), in this order:
//  1. Base place from the archived snapshot (the directory_trim export: dir_places / dir_place_hours / dir_field_provenance
//     .jsonl.gz): created with the SAME id and slug through dir_place_mutate lean (migration 770: provenance with the
//     original source and source_ref, so dedupe keeps working; no receipt, no history snapshots), then its status and hours.
//  2. What the collectors found (collector*/data/<slug>.json, reviewed in collector*/review/*.decisions.json): empty phone,
//     website and hours, kept photos and one logo, exactly as scripts/directory/import-collected.mjs (lean), photos to R2.
//  3. Audit (what dir_place_actions / dir_place_history would have held) → gzip JSONL in --audit-dir and R2 dir-archive/audit/.
// Size guard (dir_import_size_usage, migration 760) before every batch: warn ≥80 %, stop ≥90 % of 500 MB / 1 GB.
//
//   node scripts/directory/load-prod-daily.mjs --env-file <.env.test> --base <archivo>/db-export/<run> [--n 200] [--dry-run]
//   node scripts/directory/load-prod-daily.mjs --env-file <.env.test> --base … --n 200 --apply --r2-via https://test.contratacr.com
//   … --archive /Users/contratacr/contratacr-archivo (collector + collector-web; default) · --slug <slug> · --batch 25
//   … --concurrency 5 (places at once, max 8) · --offset 300 (skip the first N picks: another run has them; use its own --state)
//   … --r2-limit-gb 9  stops by itself before the photos of this load pass that (1 GB = 1 000 000 000 bytes). What it has uploaded is written down next to the
//     state file (.r2.jsonl), each photo once, also across cuts; several runs at the same time share it with --r2-ledger <file>. To go on: the same
//     command, with a higher limit; or with --max-photos 0, without photos.
//   … --max-photos 3 (default) · --no-images (dry run without encoding) · --db-limit-mb 500 --storage-limit-mb 1024 · --audit-dir <dir> · --state <file>
//   … --filtro <dir>  lists of the photo screener (default <archive>/filtro-fotos); an image it did not accept is not loaded
//   … --tanda <name>  what these places are remembered by in the state file (default: the date). A run that was cut goes on with the
//     same command: what was left half-way is finished, nothing is created twice.
//   node scripts/directory/load-prod-daily.mjs --env-file <.env.test> --deshacer <name> [--apply --r2-via …]
//     Undo: hides the places that batch created (nothing is deleted). One with an owner, a claim or a check by the team is left.
// Production (kskueodxaksxvjrysouw) is refused unless --prod-ok-from-isaac is given (ask Isaac first, every time); then
// --r2-via must be https://contratacr.com. Dry run is the default: it reads the target and the archive and writes nothing.
import {appendFileSync,readFileSync,writeFileSync,renameSync,existsSync,readdirSync,createReadStream,mkdirSync} from 'node:fs';
import {join,resolve,dirname} from 'node:path';
import {createGunzip} from 'node:zlib';
import {createInterface} from 'node:readline';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {isBusName} from './stage-import.mjs';
import {loadScreen,screenPlan,acceptedFiles,SCREEN_DIR} from './photo-screen.mjs';
import {planPlace,reviewIndex,sizeGuard,estimateDbBytes,mutate,saveAudit,liveState,applyPlan,encodeImages,pendingImages,makeLogoUrlOf,MB} from './import-collected.mjs';

export const PROD_REF='kskueodxaksxvjrysouw',TEST_REF='oqheayqqprpciqdvdaqo';
export const LOADER='load-prod-daily';
export const CREATE_ROW_BYTES=1200;// measured: the real directory costs ~1.1 KB per place (row + indexes)

/** Deterministic action id (uuid shape) so a re-run of the same step is recognised. */
export const actionId=(...parts)=>{const h=createHash('sha256').update(parts.join('|')).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-5${h.slice(13,16)}-a${h.slice(17,20)}-${h.slice(20,32)}`;};

/** Target gate: test always (remote), prod only with the explicit flag; --r2-via must be the same environment's Worker. */
export function targetGate({host,r2Via,prodOk,apply}){
 const prod=host.includes(PROD_REF),test=host.includes(TEST_REF),local=['127.0.0.1','localhost'].includes(host);
 if(prod&&!prodOk)return {ok:false,why:'Producción: se necesita --prod-ok-from-isaac (pregunte a Isaac antes de cada corrida).'};
 if(!prod&&!test&&!local)return {ok:false,why:`Base desconocida (${host}): solo test, local o prod con autorización.`};
 if(r2Via){
  const h=new URL(r2Via).hostname;
  if(prod&&h!=='contratacr.com')return {ok:false,why:'Con producción, --r2-via debe ser https://contratacr.com.'};
  // A local base with a local store: the tests (d1/load-real.mjs).
  if(local&&!['test.contratacr.com','127.0.0.1','localhost'].includes(h)||!prod&&!local&&h!=='test.contratacr.com')return {ok:false,why:'Con test, --r2-via debe ser https://test.contratacr.com.'};
 }
 if(apply&&!local&&!r2Via)return {ok:false,why:'--apply necesita --r2-via (las fotos van a R2, no a Supabase Storage).'};
 return {ok:true,prod};
}

/** Fingerprint of what we would load for a slug: a change in the record, its review, the base place or the photos the screener
 *  accepts (`photos`) makes it «updated». */
export function fingerprint(base,rec,review,photos=[]){
 return createHash('sha256').update(JSON.stringify([base?.revision??null,base?.updated_at??null,rec?.collectedAt??null,
  review?[...review.keep.entries()]:null,review?.match??null,...(photos.length?[photos]:[])])).digest('hex').slice(0,16);
}

/** Next N slugs: reviewed (or base-only when --include-unreviewed), present in the base, new or changed vs state. */
export function pickNext({base,records,reviews,state,n,slug=null,includeUnreviewed=false,screen=null}){
 const out=[];
 const slugs=slug?[slug]:[...new Set([...reviews.keys(),...(includeUnreviewed?base.keys():[])])];
 const order=s=>[records.get(s)?.priority??99,s];
 slugs.sort((a,b)=>{const [pa,sa]=order(a),[pb,sb]=order(b);return pa-pb||sa.localeCompare(sb);});
 for(const s of slugs){
  const b=base.get(s);if(!b||!['published','closed_permanently'].includes(b.status))continue;
  if(b.vertical_id==='parking'&&isBusName(b.name))continue;
  const fp=fingerprint(b,records.get(s),reviews.get(s),screen?acceptedFiles(screen,records.get(s)?._root,reviews.get(s)):[]);
  if(state[s]?.fp===fp||state[s]?.undone)continue;
  out.push({slug:s,fp,isNew:!state[s]?.fp});
  if(out.length>=n)break;
 }
 return out;
}

/** What is left to do of a place that this loader created and did not finish (`mark`: its line in the state, written before
 *  creating it). Nothing when somebody has touched it since: the loader itself leaves it at revision 1 (created), 2 (its status) or 3. */
export function unfinished(mark,row,live,hours){
 if(!mark?.pending||mark.id!==row.id||live?.place.id!==row.id||live.managers>0||live.place.claim_status!=='unclaimed')return {status:false,hours:false};
 const created=live.place.revision===1&&live.place.status==='draft',status=created&&row.status!=='draft';
 return {status,hours:hours>0&&live.hoursCount===0&&(created||live.place.revision===2&&live.place.status===row.status)};
}
/** Whether undoing a batch may hide this place: only what is still as an importer leaves it. */
export const mayHide=live=>live.place.claim_status==='unclaimed'&&!live.managers&&['imported','unverified'].includes(live.place.verification_level)&&!['hidden','removed'].includes(live.place.status);

/** dir_place_mutate create input from an archived dir_places row and its original name provenance. */
export function createInput(row,prov,sources){
 const src=prov&&sources.get(prov.source_id)?.active!==false&&sources.has(prov.source_id)?prov.source_id:'osm';
 const kind=sources.get(src)?.kind;
 const place={slug:row.slug,vertical:row.vertical_id,name:row.name,countryCode:row.country_code,currency:row.currency};
 for(const [k,c] of [['addressLine','address_line'],['locality','locality'],['adminArea1','admin_area_1'],['adminArea2','admin_area_2'],['adminArea3','admin_area_3'],['website','website'],['email','email']])if(row[c]!=null)place[k]=row[c];
 if(row.phone!=null&&sources.get(src)?.allows_phone!==false)place.phone=row.phone;
 if(row.lat!=null){place.lat=Number(row.lat);place.lng=Number(row.lng);place.locationPrecision=row.location_precision;}
 if(row.attributes&&Object.keys(row.attributes).length)place.attributes=row.attributes;
 const level=['osm','official','partner'].includes(kind)?'imported':'unverified';
 return {action:'create',actionId:actionId(LOADER,row.id,'create'),placeId:row.id,revision:0,place,verificationLevel:level,
  source:{id:src,...(prov?.source_ref?{ref:prov.source_ref}:{}),...(prov?.observed_at?{observedAt:prov.observed_at}:{})}};
}
/** Photos of each business: with three, the whole list fits in what R2 gives for free (docs/infra/directorio-d1.md, section 12). */
export const DEFAULT_PHOTOS=3;

/** What this load has put in R2, by photo, and whether something more fits. Each one is written down BEFORE it is uploaded: a cut may count one that did
 *  not arrive, never the opposite, and repeating it does not count it twice. */
export function r2Ledger(file,limit){
 const has=new Map();let used=0,full=false;
 const read=()=>{has.clear();used=0;if(!existsSync(file))return;const text=readFileSync(file,'utf8');
  // The last line of a run that was cut may be half written: a new one never goes on from it.
  if(text&&!text.endsWith('\n'))appendFileSync(file,'\n');
  for(const line of text.split('\n')){let r;try{r=JSON.parse(line);}catch{continue;}if(typeof r?.id==='string'&&r.bytes>0&&!has.has(r.id)){has.set(r.id,r.bytes);used+=r.bytes;}}};
 read();
 return {read,get used(){return used;},get full(){return full;},
  /** All the photos of a business, or none. After the first that does not fit, nothing else goes in. */
  take(photos){
   const more=photos.filter(p=>!has.has(p.id)),bytes=more.reduce((s,p)=>s+p.bytes,0);if(!more.length)return true;
   if(full||used+bytes>limit){full=true;return false;}
   mkdirSync(dirname(file),{recursive:true});appendFileSync(file,more.map(p=>JSON.stringify({id:p.id,bytes:p.bytes})+'\n').join(''));for(const p of more)has.set(p.id,p.bytes);used+=bytes;return true;
  }};
}

async function* jsonl(file){
 if(!existsSync(file))return;
 for await(const line of createInterface({input:createReadStream(file).pipe(createGunzip()),crlfDelay:Infinity}))if(line)yield JSON.parse(line);
}
/** Base snapshot: places by slug; hours and name/hours provenance only for the ids asked. */
export async function loadBase(dir){
 const places=new Map(),sources=new Map();
 for await(const r of jsonl(join(dir,'dir_places.jsonl.gz')))places.set(r.slug,r);
 for await(const r of jsonl(join(dir,'dir_data_sources.jsonl.gz')))sources.set(r.id,r);
 if(!places.size)throw new Error(`Sin dir_places.jsonl.gz en ${dir}`);
 return {places,sources};
}
export async function loadBaseDetails(dir,ids){
 const hours=new Map(),prov=new Map();
 for await(const r of jsonl(join(dir,'dir_place_hours.jsonl.gz')))if(ids.has(r.place_id))(hours.get(r.place_id)??hours.set(r.place_id,[]).get(r.place_id)).push(r);
 for await(const r of jsonl(join(dir,'dir_field_provenance.jsonl.gz'))){
  if(!ids.has(r.place_id)||!['name','hours'].includes(r.field))continue;
  const k=r.place_id+':'+r.field,cur=prov.get(k);
  if(r.field==='name'?(!cur||r.id<cur.id):(!cur||r.id>cur.id))prov.set(k,r);// first name source, latest hours source
 }
 return {hours,prov};
}

export function loadArchive(archive){
 const records=new Map(),docs=[];
 for(const c of ['collector','collector-web']){
  const data=join(archive,c,'data'),rev=join(archive,c,'review');
  if(existsSync(data))for(const f of readdirSync(data).filter(f=>f.endsWith('.json'))){
   try{const r=JSON.parse(readFileSync(join(data,f),'utf8'));if(r?.slug&&!records.has(r.slug))records.set(r.slug,{...r,_root:join(archive,c)});}catch{}
  }
  if(existsSync(rev))for(const f of readdirSync(rev).filter(f=>f.endsWith('.decisions.json')).sort())docs.push(JSON.parse(readFileSync(join(rev,f),'utf8')));
 }
 return {records,reviews:reviewIndex(...docs)};
}

function parseArgs(argv){
 const val=n=>{const i=argv.indexOf(n);return i>=0?argv[i+1]:null;},flag=n=>argv.includes(n);
 return {apply:flag('--apply')&&!flag('--dry-run'),prodOk:flag('--prod-ok-from-isaac'),envFile:val('--env-file'),base:val('--base'),
  archive:val('--archive')??'/Users/contratacr/contratacr-archivo',n:Math.max(1,Number(val('--n')??200)||200),slug:val('--slug'),
  batch:Number(val('--batch')??25)||25,offset:Math.max(0,Number(val('--offset')??0)||0),concurrency:Math.min(8,Math.max(1,Number(val('--concurrency')??1)||1)),maxPhotos:val('--max-photos')==null?DEFAULT_PHOTOS:Math.max(0,Number(val('--max-photos'))),
  includeUnreviewed:flag('--include-unreviewed'),noImages:flag('--no-images'),r2Via:val('--r2-via')?.replace(/\/+$/,'')??null,auditDir:val('--audit-dir'),state:val('--state'),tanda:val('--tanda')??new Date().toISOString().slice(0,10),undo:val('--deshacer'),r2Limit:Number(val('--r2-limit-gb')??9)*1e9,r2Ledger:val('--r2-ledger'),screenDir:val('--filtro'),
  dbMb:Number(val('--db-limit-mb')??500),storageMb:Number(val('--storage-limit-mb')??1024),fullAudit:false,audit:[]};
}

/** --deshacer: the places a batch created are hidden, 25 at a time. If it is cut, the same command goes on. */
async function undo(db,args,state,save,host){
 const mine=Object.entries(state).filter(([,s])=>s.tanda===args.undo&&(s.created||s.pending)&&!s.undone).map(([slug])=>slug),tally={hidden:0,left:0,gone:0};
 console.log(`Tanda ${args.undo}: ${mine.length} negocios creados por esta herramienta y sin deshacer`);
 for(let i=0;i<mine.length;i+=args.batch){
  const live=await liveState(db,mine.slice(i,i+args.batch));
  for(const slug of mine.slice(i,i+args.batch)){
   const l=live.get(slug),own=l&&l.place.id===state[slug].id;
   if(!own||l.place.status==='hidden'||l.place.status==='removed'){tally.gone++;if(args.apply)state[slug].undone=true;continue;}
   if(!mayHide(l)){tally.left++;console.log('  se deja:',slug);continue;}
   tally.hidden++;if(!args.apply)continue;
   await mutate(db,{action:'status',actionId:actionId(LOADER,l.place.id,'undo',l.place.revision),placeId:l.place.id,revision:l.place.revision,status:'hidden',source:{id:'contratacr'}},{importer:LOADER,audit:args.audit});
   state[slug].undone=true;
  }
  if(args.apply){save();console.log(`  avance ${Math.min(i+args.batch,mine.length)}/${mine.length}`);}
 }
 if(args.apply)await saveAudit(args,join(args.archive,'collector'),host,{},LOADER);
 console.log(`Ocultar ${tally.hidden} · se dejan ${tally.left} · ya no estaban ${tally.gone}${args.apply?'':' · Dry run: no se escribió nada. Use --apply.'}`);
}

async function main(){
 const args=parseArgs(process.argv.slice(2));
 if(!args.base&&!args.undo){console.error('Indique --base <carpeta del exporte directory_trim> (dir_places.jsonl.gz …).');process.exit(2);}
 if(!(args.r2Limit>0)||!(args.maxPhotos>=0)){console.error('--r2-limit-gb y --max-photos deben ser números.');process.exit(2);}
 let url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY,door;
 if(args.envFile){const env=readFileSync(args.envFile,'utf8'),get=n=>env.match(new RegExp('^(?:export\\s+)?'+n+'=["\']?([^"\'\\r\\n]+)','m'))?.[1];url=get('NEXT_PUBLIC_SUPABASE_URL');key=get('SUPABASE_SERVICE_ROLE_KEY');door=get('DATA_DOOR_URL');}
 if(!url||!key){console.error('Falta NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY.');process.exit(2);}
 const host=new URL(url).hostname;
 const gate=targetGate({host,r2Via:args.r2Via,prodOk:args.prodOk,apply:args.apply});
 if(!gate.ok){console.error(gate.why);process.exit(2);}
 args.serviceKey=key;
 console.log('Base de datos:',host,gate.prod?'· PRODUCCIÓN (autorizado)':'',args.apply?'· APLICAR':'· dry run');
 const {createClient}=await import('@supabase/supabase-js');
 const {fetchConPuerta}=await import('../datos/puerta-guiones.mjs');
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:fetchConPuerta(url,{DATA_DOOR_URL:door})}});

 const stateFile=resolve(args.state??join(args.archive,'collector',`load-state.${host.split('.')[0]}.json`));
 const state=existsSync(stateFile)?JSON.parse(readFileSync(stateFile,'utf8')):{};
 // Written whole and then put in place: a cut never leaves half a file.
 const save=()=>{mkdirSync(dirname(stateFile),{recursive:true});writeFileSync(stateFile+'.tmp',JSON.stringify(state,null,1));renameSync(stateFile+'.tmp',stateFile);};
 if(args.undo){await undo(db,args,state,save,host);return;}
 const {records,reviews}=loadArchive(args.archive);
 const {places:base,sources}=await loadBase(resolve(args.base));
 const screen=loadScreen(args.screenDir??join(args.archive,SCREEN_DIR));
 console.log(screen.error?'AVISO: sin lista del filtro de fotos ('+screen.error+'): no se carga ninguna imagen.':`Filtro de fotos: ${screen.size} imágenes aceptadas`);
 const picks=pickNext({screen,base,records,reviews,state,n:args.n+args.offset,slug:args.slug,includeUnreviewed:args.includeUnreviewed}).slice(args.offset);
 console.log(`Archivo: ${base.size} lugares base · ${records.size} registros · ${reviews.size} revisados · estado previo ${Object.keys(state).length}`);
 console.log(`Siguiente lote: ${picks.length} (${picks.filter(p=>p.isNew).length} nuevos, ${picks.filter(p=>!p.isNew).length} actualizados)`);
 if(!picks.length)return;

 const ids=new Set(picks.map(p=>base.get(p.slug).id));
 const {hours,prov}=await loadBaseDetails(resolve(args.base),ids);
 const targetSources=new Map();{const r=await db.from('dir_data_sources').select('id,kind,active,allows_phone');if(r.error)throw r.error;for(const s of r.data)targetSources.set(s.id,s);}
 const usage0=await db.rpc('dir_import_size_usage');
 if(usage0.error){console.log('Falta dir_import_size_usage() (migración 760) en el destino.');if(args.apply)process.exit(3);}

 const {derivedUuid,processListingPhoto}=await import('../../src/lib/directory/photo-pipeline.ts');
 const sharp=(await import('sharp')).default;
 const codec=await (await import('../../src/lib/directory/photo-codec-sharp.ts')).createSharpPhotoCodec();
 const report={host,apply:args.apply,startedAt:new Date().toISOString(),places:[],guard:[]};
 const tally={create:0,finished:0,exists:0,conflict:0,photos:0,logos:0,fields:0,dbBytes:0,storageBytes:0,blocked:{}};
 let usage=usage0.data;
 const ledger=args.r2Via&&args.apply?r2Ledger(resolve(args.r2Ledger??stateFile.replace(/(\.json)?$/,'.r2.jsonl')),args.r2Limit):null,gb=n=>(n/1e9).toFixed(2)+' GB';
 if(ledger)console.log(`Fotos en R2 de esta carga: ${gb(ledger.used)} de ${gb(args.r2Limit)}`);
 const logoUrlOf=makeLogoUrlOf(db);
 // Ctrl-C / kill: finish the current batch, save state, audit and report, then stop.
 let stop=false;for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{stop=true;console.log('Parada pedida: termino el lote actual.');});
 for(let i=0;i<picks.length;i+=args.batch){
  if(stop||ledger?.full)break;
  ledger?.read();// another run may be writing in it
  const batch=picks.slice(i,i+args.batch);
  const live=await liveState(db,batch.map(p=>p.slug));
  const byId=new Map();
  for(const ids of [batch.map(p=>base.get(p.slug).id)]){const r=await db.from('dir_places').select('id,slug').in('id',ids);if(r.error)throw r.error;for(const x of r.data)byId.set(x.id,x.slug);}
  const work=[];let projected={db:0,storage:0};
  for(const p of batch){
   const row=base.get(p.slug),entry={slug:p.slug,isNew:p.isNew};
   if(live.has(p.slug)&&live.get(p.slug).place.id!==row.id){entry.skip='slug-taken';tally.conflict++;report.places.push(entry);continue;}
   if(!live.has(p.slug)&&byId.has(row.id)){entry.skip='id-has-other-slug';tally.conflict++;report.places.push(entry);continue;}
   entry.create=!live.has(p.slug);
   const rec=records.get(p.slug),review=reviews.get(p.slug);
   if(entry.create){tally.create++;projected.db+=CREATE_ROW_BYTES+(hours.get(row.id)?.length??0)*80+400;}else tally.exists++;
   work.push({p,row,rec,review,entry});
  }
  if(!usage0.error){
   if(args.apply&&i>0){const u=await db.rpc('dir_import_size_usage');if(u.error){console.log('No se pudo leer el tamaño.');process.exitCode=3;break;}usage=u.data;}
   const g=sizeGuard(usage,{dbMb:args.dbMb,storageMb:args.storageMb},projected);
   report.guard.push(...g.lines);for(const l of g.lines)console.log(' ',l);
   if(g.level==='abort'){console.log('DETENIDO por el control de tamaño (≥90 %).');process.exitCode=4;break;}
  }
  // Before creating them: if this is cut, the next run knows which ones are its own, and finishes them.
  if(args.apply&&work.some(w=>w.entry.create)){for(const w of work)if(w.entry.create){const {row}=w;w.before=state[row.slug];state[row.slug]={pending:true,id:row.id,tanda:args.tanda,at:new Date().toISOString()};}save();}
  // --concurrency: places of a batch are independent (own row, media and provenance); the state is saved per batch.
  let next=0,done=0;
  const worker=async()=>{for(let w;!ledger?.full&&(w=work[next++]);){
   const {row,rec,review,entry}=w;
   try{
    const h=hours.get(row.id),mark=state[row.slug],left=entry.create?{status:row.status!=='draft',hours:!!h?.length}:unfinished(mark,row,live.get(row.slug),h?.length??0);
    const mine=entry.create||left.status||left.hours;
    if(mine&&args.apply){
     const input=createInput(row,prov.get(row.id+':name'),targetSources);
     if(!targetSources.get(input.source.id)?.active)throw new Error(`fuente ${input.source.id} no existe/activa en el destino`);
     let r=entry.create?await mutate(db,input,{importer:LOADER,audit:args.audit}):{revision:live.get(row.slug).place.revision};
     if(left.status)r=await mutate(db,{action:'status',actionId:actionId(LOADER,row.id,'status',row.status),placeId:row.id,revision:r.revision,status:row.status,source:{id:input.source.id}},{importer:LOADER,audit:args.audit});
     if(left.hours){
      const hp=prov.get(row.id+':hours'),hs=hp&&targetSources.get(hp.source_id)?.active?hp.source_id:input.source.id;
      await mutate(db,{action:'hours',actionId:actionId(LOADER,row.id,'hours'),placeId:row.id,revision:r.revision,
       hours:h.sort((a,b)=>a.weekday-b.weekday||a.seq-b.seq).map(x=>({weekday:x.weekday,opens:String(x.opens).slice(0,5),closes:String(x.closes).slice(0,5)})),
       source:{id:hs,...(hp?.source_ref?{ref:hp.source_ref}:{})}},{importer:LOADER,audit:args.audit});
     }
     if(!entry.create){entry.finished=true;tally.finished++;}
     entry.created=true;
    }
    if(rec){
     const lv=mine&&args.apply?(await liveState(db,[row.slug])).get(row.slug)
      :live.get(row.slug)??{place:{...row,status:row.status,claim_status:'unclaimed',verification_level:'imported'},managers:0,hoursCount:hours.get(row.id)?.length??0,logoRows:0,photoRows:0,mediaIds:new Set()};
     const plan=planPlace(rec,lv,review);plan.placeId=row.id;
     if(!plan.skip){
      // Before the cut: a rejected photo never takes one of the --max-photos slots.
      const blocked=screenPlan(plan,rec._root,screen);if(Object.keys(blocked).length)entry.screenBlocked=blocked;
      for(const [k,c] of Object.entries(blocked))tally.blocked[k]=(tally.blocked[k]??0)+c;
      plan.images=await pendingImages(plan.images,lv,args.maxPhotos,row.id,derivedUuid);
      if(args.apply||!args.noImages)await encodeImages(plan,rec._root,codec,sharp,derivedUuid,processListingPhoto,lv.shas);
      // No room for its photos: the rest of the business is loaded, and it stays in the queue.
      if(ledger&&!ledger.take(plan.images.filter(x=>x.kind==='photo'&&!x.error).map(x=>({id:x.mediaId,bytes:x.bytes})))){entry.noRoom=true;plan.images=plan.images.filter(x=>x.kind!=='photo');}
      const photos=plan.images.filter(x=>x.kind==='photo'&&!x.error).length,logo=plan.images.some(x=>x.kind==='logo'&&!x.error);
      entry.fields=Object.keys(plan.fields);entry.photos=photos;entry.logo=logo;
      tally.fields+=entry.fields.length;tally.photos+=photos;tally.logos+=logo?1:0;
      tally.storageBytes+=plan.images.reduce((s,x)=>s+(x.error?0:x.bytes??0),0);
      tally.dbBytes+=estimateDbBytes({...plan,images:plan.images.filter(x=>!x.error)},lv.place,{lean:true});
      if(args.apply&&(entry.fields.length||photos||logo))entry.applied=await applyPlan(db,plan,lv,{logoUrlOf,args});
     }else entry.skipCollected=plan.skip;
    }
    if(entry.create)tally.dbBytes+=CREATE_ROW_BYTES;
    if(args.apply&&!entry.noRoom)state[row.slug]={fp:w.p.fp,at:new Date().toISOString(),id:row.id,...(mark?.pending||mark?.created?{created:true,tanda:mark.tanda}:{})};
   }catch(e){entry.error=String(e?.message??e);console.log(`  ! ${row.slug}: ${entry.error}`);}
   report.places.push(entry);done++;
  }};
  await Promise.all(Array.from({length:Math.min(args.concurrency,work.length)},worker));
  // The ones that were not started are as if they had not been in this batch.
  for(const {row,entry,before} of work.slice(next))if(entry.create&&args.apply){if(before)state[row.slug]=before;else delete state[row.slug];}
  if(args.apply)console.log(`  avance ${Math.min(i+args.batch,picks.length)}/${picks.length} · lote ${done} · ${new Date().toISOString().slice(11,19)}Z`);
  if(args.apply)save();
 }
 if(ledger){report.r2={used:ledger.used,limit:args.r2Limit,full:ledger.full};console.log(`Fotos en R2 de esta carga: ${gb(ledger.used)} de ${gb(args.r2Limit)}`);}
 if(ledger?.full){console.log('DETENIDO: la siguiente foto pasaría el tope de R2 (--r2-limit-gb). Lo cargado queda completo; el mismo comando sigue con un tope mayor.');process.exitCode=4;}
 await saveAudit(args,join(args.archive,'collector'),host,report,LOADER);
 report.tally=tally;report.finishedAt=new Date().toISOString();
 const rf=join(args.archive,'collector',`load-report.${host.split('.')[0]}.json`);
 writeFileSync(rf,JSON.stringify(report,null,1),{mode:0o600});
 console.log(`Crear ${tally.create} · terminados de una corrida cortada ${tally.finished} · ya existen ${tally.exists} · conflictos ${tally.conflict} · campos ${tally.fields} · fotos ${tally.photos} · logos ${tally.logos}`);
 console.log(`Tamaño estimado: base ${(tally.dbBytes/MB).toFixed(2)} MB · R2/almacenamiento ${(tally.storageBytes/MB).toFixed(2)} MB`);
 console.log('Filtro de fotos, no se cargaron:',JSON.stringify(tally.blocked));
 console.log('Informe:',rf,args.apply?'':'· Dry run: no se escribió nada. Use --apply.');
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)await main();
