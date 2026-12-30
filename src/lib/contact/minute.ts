import type {D1Database} from '../directory/d1/read';

// Every minute (cloudflare-worker.js): what was saved first in the encrypted base and Supabase does not have yet (first.ts; docs/infra/negocio-primero-d1.md). It looks only there, also with the
// variables off, so that nothing that was accepted is left behind. The rest is done by the application, which has the client of Supabase and the notices.
type Env={CONTACTO_D1?:D1Database;NEXT_PUBLIC_APP_URL?:string;PUSH_WORKER_SECRET?:string;CRON_SECRET?:string};
export async function runSealedWrites<E extends Env,C>(handle:(request:Request,env:E,ctx:C)=>Promise<Response>,env:E,ctx:C,now=Date.now()):Promise<'off'|'empty'|'done'>{
 if(!env.CONTACTO_D1)return'off';
 try{if(!(await env.CONTACTO_D1.prepare('select 1 x from sealed_writes where next_at<=?1 and lease<=?1 and parked=0 limit 1').bind(now).all()).results.length)return'empty';}
 catch(error){if(/no such table/i.test(String(error)))return'off';throw error;}
 const secret=env.PUSH_WORKER_SECRET||env.CRON_SECRET;if(!secret)throw new Error('sealed_not_configured');
 const response=await handle(new Request(`${(env.NEXT_PUBLIC_APP_URL||'https://contratacr.com').replace(/\/$/,'')}/api/internal/push/drain`,
  {method:'POST',headers:{Authorization:`Bearer ${secret}`,'Content-Type':'application/json'},body:JSON.stringify({sellados:true})}),env,ctx);
 if(!response.ok)throw new Error('sealed_failed');
 return'done';
}
