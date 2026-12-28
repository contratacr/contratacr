import {compare as bcryptCompare,hash as bcryptHash} from 'bcryptjs';
import type {Caller,Deps} from './base';
import {mirror} from './espejo';
import {leads,serve} from './servidor';
import {secretsOf,socialOf,type AccountsEnv} from './secretos';

// The accounts server with what this Worker has. Only puerta.ts and the route of the site load it.

/** The Worker, without the package of the adapter: the middleware would carry all of it (as in session-copy.ts). */
const worker=()=>(globalThis as Record<symbol,unknown>)[Symbol.for('__cloudflare-context__')] as {env?:AccountsEnv;ctx?:{waitUntil(p:Promise<unknown>):void}}|undefined;

/** The same number of rounds as the passwords there are: going back, Supabase takes them. */
const ROUNDS=10;
export const matches=(plain:string,hash:string)=>bcryptCompare(plain,hash.replace(/^\$2y\$/,'$2b$'));
const hash=async(plain:string)=>(await bcryptHash(plain,ROUNDS)).replace(/^\$2b\$/,'$2a$');

/** What only the route of the site needs: without it the middleware does not carry the e-mails nor the pictures. */
export type Extras={letter:(l:Parameters<Deps['letter']>[0],site:string,resend:string|undefined)=>Promise<boolean>;draw:Deps['draw']};
const NONE:Extras={letter:async()=>false,draw:async()=>{throw new Error('accounts: only the route draws');}};

async function depsOf(env:AccountsEnv,extras:Extras,ctx?:{waitUntil(p:Promise<unknown>):void}):Promise<Deps>{
 const s=await secretsOf(env),site=new URL(env.NEXT_PUBLIC_APP_URL!).origin,url=env.NEXT_PUBLIC_SUPABASE_URL!.replace(/\/+$/,''),service=env.SUPABASE_SERVICE_ROLE_KEY??'',now=()=>Date.now(),fetcher:typeof fetch=(i,o)=>fetch(i,o),db=env.CUENTAS_D1!;
 return {db,keys:s.keys,sign:s.written.sign,accept:s.written.accept??[],issuer:`${url}/auth/v1`,site,origins:(env.ACCOUNTS_ORIGINS??'').split(/\s+/).filter(Boolean),here:(env.ACCOUNTS_HERE||`${site}/api/cuentas/v1`).replace(/\/+$/,''),
  social:name=>socialOf(s,name,fetcher,now()),matches,hash,service,fetcher,now,
  letter:l=>extras.letter(l,site,s.written.resend),draw:extras.draw,
  mirror:person=>mirror({db,keys:s.keys,url,service,fetcher,now},person),
  later:async work=>{const p=work().catch(()=>{});if(ctx?.waitUntil)ctx.waitUntil(p);else await p;}};
}

/** Null: Supabase leads, and whoever asks goes on to it. */
export async function answerHere(request:Request,path:string,caller:Caller,extras:Extras=NONE):Promise<Response|null>{
 const w=worker(),env={...process.env,...w?.env} as AccountsEnv;
 const down=()=>new Response(JSON.stringify({code:503,error_code:'unexpected_failure',msg:'The accounts are not available right now'}),{status:503,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
 // Without knowing who leads nobody is let in, and nobody loses the session either: a 503 is "could not check".
 try{
  if(!env.CUENTAS_D1)throw new Error('accounts: no base');
  if(!await leads(env.CUENTAS_D1))return null;
  return await serve(await depsOf(env,extras,w?.ctx),request,path,caller);
 }catch(e){console.error('[cuentas] unavailable',e instanceof Error?e.name:'failed');return down();}
}
