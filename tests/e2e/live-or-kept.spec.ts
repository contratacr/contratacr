import {test,expect} from 'playwright/test';
import {build} from 'esbuild';
import path from 'node:path';

// Owner 2026-12-22: after a deploy the database is slow for a minute and the boards showed «No pudimos cargar».
// The real module runs here with a small in-memory edge cache.
type LiveOrKept=<T>(key:string,read:()=>Promise<T>,o?:{toKeep?:(v:T)=>T})=>Promise<T>;
async function load():Promise<LiveOrKept>{
 const out=await build({entryPoints:[path.resolve('src/lib/edge-cache/live-or-kept.ts')],bundle:true,write:false,format:'cjs',platform:'node',tsconfig:path.resolve('tsconfig.json'),external:['@opennextjs/cloudflare'],
  plugins:[{name:'stubs',setup(b){b.onResolve({filter:/^server-only$/},()=>({path:'x',namespace:'empty'}));b.onResolve({filter:/supabase\/(admin|server)$/},()=>({path:'db',namespace:'empty'}));b.onLoad({filter:/.*/,namespace:'empty'},()=>({contents:'export const createAdminClient=()=>({});export const createPublicClient=()=>({});'}));}}]});
 const store=new Map<string,Response>(),url=(k:Request|string)=>typeof k==='string'?k:k.url;
 (globalThis as unknown as {caches:unknown}).caches={default:{match:async(k:Request)=>store.get(url(k))?.clone(),put:async(k:Request,r:Response)=>{store.set(url(k),r.clone());},delete:async(k:Request)=>store.delete(url(k))}};
 const m={exports:{} as Record<string,unknown>};
 new Function('module','exports','require',out.outputFiles[0]!.text)(m,m.exports,(await import('node:module')).createRequire(path.resolve('package.json')));
 return m.exports.liveOrKept as LiveOrKept;
}
const wait=(ms:number)=>new Promise(r=>setTimeout(r,ms));
test('a failed or slow read shows the last good list; the live one wins when it arrives',async()=>{
 const read=await load();
 expect(await read('a',async()=>[{id:1,phone:'8'}],{toKeep:rows=>rows.map(r=>({...r,phone:''}))})).toEqual([{id:1,phone:'8'}]);
 expect(await read<Array<{id:number;phone:string}>>('a',async()=>{throw new Error('down');})).toEqual([{id:1,phone:''}]);
 const t=Date.now();
 expect(await read('a',async()=>{await wait(6000);return [{id:2,phone:''}];})).toEqual([{id:1,phone:''}]);
 expect(Date.now()-t).toBeLessThan(3500);
 expect(await read('a',async()=>[{id:3,phone:''}])).toEqual([{id:3,phone:''}]);
});
test('with nothing kept it tries once more, and only then fails',async()=>{
 const read=await load();let n=0;
 expect(await read('b',async()=>{if(++n===1)throw new Error('down');return ['ok'];})).toEqual(['ok']);expect(n).toBe(2);
 await expect(read<string[]>('c',async()=>{throw new Error('down');})).rejects.toThrow('down');
});
