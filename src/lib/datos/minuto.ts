// Every minute (cloudflare-worker.js): the notices of what the engine saved that were not given with the answer. The mirror and the trips are of the engine's own Worker.
type Env={DATOS?:{avisos():Promise<unknown[]>};DATA_DOOR_D1?:string;NEXT_PUBLIC_APP_URL?:string;PUSH_WORKER_SECRET?:string;CRON_SECRET?:string};
export async function runDataNotices<E extends Env,C>(handle:(request:Request,env:E,ctx:C)=>Promise<Response>,env:E,ctx:C):Promise<'off'|'empty'|'done'>{
 if(env.DATA_DOOR_D1!=='1'||!env.DATOS)return 'off';if(!(await env.DATOS.avisos()).length)return 'empty';
 const secret=env.PUSH_WORKER_SECRET||env.CRON_SECRET;if(!secret)throw new Error('datos_not_configured');
 const r=await handle(new Request(`${(env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').replace(/\/$/,'')}/api/internal/push/drain`,{method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({datos:true})}),env,ctx);
 if(!r.ok)throw new Error('datos_failed');return 'done';
}
