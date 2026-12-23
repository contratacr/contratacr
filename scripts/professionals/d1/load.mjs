// Shared by the tests of the professionals' copy (docs/infra/profesionales-d1.md): the local D1 and Postgres session of the
// directory's tests, on a throwaway database of its own. Nothing here reaches Cloudflare or a hosted database.
import {fileURLToPath} from 'node:url';
import {build} from 'esbuild';

process.env.D1_BENCH_DB??='d1_bench_prof';
if(!/^d1_bench/.test(process.env.D1_BENCH_DB))throw new Error('only a d1_bench database');
export const {benchDb,localD1,lit}=await import('../../directory/d1/load.mjs');
export const root=fileURLToPath(new URL('../../../',import.meta.url));
export async function loadSync(){
 const r=await build({stdin:{contents:"export * from './src/lib/professionals/d1/sync';export * from './src/lib/professionals/d1/read';",resolveDir:root,loader:'ts'},bundle:true,write:false,format:'esm',platform:'neutral',target:'es2022'});
 return import('data:text/javascript;base64,'+Buffer.from(r.outputFiles[0].text).toString('base64'));
}
const list=(v,type)=>'array(select jsonb_array_elements_text('+lit(v)+'::jsonb))::'+type+'[]';
/** The three functions of migration 793, as the Worker calls them. `bytes`: what they sent. */
export function benchRpc(pg){
 const rpc=async(name,a)=>{
  const sql={prof_sync_changes:()=>`prof_sync_changes(${list(a.p_done,'bigint')},${a.p_limit})`,prof_sync_rows:()=>`prof_sync_rows(${list(a.p_ids,'uuid')})`,prof_sync_list:()=>`prof_sync_list(${lit(a.p_after)}::uuid,${a.p_limit})`}[name]();
  const [text]=await pg.text('select public.'+sql);rpc.bytes+=Buffer.byteLength(text);rpc.calls++;return JSON.parse(text);
 };
 return Object.assign(rpc,{bytes:0,calls:0});
}
/** Runs the sync, a minute apart, until the copy is complete. */
export async function fill(code,db,rpc,source){
 for(let i=0;i<30;i++){
  const at=Date.now()+i*60_000,t=Date.now(),r=await code.syncProfessionalsCopy(db,rpc,source,()=>at+(Date.now()-t));
  if(r.reason)throw new Error(r.reason);
  if(r.complete)return i+1;
 }
 throw new Error('the copy did not complete');
}
