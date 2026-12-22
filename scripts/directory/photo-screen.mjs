// Photo gate of the directory loaders (owner 2026-12-22): a collected photo or logo is loaded ONLY when the local screener
// (scripts/directory/photo-screen/) accepted that exact file, checked by sha256. Not screened, rejected, changed on disk, or
// no readable index = not loaded; the phone, website and hours of the place are loaded all the same.
//   aceptadas.json  {version,rules,at,files:{'collector/img/<slug>/<file>':sha256}}   rewritten on every run
//   rechazadas.json {version,files:{<key>:{sha,reason,at}},sha:{<sha256>:reason}}     permanent; it wins over the accepted list
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {basename,join} from 'node:path';

export const SCREEN_DIR='filtro-fotos';
export const sha256=bytes=>createHash('sha256').update(bytes).digest('hex');
/** The same relative path exists in collector and collector-web: the folder name is part of the key. */
export const screenKey=(root,file)=>`${basename(root)}/${file}`;

/** Both lists or nothing: without the reject list the accepted one is not trusted either. */
export function loadScreen(dir){
 try{
  const a=JSON.parse(readFileSync(join(dir,'aceptadas.json'),'utf8')),r=JSON.parse(readFileSync(join(dir,'rechazadas.json'),'utf8'));
  if(!a?.files||!r?.files||!r?.sha)throw new Error('formato desconocido');
  return makeScreen(a,r);
 }catch(e){return {...makeScreen({files:{}},{files:{},sha:{}}),error:String(e?.message??e)};}
}
export function makeScreen(accepted,rejected){
 const own=(o,k)=>Object.hasOwn(o,k)?o[k]:null;
 return {error:null,size:Object.keys(accepted.files).length,
  /** sha256 the file must have, or null when it may not be loaded. */
  accepted(root,file){const k=screenKey(root,file),sha=own(accepted.files,k);return /^[0-9a-f]{64}$/.test(sha??'')&&!own(rejected.files,k)&&!own(rejected.sha,sha)?sha:null;},
  reason(root,file){return own(rejected.files,screenKey(root,file))?.reason??'sin-revisar';}};
}
/** Drops from the plan what was not accepted. Call it BEFORE the --max-photos cut, so a reject never takes a slot. */
export function screenPlan(plan,root,screen){
 const kept=[],out={};
 for(const img of plan.images){
  const sha=screen.accepted(root,img.file);
  if(sha)kept.push({...img,screenSha:sha});else{const why=screen.reason(root,img.file);out[why]=(out[why]??0)+1;}
 }
 plan.images=kept;
 return out;
}
/** Last check, on the bytes that are about to be published. */
export const screenError=(img,bytes)=>!img.screenSha?'filtro: foto sin revisar':sha256(bytes)!==img.screenSha?'filtro: el archivo cambió después de revisarlo':null;
/** Reviewed files of a place that may be loaded; part of its fingerprint, so a newly accepted photo queues the place again. */
export const acceptedFiles=(screen,root,review)=>root&&review?[...review.keep.keys()].filter(f=>screen.accepted(root,f)).sort():[];
