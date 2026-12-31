import {createServerClient} from '@supabase/ssr';
import {accountsFetch} from '@/lib/cuentas/puerta';
import type {NextRequest} from 'next/server';
import {hasAdminSessionMfa} from '@/lib/auth/admin-mfa-policy';
import {isSessionCookie} from '@/lib/session/cookie';
import {readProPermission,type ProPermission} from './permission-answer';
import {homeOf} from './core/place-today';
import {coreOn} from './core/switch';
import {proName} from './moved';
import {PRO_WS_COOKIE,PRO_WS_HEADERS,proKnownSignature,workspaceOwner,type TeamAnswer} from './workspace-gate';

// Everything a request to /api/pro asks about who makes it, in one question (docs/infra/pro-permiso-una-pregunta.md, section 9; migration 927). Off by default.
// The middleware asks it once and each check decides over that answer with the code it had: only the team (admin-gate.ts), the second step (api-mfa.ts) and the role in
// the business of another person (workspace-gate.ts). What the route needs of the account travels to it signed, in a header that only the middleware may set.
// `null`: ask as always. `lost`: it is not known whether the question arrived; the role in a business, which leaves a note, is not asked twice.
export type GateFacts={sub:string;claims:{aal?:unknown;amr?:unknown};person:ProPermission;/** The second step is not missing. */enough:boolean;team:TeamAnswer|null;business:ProPermission|null};

export const proGateOn=()=>process.env.PRO_PERMISSION_GATE==='1';
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const plain=(v:unknown):v is Record<string,unknown>=>typeof v==='object'&&v!==null&&!Array.isArray(v);

export async function askProGate(request:NextRequest,adminsOnly:boolean):Promise<GateFacts|'lost'|null>{
 const path=proName(request.nextUrl.pathname);
 if(!proGateOn()||!path.startsWith('/api/pro/')||!request.cookies.getAll().some(c=>isSessionCookie(c.name)))return null;
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL,anon=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,service=process.env.SUPABASE_SERVICE_ROLE_KEY;
 if(!url||!anon||!service)return null;
 let sub='',owner:string|null=null;
 try{
  const supabase=createServerClient(url,anon,{global:{fetch:accountsFetch()},cookies:{getAll:()=>request.cookies.getAll(),setAll:()=>{}}});
  const {data,error}=await supabase.auth.getClaims(),claims=error?null:data?.claims??null;
  if(!claims||typeof claims.sub!=='string'||!UUID.test(claims.sub))return null;
  sub=claims.sub;owner=workspaceOwner(path,request.cookies.get(PRO_WS_COOKIE)?.value,sub);
  // The role in a business that is in its object is asked there (workspace-gate.ts), and the rest as always. Also when it is not known where it is.
  if(owner&&coreOn()&&!['base','to_object'].includes(await homeOf(owner)??''))return null;
  const response=await fetch(url+'/rest/v1/rpc/pro_request_gate',{method:'POST',cache:'no-store',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},
   body:JSON.stringify({p_person:sub,p_owner:owner,p_method:request.method,p_path:path,p_second:claims.aal==='aal2',p_admin_step:hasAdminSessionMfa(claims),p_admins:adminsOnly})});
  // An error undid everything it did: asking as always is safe.
  if(!response.ok)return null;
  const said:unknown=await response.json();if(!plain(said)||said.on!==true)return null;
  const facts=readGate(said,sub,owner);
  return facts?{sub,claims,...facts}:owner?'lost':null;
 }catch{return owner?'lost':null;}
}
function readGate(said:Record<string,unknown>,sub:string,owner:string|null):Omit<GateFacts,'sub'|'claims'>|null{
 if(Object.keys(said).sort().join()!=='business,enough,on,person,team'||typeof said.enough!=='boolean')return null;
 const person=readProPermission(said.person,sub,false),team=said.team,allowed=plain(team)&&team.allowed===true;
 if(!person||team!==null&&(!owner||!plain(team)||typeof team.allowed!=='boolean'||allowed&&typeof team.role!=='string'))return null;
 const business=allowed?readProPermission(said.business,owner!,false):null;
 if(allowed?!business:said.business!==null)return null;
 return{person,enough:said.enough,team:team as TeamAnswer|null,business};
}

/** For the route: the account it works on, as it was answered in this same request. */
export async function carryProKnown(request:NextRequest,facts:GateFacts):Promise<void>{
 const text=btoa(JSON.stringify({at:Date.now(),person:facts.sub,known:facts.business??facts.person})),signature=await proKnownSignature(text);
 if(signature)request.headers.set(PRO_WS_HEADERS.known,`${text}.${signature}`);
}
