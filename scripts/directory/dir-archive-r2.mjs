// Directory archive in R2 (owner 2026-12-14, docs/infra/directory-lean.md): gzip JSONL files go to the PLACE_PHOTOS bucket under
// <supabase host>/dir-archive/… through the Worker's own binding (/api/internal/place-photo-put, service key, never
// overwrites, bucket not public). Each file is re-cut into parts of at most ~6 MB gzip (the route takes 8 MB), and every
// part is read back (bytes + sha256) before it counts.
//   node scripts/directory/dir-archive-r2.mjs put <dir with *.jsonl.gz [+ manifest.tsv]> <prefix> --via https://test.contratacr.com
// Env: SUPABASE_SERVICE_ROLE_KEY of the project the Worker serves. contratacr.com (prod) only with --prod-ok-from-isaac.
import {readFileSync,readdirSync,existsSync,createReadStream} from 'node:fs';
import {createInterface} from 'node:readline';
import {createGunzip} from 'node:zlib';
import {join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {pathToFileURL} from 'node:url';

const PART_RAW=48*1024*1024,PART_GZ_MAX=7.5*1024*1024;
export const ARCHIVE_PATH_RE=/^dir-archive(\/[0-9a-z_-][0-9a-z_.-]*){1,4}\.jsonl\.gz$/i;

export function viaBase(via,prodOk){
 const u=new URL(via);
 if(u.protocol!=='https:')throw new Error('--via must be https');
 if(u.hostname==='test.contratacr.com')return u.origin;
 if(['contratacr.com','www.contratacr.com'].includes(u.hostname)&&prodOk)return u.origin;
 throw new Error(`--via ${u.hostname}: only test.contratacr.com (contratacr.com needs --prod-ok-from-isaac)`);
}

/** JSONL text → gzip parts, each a valid gzip of whole lines, below PART_GZ_MAX. */
export function splitJsonl(text,rawLimit=PART_RAW){
 const parts=[];let buf=[],size=0;
 const flush=()=>{if(!buf.length)return;const gz=gzipSync(buf.join(''),{level:9});
  if(gz.length>PART_GZ_MAX&&buf.length>1){const half=buf.splice(Math.ceil(buf.length/2));const a=buf;buf=[];size=0;parts.push(...splitJsonl(a.join(''),rawLimit/2),...splitJsonl(half.join(''),rawLimit/2));return;}
  parts.push({gz,lines:buf.length});buf=[];size=0;};
 for(const line of text.split(/(?<=\n)/)){if(!line)continue;buf.push(line.endsWith('\n')?line:line+'\n');size+=line.length;if(size>=rawLimit)flush();}
 flush();
 return parts;
}

async function call(base,key,method,path,body){
 for(let i=1;;i++){
  try{
   const res=await fetch(`${base}/api/internal/place-photo-put?path=${encodeURIComponent(path)}`,{method,headers:{authorization:`Bearer ${key}`,...(body?{'content-type':'application/octet-stream'}:{})},body});
   const json=await res.json().catch(()=>({}));
   if(res.ok&&json.ok)return json;
   if(i>=4||res.status<500)throw new Error(`${method} ${path}: HTTP ${res.status} ${json.error??''}`);
  }catch(e){if(i>=4||!/fetch failed|ECONNRESET|ETIMEDOUT|socket|HTTP 5/i.test(String(e?.message)))throw e;}
  await new Promise(r=>setTimeout(r,1500*i));
 }
}

/** Puts one gzip part and reads it back; 'exists' with the same sha256 counts as done (re-runs are safe). */
export async function putArchivePart(base,key,path,gz){
 if(!ARCHIVE_PATH_RE.test(path))throw new Error(`bad archive path ${path}`);
 const sha=createHash('sha256').update(gz).digest('hex');
 const put=await call(base,key,'PUT',path,gz);
 const got=await call(base,key,'GET',path);
 if(!got.found||got.bytes!==gz.length||got.sha256!==sha)throw new Error(`${path}: ${put.result==='exists'?'already in R2 with different content':'read-back mismatch'}`);
 return {path,bytes:gz.length,sha256:sha,result:put.result};
}

/** Uploads every *.jsonl.gz of dir (+ manifest.tsv as manifest.jsonl.gz) under dir-archive/<prefix>/. */
export async function putArchiveDir(dir,prefix,{base,key,log=console.log}){
 if(!/^[0-9a-z_-][0-9a-z_.-]*(\/[0-9a-z_-][0-9a-z_.-]*){0,1}$/i.test(prefix))throw new Error('bad prefix');
 const out=[];
 for(const f of readdirSync(dir).filter(f=>f.endsWith('.jsonl.gz')).sort()){
  const table=f.replace(/\.jsonl\.gz$/,'');
  // Streamed line by line (dir_place_actions is ~200 MB of JSON): never one string for the whole table.
  const rl=createInterface({input:createReadStream(join(dir,f)).pipe(createGunzip()),crlfDelay:Infinity});
  let buf=[],size=0,n=0,lines=0,expect=0;
  const flush=async()=>{
   if(!buf.length)return;
   for(const p of splitJsonl(buf.join(''))){
    const r=await putArchivePart(base,key,`dir-archive/${prefix}/${table}.part-${String(n++).padStart(3,'0')}.jsonl.gz`,p.gz);
    lines+=p.lines;out.push({...r,table,lines:p.lines});
   }
   buf=[];size=0;
  };
  for await(const line of rl){if(!line)continue;expect++;buf.push(line+'\n');size+=line.length;if(size>=PART_RAW)await flush();}
  await flush();
  if(lines!==expect)throw new Error(`${table}: ${lines} lines uploaded, ${expect} in the file`);
  log(`${table}: ${n} parte(s), ${lines} filas`);
 }
 const man=join(dir,'manifest.tsv');
 if(existsSync(man)){
  const rows=readFileSync(man,'utf8').trim().split('\n').filter(Boolean).map(l=>{const [table,rows,lines,bytes,sha256]=l.split('\t');return JSON.stringify({table,rows:+rows,lines:+lines,bytes:+bytes,sha256})+'\n';});
  out.push(await putArchivePart(base,key,`dir-archive/${prefix}/manifest.jsonl.gz`,gzipSync(rows.join(''))));
 }
 return out;
}

async function main(){
 const [cmd,dir,prefix,...rest]=process.argv.slice(2);
 const val=n=>{const i=rest.indexOf(n);return i>=0?rest[i+1]:null;};
 if(cmd!=='put'||!dir||!prefix||!val('--via')){console.error('Uso: dir-archive-r2.mjs put <dir> <prefix> --via https://test.contratacr.com [--prod-ok-from-isaac]');process.exit(2);}
 const key=process.env.SUPABASE_SERVICE_ROLE_KEY;if(!key){console.error('Falta SUPABASE_SERVICE_ROLE_KEY.');process.exit(2);}
 const base=viaBase(val('--via'),rest.includes('--prod-ok-from-isaac'));
 const out=await putArchiveDir(dir,prefix,{base,key});
 console.log(`R2 dir-archive/${prefix}/: ${out.length} archivos verificados (${(out.reduce((s,x)=>s+x.bytes,0)/1048576).toFixed(1)} MB gzip).`);
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)await main();
