// Importer of COLLECTED business data into the directory (owner 2026-12-12, approved with his lawyer: Google Maps, social
// networks and the business's own website are allowed sources WITH CREDIT). Loads what the collector gathered
// (data/<slug>.json, or the pilot's results.json: same schema) after a person reviewed the images.
//
// What it writes (only with --apply; dry run by default, idempotent, safe to re-run):
//  - Photos kept in the review → dir_place_media origin 'collected' (migration 760), resized to max 1280 px and run through
//    the same pipeline as uploads (photo-pipeline.ts: three WebP variants, no metadata), private bucket dir-place-photos
//    (photo_store 'supabase'; the existing scripts/storage/copy-place-photos-to-r2.mjs can move them to R2 later).
//    attribution {source:'google-maps'|'facebook'|'instagram'|'website', sourceUrl, provider, author?, collectedAt}.
//  - One logo per place → dir_place_media kind 'logo', origin 'seed', sort 100 (an owner logo, sort 0, always wins), 256 px
//    WebP on white (navy for a white logo) in the public bucket dir-logos. Skipped when the place already has any logo row (even removed).
//  - Phone, website and hours ONLY when the field is EMPTY, through dir_place_mutate (revision check, history, provenance
//    with the real source id, ref = source page, observedAt = collectedAt). Only for an «alta» match.
//  - Never touches a claimed place, a place with an active manager or a place that is not published.
//  - To the REPORT, never to the DB: conflicting phones, «Cerrado permanentemente» (nothing is written for that place),
//    matches that are not «alta», hours that do not parse.
// Size guard before every batch (dir_import_size_usage(), migration 760): warns at 80 % and stops at 90 % of the
// database (500 MB, Free plan) and of Supabase Storage (1 GB, shared by all buckets). --apply refuses to run without it.
// LEAN by default (2026-12-14, migration 770, docs/infra/directory-lean.md): dir_place_mutate gets lean:true, so the DB keeps
// the field and its provenance but no receipt (dir_place_actions) and no before/after snapshot (dir_place_history); those
// go to a gzip JSONL audit file (--audit-dir, default <root>/audit/) and, with --r2-via, to R2 dir-archive/audit/.
// --full-audit writes them to the DB as before.
//
//   node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --data <collector>/data [--review <file|dir>]
//   node scripts/directory/import-collected.mjs --env-file <.env.test> --remote-ok --results <pilot>/results.json --review <pilot>/review.json
//   … --apply                 write (otherwise: plan, image sizes and the size estimate only)
//   … --slug <slug>           only this place · --batch 25 · --report <file.json> · --no-images (skip image encoding)
//   … --db-limit-mb 500 --storage-limit-mb 1024 · --full-audit · --audit-dir <dir>
//   … --filtro <dir>          lists of the photo screener (default <data>/../../filtro-fotos); an image it did not accept is not loaded
//   … --remove --slug <slug> | --source <google-maps|facebook|instagram|website> [--apply]     (takedown of media)
// Refuses production (kskueodxaksxvjrysouw) always, and any non-local database without --remote-ok.
import {Agent as HttpsAgent,request as httpsRequest} from 'node:https';
import {request as httpRequest} from 'node:http';
import {readFileSync,writeFileSync,existsSync,readdirSync,statSync} from 'node:fs';
import {join,dirname,basename,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {normalizePhone} from './osm-contact.mjs';
import {loadScreen,screenPlan,screenError,SCREEN_DIR} from './photo-screen.mjs';
import {mutate as leanMutate,saveAudit as saveLeanAudit} from './lean-audit.mjs';

// Storage uploads sometimes fail with a transient «fetch failed» (2026-12-13). Retry only network errors; a 409 on a
// retried upload means the first try landed, which the caller already treats as success.
const isNetErr=e=>/fetch failed|ECONNRESET|ETIMEDOUT|socket|network/i.test(String(e?.message??e?.originalError?.message??e??''));

// --r2-via https://test.contratacr.com (2026-12-13): photos go to the R2 bucket through the Worker's own binding
// (/api/internal/place-photo-put, authorized with the project's service key), so Supabase Storage stays free.
// HTTP/1.1 on purpose (2026-12-22): with Node's fetch the shared HTTP/2 session to Cloudflare died after ~15 min of parallel
// uploads (ERR_HTTP2_INVALID_SESSION) and every retry reused it. A 5xx is retried too: the route never overwrites an object.
const putAgent=new HttpsAgent({keepAlive:true,maxSockets:24});
const putOnce=(url,bytes,key)=>new Promise((ok,no)=>{
 const send=url.startsWith('https:')?httpsRequest:httpRequest;
 const req=send(url,{method:'PUT',...(url.startsWith('https:')?{agent:putAgent}:{}),timeout:60000,headers:{authorization:`Bearer ${key}`,'content-type':'application/octet-stream','content-length':bytes.length}},res=>{
  const parts=[];res.on('data',d=>parts.push(d));res.on('error',no);
  res.on('end',()=>{let body=null;try{body=JSON.parse(Buffer.concat(parts).toString('utf8'));}catch{}ok({status:res.statusCode,body});});
 });
 req.on('timeout',()=>req.destroy(new Error('network timeout')));req.on('error',no);req.end(Buffer.from(bytes));
});
export async function putViaWorker(base,path,bytes,key){
 const url=`${base}/api/internal/place-photo-put?path=${encodeURIComponent(path)}`;
 let last='';
 for(let i=1;i<=4;i++){
  try{
   const r=await putOnce(url,bytes,key);
   if(r.status>=200&&r.status<300&&r.body?.ok)return r.body.result;
   last=String(r.status);if(r.status<500&&r.status!==429)break;
  }catch(e){last=[e.code,e.message].filter(Boolean).join(' ');}
  if(i<4)await new Promise(s=>setTimeout(s,1500*i));
 }
 throw new Error(`r2 put failed ${path}: ${last}`);
}
export async function withRetry(fn,tries=4){
 for(let i=1;;i++){
  let r,err;try{r=await fn();}catch(e){err=e;}
  const bad=err??(r?.error&&isNetErr(r.error)?r.error:null);
  if(!bad)return r;
  if(i>=tries||!isNetErr(bad)){if(err)throw err;return r;}
  await new Promise(s=>setTimeout(s,1500*i));
 }
}

export const PROD_REF='kskueodxaksxvjrysouw';
export const IMPORTER='import-collected';
export const ACTOR='c0a7f0e5-0000-4000-8000-000000000536';// the system actor the other directory importers use
export const PHOTO_MAX_PX=1280,LOGO_PX=256;
export const SOURCES=['google-maps','facebook','instagram','website'];
const SOURCE_OF_ORIGIN={google:'google-maps',maps:'google-maps','google-maps':'google-maps',facebook:'facebook',instagram:'instagram',web:'website',website:'website'};
const PROVIDER={'google-maps':'Google Maps',facebook:'Facebook',instagram:'Instagram',website:'Sitio web del negocio'};
const FOOD=new Set(['restaurant','cafe_bar','food_shop']);
const fold=t=>String(t??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();

// ── Hours («sábado, De 12 a 10:30 p. m.») ──────────────────────────────────────────────────────────────────
const DAYS={domingo:0,lunes:1,martes:2,miercoles:3,jueves:4,viernes:5,sabado:6};
const MAX_OVERNIGHT_CLOSE=6*60;// same rule as osm-opening-hours.mjs
const TIME=String.raw`(\d{1,2})(?::(\d{2}))?(?:\s*([ap])\.\s*m\.?)?`;
const RANGE=new RegExp(String.raw`^de\s+${TIME}\s+a\s+${TIME}$`,'i');
const fmt=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
/** One Google day spec → [[open,close]] minutes (close < open = overnight, 1440 = midnight), [] closed, null unknown. */
export function parseDaySpec(spec){
 const s=fold(spec).replace(/\s+/g,' ').replace(/[–—]/g,'-');
 if(s==='cerrado')return [];
 if(/^abierto las 24 horas$/.test(s))return [[0,1440]];
 const out=[];
 for(const part of s.split(/\s*,\s*(?=de\s)/)){
  const m=RANGE.exec(part.trim());if(!m)return null;
  const [,h1,m1='0',ap1,h2,m2='0',ap2]=m;if(!ap2)return null;// the closing time always carries a. m. / p. m.
  const to=(h,mm,ap)=>{h=Number(h);mm=Number(mm);if(h<1||h>12||mm>59)return NaN;return (h%12+(ap==='p'?12:0))*60+mm;};
  let open=to(h1,m1,ap1??ap2);const close0=to(h2,m2,ap2);
  if(Number.isNaN(open)||Number.isNaN(close0))return null;
  // «De 10 a 1 p. m.» never happens in Google's text, but «De 11 a 3 p. m.» would mean 11 a. m.: an inherited p. m. that
  // puts the opening after the closing is read as a. m.
  if(!ap1&&open>close0&&open-12*60>=0)open-=12*60;
  let close=close0===0?1440:close0;
  if(open===close)return null;
  if(close<open&&close>MAX_OVERNIGHT_CLOSE)return null;
  out.push([open,close]);
 }
 return out.length&&out.length<=4?out:null;
}
/** Google's 7 lines → {ok:true,slots:[{weekday,opens,closes}]} (dir_place_hours shape) or {ok:false,reason}. */
export function parseGoogleHours(lines){
 if(!Array.isArray(lines)||!lines.length)return {ok:false,reason:'empty'};
 const week=new Map();
 for(const line of lines){
  const m=/^\s*([^\s,]+)\s*,?\s*(.+)$/.exec(String(line));if(!m)return {ok:false,reason:'line'};
  const d=DAYS[fold(m[1])];if(d===undefined)return {ok:false,reason:'day'};
  const r=parseDaySpec(m[2]);if(r===null)return {ok:false,reason:'spec',text:String(line)};
  week.set(d,r);
 }
 if(week.size!==7)return {ok:false,reason:'incomplete'};
 const slots=[];
 for(let d=0;d<7;d++)for(const [o,c] of week.get(d).sort((a,b)=>a[0]-b[0]))slots.push({weekday:d,opens:fmt(o),closes:fmt(c)});
 if(!slots.length)return {ok:false,reason:'never_open'};
 return {ok:true,slots};
}

// ── Phone ──────────────────────────────────────────────────────────────────────────────────────────────────
/** Every phone the record found, with where it came from. */
export function phoneCandidates(rec){
 const out=[];const add=(raw,source,sourceUrl)=>{const n=normalizePhone(String(raw??''));if(n)out.push({phone:n,source,sourceUrl});};
 if(rec.google?.phone)add(rec.google.phone,'google-maps',rec.google.placeUrl);
 for(const w of rec.web??[])for(const p of w.phones??[])if(p)add(p,'website',w.finalUrl??w.url);
 return out;
}
/** fill (DB empty, sources agree) · same · conflict (DB differs, or sources disagree) · none. */
export function phoneDecision(dbPhone,candidates){
 const distinct=[...new Set(candidates.map(c=>c.phone))];
 if(!distinct.length)return {action:'none'};
 const current=dbPhone?normalizePhone(String(dbPhone))??String(dbPhone):null;
 if(current){
  if(distinct.length===1&&distinct[0]===current)return {action:'same'};
  return {action:'conflict',db:dbPhone,found:candidates};
 }
 if(distinct.length>1)return {action:'conflict',db:null,found:candidates};
 return {action:'fill',phone:distinct[0],source:candidates[0].source,sourceUrl:candidates[0].sourceUrl};
}

/** dir_field_provenance.source_ref holds ≤120 characters: a Google Maps place URL becomes «gmaps:<feature id>», any other
 * URL is cut to 120 (the full page stays in the media attribution). */
export function provenanceRef(url){
 const u=String(url??'');if(!u)return null;
 const m=/!1s(0x[0-9a-f]+:0x[0-9a-f]+)/i.exec(u);if(m)return `gmaps:${m[1]}`;
 return u.slice(0,120);
}

// ── Review → images ────────────────────────────────────────────────────────────────────────────────────────
const fileNo=file=>{const m=/(?:^|\/)(\d+)-[^/]*$/.exec(String(file??''));return m?String(Number(m[1])):null;};
/**
 * Normalizes the review formats into Map slug → {keep:Map(key→label|null), match?, note?}. Keys are file numbers ("2") or
 * file paths. Accepts the pilot's review.json ({slug:{keep:{"2":"exterior"},drop,match?,note?}}) and the collector's
 * batch-NNN.decisions.json ({batch,places:{slug:{keep:[file],drop:[file]}}}).
 */
export function reviewIndex(...docs){
 const idx=new Map();
 for(const doc of docs){
  if(!doc||typeof doc!=='object')continue;
  const places=doc.places&&typeof doc.places==='object'&&!Array.isArray(doc.places)?doc.places:doc;
  for(const [slug,v] of Object.entries(places)){
   if(!v||typeof v!=='object'||!('keep' in v))continue;
   const keep=new Map();
   if(Array.isArray(v.keep))for(const f of v.keep)keep.set(String(f),null);
   else for(const [k,label] of Object.entries(v.keep??{}))keep.set(String(Number(k)),label??null);
   idx.set(slug,{keep,match:v.match??null,note:v.note??null});
  }
 }
 return idx;
}
/** Category of a photo (dir_place_media.category, migration 547) from the review label or the collector kind. */
export function categoryOf(label,kind,vertical){
 const l=fold(label??kind);
 if(/^menu/.test(l))return FOOD.has(vertical)?'menu':'other';
 if(/^(comida|food|bebida)/.test(l))return 'food';
 if(/^interior/.test(l))return 'interior';
 if(/^(exterior|entrada|fachada|rotulo)/.test(l))return 'exterior';
 if(/^(producto|other)/.test(l))return 'other';
 return null;
}
const isLogo=(label,kind)=>fold(label??kind)==='logo';
const LOGO_PRIORITY={website:0,'google-maps':1,facebook:2,instagram:3};
/**
 * The photo's author looks like ANOTHER business (2026-12-22): the name carries a business word and shares no word of its own
 * with the place («Restaurante las Carnalitas.» on «Ferreteria y Deposito San Josecito»). Generic words do not count as shared.
 */
const BUSINESS_WORD=/^(restaurantes?|sodas?|bar|cafeteria|cafe|pizzeria|marisqueria|panaderia|reposteria|hotel|hostel|cabinas|lodge|salon|sala|barberia|peluqueria|spa|gimnasio|gym|clinica|consultorio|farmacia|veterinaria|hospital|laboratorio|\w*salud|ferreteria|deposito|pinturas|taller|repuestos|llantas|lavacar|servicentro|gasolinera|supermercado|minisuper|super|abastecedor|pulperia|carniceria|tienda|boutique|zapateria|joyeria|floristeria|libreria|licorera|escuela|colegio|academia|iglesia|inmobiliaria|constructora|transportes|tours|comercial|grupo|empresa|eventos)$/;
const FILLER=new Set(['san','santa','santo','los','las','del','por','para','con','the','and','costa','rica']);
const words=t=>fold(t).split(/[^a-z0-9]+/).filter(Boolean);
export function authorIsOtherBusiness(author,rec){
 const theirs=words(author);if(!theirs.some(w=>BUSINESS_WORD.test(w)))return false;
 const own=w=>w.length>=3&&!FILLER.has(w)&&!BUSINESS_WORD.test(w);
 const mine=new Set([...words(rec.name),...words(rec.match?.googleName)]);
 const shared=theirs.some(w=>own(w)&&(mine.has(w)||[...mine].some(m=>own(m)&&m.length>=5&&w.length>=5&&(m.includes(w)||w.includes(m)))));
 // «ferreteria delsur» is «Ferretería Del Sur».
 if(theirs.some(w=>own(w)&&w.length>=5&&words(rec.name).join('').includes(w)))return false;
 // Only generic words («Pizzeria Restaurante» on «Restaurante Pizzeria»): not enough to tell, unless none is shared.
 return !shared&&(theirs.some(own)||!theirs.some(w=>mine.has(w)));
}
/** Kept images that nobody confirmed by hand and whose author looks like another business: to the report, not to the DB. A
 *  label in the review ({keep:{"5":"exterior"}}) is that confirmation. */
export function otherBusinessImages(rec,review){return reviewedImages(rec,review).filter(i=>!i.confirmed&&authorIsOtherBusiness(i.author,rec));}
/** Every image entry of a record (google.kept, web[].kept, social[].kept) that the review keeps, normalized. */
export function keptImages(rec,review){return reviewedImages(rec,review).filter(i=>i.confirmed||!authorIsOtherBusiness(i.author,rec)).map(i=>{const img={...i};delete img.confirmed;return img;});}
function reviewedImages(rec,review){
 if(!review)return [];
 const all=[...(rec.google?.kept??[]),...(rec.web??[]).flatMap(w=>w.kept??[]),...(rec.social??[]).flatMap(s=>s.kept??[])];
 const seen=new Set(),photos=[],logos=[];
 for(const k of all){
  if(!k?.file||seen.has(k.file))continue;seen.add(k.file);
  const no=fileNo(k.file),hit=review.keep.has(k.file)?k.file:no!==null&&review.keep.has(no)?no:null;
  if(hit===null)continue;
  const source=SOURCE_OF_ORIGIN[fold(k.origin)];if(!source)continue;
  const sourceUrl=/^https:\/\//.test(k.sourceUrl??'')?k.sourceUrl:null;if(!sourceUrl)continue;// credit needs an https page
  const label=review.keep.get(hit)??k.kind;
  const img={file:k.file,source,sourceUrl,author:k.author??null,label,no:no===null?null:Number(no),confirmed:review.keep.get(hit)!=null};
  if(isLogo(label,k.kind))logos.push({...img,kind:'logo'});else photos.push({...img,kind:'photo',category:categoryOf(label,k.kind,rec.vertical)});
 }
 logos.sort((a,b)=>(LOGO_PRIORITY[a.source]-LOGO_PRIORITY[b.source])||((a.no??99)-(b.no??99)));
 return [...photos,...logos.slice(0,1)];
}

// ── Plan per place ─────────────────────────────────────────────────────────────────────────────────────────
const isSocial=u=>/(^|\.)(facebook\.com|fb\.com|instagram\.com|tiktok\.com|wa\.me|whatsapp\.com|linktr\.ee|x\.com|twitter\.com)$/i.test((()=>{try{return new URL(u).hostname;}catch{return '';}})());
// Not the business's own site: search results, document shares and sign-in pages. dir_places also refuses more than 500 characters.
const NOT_OWN_SITE=/(^|\.)(www\.google\.(com|co\.cr|[a-z]{2})|sharepoint\.com|microsoftonline\.com)$/i;
export function websiteOf(rec){
 const w=rec.google?.website;if(!w||rec.google?.websiteIsSocial||isSocial(w))return null;
 try{const u=new URL(w);if(!/^https?:$/.test(u.protocol)||NOT_OWN_SITE.test(u.hostname))return null;return u.href.length<=500?u.href:null;}catch{return null;}
}
const closedStatus=rec=>/cerrado permanentemente/i.test(rec.google?.status??'')||/cerrado permanentemente/i.test(rec.review?.note??'');
/**
 * An «alta» of the collector that is not safe (2026-12-22): only part of the name matches, the phone does not and it is more
 * than 300 m away («Sunset - Sala de Eventos» → «La Torre Sala de Eventos», 1,241 m). Treated as «media» until a person writes
 * match:"alta" in the review.
 */
export const weakAlta=m=>fold(m?.confidence)==='alta'&&typeof m.nameScore==='number'&&m.nameScore<1&&!m.phoneMatch&&m.distanceM>300;
/**
 * Decides what to do with one record. `live` = current DB state {place, managers, hoursCount, logoRows, mediaIds} or null.
 * Returns {skip?, report:[...], fields:{phone?,website?,hours?}, images:[...]}.
 */
export function planPlace(rec,live,review){
 const report=[],out={slug:rec.slug,report,fields:{},images:[]};
 const note=(type,extra={})=>report.push({type,slug:rec.slug,name:rec.name,...extra});
 if(!live?.place){out.skip='not-found';note('no-existe');return out;}
 const p=live.place;
 if(p.status!=='published'){out.skip='not-published';return out;}
 if(p.claim_status!=='unclaimed'||live.managers>0||!['imported','unverified'].includes(p.verification_level)){out.skip='claimed';return out;}
 if(closedStatus(rec)){out.skip='closed';note('cerrado-permanentemente',{placeUrl:rec.google?.placeUrl??null});return out;}
 const weak=!review?.match&&weakAlta(rec.match);
 const conf=fold(review?.match??(weak?'media':rec.match?.confidence));
 const alta=conf==='alta';
 if(!alta)note('coincidencia-no-alta',{confidence:review?.match??rec.match?.confidence??null,...(weak?{weak:true,googleName:rec.match.googleName??null,distanceM:rec.match.distanceM,nameScore:rec.match.nameScore}:{})});
 // The review sheet prechecks the photos of an «alta»: for a weak one only those labelled by hand count as reviewed.
 if(weak&&review)review={...review,keep:new Map([...review.keep].filter(([,label])=>label!=null))};
 const others=otherBusinessImages(rec,review);
 if(others.length)note('foto-de-otro-negocio',{images:others.map(i=>({file:i.file,author:i.author}))});
 if(alta){
  const collectedAt=rec.collectedAt??null;
  const ph=phoneDecision(p.phone,phoneCandidates(rec));
  if(ph.action==='fill')out.fields.phone={value:ph.phone,source:ph.source,ref:ph.sourceUrl,observedAt:collectedAt};
  if(ph.action==='conflict')note('telefono-en-conflicto',{db:ph.db,found:ph.found});
  const web=websiteOf(rec);
  if(web&&!p.website)out.fields.website={value:web,source:'google-maps',ref:rec.google.placeUrl,observedAt:collectedAt};
  if(rec.google?.hours?.length&&live.hoursCount===0){
   const h=parseGoogleHours(rec.google.hours);
   if(h.ok)out.fields.hours={value:h.slots,source:'google-maps',ref:rec.google.placeUrl,observedAt:collectedAt};
   else note('horario-no-legible',{reason:h.reason,text:h.text??rec.google.hours});
  }
 }
 for(const img of keptImages(rec,review)){
  if(img.kind==='logo'&&live.logoRows>0)continue;
  out.images.push({...img,collectedAt:rec.collectedAt??null});
 }
 return out;
}

// ── Size guard ─────────────────────────────────────────────────────────────────────────────────────────────
export const MB=1024*1024;
/** usage {dbBytes,storageBytes}, limits {dbMb,storageMb}, projected extra {db,storage} bytes → {level:'ok'|'warn'|'abort',lines}. */
export function sizeGuard(usage,limits,projected={db:0,storage:0}){
 const rows=[['base de datos',usage.dbBytes,projected.db,limits.dbMb],['almacenamiento',usage.storageBytes,projected.storage,limits.storageMb]];
 let level='ok';const lines=[];
 for(const [name,now,extra,limitMb] of rows){
  const limit=limitMb*MB,pctNow=100*now/limit,pctAfter=100*(now+extra)/limit;
  const l=pctNow>=90||pctAfter>=90?'abort':pctNow>=80||pctAfter>=80?'warn':'ok';
  if(l==='abort'||(l==='warn'&&level==='ok'))level=l;
  lines.push(`${name}: ${(now/MB).toFixed(1)} MB de ${limitMb} MB (${pctNow.toFixed(1)} %), tras el lote ${pctAfter.toFixed(1)} %${l==='ok'?'':l==='warn'?' · AVISO ≥80 %':' · DETENIDO ≥90 %'}`);
 }
 return {level,lines};
}
/**
 * Rough DB cost (bytes, before TOAST compression: an upper bound) of what a plan writes. Storage metadata lives in the
 * same database: every stored file is a storage.objects row with its indexes (~1 KB), 3 per photo and 1 per logo.
 */
export const MEDIA_ROW_BYTES=1024,OBJECT_ROW_BYTES=1024;
export function estimateDbBytes(plan,place,{lean=true}={}){
 const ROW=24+8+60;// heap tuple header + item pointer + per-row index entries
 let b=0;
 for(const img of plan.images)b+=MEDIA_ROW_BYTES+(img.kind==='photo'?3:1)*OBJECT_ROW_BYTES
  +JSON.stringify({source:img.source,sourceUrl:img.sourceUrl,provider:PROVIDER[img.source],author:img.author,collectedAt:img.collectedAt}).length;
 const snap=JSON.stringify(place??{}).length+200;
 // each dir_place_mutate: receipt (input+result), history (before+after snapshots), provenance per field; lean = provenance only
 const audit=lean?0:ROW*2+2*snap+400;
 if(plan.fields.phone||plan.fields.website)b+=audit+ROW*Object.keys(plan.fields).filter(k=>k!=='hours').length+120;
 if(plan.fields.hours)b+=(lean?0:ROW*2+2*snap+300)+JSON.stringify(plan.fields.hours.value).length+ROW+120+plan.fields.hours.value.length*(ROW+20);
 return b;
}

// ── Lean audit (JSONL, never the DB) ──────────────────────────────────────────────────────────────────────
// auditEntry, writeAudit, mutate and saveAudit live in lean-audit.mjs (shared by every directory importer).
export {auditEntry,writeAudit} from './lean-audit.mjs';
export const mutate=(db,input,opts={})=>leanMutate(db,input,{importer:IMPORTER,actor:ACTOR,...opts});

// ── Takedown selection ─────────────────────────────────────────────────────────────────────────────────────
/** Rows of this importer to take down: by place (slug → id) and/or by source. Never rows of other importers. */
export function selectTakedown(rows,{placeId=null,source=null}={}){
 return rows.filter(r=>r.attribution?.importer===IMPORTER&&r.status!=='removed'&&(!placeId||r.place_id===placeId)&&(!source||r.attribution?.source===source));
}

// ── I/O ────────────────────────────────────────────────────────────────────────────────────────────────────
const chunks=(a,n)=>Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
const readJson=f=>JSON.parse(readFileSync(f,'utf8'));
function loadRecords(args){
 if(args.results){const d=readJson(args.results);return {records:Array.isArray(d)?d:[d],root:dirname(resolve(args.results))};}
 const dir=resolve(args.data);
 return {records:readdirSync(dir).filter(f=>f.endsWith('.json')).sort().map(f=>readJson(join(dir,f))),root:dirname(dir)};
}
function loadReviews(paths){
 const docs=[];
 for(const p of paths){
  if(!existsSync(p))continue;
  if(statSync(p).isDirectory()){for(const f of readdirSync(p).filter(f=>f.endsWith('.json')).sort())docs.push(readJson(join(p,f)));}
  else docs.push(readJson(p));
 }
 return reviewIndex(...docs);
}

/** Tile behind a logo: white; navy for a white or very light logo with a transparent background, which on white looks empty
 *  (Andiamo Là, UNO; 2026-12-22); null when it does not show on either (the place keeps its monogram). Same «blank» rule as
 *  logos.mjs: less than 2.5 % of the picture stands out from the tile. */
export const LOGO_DARK_TILE='#162543';
export async function logoBackground(raw,sharp){
 const shows=async(hex,rgb)=>{
  const {data,info}=await sharp(raw).rotate().resize(256,256,{fit:'inside',withoutEnlargement:true}).flatten({background:hex}).toColourspace('srgb').removeAlpha().raw().toBuffer({resolveWithObject:true});
  let ink=0;for(let i=0;i<data.length;i+=info.channels)if(Math.max(...rgb.map((v,c)=>Math.abs(v-data[i+c])))>40)ink++;
  return ink/(info.width*info.height)>=0.025;
 };
 if(await shows('#ffffff',[255,255,255]))return '#ffffff';
 return (await sharp(raw).metadata()).hasAlpha&&await shows(LOGO_DARK_TILE,[22,37,67])?LOGO_DARK_TILE:null;
}
/** `have`: the photos that the place already shows (sha256). The same picture under another name is not loaded, nor stored. */
export async function encodeImages(plan,root,codec,sharp,derivedUuid,processListingPhoto,have=new Set()){
 const shas=new Set(have);
 for(const img of plan.images){
  const path=resolve(root,img.file);
  if(!existsSync(path)){img.error='file missing';continue;}
  const raw=readFileSync(path);
  const blocked=screenError(img,raw);if(blocked){img.error=blocked;continue;}
  try{
   if(img.kind==='logo'){
    const background=await logoBackground(raw,sharp);
    if(!background){img.error='logo que no se distingue (queda el monograma)';continue;}
    const bytes=await sharp(raw).rotate().resize({width:LOGO_PX,height:LOGO_PX,fit:'contain',background}).flatten({background}).webp({quality:90}).toBuffer();
    const {createHash}=await import('node:crypto');
    img.logo={bytes,sha256:createHash('sha256').update(bytes).digest('hex')};img.bytes=bytes.length;
   }else{
    img.mediaId=await derivedUuid('dir-place-collected',plan.placeId,img.source,img.file.split('/').pop());
    const pre=await sharp(raw).rotate().resize({width:PHOTO_MAX_PX,height:PHOTO_MAX_PX,fit:'inside',withoutEnlargement:true}).webp({quality:90}).toBuffer();
    const res=await processListingPhoto(new Uint8Array(pre),{photoId:img.mediaId,codec});
    if(!res.ok){img.error='rejected: '+res.reason;continue;}
    if(shas.has(res.photo.sha256)){img.error='duplicada';continue;}shas.add(res.photo.sha256);
    img.photo=res.photo;img.bytes=Object.values(res.photo.variants).reduce((s,v)=>s+v.sizeBytes,0);
   }
  }catch(e){img.error='encode: '+(e?.message??e);}
 }
}

/** The photos of a plan that are still to be loaded: without the ones that the place already has, and then up to `max` counting
 *  those, the menus first. In that order: a place that was cut half-way goes on with the ones that are missing. */
export async function pendingImages(images,live,max,placeId,derivedUuid){
 const out=[];for(const img of [...images].sort((a,b)=>(b.category==='menu')-(a.category==='menu'))){
  if(img.kind==='photo')img.mediaId=await derivedUuid('dir-place-collected',placeId,img.source,img.file.split('/').pop());
  if(img.kind!=='photo'||!live?.mediaIds.has(img.mediaId))out.push(img);
 }
 let room=Math.max(0,max-(live?.photoRows??0));return out.filter(i=>i.kind!=='photo'||room-->0);
}

/** Logos (256 px WebP, a few KB) stay in the public Supabase bucket dir-logos: their URL is used as is. */
export function makeLogoUrlOf(db){
 let logoBucketReady=false;
 return async logo=>{
  if(!logoBucketReady){
   const b=await db.storage.getBucket('dir-logos');
   if(b.error){const made=await db.storage.createBucket('dir-logos',{public:true,fileSizeLimit:524288,allowedMimeTypes:['image/png','image/webp']});if(made.error&&!/exist/i.test(made.error.message))throw made.error;}
   else if(b.data.allowed_mime_types&&!b.data.allowed_mime_types.includes('image/webp')){
    const u=await db.storage.updateBucket('dir-logos',{public:true,fileSizeLimit:b.data.file_size_limit??524288,allowedMimeTypes:[...b.data.allowed_mime_types,'image/webp']});if(u.error)throw u.error;}
   logoBucketReady=true;
  }
  const path=`collected/${logo.sha256}.webp`;
  const up=await withRetry(()=>db.storage.from('dir-logos').upload(path,logo.bytes,{contentType:'image/webp',upsert:false,cacheControl:'86400'}));
  if(up.error&&String(up.error.statusCode)!=='409'&&!/exist/i.test(up.error.message??''))throw up.error;
  return db.storage.from('dir-logos').getPublicUrl(path).data.publicUrl;
 };
}

function parseArgs(argv){
 const val=n=>{const i=argv.indexOf(n);return i>=0?argv[i+1]:null;},flag=n=>argv.includes(n);
 const reviews=[];argv.forEach((a,i)=>{if(a==='--review'&&argv[i+1])reviews.push(argv[i+1]);});
 return {apply:flag('--apply'),remove:flag('--remove'),fullAudit:flag('--full-audit'),auditDir:val('--audit-dir'),screenDir:val('--filtro'),audit:[],remoteOk:flag('--remote-ok'),noImages:flag('--no-images'),r2Via:val('--r2-via')?.replace(/\/+$/,'')??null,maxPhotos:val('--max-photos')==null?Infinity:Math.max(0,Number(val('--max-photos'))),
  envFile:val('--env-file'),data:val('--data'),results:val('--results'),reviews,slug:val('--slug'),source:val('--source'),
  batch:Number(val('--batch')??25)||25,report:val('--report'),dbMb:Number(val('--db-limit-mb')??500),storageMb:Number(val('--storage-limit-mb')??1024)};
}
function connect(args){
 let url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.SUPABASE_SERVICE_ROLE_KEY??process.env.SERVICE_ROLE_KEY,door;
 if(args.envFile){
  const env=readFileSync(args.envFile,'utf8'),get=n=>env.match(new RegExp('^(?:export\\s+)?'+n+'=["\']?([^"\'\\r\\n]+)','m'))?.[1];
  url=get('NEXT_PUBLIC_SUPABASE_URL')??get('SUPABASE_URL');key=get('SUPABASE_SERVICE_ROLE_KEY')??get('SERVICE_ROLE_KEY');door=get('DATA_DOOR_URL');
 }
 if(!url||!key){console.error('Falta NEXT_PUBLIC_SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY (o --env-file).');process.exit(2);}
 const host=new URL(url).hostname;
 if(host.includes(PROD_REF)){console.error('Producción: este importador nunca escribe ni lee ahí.');process.exit(2);}
 if(!['127.0.0.1','localhost'].includes(host)&&!args.remoteOk){console.error(`Base de datos no local (${host}): use --remote-ok (solo test, con autorización del dueño).`);process.exit(2);}
 return {url,key,host,door};
}

async function readUsage(db){
 const r=await db.rpc('dir_import_size_usage');
 if(r.error)return {error:r.error.message};
 return r.data;
}

export async function liveState(db,slugs){
 const out=new Map();
 for(const part of chunks(slugs,100)){
  const r=await db.from('dir_places').select('id,slug,name,vertical_id,status,claim_status,verification_level,phone,website,revision,attributes').in('slug',part);
  if(r.error)throw r.error;
  for(const p of r.data)out.set(p.slug,{place:p,managers:0,hoursCount:0,logoRows:0,photoRows:0,mediaIds:new Set(),shas:new Set()});
 }
 const byId=new Map([...out.values()].map(v=>[v.place.id,v]));
 for(const ids of chunks([...byId.keys()],100)){
  const m=await db.from('dir_place_managers').select('place_id').in('place_id',ids).eq('status','active');if(m.error)throw m.error;
  for(const x of m.data)byId.get(x.place_id).managers++;
  const h=await db.from('dir_place_hours').select('place_id').in('place_id',ids);if(h.error)throw h.error;
  for(const x of h.data)byId.get(x.place_id).hoursCount++;
  const md=await db.from('dir_place_media').select('id,place_id,kind,status,sha256').in('place_id',ids);if(md.error)throw md.error;
  for(const x of md.data){const v=byId.get(x.place_id);v.mediaIds.add(x.id);if(x.sha256&&['active','pending'].includes(x.status))v.shas.add(x.sha256);if(x.kind==='logo')v.logoRows++;if(x.kind==='photo')v.photoRows++;}
 }
 return out;
}

/** The database said no, and not that its answer was lost on the way. */
const refusedForSure=e=>/^(?!08|40003|57P)[0-9A-Z]{5}$/.test(e?.code??'');
export async function applyPlan(db,plan,live,{logoUrlOf,args}){
 const res={fields:[],photos:0,logo:0,skipped:[]};
 const p=live.place;let revision=p.revision;
 const call=input=>mutate(db,input,{lean:!args.fullAudit,audit:args.audit});
 const {derivedUuid}=await import('../../src/lib/directory/photo-pipeline.ts');
 // Phone and website in one call when they share a source (each call writes two snapshots to dir_place_history);
 // a phone found only on the business's site gets its own call so the provenance names the right source.
 const groups=new Map();
 for(const k of ['phone','website'])if(plan.fields[k]){const f=plan.fields[k];const g=groups.get(f.source)??{f,place:{}};g.place[k]=f.value;groups.set(f.source,g);}
 {
  for(const {f,place} of groups.values()){
   const input={action:'update',actionId:await derivedUuid('dir-collected-fields',p.id,String(revision),JSON.stringify(place)),placeId:p.id,revision,place,
    source:{id:f.source,ref:provenanceRef(f.ref),...(f.observedAt?{observedAt:f.observedAt}:{})}};
   revision=(await call(input)).revision;res.fields.push(...Object.keys(place));
  }
 }
 if(plan.fields.hours){
  const f=plan.fields.hours;
  const input={action:'hours',actionId:await derivedUuid('dir-collected-hours',p.id,String(revision)),placeId:p.id,revision,hours:f.value,
   source:{id:f.source,ref:provenanceRef(f.ref),...(f.observedAt?{observedAt:f.observedAt}:{})}};
  revision=(await call(input)).revision;res.fields.push('hours');
 }
 const base='https://contratacr.com/api/fotos-lugar/',bucket=db.storage.from('dir-place-photos');
 for(const img of plan.images){
  if(img.error){res.skipped.push(`${img.file}: ${img.error}`);continue;}
  const attribution={importer:IMPORTER,source:img.source,sourceUrl:img.sourceUrl,provider:PROVIDER[img.source],...(img.author?{author:img.author}:{}),collectedAt:img.collectedAt};
  if(img.kind==='photo'){
   if(live.mediaIds.has(img.mediaId)){res.skipped.push(`${img.file}: ya existe`);continue;}
   const created=[];let asked=false;
   try{
    const paths={};
    if(args.r2Via)await Promise.all(Object.entries(img.photo.variants).map(async([size,v])=>{
     const path=v.path.replace(/^dir-listings\//,'dir-places/');await putViaWorker(args.r2Via,path,v.bytes,args.serviceKey);paths[size]=path;
    }));
    else for(const [size,v] of Object.entries(img.photo.variants)){
     const path=v.path.replace(/^dir-listings\//,'dir-places/');
     const up=await withRetry(()=>bucket.upload(path,v.bytes,{contentType:v.contentType,upsert:false,cacheControl:'31536000'}));
     if(up.error&&String(up.error.statusCode)!=='409')throw up.error;if(!up.error)created.push(path);paths[size]=path;
    }
    asked=true;const ins=await db.from('dir_place_media').insert({id:img.mediaId,place_id:p.id,kind:'photo',url:base+img.mediaId,source_id:img.source,sort:6,status:'active',origin:'collected',
     sha256:img.photo.sha256,width:img.photo.width,height:img.photo.height,path_1600:paths[1600],path_800:paths[800],path_320:paths[320],photo_store:args.r2Via?'r2':'supabase',
     category:img.category,attribution});
    if(ins.error){if(ins.error.code==='23505'){res.skipped.push(`${img.file}: duplicada`);await bucket.remove(created).catch(()=>{});continue;}throw ins.error;}
    res.photos++;
   // Without an answer from the database the photo may be saved already: its files stay, and the next run finds out.
   }catch(e){if(created.length&&(!asked||refusedForSure(e)))await bucket.remove(created).catch(()=>{});throw e;}
  }else{
   const url=await logoUrlOf(img.logo);
   const id=await derivedUuid('dir-place-logo',p.id,'collected');
   const ins=await db.from('dir_place_media').upsert([{id,place_id:p.id,kind:'logo',url,source_id:img.source,sort:100,status:'active',origin:'seed',
    attribution:{...attribution,sha256:img.logo.sha256}}],{onConflict:'id',ignoreDuplicates:true}).select('id');
   if(ins.error)throw ins.error;res.logo+=ins.data.length;
  }
 }
 return res;
}

async function remove(db,args){
 if(!args.slug&&!args.source){console.error('Indique --slug <slug> y/o --source <'+SOURCES.join('|')+'>.');process.exit(2);}
 if(args.source&&!SOURCES.includes(args.source)){console.error('Fuente desconocida.');process.exit(2);}
 let placeId=null;
 if(args.slug){const p=await db.from('dir_places').select('id').eq('slug',args.slug).maybeSingle();if(p.error)throw p.error;if(!p.data){console.error('No existe ese negocio.');process.exit(2);}placeId=p.data.id;}
 const rows=[];
 for(let last='00000000-0000-0000-0000-000000000000';;){
  let q=db.from('dir_place_media').select('id,place_id,kind,status,path_1600,path_800,path_320,url,attribution').eq('attribution->>importer',IMPORTER).gt('id',last).order('id').limit(500);
  if(placeId)q=q.eq('place_id',placeId);
  const r=await q;if(r.error)throw r.error;rows.push(...r.data);if(r.data.length<500)break;last=r.data.at(-1).id;
 }
 const pick=selectTakedown(rows,{placeId,source:args.source});
 console.log(`Retiro: ${pick.length} filas (${pick.filter(r=>r.kind==='photo').length} fotos, ${pick.filter(r=>r.kind==='logo').length} logos)`);
 if(!args.apply){console.log('Dry run: nada se cambió. Use --apply.');return;}
 for(const part of chunks(pick,100)){const u=await db.from('dir_place_media').update({status:'removed'}).in('id',part.map(r=>r.id));if(u.error)throw u.error;}
 const photoPaths=pick.filter(r=>r.kind==='photo').flatMap(r=>[r.path_1600,r.path_800,r.path_320]).filter(Boolean);
 for(const part of chunks(photoPaths,50)){const d=await db.storage.from('dir-place-photos').remove(part);if(d.error)throw d.error;}
 const dead=[];
 for(const sha of new Set(pick.filter(r=>r.kind==='logo').map(r=>r.attribution?.sha256).filter(Boolean))){
  const still=await db.from('dir_place_media').select('id').eq('kind','logo').eq('status','active').eq('attribution->>sha256',sha).limit(1);if(still.error)throw still.error;
  if(!still.data.length)dead.push(`collected/${sha}.webp`);
 }
 for(const part of chunks(dead,50)){const d=await db.storage.from('dir-logos').remove(part);if(d.error)throw d.error;}
 console.log(`Quitadas: ${pick.length} filas · archivos de fotos borrados: ${photoPaths.length} · logos borrados: ${dead.length}. Una corrida posterior no las vuelve a subir (el id ya existe).`);
}

async function main(){
 const args=parseArgs(process.argv.slice(2));
 const {url,key,host,door}=connect(args);
 args.serviceKey=key;
 if(args.r2Via&&new URL(args.r2Via).hostname!=='test.contratacr.com'){console.error('--r2-via solo acepta https://test.contratacr.com (nunca producción).');process.exit(2);}
 console.log('Base de datos:',host,args.apply?'· APLICAR':'· dry run');
 const {createClient}=await import('@supabase/supabase-js');
 const {fetchConPuerta}=await import('../datos/puerta-guiones.mjs');
 const db=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:fetchConPuerta(url,{DATA_DOOR_URL:door})}});
 if(args.remove)return remove(db,args);
 if(!args.data&&!args.results){console.error('Indique --data <carpeta> o --results <results.json>.');process.exit(2);}
 const {records:all,root}=loadRecords(args);
 const reviewPaths=args.reviews.length?args.reviews:[join(root,'review.json'),join(root,'review')];
 const reviews=loadReviews(reviewPaths);
 const records=all.filter(r=>r?.slug&&(!args.slug||r.slug===args.slug));
 console.log(`Registros: ${records.length} · con revisión: ${records.filter(r=>reviews.has(r.slug)).length}`);
 const live=await liveState(db,records.map(r=>r.slug));
 const plans=records.map(r=>{const pl=planPlace(r,live.get(r.slug),reviews.get(r.slug));pl.placeId=live.get(r.slug)?.place?.id??null;return pl;});
 const screen=loadScreen(args.screenDir??join(dirname(root),SCREEN_DIR)),blocked={};
 if(screen.error)console.log('AVISO: sin lista del filtro de fotos ('+screen.error+'): no se carga ninguna imagen.');
 for(const pl of plans)for(const [k,n] of Object.entries(screenPlan(pl,root,screen)))blocked[k]=(blocked[k]??0)+n;
 console.log('Filtro de fotos, no se cargan:',JSON.stringify(blocked));
 const report={host,apply:args.apply,startedAt:new Date().toISOString(),screenBlocked:blocked,places:[],reports:plans.flatMap(p=>p.report),guard:[]};

 let sharp,codec;const {derivedUuid,processListingPhoto}=await import('../../src/lib/directory/photo-pipeline.ts');
 if(!args.noImages){
  sharp=(await import('sharp')).default;
  codec=await (await import('../../src/lib/directory/photo-codec-sharp.ts')).createSharpPhotoCodec();
 }else if(args.apply){console.error('--no-images no se puede usar con --apply.');process.exit(2);}

 let usage=await readUsage(db);
 if(usage.error){
  report.guard.push('sin dir_import_size_usage(): '+usage.error);
  console.log('AVISO: falta la función dir_import_size_usage() (migración 760).',args.apply?'No se escribe nada.':'El dry run sigue sin control de tamaño.');
  if(args.apply){writeReport(args,root,report);process.exit(3);}
 }
 let ok=0,applied={fields:0,photos:0,logos:0};
 const tally={places:plans.length,writes:0,fields:{phone:0,website:0,hours:0},photos:0,logos:0,storageBytes:0,dbBytes:0};
 const logoUrlOf=makeLogoUrlOf(db);
 for(const batch of chunks(plans.filter(p=>!p.skip),args.batch)){
  // --max-photos N (2026-12-13): at most N photos per business in total (counting the ones it already has), so coverage
  // (every business gets some image) wins over depth while storage is scarce. Logos and menus are not photos here.
  for(const pl of batch)pl.images=await pendingImages(pl.images,live.get(pl.slug),args.maxPhotos,pl.placeId,derivedUuid);
  if(!args.noImages)for(const pl of batch)await encodeImages(pl,root,codec,sharp,derivedUuid,processListingPhoto,live.get(pl.slug)?.shas);
  const projected={db:0,storage:0};
  for(const pl of batch){
   const pv=live.get(pl.slug)?.place;
   projected.storage+=pl.images.reduce((s,i)=>s+(i.error?0:i.bytes??0),0);projected.db+=estimateDbBytes({...pl,images:pl.images.filter(i=>!i.error)},pv,{lean:!args.fullAudit});
  }
  if(!usage.error){
   if(args.apply&&ok++>0)usage=await readUsage(db);
   if(usage.error){console.log('No se pudo leer el tamaño:',usage.error);process.exitCode=3;break;}
   const g=sizeGuard(usage,{dbMb:args.dbMb,storageMb:args.storageMb},projected);
   report.guard.push(...g.lines);for(const l of g.lines)console.log(' ',l);
   if(g.level==='abort'){console.log('DETENIDO por el control de tamaño (≥90 %).');process.exitCode=4;break;}
  }
  for(const pl of batch){
   const photos=pl.images.filter(i=>i.kind==='photo'&&!i.error),logo=pl.images.find(i=>i.kind==='logo'&&!i.error);
   const entry={slug:pl.slug,fields:Object.keys(pl.fields),photos:photos.length,logo:!!logo,errors:pl.images.filter(i=>i.error).map(i=>`${i.file}: ${i.error}`)};
   for(const k of Object.keys(pl.fields))tally.fields[k]++;tally.photos+=photos.length;tally.logos+=logo?1:0;
   if(entry.fields.length||photos.length||logo)tally.writes++;
   tally.storageBytes+=pl.images.reduce((s,i)=>s+(i.error?0:i.bytes??0),0);tally.dbBytes+=estimateDbBytes({...pl,images:pl.images.filter(i=>!i.error)},live.get(pl.slug).place,{lean:!args.fullAudit});
   if(args.apply&&(entry.fields.length||photos.length||logo)){
    try{const r=await applyPlan(db,pl,live.get(pl.slug),{logoUrlOf,args});entry.applied=r;applied.fields+=r.fields.length;applied.photos+=r.photos;applied.logos+=r.logo;}
    catch(e){entry.error=String(e?.message??e);console.log(`  ! ${pl.slug}: ${entry.error}`);}
   }
   report.places.push(entry);
  }
 }
 for(const pl of plans.filter(p=>p.skip))report.places.push({slug:pl.slug,skip:pl.skip});
 report.tally=tally;report.applied=args.apply?applied:null;report.finishedAt=new Date().toISOString();
 const per1000=n=>(1000*n/Math.max(1,tally.places)/MB).toFixed(1),perWrite=n=>(1000*n/Math.max(1,tally.writes)/MB).toFixed(1);
 report.estimate={perThousandRecordsMb:{db:per1000(tally.dbBytes),storage:per1000(tally.storageBytes)},perThousandPlacesWithDataMb:{db:perWrite(tally.dbBytes),storage:perWrite(tally.storageBytes)}};
 await saveAudit(args,root,host,report);
 writeReport(args,root,report);
 const skips=plans.reduce((m,p)=>(p.skip&&(m[p.skip]=(m[p.skip]??0)+1),m),{});
 const types=report.reports.reduce((m,r)=>(m[r.type]=(m[r.type]??0)+1,m),{});
 console.log(`Lugares: ${tally.places} · omitidos ${JSON.stringify(skips)} · con algo que escribir ${tally.writes}`);
 console.log(`Campos vacíos a llenar: ${JSON.stringify(tally.fields)} · fotos ${tally.photos} · logos ${tally.logos}`);
 console.log(`Para revisar (informe): ${JSON.stringify(types)}`);
 console.log(`Tamaño estimado: base ${(tally.dbBytes/MB).toFixed(2)} MB · almacenamiento ${(tally.storageBytes/MB).toFixed(2)} MB`);
 console.log(`  por 1000 registros: base ${report.estimate.perThousandRecordsMb.db} MB · almacenamiento ${report.estimate.perThousandRecordsMb.storage} MB`);
 console.log(`  por 1000 lugares con datos: base ${report.estimate.perThousandPlacesWithDataMb.db} MB · almacenamiento ${report.estimate.perThousandPlacesWithDataMb.storage} MB`);
 if(args.apply)console.log('Aplicado:',JSON.stringify(applied));else console.log('Dry run: no se escribió nada. Use --apply.');
}
/** Lean audit → <audit-dir>/<importer>-<host>-<time>.jsonl.gz and, with --r2-via, R2 dir-archive/audit/<host>/… */
export const saveAudit=(args,root,host,report,importer=IMPORTER)=>saveLeanAudit(args,root,host,report,importer);
function writeReport(args,root,report){
 const file=args.report??join(root,'import-report.json');
 writeFileSync(file,JSON.stringify(report,(k,v)=>k==='bytes'||k==='variants'?undefined:v,1),{mode:0o600});
 console.log('Informe:',file);
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)await main();
