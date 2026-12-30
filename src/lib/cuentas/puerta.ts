import type {SupabaseClient} from '@supabase/supabase-js';

// The one place that decides where the accounts are (docs/infra/cuentas-d1.md, section 12). Every client of Supabase of the repository is made with accountsFetch, and what
// it asks to `/auth/v1` goes through here: to the accounts in D1, or to Supabase as always. A test fails if a client is made without it.
//  Server   ACCOUNTS_D1=1 and, in D1, `leads`: it is asked each time, so changing it there is enough to go back, without deploying.
//  Browser  it asks the site (/api/cuentas/v1), which answers, or says that Supabase leads (421) and then the browser goes there directly, as today.
// Off, neither asks anything new.
// What it asks to `/rest/v1` also goes through here, to the data that is saved in D1 (datos/puerta.ts), with a variable of its own.

export const DOOR='/api/cuentas/v1';
const BESIDE_MS=30_000,WAIT_MS=20_000;
let supabaseLeadsUntil=0;
/** Browser: the session of whoever comes back from a provider, while the code is being changed. */
let comingBack:string|null=null;

const doorOpen=()=>process.env.NEXT_PUBLIC_ACCOUNTS_DOOR==='1';
/** What follows `/auth/v1` in an address of the accounts of this project; null for the rest (data, files, realtime). */
function accountsPath(address:string):{path:string;query:string}|null{
 const base=process.env.NEXT_PUBLIC_SUPABASE_URL;if(!base||!address.includes('/auth/v1'))return null;
 const mine=`${base.replace(/\/+$/,'')}/auth/v1`,lan=typeof window!=='undefined'?`${window.location.origin}/__local_supabase/auth/v1`:null;
 const start=address.startsWith(mine)?mine:lan&&address.startsWith(lan)?lan:null;if(!start)return null;
 const rest=address.slice(start.length);if(rest&&!/^[/?]/.test(rest))return null;
 const at=rest.indexOf('?');return at<0?{path:rest||'/',query:''}:{path:rest.slice(0,at)||'/',query:rest.slice(at)};
}

/** `session`: in the server, the session that the browser has when it comes back from a provider: adding a way in is only for the one that asked. */
export function accountsFetch(next:typeof fetch=(i,o)=>fetch(i,o),session?:()=>string|null):typeof fetch{
 return async(input,init)=>{
  const asked=accountsPath(typeof input==='string'?input:input instanceof URL?input.href:input.url);
  if(!asked){
   // The areas that are saved in D1 (docs/infra/puerta-de-datos.md): only in the server and with the variable.
   if(typeof window==='undefined'&&process.env.DATA_DOOR_D1==='1')return await (await import('../datos/puerta')).responde(input,init,accountsFetch(next))??next(input,init);
   return next(input,init);
  }
  if(typeof window==='undefined'){
   if(process.env.ACCOUNTS_D1!=='1')return next(input,init);
   const request=new Request(input,init),{answerHere}=await import('./entorno');
   return await answerHere(request.clone(),asked.path,{inside:true,ip:null,session:session?.()??null})??next(input,init);
  }
  if(!doorOpen()||Date.now()<supabaseLeadsUntil)return next(input,init);
  // With the cookie of the route, which only says which browser this is. An answer that does not come is an error that supabase-js tries again.
  const headers=new Headers(init?.headers);if(comingBack)headers.set('x-ccr-session',comingBack);
  const answer=await fetch(`${DOOR}${asked.path}${asked.query}`,{...init,headers,credentials:'same-origin',cache:'no-store',signal:init?.signal??AbortSignal.timeout(WAIT_MS)});
  if(answer.status!==421)return answer;
  supabaseLeadsUntil=Date.now()+BESIDE_MS;
  return next(input,init);
 };
}

/** Server: an account that is being deleted leaves D1. Throws if it could not. */
export async function forgetAccount(person:string):Promise<void>{
 if(process.env.ACCOUNTS_D1==='1')await (await import('./entorno')).forgetHere(person);
}

/** For the client of the browser: going to Google or Apple is an address, not a request, so it is changed here. The site sends it on to Supabase if that is the one that leads. */
export function withAccountsDoor<C extends Pick<SupabaseClient,'auth'>>(client:C):C{
 const auth=client.auth as C['auth']&{ccrDoor?:true};
 if(!doorOpen()||auth.ccrDoor)return client;
 const go=auth.signInWithOAuth.bind(auth);auth.ccrDoor=true;
 auth.signInWithOAuth=async o=>{
  const r=await go({...o,options:{...o.options,skipBrowserRedirect:true}}),asked=r.data.url?accountsPath(r.data.url):null;
  if(r.error||!asked)return r;
  const url=`${window.location.origin}${DOOR}${asked.path}${asked.query}`;
  if(!o.options?.skipBrowserRedirect)window.location.assign(url);
  return {...r,data:{...r.data,url}} as typeof r;
 };
 const exchange=auth.exchangeCodeForSession.bind(auth);
 auth.exchangeCodeForSession=async code=>{
  comingBack=(await auth.getSession()).data.session?.access_token??null;
  try{return await exchange(code);}finally{comingBack=null;}
 };
 return client;
}
