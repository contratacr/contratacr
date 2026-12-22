// Local photo screener driver (2026-12-22). Nothing leaves this machine.
//   node filtro.mjs escanear [--solo-prod | --todo] [--hilos 6]   scan what is missing (kept images; --todo = every image)
//   node filtro.mjs caras [--hilos 6]                            second face pass, only where there may be people
//   node filtro.mjs decidir                                       rules.mjs over results.jsonl → aceptadas.json, rechazadas.json
//   node filtro.mjs nuevas                                        escanear + caras + decidir (the every-2-hours command)
//   node filtro.mjs prod                                          --salida ocultar-en-prod-N.json: what production shows and no earlier list has
//   node filtro.mjs rechazar <collector/img/slug/file> [motivo]   permanent manual reject
import {readFileSync,writeFileSync,existsSync,readdirSync,statSync,renameSync,appendFileSync,openSync,closeSync,unlinkSync} from 'node:fs';
import {join} from 'node:path';
import {spawn} from 'node:child_process';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {decide,contextOf,needsFaces2,PICTURE_REASONS,PENDING,RULES_VERSION} from './rules.mjs';

const A=process.env.FILTRO_ARCHIVO??'/Users/contratacr/contratacr-archivo',D=join(A,'filtro-fotos');
const RESULTS=join(D,'results.jsonl'),FACES=join(D,'caras.jsonl'),COLS=['collector','collector-web'],PROD='kskueodxaksxvjrysouw';
const json=f=>JSON.parse(readFileSync(f,'utf8')),save=(f,o)=>{writeFileSync(f+'.tmp',JSON.stringify(o));renameSync(f+'.tmp',f);};
const val=n=>{const i=process.argv.indexOf(n);return i>0?process.argv[i+1]:null;},flag=n=>process.argv.includes(n);

/** key («collector/img/slug/file») → true when a review sheet keeps it. */
function kept(){
 const m=new Map();
 for(const c of COLS){const r=join(A,c,'review');if(!existsSync(r))continue;
  for(const f of readdirSync(r).filter(f=>f.endsWith('.decisions.json')).sort()){let d;try{d=json(join(r,f));}catch{continue;}
   for(const p of Object.values(d.places??{})){for(const x of p.drop??[])m.set(`${c}/${x}`,false);for(const x of (Array.isArray(p.keep)?p.keep:[]))m.set(`${c}/${x}`,true);}}}
 return m;
}
/** Every slug the loader has written to production (photos or not): their logos are public. */
const stateSlugs=()=>new Set(Object.keys(json(join(A,'collector',`load-state.${PROD}.json`))));
const prodSlugs=()=>new Set(json(join(A,'cargados-con-fotos-2026-12-22.json')));
/** Last result of every key. */
export function results(){
 const m=new Map();if(!existsSync(RESULTS))return m;
 for(const l of readFileSync(RESULTS,'utf8').split('\n')){if(!l)continue;try{const r=JSON.parse(l);m.set(r.k,r);}catch{}}// a line cut by a kill is scanned again
 const f=new Map();if(existsSync(FACES))for(const l of readFileSync(FACES,'utf8').split('\n')){if(!l)continue;try{const r=JSON.parse(l);if(r.faces2)f.set(r.sha,r.faces2);}catch{}}
 for(const r of m.values())if(f.has(r.sha))r.faces2=f.get(r.sha);
 return m;
}
async function scan(){
 const k=kept(),done=results(),logos=flag('--logos-prod'),prod=logos?stateSlugs():flag('--solo-prod')||flag('--prod-todas')?prodSlugs():null,all=flag('--todo')||flag('--prod-todas'),now=Date.now()/1000;
 const list=[];
 for(const c of COLS){const I=join(A,c,'img');if(!existsSync(I))continue;
  for(const s of readdirSync(I)){if(prod&&!prod.has(s))continue;let fs;try{fs=readdirSync(join(I,s));}catch{continue;}
   for(const f of fs){const key=`${c}/img/${s}/${f}`;if(!all&&!k.get(key))continue;if(logos&&!/logo/.test(f))continue;
    if(!/\.(jpe?g|png|webp|gif)$/i.test(f))continue;
    const p=join(A,key),st=statSync(p),r=done.get(key);
    if(now-st.mtimeMs/1000<60)continue;// the collector may still be writing it
    if(r&&r.size===st.size&&Math.abs(r.mtime-st.mtimeMs/1000)<2&&!String(r.err??'').startsWith('vision'))continue;
    list.push(key+'\t'+p);}}}
 console.log('Por revisar:',list.length);await run(list,RESULTS);
}
async function run(list,file,...mode){
 if(!list.length)return;
 const lock=join(D,'escaneo.lock');
 if(existsSync(lock)){const pid=Number(readFileSync(lock,'utf8'));let alive=false;try{process.kill(pid,0);alive=true;}catch{}if(alive){console.error('Ya hay un escaneo en marcha (pid',pid+').');process.exit(5);}}
 writeFileSync(lock,String(process.pid));
 try{
  if(!existsSync(file))closeSync(openSync(file,'a'));
  const b=readFileSync(file);if(b.length&&b[b.length-1]!==10)appendFileSync(file,'\n');
  const ch=spawn('nice',['-n','10',join(D,'filtro'),file,String(Math.min(8,Number(val('--hilos')??6)||6)),...mode],{stdio:['pipe','inherit','inherit']});
  ch.stdin.end(list.join('\n')+'\n');
  const code=await new Promise(ok=>ch.on('close',ok));if(code!==0){console.error('El escaneo terminó con código',code);process.exitCode=1;}
 }finally{unlinkSync(lock);}
}
/** Second pass by content (sha256): only pictures the first pass would accept. */
async function scanFaces2(){
 const seen=new Set(),list=[];
 for(const r of results().values()){
  if(r.err||r.faces2||seen.has(r.sha))continue;
  const rc=rec(r.k),x=contextOf(rc,slugOf(r.k),kindOf(rc,r.k));
  if(needsFaces2(r,x)&&decide({...r,faces2:[]},x).ok){seen.add(r.sha);list.push(r.k+'\t'+join(A,r.k));}
 }
 console.log('Segunda pasada de caras:',list.length);await run(list,FACES,'caras');
}
const slugOf=k=>k.split('/')[2];
const recs=new Map();
function rec(key){const [c,,s]=key.split('/'),id=c+'/'+s;if(!recs.has(id)){let r=null;try{r=json(join(A,c,'data',s+'.json'));}catch{}recs.set(id,r);}return recs.get(id);}
const kindOf=(r,key)=>{const f=key.slice(key.indexOf('/')+1);for(const w of [r?.google??{},...(r?.web??[]),...(r?.social??[])])for(const k of w.kept??[])if(k.file===f)return k.kind;return /logo/.test(f)?'logo':'photo';};
const RF=join(D,'rechazadas.json'),MF=join(D,'manual.json');
/** Permanent list: an entry never leaves by itself. {files:{key:{sha,reason,at}},sha:{<sha>:reason}} */
const readRejects=()=>existsSync(RF)?json(RF):{version:1,files:{},sha:{}};
export function decideAll(){
 const rej=readRejects(),manual=existsSync(MF)?json(MF):{},ok={},counts={},pending=new Set(),at=new Date().toISOString();
 const rows=[...results().values()];
 for(const m of Object.values(manual))if(m.sha)rej.sha[m.sha]??=m.reason;
 for(const r of rows){
  const rc=rec(r.k),v=manual[r.k]?{ok:false,reason:manual[r.k].reason}:decide(r,contextOf(rc,slugOf(r.k),kindOf(rc,r.k)));
  if(!v.ok&&v.reason===PENDING){pending.add(r.k);continue;}// asked again next time
  if(!v.ok){rej.files[r.k]={sha:r.sha??null,reason:v.reason,at:rej.files[r.k]?.at??at};if(r.sha&&(PICTURE_REASONS.has(v.reason)||manual[r.k]))rej.sha[r.sha]??=v.reason;}
 }
 for(const r of rows){
  const x=rej.files[r.k]?.reason??rej.sha[r.sha]??(pending.has(r.k)?PENDING:null);
  if(!x&&r.sha)ok[r.k]=r.sha;
  counts[x??'aceptada']=(counts[x??'aceptada']??0)+1;
 }
 save(RF,rej);save(join(D,'aceptadas.json'),{version:1,rules:RULES_VERSION,at,files:ok});
 console.log('Revisadas',rows.length,JSON.stringify(counts));
 return {ok,rej,rows,counts};
}
const uuid=(...p)=>{const h=createHash('sha256').update(p.join('\0')).digest('hex'),v=h.slice(0,12)+'8'+h.slice(13,16)+((parseInt(h[16],16)&3)|8).toString(16)+h.slice(17,32);return [v.slice(0,8),v.slice(8,12),v.slice(12,16),v.slice(16,20),v.slice(20)].join('-');};
const SOURCE={google:'google-maps',maps:'google-maps','google-maps':'google-maps',facebook:'facebook',instagram:'instagram',web:'website',website:'website'};
function prodList(){
 const {rej,rows}=decideAll(),state=json(join(A,'collector',`load-state.${PROD}.json`)),prod=prodSlugs(),k=kept(),out=[];
 // Already handed over (and hidden, 2026-12-22): only what is new goes to the next file.
 const before=new Set();for(const f of readdirSync(D).filter(f=>/^ocultar-en-prod(-\d+)?\.json$/.test(f)&&f!==val('--salida')))for(const x of json(join(D,f)))before.add(x.mediaId);
 for(const {k:key,sha} of rows){
  const v=rej.files[key]??(rej.sha[sha]?{reason:rej.sha[sha]}:null);if(!v)continue;
  const s=slugOf(key),logo=kindOf(rec(key),key)==='logo';if(!state[s]?.id||(!prod.has(s)&&!logo))continue;
  const r=rec(key),file=key.slice(key.indexOf('/')+1),e=[r?.google??{},...(r?.web??[]),...(r?.social??[])].flatMap(w=>w.kept??[]).find(x=>x.file===file);
  const source=SOURCE[String(e?.origin??'').toLowerCase()]??'google-maps',kind=kindOf(r,key)==='logo'?'logo':'photo';
  out.push({slug:s,file:file.split('/').pop(),reason:v.reason,mediaId:kind==='logo'?uuid('dir-place-logo',state[s].id,'collected'):uuid('dir-place-collected',state[s].id,source,file.split('/').pop()),kind,source,keptNow:k.get(key)===true});
 }
 const fresh=out.filter(x=>!before.has(x.mediaId));out.length=0;out.push(...fresh);
 out.sort((a,b)=>a.slug.localeCompare(b.slug)||a.file.localeCompare(b.file));
 const name=val('--salida');if(!name||(existsSync(join(D,name))&&name==='ocultar-en-prod.json')){console.error('Indique --salida ocultar-en-prod-N.json (la primera lista ya se aplicó).');process.exit(2);}
 save(join(D,name),out);
 const c={};for(const x of out){const y=`${x.kind}${x.keptNow?'':' (no elegida hoy)'} ${x.reason}`;c[y]=(c[y]??0)+1;}
 console.log(name,out.length,'negocios',new Set(out.map(x=>x.slug)).size,JSON.stringify(c,null,1));
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
 const cmd=process.argv[2];
 if(cmd==='escanear')await scan();
 else if(cmd==='decidir')decideAll();
 else if(cmd==='caras')await scanFaces2();
 else if(cmd==='nuevas'){await scan();await scanFaces2();decideAll();}
 else if(cmd==='prod')prodList();
 else if(cmd==='rechazar'&&process.argv[3]){
  const k=process.argv[3],p=join(A,k);if(!existsSync(p)){console.error('No existe',k);process.exit(2);}
  const m=existsSync(MF)?json(MF):{};m[k]={sha:createHash('sha256').update(readFileSync(p)).digest('hex'),reason:process.argv[4]??'manual',at:new Date().toISOString()};save(MF,m);decideAll();
 }else{console.error('Uso: node filtro.mjs escanear|caras|decidir|nuevas|prod|rechazar');process.exit(2);}
}
