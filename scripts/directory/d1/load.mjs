// Shared by the D1 tests: the copy's own code (bundled), an empty local D1 (workerd, the same limits as Cloudflare) and the
// readers of the local Postgres database d1_bench. Nothing here reaches Cloudflare or a hosted database.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {readFileSync,readdirSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';
import {getPlatformProxy} from 'wrangler';

const root=fileURLToPath(new URL('../../../',import.meta.url));
export async function loadCode(){
 const r=await build({stdin:{contents:"export * from './src/lib/directory/d1/encode';export * from './src/lib/directory/d1/read';export * from './src/lib/directory/d1/sync';export * from './src/lib/directory/d1/pages';export * from './src/lib/directory/d1/pages-store';export * from './src/lib/directory/near-core';",resolveDir:root,loader:'ts'},
  bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022',define:{'process.env.NODE_ENV':'"test"'},banner:{js:'globalThis.process??={env:{}};'}});
 return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
}
export async function localD1(persist){
 // No env files, no remote bindings: local only.
 const proxy=await getPlatformProxy({configPath:root+'cloudflare/d1/directorio/wrangler.jsonc',envFiles:[],remoteBindings:false,persist:persist?{path:persist}:false});
 const db=proxy.env.DIRECTORIO_D1_TEST,dir=root+'cloudflare/d1/directorio/migrations/';
 const ready=await db.prepare("select count(*) n from sqlite_master where name='place'").first('n');
 if(!ready)for(const f of readdirSync(dir).filter(x=>x.endsWith('.sql')).sort()){
  const statements=readFileSync(dir+f,'utf8').replace(/--.*$/gm,'').split(/;\s*\n/).map(x=>x.trim()).filter(Boolean);
  await db.batch(statements.map(s=>db.prepare(s)));
 }
 return {db,close:()=>proxy.dispose()};
}

const END='~~end~~';
/** One psql session inside the container of the local stack, on the throwaway database and nothing else. */
export function benchDb(){
 const container=process.env.D1_BENCH_CONTAINER??'supabase_db_contratacr-local';
 const child=spawn('docker',['exec','-i',container,'psql','-U','postgres','-d',process.env.D1_BENCH_DB??'d1_bench','-X','-q','-A','-t'],{stdio:['pipe','pipe','pipe']});
 let waiting=null,lines=[],problem='';
 child.stderr.on('data',d=>{problem+=d;});
 createInterface({input:child.stdout}).on('line',l=>{
  if(l!==END){lines.push(l);return;}
  const w=waiting,out=lines;waiting=null;lines=[];
  const e=problem;problem='';
  if(/ERROR|FATAL/.test(e)||!out.length)w.reject(new Error(e.split('\n')[0]||'no answer'));else w.resolve(out);
 });
 /** One statement; its rows as text. One at a time. */
 const text=sql=>new Promise((resolve,reject)=>{
  if(waiting){reject(new Error('one query at a time'));return;}
  waiting={resolve,reject};child.stdin.write(sql+';\n\\echo '+END+'\n');
 });
 return {text,json:async sql=>JSON.parse((await text(sql))[0]),end:()=>child.stdin.end()};
}
const TAG='$lit$';
export const lit=v=>v==null?'null':typeof v==='number'?String(v):TAG+(typeof v==='string'?v:JSON.stringify(v))+TAG;
const array=(v,type)=>'array(select jsonb_array_elements_text('+lit(v)+'::jsonb))::'+type+'[]';
export const benchRpc=c=>(name,a)=>{
 if(name==='dir_sync_changes')return c.json('select public.dir_sync_changes('+array(a.p_done,'bigint')+','+a.p_limit+')');
 if(name==='dir_sync_slugs')return c.json('select public.dir_sync_slugs('+lit(a.p_after)+'::uuid,'+a.p_limit+')');
 if(name==='dir_sync_pages')return c.json('select public.dir_sync_pages('+array(a.p_slugs,'text')+')');
 return c.json('select public.dir_sync_places('+array(a.p_slugs,'text')+')');
};
export const SOURCE='local-bench';
