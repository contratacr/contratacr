// How much the photos and logos of the whole load weigh (docs/infra/directorio-d1.md, section 12). It only reads the archive of the owner and writes nothing, here or elsewhere:
//   node scripts/directory/d1/photo-size.mjs --base <archive>/db-export/<run> [--archive <dir>] [--sample=300] [--max-photos=4]
// It counts what the loader would take of every business, prepares the pictures of a sample exactly as the loader does, and gives the totals and the figures for each 1 000.
import {join,resolve} from 'node:path';
import sharp from 'sharp';
import {encodeImages,pendingImages,planPlace} from '../import-collected.mjs';
import {loadArchive,loadBase} from '../load-prod-daily.mjs';
import {SCREEN_DIR,loadScreen,screenPlan} from '../photo-screen.mjs';
import {derivedUuid,processListingPhoto} from '../../../src/lib/directory/photo-pipeline.ts';
import {createSharpPhotoCodec} from '../../../src/lib/directory/photo-codec-sharp.ts';

const val=k=>{const i=process.argv.indexOf(`--${k}`);return i>0?process.argv[i+1]:process.argv.find(a=>a.startsWith(`--${k}=`))?.split('=')[1];};
const archive=resolve(val('archive')??'/Users/contratacr/contratacr-archivo'),SAMPLE=Number(val('sample')??300),MAX=Number(val('max-photos')??4);if(!val('base'))throw new Error('--base is missing');
const {records,reviews}=loadArchive(archive),{places}=await loadBase(resolve(val('base'))),screen=loadScreen(join(archive,SCREEN_DIR));if(screen.error)throw new Error(screen.error);
const plans=[];let photos=0,logos=0,businesses=0;
for(const row of places.values()){
 if(!['published','closed_permanently'].includes(row.status))continue;businesses++;const rec=records.get(row.slug),review=reviews.get(row.slug);if(!rec||!review)continue;
 const live={place:{...row,claim_status:'unclaimed',verification_level:'imported'},managers:0,hoursCount:0,logoRows:0,photoRows:0,mediaIds:new Set(),shas:new Set()},plan=planPlace(rec,live,review);if(plan.skip)continue;
 plan.placeId=row.id;screenPlan(plan,rec._root,screen);plan.images=await pendingImages(plan.images,live,MAX,row.id,derivedUuid);if(!plan.images.length)continue;
 plans.push({plan,root:rec._root});photos+=plan.images.filter(i=>i.kind==='photo').length;logos+=plan.images.filter(i=>i.kind==='logo').length;
}
// One of every so many, over the whole list in the order of their id: always the same sample.
plans.sort((a,b)=>a.plan.placeId.localeCompare(b.plan.placeId));const step=Math.max(1,plans.length/SAMPLE),some=Array.from({length:Math.min(SAMPLE,plans.length)},(_,i)=>plans[Math.floor(i*step)]),codec=await createSharpPhotoCodec();
const sum={photo:{asked:0,ok:0,bytes:0,files:0},logo:{asked:0,ok:0,bytes:0,files:0}},sizes={},failed={},from=Date.now();
for(const {plan,root} of some){await encodeImages(plan,root,codec,sharp,derivedUuid,processListingPhoto);for(const i of plan.images){const s=sum[i.kind];s.asked++;if(i.error){const why=i.error.replace(/^encode: .*/,'encode');failed[why]=(failed[why]??0)+1;continue;}s.ok++;s.bytes+=i.bytes;const v=i.kind==='logo'?null:Object.entries(i.photo.variants);s.files+=v?v.length:1;for(const [k,x] of v??[])sizes[k]=(sizes[k]??0)+x.sizeBytes;}}
const share=(s,n)=>s.asked?{things:n*s.ok/s.asked,bytes:n*s.bytes/s.asked,files:n*s.files/s.asked}:{things:0,bytes:0,files:0},p=share(sum.photo,photos),l=share(sum.logo,logos),n=(x,d=0)=>x.toLocaleString('es-CR',{maximumFractionDigits:d}),MB=1e6,line=(what,per)=>console.log(`${what}: ${n(p.things*per)} fotos y ${n(l.things*per)} logos; ${n(p.files*per)} archivos y ${n(p.bytes*per/MB,1)} MB de fotos; ${n(l.files*per)} archivos y ${n(l.bytes*per/MB,1)} MB de logos`);
console.log(`${n(businesses)} negocios para cargar; ${n(plans.length)} con alguna imagen aceptada. Muestra: ${some.length} negocios, ${sum.photo.asked} fotos y ${sum.logo.asked} logos, ${((Date.now()-from)/1000).toFixed(0)} s. No se cargan: ${JSON.stringify(failed)}`);
console.log(`Una foto: ${n(sum.photo.bytes/sum.photo.ok/1024)} KB en sus tres tamaños (${Object.entries(sizes).map(([k,b])=>`${k}: ${n(b/sum.photo.ok/1024)}`).join(', ')}). Un logo: ${n(sum.logo.bytes/Math.max(1,sum.logo.ok)/1024,1)} KB`);
line('Todo',1);if(sum.photo.asked)console.log(`Todo, en GB de R2: ${n(p.bytes/1e9,2)}`);line('Por cada 1 000 negocios de la lista',1000/businesses);line('Por cada 1 000 negocios con imágenes',1000/plans.length);
