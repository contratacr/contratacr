// Pro demo HTTP verification (2026-11-28). READ ONLY: logs in as the fictitious demo accounts and proves, over plain
// HTTP against https://test.contratacr.com, that every Pro section loads and returns the seeded data
// (seed-pro-demo.mjs; projects ejemplo-p1..p10, clients ejemplo-c1..c12). Only GET requests, sequential, never prod.
//
//   NEXT_PUBLIC_SUPABASE_URL=https://oqheayqqprpciqdvdaqo.supabase.co NEXT_PUBLIC_SUPABASE_ANON_KEY=… \
//   PRO_DEMO_TEST_PASSWORD='{"owner":"…","gerencia":"…","cliente":"…",…}' \
//   node scripts/pro/demo/verify-demo-http.mjs https://test.contratacr.com
//
// Output: one line per check «OK|FAIL|EMPTY  name  status  count», then a JSON summary. Exit 1 when any check FAILs
// (EMPTY = loaded fine but no items; listed apart so the caller decides). Passwords, tokens and cookies are never printed.
import {pathToFileURL} from 'node:url';
import {TEST_REF,PRODUCTION_REF,ACCOUNTS,demoPasswords,fail,appModules,tid} from './lib.mjs';

const BASE='https://test.contratacr.com';
const COOKIE=`sb-${TEST_REF}-auth-token`;// supabase-js default storage key: sb-<project ref>-auth-token
const CHUNK=3180;// @supabase/ssr 0.12.7 utils/chunker.js MAX_CHUNK_SIZE
const WS_COOKIE='ccr_pro_ws';// PRO_WS_COOKIE, src/lib/pro/workspace-gate.ts
const DELAY_MS=Number(process.env.VERIFY_DELAY_MS||300);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));

// ---------- pure helpers (exported for offline tests) ----------
/** @supabase/ssr cookie(s) for a session: "base64-"+base64url(JSON), split into <name>.0, .1… above 3180 chars.
 * The value is pure base64url ASCII, so encodeURIComponent(value)===value and the plain slice matches createChunks. */
export function sessionCookies(session,name=COOKIE){
 const value='base64-'+Buffer.from(JSON.stringify(session),'utf8').toString('base64url');
 if(value.length<=CHUNK)return [{name,value}];
 const out=[];for(let i=0;i*CHUNK<value.length;i++)out.push({name:`${name}.${i}`,value:value.slice(i*CHUNK,(i+1)*CHUNK)});
 return out;
}
const at=(body,path)=>path.split('.').reduce((o,k)=>o?.[k],body);
/** How a check counts its items, always reported as `key` so the output can be audited:
 * - a path or a list of candidate paths ('items', ['plans','scans']): length of the FIRST one that is an array;
 * - {label,fn}: an explicit function (e.g. a single document → 1/0, a sum of nested arrays);
 * - nothing: `auto:` the top-level `items`, else the largest top-level array that is not reference data
 *   (catalog/stages/statuses/…, filled even without seeded rows). An object with no arrays counts 0, never its fields. */
export function countItems(body,how){
 if(how&&typeof how==='object'&&!Array.isArray(how))return {n:Number(how.fn(body))||0,key:how.label};
 if(how){for(const path of [how].flat()){const v=at(body,path);if(Array.isArray(v))return {n:v.length,key:path};}return {n:0,key:`${[how].flat().join('|')} (missing)`};}
 return genericCount(body);
}
const REFERENCE=new Set(['catalog','stages','statuses','types','tags','managers','filters','counts','fields','matrix','activities','people','changeStatuses','templates','history']);
export function genericCount(body){
 if(Array.isArray(body))return {n:body.length,key:'auto:[]'};
 if(!body||typeof body!=='object')return {n:0,key:'auto:none'};
 if(Array.isArray(body.items))return {n:body.items.length,key:'auto:items'};
 let best=null;for(const [k,v] of Object.entries(body))if(Array.isArray(v)&&!REFERENCE.has(k)&&(!best||v.length>best.n))best={n:v.length,key:'auto:'+k};
 return best??{n:0,key:'auto:none'};
}
/** Single document readers: present → 1. */
const one=(label,pick=b=>b)=>({label,fn:b=>{const v=pick(b);return v&&typeof v==='object'?1:0;}});
const sumOf=(label,path,inner)=>({label,fn:b=>(at(b,path)||[]).reduce((s,x)=>s+(inner(x)||0),0)});
/** Why a page that was expected to load did not, else null. dashboard/pro/loading.tsx streams a 200 first, so a later
 * redirect() / notFound() only shows inside the HTML: Next injects <meta id="__next-page-redirect" … url=…> for a
 * redirect and a bare <meta name="robots" content="noindex"> (plus the NEXT_HTTP_ERROR_FALLBACK;404 digest) for a
 * not-found (next/dist/server/app-render/make-get-server-inserted-html.js). Pro pages' own metadata says
 * "noindex, nofollow", which does not match the bare marker. */
export function pageProblem(status,location,html){
 if(status>=300&&status<400)return `redirected to ${location||'(no location)'}`;
 const s=html||'';
 const r=/__next-page-redirect[^>]*url=([^"'>]+)/i.exec(s)||/NEXT_REDIRECT;[a-z]+;([^;"\\]+)/i.exec(s);
 if(r)return `redirected to ${r[1]}`;
 if(/NEXT_HTTP_ERROR_FALLBACK;40[34]/.test(s)||/<meta name="robots" content="noindex"\s*\/?>/i.test(s))return 'streamed not-found / forbidden';
 if(/NEXT_NOT_FOUND/.test(s))return 'streamed not-found';
 return null;
}

// ---------- guards ----------
function guard(){
 const base=(process.argv[2]||'').replace(/\/+$/,'');
 if(base!==BASE)fail(`the base URL must be exactly ${BASE}.`);
 const url=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').trim().replace(/\/+$/,''),anon=(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'').trim();
 if(!url||!anon)fail('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY are required.');
 if(url.includes(PRODUCTION_REF)||anon.includes(PRODUCTION_REF))fail('the target names the production project.');
 if(url!==`https://${TEST_REF}.supabase.co`)fail('the API URL is not the test project.');
 const parts=anon.split('.');if(parts.length===3){let ref=null;try{ref=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8')).ref??null;}catch{/* opaque key */}
  if(ref&&ref!==TEST_REF)fail('the anon key is not for the test project.');}
 const passwords=demoPasswords();
 for(const k of ['owner','gerencia','cliente'])if(!passwords[k])fail(`PRO_DEMO_TEST_PASSWORD has no "${k}" password.`);
 return {url,anon,passwords};
}

// ---------- HTTP ----------
async function login(env,key){
 const account=ACCOUNTS.find(a=>a.key===key);
 const r=await fetch(`${env.url}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:env.anon,'content-type':'application/json'},
  body:JSON.stringify({email:account.email,password:env.passwords[key]})});
 const body=await r.json().catch(()=>null);
 if(!r.ok||!body?.access_token||!body?.user?.id)fail(`login failed for ${account.email} (HTTP ${r.status}).`);
 const session={...body,expires_at:body.expires_at??Math.floor(Date.now()/1000)+Number(body.expires_in||3600)};
 return {key,email:account.email,id:body.user.id,cookies:sessionCookies(session)};
}
/** A failure that a short test-database or auth stall explains: any 5xx, or a page sent to /login or to the Pro
 * denial target (requirePro answers both when getUser times out or a profile/grant read errors). Seen in run
 * 46357655460 right after the 8-minute seed and in a later local run: a burst of 20-30 s, then every read is fine. */
const MAX_RETRIED=2;// more checks than this needing a retry fails the run: the environment is not stable enough to trust
let retriedRequests=0;
const RETRY_MS=Number(process.env.VERIFY_RETRY_MS||15000);
function transient(r,page){
 if(typeof r.status==='number'&&r.status>=500)return true;
 return page&&/\/login\?redirect=|\/dashboard\/profesional\?tab=home/.test(pageProblem(r.status,r.location,r.text)||'');
}
/** Sequential GET with the browser-like headers the app expects; one retry after a 429, and one retry after
 * RETRY_MS for a transient failure (reported as `retried` so the output shows it; a second failure stays a FAIL). */
async function get(who,path,{page=false,actor=true,extraCookies=[]}={}){
 const cookie=[...who.cookies,...extraCookies].map(c=>`${c.name}=${c.value}`).join('; ');
 const headers={cookie,origin:BASE,referer:BASE+'/dashboard/pro','user-agent':'contratacr-pro-demo-verify/1','accept-language':'es',
  ...(page?{accept:'text/html','sec-fetch-dest':'document','sec-fetch-mode':'navigate'}:{accept:'application/json','sec-fetch-dest':'empty','sec-fetch-mode':'cors'}),
  ...(actor&&!page?{'x-pro-expected-actor':who.id}:{})};
 let retried=null,limited=false;
 for(;;){
  await sleep(DELAY_MS);
  const r=await fetch(BASE+path,{headers,redirect:'manual',signal:AbortSignal.timeout(45000)});
  if(r.status===429&&!limited){limited=true;await sleep(Math.min(30,Number(r.headers.get('retry-after'))||10)*1000);continue;}
  const text=await r.text();let json=null;if(!page){try{json=JSON.parse(text);}catch{/* not JSON */}}
  const out={status:r.status,location:r.headers.get('location'),text,json,retried};
  if(retried===null&&transient(out,page)){retriedRequests++;retried=`retried after ${r.status}${page&&pageProblem(r.status,out.location,text)?' '+pageProblem(r.status,out.location,text):''}`;await sleep(RETRY_MS);continue;}
  return out;
 }
}

// ---------- checks ----------
const results=[];
function record(state,name,status,count,query,note,key){
 results.push({state,name,status,count,key,query,...(note?{note}:{})});
 console.log(`${state.padEnd(5)}  ${name}  ${status}  ${count}  [${key}] ${query}${note?`  (${note})`:''}`);
}
/** Page: 200, no streamed redirect/not-found and, when given, a marker the server render must contain. */
async function checkPage(who,name,path,{extraCookies,mustContain}={}){
 try{const r=await get(who,path,{page:true,extraCookies});const problem=pageProblem(r.status,r.location,r.text);
  const why=(...notes)=>notes.filter(Boolean).join('; ')||undefined;
  if(r.status!==200||problem)record('FAIL',name,r.status,0,path,why(problem,r.retried),'page');
  else if(mustContain&&!r.text.includes(mustContain))record('FAIL',name,200,0,path,why(`HTML lacks ${JSON.stringify(mustContain)}`,r.retried),'page');
  else record('OK',name,200,1,path,why(r.retried),'page');
 }catch(e){record('FAIL',name,'ERR',0,path,String(e?.message||e).slice(0,120),'page');}
}
/** Data GET: 200 + JSON + count>0 → OK; 200 with zero items → EMPTY; anything else → FAIL.
 * A path with {W}/{C} is tried with ejemplo-p1/c1 first and ejemplo-p5/c5 when p1 has no items. */
async function checkApi(who,name,path,{count,extraCookies,save}={}){
 const variants=path.includes('{W}')?[['p1','c1'],['p5','c5']]:[[null,null]];
 let last=null;
 for(const [w,c] of variants){
  const q=w?path.replaceAll('{W}',encodeURIComponent(tid(w))).replaceAll('{C}',encodeURIComponent(tid(c))):path;
  let r;try{r=await get(who,q,{extraCookies});}catch(e){last={state:'FAIL',status:'ERR',n:0,key:'-',q,note:String(e?.message||e).slice(0,120)};break;}
  if(r.status!==200||r.json===null){last={state:'FAIL',status:r.status,n:0,key:'-',q,note:[r.json?.error?String(r.json.error).slice(0,120):r.location?`redirect ${r.location}`:null,r.retried].filter(Boolean).join('; ')||undefined};break;}
  const {n,key}=countItems(r.json,count);last={state:n>0?'OK':'EMPTY',status:200,n,key,q,note:r.retried||undefined};
  if(n>0){save?.(r.json);break;}
 }
 record(last.state,name,last.status,last.n,last.q,last.note,last.key);
 return last;
}

async function main(){
 const env=guard();
 // Hub tabs and job sections straight from the app sources (same lists the sidebar and the job router use).
 const {proHubGroups,JOB_SECTIONS}=appModules(`export {proHubGroups} from '@/lib/pro/hub-sections';export {JOB_SECTIONS} from '@/lib/pro/job-route';`);
 const tabs=new Map();for(const g of proHubGroups(false,true,null))for(const i of g.items)if(i.tab){const qs=new URLSearchParams({tab:i.tab,...(i.extra||{})}).toString();tabs.set(qs,i.key);}

 const owner=await login(env,'owner');
 console.log(`owner ${owner.email} id=${owner.id}`);
 const access=await checkApi(owner,'access','/api/pro/access',{count:one('enabled',b=>b?.enabled===true?b:null)});
 if(access.status===404)fail('GET /api/pro/access answered 404: PRO_ENABLED is off on this deployment.');
 await checkPage(owner,'page /dashboard/pro','/dashboard/pro');
 for(const [qs,key] of tabs)await checkPage(owner,`page tab ${key}`,`/dashboard/pro?${qs}`);
 await checkPage(owner,'page equipo','/dashboard/pro/equipo');
 // The job id is in the server-rendered tree of every job page (a wrong id streams the not-found page instead).
 for(const s of JOB_SECTIONS)await checkPage(owner,`page job p1 ${s}`,`/dashboard/pro/trabajo/${tid('p1')}${s==='summary'?'':'/'+s}`,{mustContain:tid('p1')});

 // Ranges used by date-scoped readers (Costa Rica day, UTC-6).
 const today=new Date(Date.now()-6*3600000).toISOString().slice(0,10),past=new Date(Date.now()-6*3600000-180*86400000).toISOString().slice(0,10);
 const ids={};
 // [name, query (the UI's own parameters; {W}/{C} = ejemplo-p1/c1, then p5/c5), count rule]
 const api=[
  ['workspace','/api/pro/workspace',{count:{label:'document.work+clients',fn:b=>(b.document?.work?.length||0)+(b.document?.clients?.length||0)}}],
  ['projects (list)','/api/pro/projects?status=active',{count:'items'}],
  ['projects hub','/api/pro/projects-hub',{count:'items'}],
  ['lead center','/api/pro/lead-center?view=list',{count:'items'}],
  ['lead pipeline settings','/api/pro/lead-pipeline?view=settings',{count:'stages'}],// stage settings: always 6..18 by design
  ['lead pipeline forecast','/api/pro/lead-pipeline?view=forecast',{count:sumOf('sum stages[].count','stages',x=>x.count)}],
  ['lead board','/api/pro/lead-board?view=board&hideLost=0',{count:sumOf('sum columns[].items','columns',x=>x.items?.length)}],
  ['client contacts','/api/pro/client-contacts?view=read',{count:{label:'tagCounts+merges+imports+duplicates',fn:b=>['tagCounts','merges','imports','duplicates'].reduce((n,k)=>n+(b[k]?.length||0),0)}}],
  ['client custom fields','/api/pro/client-contacts/fields?view=fields',{count:'fields'}],
  ['client extras c1','/api/pro/client-contacts/fields?view=extras&clientId='+tid('c1'),{count:{label:'values+channels',fn:b=>(b.values?.length||0)+(b.channels?.length||0)}}],
  ['company vendors','/api/pro/company-vendors?view=list',{count:'items'}],
  ['project details','/api/pro/project-details?view=detail&workId={W}',{count:one('project',b=>b.project)}],
  ['project notes','/api/pro/project-notes?view=list&workId={W}',{count:{label:'items+pinned',fn:b=>(b.items?.length||0)+(b.pinned?.length||0)}}],
  ['project schedule (gantt)','/api/pro/project-schedule?workId={W}',{count:['tasks','phases']}],
  ['work schedule','/api/pro/work-schedule?workId={W}',{count:'items'}],
  ['work tasks','/api/pro/work-tasks?workId={W}&status=all',{count:'items'}],
  ['task center','/api/pro/task-center?status=all',{count:'items'}],
  ['punch list','/api/pro/work-punchlist?workId={W}',{count:'items'}],
  ['daily logs','/api/pro/daily-logs?view=list&workId={W}',{count:'items'}],
  ['updates','/api/pro/work-updates?workId={W}',{count:'items'}],
  ['company files','/api/pro/company-files?view=list&scope=all',{count:'items'}],
  ['work files','/api/pro/work-files?workId={W}',{count:['items','files']}],
  ['selections','/api/pro/selections?workId={W}',{count:'items'}],
  ['allowances','/api/pro/allowances?workId={W}',{count:'items'}],
  ['mood boards','/api/pro/mood-boards?workId={W}',{count:'items'}],
  ['floor plans','/api/pro/floor-plans?workId={W}',{count:{label:'plans+scans',fn:b=>(b.plans?.length||0)+(b.scans?.length||0)}}],
  // The seeded takeoff plan belongs to ejemplo-p3, the commercial unit (sections/design.mjs, TK.work).
  ['takeoffs','/api/pro/takeoffs?workId='+tid('p3'),{count:{label:'plans+measurements',fn:b=>(b.plans?.length||0)+(b.measurements?.length||0)}}],
  ['contracts','/api/pro/contracts?workId={W}',{count:'items'}],
  ['change orders','/api/pro/work-changes?workId={W}',{count:'items'}],
  // The drafts list answers {rows,nextCursor} (src/app/api/pro/invoice-drafts/route.ts), not items.
  ['invoice drafts','/api/pro/invoice-drafts',{count:'rows',save:b=>{ids.drafts=(b.rows||[]).map(x=>x?.id).filter(x=>typeof x==='string');}}],
  ['payments overview','/api/pro/payment-overview',{count:'items'}],
  ['credits and retainers','/api/pro/credits-retainers?workId={W}',{count:'items'}],
  ['expenses','/api/pro/expenses?kind=expenses&q=&after=&archived=0',{count:'items'}],
  ['suppliers (expenses)','/api/pro/expenses?kind=suppliers&q=&after=&archived=0',{count:'items'}],
  ['work costs','/api/pro/work-costs?clientId={C}&workId={W}',{count:['items','entries']}],
  // The overview is a summary document (no arrays): count its budget codes (the seeded cost codes of the job).
  ['budget','/api/pro/work-budget?view=overview&workId={W}',{count:{label:'codeCount',fn:b=>b.codeCount}}],
  ['time tracking',`/api/pro/time-tracking?workId={W}&from=${past}&to=${today}`,{count:'entries'}],
  ['purchase orders','/api/pro/purchase-orders?workId={W}',{count:'items'}],
  ['bids','/api/pro/bids?view=list&workId={W}',{count:'items'}],
  ['catalog products','/api/pro/catalog?kind=products&q=&filter=all&after=&itemType=all',{count:'items'}],
  ['catalog clients','/api/pro/catalog?kind=clients&q=&filter=all&after=',{count:'items'}],
  ['schedule templates','/api/pro/schedule-templates?view=list&status=active&q=',{count:'items'}],
  ['task templates','/api/pro/task-templates?view=list&status=active&q=',{count:'items'}],
  ['service packages','/api/pro/service-packages?filter=active',{count:'items'}],
  ['saved reports','/api/pro/saved-reports',{count:'reports'}],
  ['team roles','/api/pro/team-roles?view=me',{count:'members'}],
  ['notifications','/api/pro/notifications?view=all',{count:'items'}],
  // A settings document: delivery is a string (stored_not_sent) and revision>0 once the seed saved the switches
  // (operations.mjs: in-app on, e-mail and WhatsApp off on purpose, so the demo never sends anything).
  ['notification settings','/api/pro/notification-channels',{count:{label:'revision>0',fn:b=>typeof b?.delivery==='string'&&Number(b.revision)>0?1:0}}],
  ['marketing','/api/pro/marketing',{count:['campaigns','lists','rows','items']}],
  ['contact form','/api/pro/contact-form',{count:one('form',b=>b.form)}],
  ['client dashboard (owner)','/api/pro/client-dashboard?workId={W}',{count:one('dashboard')}],// a settings document
 ];
 for(const [name,path,opts] of api)await checkApi(owner,name,path,opts);
 // Payments of a draft: the newest drafts are still unpaid, so read drafts in list order until one shows a payment.
 if(ids.drafts?.length){
  let shown=null;
  for(const id of ids.drafts){const r=await get(owner,'/api/pro/invoice-payments?id='+encodeURIComponent(id));
   if(r.status!==200||r.json===null){shown={state:'FAIL',status:r.status,n:0,id,note:r.json?.error?String(r.json.error).slice(0,120):undefined};break;}
   const n=r.json.items?.length||0;shown={state:n>0?'OK':'EMPTY',status:200,n,id,note:r.retried||undefined};if(n>0)break;}
  record(shown.state,'invoice payments',shown.status,shown.n,'/api/pro/invoice-payments?id='+shown.id,shown.note,'items');
 }else record('EMPTY','invoice payments','-',0,'/api/pro/invoice-payments?id=<draft>','no invoice draft to read','-');

 // Team member (Gerencia) working in the owner's company: workspace cookie = owner id; the gate maps the
 // expected-actor header of the member to the owner.
 const member=await login(env,'gerencia');
 console.log(`member ${member.email} id=${member.id}`);
 const ws=[{name:WS_COOKIE,value:owner.id}];
 // The member's own view must list a membership in the owner's company.
 await checkApi(member,'member team roles','/api/pro/team-roles?view=me',{count:{label:'memberships[ownerId=owner]',fn:b=>(b.memberships||[]).filter(m=>m.ownerId===owner.id).length+(b.workspace?.ownerId===owner.id?1:0)}});
 await checkPage(member,'member page /dashboard/pro','/dashboard/pro',{extraCookies:ws});
 await checkApi(member,'member project details','/api/pro/project-details?view=detail&workId={W}',{extraCookies:ws,count:one('project',b=>b.project)});
 await checkApi(member,'member projects hub','/api/pro/projects-hub',{extraCookies:ws,count:'items'});

 // Client: her confirmed request linked to p1 (appointment-requests?view=client), then her project page and readers.
 const client=await login(env,'cliente');
 console.log(`client ${client.email} id=${client.id}`);
 let requestId=null;
 await checkApi(client,'client requests','/api/pro/appointment-requests?view=client',{count:'items',save:b=>{requestId=(b.items||[]).find(i=>i.workId===tid('p1'))?.id??null;}});
 if(requestId){
  await checkPage(client,'client page mi-proyecto p1',`/dashboard/mi-proyecto/${requestId}`);
  await checkApi(client,'client project overview',`/api/pro/client-project-overview?requestId=${requestId}`,{count:{label:'visible',fn:b=>b.visible===true?1:0}});
  await checkApi(client,'client dashboard',`/api/pro/client-dashboard?requestId=${requestId}`,{count:one('dashboard')});
  await checkApi(client,'client updates',`/api/pro/work-updates?requestId=${requestId}`,{count:'items'});
 }else record('FAIL','client request for p1','-',0,'/api/pro/appointment-requests?view=client','no request linked to ejemplo-p1','items[workId=ejemplo-p1]');

 const failed=results.filter(r=>r.state==='FAIL'),empty=results.filter(r=>r.state==='EMPTY');
 console.log(JSON.stringify({base:BASE,accounts:{owner:owner.id,gerencia:member.id,cliente:client.id},total:results.length,
  ok:results.length-failed.length-empty.length,fail:failed.map(r=>({name:r.name,status:r.status,query:r.query,note:r.note})),
  empty:empty.map(r=>({name:r.name,key:r.key,query:r.query})),retried:results.filter(r=>/retried after/.test(r.note||'')).map(r=>({name:r.name,state:r.state,note:r.note})),checks:results.map(r=>({state:r.state,name:r.name,status:r.status,count:r.count,key:r.key}))},null,1));
 if(retriedRequests)console.log(`::warning::${retriedRequests} check(s) needed a retry (allowed: ${MAX_RETRIED}); see "retried after" above.`);
 if(retriedRequests>MAX_RETRIED)console.log(`FAIL   too many retries: ${retriedRequests} > ${MAX_RETRIED}`);
 process.exit(failed.length||retriedRequests>MAX_RETRIED?1:0);
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href)main().catch(e=>fail(String(e?.message||e)));
