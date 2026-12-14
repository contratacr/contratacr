// Pro demo seed (2026-11-28): shared guards and helpers. TEST or LOCAL LOOPBACK only, never production.
// All demo accounts and contacts are fictitious: @contratacr.test addresses (never deliverable), no phone numbers.
import crypto from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {createClient} from '@supabase/supabase-js';

export const TEST_REF='oqheayqqprpciqdvdaqo';
export const PRODUCTION_REF='kskueodxaksxvjrysouw';
export const LOCAL_URL='http://127.0.0.1:54321';
export let DEMO_EMAIL='demo-pro@contratacr.test';
// Public demo on test (owner 2026-12-10): a fictitious owner and company, never a real person's name.
export let DEMO_OWNER_NAME='Mauricio Solís Calderón';
export let DEMO_NAME='Solís Construcción y Remodelación';
// Line printed on the company's documents under its name (PDF headers).
export let COMPANY_CONTACT=DEMO_EMAIL;
export let COMPANY_DOC_LINE='Construcción, remodelación y mantenimiento · Valle Central';
// Company line (documents, website, branding).
export let COMPANY_TAGLINE='Construcción, remodelación y mantenimiento en el Valle Central';
// The ONE discreet demo marker (besides the reserved @contratacr.test addresses).
export let DEMO_MARKER='Cuenta de demostración del entorno de pruebas.';
// Fictitious accounts (reserved .test domain, confirmed through the admin API: no mail is ever sent).
// Passwords come from ONE secret, PRO_DEMO_TEST_PASSWORD: a JSON object {owner,gerencia,administracion,supervisor,diseno,lectura,cliente}.
export let ACCOUNTS=[
 {key:'owner',email:DEMO_EMAIL,name:DEMO_OWNER_NAME,kind:'owner'},
 {key:'gerencia',email:'daniela.araya.demo@contratacr.test',name:'Daniela Araya Castro',kind:'member',role:'Gerencia'},
 {key:'administracion',email:'pablo.jimenez.demo@contratacr.test',name:'Pablo Jiménez Rojas',kind:'member',role:'Administración'},
 {key:'supervisor',email:'esteban.vargas.demo@contratacr.test',name:'Esteban Vargas Solano',kind:'member',role:'Supervisor de obra'},
 {key:'diseno',email:'valeria.mora.demo@contratacr.test',name:'Valeria Mora Céspedes',kind:'member',role:'Diseño'},
 {key:'lectura',email:'kevin.chaves.demo@contratacr.test',name:'Kevin Chaves Ulate',kind:'member',role:'Solo lectura'},
 {key:'cliente',email:'gabriela.rojas.demo@contratacr.test',name:'Gabriela Rojas Vargas',kind:'client'},
];
/** Passwords by account key; a plain (non-JSON) value is the owner's password only. Never printed. */
export function demoPasswords(){
 const raw=(process.env.PRO_DEMO_TEST_PASSWORD||'').trim();if(!raw)return {};
 if(!raw.startsWith('{'))return {owner:raw};
 try{const v=JSON.parse(raw);return v&&typeof v==='object'?v:{};}catch{fail('PRO_DEMO_TEST_PASSWORD is not valid JSON.');}
}
export const ROOT=fileURLToPath(new URL('../../../',import.meta.url));
export const fail=message=>{console.error(`ABORTED: ${message}`);process.exit(2);};

/** Refuses anything but the test project (from the test branch in CI) or the local loopback stack (never in CI). */
export function guardedTarget(target){
 const url=(process.env.NEXT_PUBLIC_SUPABASE_URL||'').trim(),key=(process.env.SUPABASE_SERVICE_ROLE_KEY||'').trim();
 if(!url||!key)fail('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.');
 if(url.includes(PRODUCTION_REF)||key.includes(PRODUCTION_REF))fail('the target names the production project.');
 if(target==='test'){
  if(process.env.TARGET_ENV!=='test')fail('TARGET_ENV must be test.');
  if(process.env.GITHUB_ACTIONS&&process.env.GITHUB_REF!=='refs/heads/test')fail('run from the test branch.');
  let api;try{api=new URL(url);}catch{fail('invalid API URL.');}
  if(api.protocol!=='https:'||api.hostname.toLowerCase()!==`${TEST_REF}.supabase.co`||(api.pathname!=='/'&&api.pathname!==''))fail('the API URL is not the test project.');
  const parts=key.split('.');
  if(parts.length===3){let ref=null;try{ref=JSON.parse(Buffer.from(parts[1],'base64url').toString('utf8')).ref??null;}catch{/* opaque key */}
   if(ref&&ref!==TEST_REF)fail('the service key is not for the test project.');}
  return {target,url};
 }
 if(target==='local'){
  if(process.env.GITHUB_ACTIONS||process.env.CI)fail('local mode never runs in CI.');
  if(url!==LOCAL_URL)fail(`local mode only accepts ${LOCAL_URL}.`);
  return {target,url};
 }
 fail('target must be "test" or "local".');
}

export function adminClient(){
 return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL.trim(),process.env.SUPABASE_SERVICE_ROLE_KEY.trim(),{auth:{autoRefreshToken:false,persistSession:false}});
}

// ---- Target mode (2026-12-14, see seed-pro-demo.mjs): the same data seeded into an EXISTING account picked by e-mail.
// Every deterministic id, code and token is namespaced by that account's id, so its rows can never collide with the
// shared demo company or with the account's own data, and the removal deletes only ids this seed generated.
export let TARGET=null; // {ownerId,ownerEmail,ownerName,short} in target mode, null for the shared demo company.
let NS='';
/** Ids generated in this run (target mode records them for the removal manifest). */
export const RECORDED={uuids:new Set(),tids:new Set()};
/** Switches the module to target mode. Call before any section is imported or run. */
// generation: bumped by every complete removal, so a later seed never reuses an id a removed run left in history.
export function configureTarget({ownerId,ownerEmail,ownerName,generation=0}){
 const g=generation?`:g${generation}`:'';
 const short=crypto.createHash('sha256').update(`contratacr:pro-demo-target:${ownerId}${g}`).digest('hex').slice(0,8);
 TARGET={ownerId,ownerEmail,ownerName,short,generation};NS=`target:${ownerId}${g}:`;
 DEMO_EMAIL=ownerEmail;DEMO_OWNER_NAME=ownerName;DEMO_NAME='ContrataCR';
 COMPANY_CONTACT='www.contratacr.com';COMPANY_DOC_LINE='Remodelación, mantenimiento y servicios · Todo Costa Rica';
 COMPANY_TAGLINE='Remodelación, mantenimiento y servicios para hogares y negocios, con profesionales verificados';
 DEMO_MARKER='Datos de ejemplo del entorno de pruebas.';
 // Owner = the existing account (never created or changed). Team and client: fictitious accounts of THIS company only,
 // reserved .test addresses, so the shared demo company's accounts are never reused.
 ACCOUNTS=ACCOUNTS.map(a=>a.kind==='owner'?{...a,email:ownerEmail.toLowerCase(),name:ownerName,existing:true}
  :{...a,email:a.email.replace(/\.demo@contratacr\.test$/,`.ccr${short}@contratacr.test`)});
 return TARGET;
}
/** Seed text for hashes (codes, tokens): namespaced in target mode. */
export const seedKey=label=>`contratacr:pro-demo:v1:${NS}${label}`;
/** Owner's first name, for message and transcript texts. */
export const ownerFirstName=()=>String(DEMO_OWNER_NAME).trim().split(/\s+/)[0]||'Isaac';

/** Deterministic UUID for a demo key: reruns upsert the same rows. */
export function uuid(key){
 const h=crypto.createHash('sha256').update(seedKey(key)).digest('hex');
 const id=`${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;
 if(TARGET)RECORDED.uuids.add(id);
 return id;
}
/** Deterministic text id for workspace documents. */
export const tid=key=>{
 if(!TARGET)return `ejemplo-${key}`;
 const id=`ccr${TARGET.short}-${key}`;RECORDED.tids.add(id);return id;
};

export async function must(label,promise){
 const {data,error}=await promise;
 if(error)throw new Error(`${label}: ${error.message}${error.details?` (${error.details})`:''}${error.hint?` [${error.hint}]`:''}`);
 return data;
}

/** Compiles TypeScript app modules (schemas and validators the API uses) in memory. */
export function appModules(source){
 const require=createRequire(import.meta.url);
 const {buildSync}=require('esbuild');
 const out=buildSync({stdin:{contents:source,resolveDir:ROOT,loader:'ts'},bundle:true,write:false,platform:'node',format:'cjs',
  alias:{'server-only':`${ROOT}scripts/pro/demo/empty.cjs`},tsconfig:`${ROOT}tsconfig.json`,logLevel:'silent'});
 const mod={exports:{}};
 new Function('module','exports','require',out.outputFiles[0].text)(mod,mod.exports,require);
 return mod.exports;
}

/** Costa Rica wall time (UTC-6) for a date offset from the anchor day. */
export function crTime(anchor,dayOffset,hhmm){
 const base=new Date(`${anchor}T00:00:00-06:00`).getTime()+dayOffset*86400000;
 const day=new Date(base-6*3600000).toISOString().slice(0,10);
 return `${day}T${hhmm}:00-06:00`;
}
export function crDate(anchor,dayOffset){return crTime(anchor,dayOffset,'12:00').slice(0,10);}
