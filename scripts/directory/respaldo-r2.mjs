// Respaldo privado de los originales recolectados en R2 (dueño 2026-12-16, docs/directory/respaldo-r2.md).
// Recorre collector/{img,data,review} y collector-web/{img,data,review} del archivo local y sube cada archivo a
// <host supabase>/respaldo/originales/<collector|collector-web>/<img|data|review>/<ruta relativa> del bucket PLACE_PHOTOS
// por la ruta interna del Worker (/api/internal/place-photo-put, llave de servicio). El bucket no es público.
// Reanudable e incremental: un manifiesto local (ruta → tamaño + mtime + sha256) salta lo que no cambió; un archivo que
// cambió se sube con ?replace=1. Al final verifica una muestra aleatoria (1 %) con GET + sha256.
//   set -a; eval "$(grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=' .../contratacr-test/.env.test)"; set +a
//   node scripts/directory/respaldo-r2.mjs            # simulación (por defecto): cuenta lo nuevo y lo cambiado
//   node scripts/directory/respaldo-r2.mjs --apply    # sube
// Opciones: --concurrency 6, --verify-pct 1, --root /Users/contratacr/contratacr-archivo,
//           --manifest <root>/respaldo-r2-manifest.json, --via https://test.contratacr.com (producción no se permite).
import {readFileSync,writeFileSync,renameSync,existsSync,readdirSync,statSync} from 'node:fs';
import {readFile} from 'node:fs/promises';
import {join,relative,sep} from 'node:path';
import {createHash,randomInt} from 'node:crypto';

const args=process.argv.slice(2);
const opt=(name,def)=>{const i=args.indexOf(`--${name}`);return i>=0&&args[i+1]?args[i+1]:def;};
const APPLY=args.includes('--apply');
const ROOT=opt('root','/Users/contratacr/contratacr-archivo');
const MANIFEST=opt('manifest',join(ROOT,'respaldo-r2-manifest.json'));
const CONCURRENCY=Math.max(1,Math.min(16,Number(opt('concurrency','6'))||6));
const VERIFY_PCT=Math.max(0,Math.min(100,Number(opt('verify-pct','1'))));
const VIA=new URL(opt('via','https://test.contratacr.com'));
if(VIA.protocol!=='https:'||VIA.hostname!=='test.contratacr.com')throw new Error('--via: solo https://test.contratacr.com');
const BASE=VIA.origin;
const KEY=process.env.SUPABASE_SERVICE_ROLE_KEY;
if(APPLY&&!KEY)throw new Error('Falta SUPABASE_SERVICE_ROLE_KEY en el entorno');

const SOURCES=['collector','collector-web'],KINDS=['img','data','review'];
const MAX_BYTES=25*1024*1024;
// Igual que BACKUP_PATH_RE de src/app/api/internal/place-photo-put/route.ts.
const PATH_RE=/^(?!.*\.\.)respaldo\/originales\/(collector|collector-web)\/(img|data|review)(\/[A-Za-z0-9_][A-Za-z0-9_.-]{0,150}){1,6}\.(jpg|jpeg|png|webp|avif|gif|json|html|txt|gz|pdf)$/i;

function walk(dir,out=[]){
 if(!existsSync(dir))return out;
 for(const e of readdirSync(dir,{withFileTypes:true})){
  const p=join(dir,e.name);
  if(e.isDirectory())walk(p,out);else if(e.isFile())out.push(p);
 }
 return out;
}

function loadManifest(){
 if(!existsSync(MANIFEST))return {version:1,files:{}};
 const m=JSON.parse(readFileSync(MANIFEST,'utf8'));
 return m&&m.files?m:{version:1,files:{}};
}
let manifest=loadManifest(),dirty=0;
function saveManifest(){
 manifest.updatedAt=new Date().toISOString();
 const tmp=`${MANIFEST}.tmp`;
 writeFileSync(tmp,JSON.stringify(manifest));
 renameSync(tmp,MANIFEST);
 dirty=0;
}

const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// Cada intento tiene su propio AbortController (60 s; 180 s para cuerpos de más de 8 MB) que cubre la conexión y la
// lectura de la respuesta: una petición colgada se corta y se reintenta con espera creciente, nunca bloquea a un trabajador.
async function call(method,path,body,extra=''){
 const ms=body&&body.length>8*1024*1024?180_000:60_000;
 for(let i=1;;i++){
  let status=0,error='';
  const ctl=new AbortController(),timer=setTimeout(()=>ctl.abort(new Error(`timeout ${ms/1000} s`)),ms);
  try{
   const res=await fetch(`${BASE}/api/internal/place-photo-put?path=${encodeURIComponent(path)}${extra}`,{method,
    headers:{authorization:`Bearer ${KEY}`,...(body?{'content-type':'application/octet-stream'}:{})},body,signal:ctl.signal});
   status=res.status;
   const json=await res.json().catch(e=>{if(ctl.signal.aborted)throw e;return {};});
   if(res.ok&&json.ok)return json;
   error=json.error??'';
   if(status<500&&status!==429&&status!==408)throw Object.assign(new Error(`${method} ${path}: HTTP ${status} ${error}`),{fatal:true});
  }catch(e){if(e.fatal)throw e;error=String(ctl.signal.aborted?ctl.signal.reason?.message??'timeout':e?.message??e);}
  finally{clearTimeout(timer);}
  if(i>=6)throw new Error(`${method} ${path}: ${status?`HTTP ${status} `:''}${error} (6 intentos)`);
  await sleep(Math.min(60_000,1000*2**(i-1))+randomInt(500));
 }
}

const sha256=buf=>createHash('sha256').update(buf).digest('hex');

// Lista de trabajo.
const files=[],skipped={type:[],size:[]};
for(const src of SOURCES)for(const kind of KINDS){
 const dir=join(ROOT,src,kind);
 for(const abs of walk(dir)){
  const key=`respaldo/originales/${src}/${kind}/${relative(dir,abs).split(sep).join('/')}`;
  const st=statSync(abs);
  if(!PATH_RE.test(key)){skipped.type.push(key);continue;}
  if(st.size===0||st.size>MAX_BYTES){skipped.size.push(key);continue;}
  files.push({abs,key,size:st.size,mtimeMs:Math.floor(st.mtimeMs)});
 }
}
const pending=files.filter(f=>{const m=manifest.files[f.key];return !(m&&m.size===f.size&&m.mtimeMs===f.mtimeMs);});
const pendingBytes=pending.reduce((a,f)=>a+f.size,0);
const gb=b=>(b/1024**3).toFixed(2)+' GB';
console.log(`[respaldo-r2] ${APPLY?'SUBIDA':'SIMULACIÓN'} ${new Date().toISOString()} vía ${BASE}, concurrencia ${CONCURRENCY}`);
console.log(`[respaldo-r2] ${files.length} archivos (${gb(files.reduce((a,f)=>a+f.size,0))}); pendientes ${pending.length} (${gb(pendingBytes)}); `+
 `omitidos: ${skipped.type.length} por tipo/nombre, ${skipped.size.length} por tamaño (0 o > 25 MB)`);
for(const k of [...skipped.type,...skipped.size].slice(0,20))console.log(`  omitido: ${k}`);

if(!APPLY){console.log('[respaldo-r2] Simulación: nada se subió. Use --apply para subir.');process.exit(0);}

const stats={created:0,exists:0,replaced:0,unchanged:files.length-pending.length,same:0,failed:0,bytes:0};
const failures=[];
let done=0,stopping=false,lastProgress=Date.now();
const t0=Date.now();
// Vigilante: si en 10 min no avanza ningún archivo (subida o verificación), guarda el manifiesto, lo anota y sale con
// código 3 para que el cron lo relance (lo hecho queda en el manifiesto).
const STALL_MS=10*60_000;
setInterval(()=>{
 if(Date.now()-lastProgress<STALL_MS)return;
 console.log(`[respaldo-r2] SIN AVANCE ${STALL_MS/60000} min (${done}/${pending.length}): guardo el manifiesto y salgo con código 3`);
 try{saveManifest();}finally{process.exit(3);}
},30_000).unref();
function progress(final=false){
 const min=(Date.now()-t0)/60000,rate=done/Math.max(min,1/60);
 const eta=rate>0?(pending.length-done)/rate:0;
 console.log(`[respaldo-r2] ${final?'FIN':'avance'} ${done}/${pending.length} · nuevos ${stats.created} · ya estaban ${stats.exists} · reemplazados ${stats.replaced} · `+
  `sin cambio ${stats.unchanged + stats.same} · fallidos ${stats.failed} · ${gb(stats.bytes)} · ${rate.toFixed(0)} arch/min · ETA ${eta.toFixed(0)} min`);
}
for(const sig of ['SIGINT','SIGTERM'])process.on(sig,()=>{stopping=true;console.log(`[respaldo-r2] ${sig}: guardo el manifiesto y salgo`);saveManifest();process.exit(130);});

async function one(f){
 const buf=await readFile(f.abs);
 const sha=sha256(buf),prev=manifest.files[f.key];
 const record=result=>{manifest.files[f.key]={size:buf.length,mtimeMs:f.mtimeMs,sha256:sha,result,at:new Date().toISOString()};dirty++;};
 if(prev&&prev.sha256===sha){stats.same++;record(prev.result);return;}
 let result;
 if(prev){result=(await call('PUT',f.key,buf,'&replace=1')).result;}
 else{
  result=(await call('PUT',f.key,buf)).result;
  if(result==='exists'){
   // Sin manifiesto para este archivo pero ya en R2 (manifiesto perdido o corrida anterior cortada): compara antes de darlo por bueno.
   const got=await call('GET',f.key);
   if(!(got.found&&got.bytes===buf.length&&got.sha256===sha))result=(await call('PUT',f.key,buf,'&replace=1')).result;
  }
 }
 stats[result]=(stats[result]??0)+1;stats.bytes+=buf.length;
 record(result);
}

let next=0;
async function worker(){
 while(!stopping&&next<pending.length){
  const f=pending[next++];
  try{await one(f);}catch(e){stats.failed++;failures.push(`${f.key}: ${e.message}`);}
  done++;lastProgress=Date.now();
  if(done%1000===0)progress();
  if(dirty>=500)saveManifest();
 }
}
await Promise.all(Array.from({length:CONCURRENCY},worker));
saveManifest();
progress(true);

// Verificación: muestra aleatoria de todo lo respaldado (no solo de esta corrida).
const all=files.filter(f=>manifest.files[f.key]?.sha256);
const n=VERIFY_PCT>0?Math.max(1,Math.ceil(all.length*VERIFY_PCT/100)):0;
const sample=[];const pool=[...all];
for(let i=0;i<n&&pool.length;i++)sample.push(pool.splice(randomInt(pool.length),1)[0]);
let ok=0;const bad=[];
let vi=0;
await Promise.all(Array.from({length:Math.min(CONCURRENCY,4)},async()=>{
 while(vi<sample.length){
  const f=sample[vi++],m=manifest.files[f.key];lastProgress=Date.now();
  try{const got=await call('GET',f.key);if(got.found&&got.bytes===m.size&&got.sha256===m.sha256)ok++;else bad.push(`${f.key}: ${got.found?'sha/tamaño distinto':'no está en R2'}`);}
  catch(e){bad.push(`${f.key}: ${e.message}`);}
 }
}));
console.log(`[respaldo-r2] verificación: ${ok}/${sample.length} correctos (${VERIFY_PCT} % aleatorio)`);
for(const b of bad.slice(0,20))console.log(`  verificación falló: ${b}`);
for(const x of failures.slice(0,30))console.log(`  falló: ${x}`);
console.log(`[respaldo-r2] resumen: ${files.length} archivos en el respaldo local, ${Object.keys(manifest.files).length} en el manifiesto, `+
 `${stats.failed} fallidos, ${bad.length} con verificación fallida, ${((Date.now()-t0)/60000).toFixed(1)} min`);
process.exit(stats.failed||bad.length?1:0);
