#!/usr/bin/env node
// Pro demo seed (2026-11-28). Fills a FICTITIOUS demo company (demo-pro@contratacr.test, «Ejemplo») with example
// data for every Houzz Pro section, through the same schemas and database writers (RPCs) the /api/pro routes use.
//   * target "test": only the test project (oqheayqqprpciqdvdaqo), only from the test branch in CI
//     (workflow supabase-migrations.yml, input pro_demo). The production ref is refused by name.
//   * target "local": only the loopback stack http://127.0.0.1:54321, never in CI.
// Dry run by default (reads and counts only); --apply writes. Idempotent: deterministic ids, upserts, "create if
// missing" checks, so a rerun leaves the same counts. Never creates outbox/notification/reminder rows and no contact
// has a real e-mail or phone, so nothing is delivered to anyone.
// Usage: NEXT_PUBLIC_SUPABASE_URL=… SUPABASE_SERVICE_ROLE_KEY=… PRO_DEMO_TEST_PASSWORD=… TARGET_ENV=test \
//   node scripts/pro/demo/seed-pro-demo.mjs test [--apply] [--only core,leads,…] [--anchor 2026-11-28]
//
// TARGET MODE (owner 2026-12-14): the same data seeded into an EXISTING account (Isaac's own), as the company
// «ContrataCR», for videos, photos and trying things out. TEST ONLY. Running it against production needs Isaac's
// explicit OK first, and this code refuses production anyway (guardedTarget accepts only test/local; the workflow too).
//   --target-email-env VAR   the account's e-mail is read from the environment variable VAR (in CI: the test
//                            Environment secret PRO_DEMO_TARGET_EMAIL). Never hardcoded, never printed.
//   --remove                 deletes what earlier target runs created for that account, and nothing else.
//   --create-fixture-owner   only for a fictitious @contratacr.test target: creates it if missing (self-check).
// Rules: the target account itself is never created, and its password, profile, metadata, Pro grant and public
// professional profile are never changed (a grant or a hidden professional row is added only when missing). Every id,
// code and token is namespaced by the account id (lib.mjs configureTarget). Team members and the portal client are
// fictitious accounts of this company only (…ccr<8 hex>@contratacr.test). The «marketplace» section (public job posts and
// requests) and the custom-domain request are not seeded in target mode. Settings the account already has (branding,
// accounting mapping, website) are kept. Each apply records what it created (ids it generated, rows that appeared in
// the account's pro_* tables during the run, settings rows that did not exist, workspace items, availability slots,
// stored files, fictitious accounts) in the private storage bucket pro-demo-seed; --remove deletes exactly that.
// Do not use the target account while a run is in progress (~5 min): rows it creates in that window are recorded too.
// The test database is refreshed from production from time to time (sync-production-to-test.yml): run again after it.
// Usage: … PRO_DEMO_TARGET_EMAIL=… node scripts/pro/demo/seed-pro-demo.mjs test --target-email-env PRO_DEMO_TARGET_EMAIL [--apply|--remove]
import {guardedTarget,adminClient,fail,configureTarget,RECORDED,DEMO_EMAIL} from './lib.mjs';
import {findUser,readGeneration,ownerTables,snapshot,snapshotDiff,signature,settingsRow,emptyManifest,mergeManifest,loadManifest,saveManifest,recordUploads,removeTarget} from './target.mjs';

// Order matters: team (custom roles) before planning; templates before finance; purchasing before time.
const SECTIONS=['core','team','client','operations','contacts','leads','marketing','templates','planning','schedule','logs','files','selections','client-side','design','purchasing','finance','time','reports','marketplace'];
// Public marketplace content (job posts, guided requests) is never seeded into a real account.
const TARGET_SKIP=new Set(['marketplace']);
const [target,...rest]=process.argv.slice(2);
if(target==='production')fail('production is refused (target mode needs Isaac\'s explicit OK and a code change).');
guardedTarget(target);
const apply=rest.includes('--apply'),remove=rest.includes('--remove');
const arg=name=>{const i=rest.indexOf(name);return i>=0?rest[i+1]:null;};
const onlyArg=arg('--only');
const only=onlyArg!==null?String(onlyArg||'').split(',').filter(Boolean):null;
if(only&&only.some(s=>!SECTIONS.includes(s)))fail(`unknown section; use ${SECTIONS.join(',')}`);
// Target mode anchors on today (Costa Rica): some writers refuse past dates (bid due dates, meeting times), so a fixed
// past anchor only works for the shared demo, whose rows already exist.
const crToday=()=>new Date(Date.now()-6*3600000).toISOString().slice(0,10);
let anchor=arg('--anchor')??'2026-11-28';
if(!/^\d{4}-\d{2}-\d{2}$/.test(anchor))fail('--anchor must be YYYY-MM-DD.');
const emailVar=arg('--target-email-env');
if(remove&&!emailVar)fail('--remove needs --target-email-env.');
if(remove&&apply)fail('use --apply or --remove, not both.');

const db=adminClient();
let targetInfo=null;
if(emailVar){
 if(!/^[A-Z][A-Z0-9_]*$/.test(emailVar))fail('--target-email-env must name an environment variable.');
 const email=(process.env[emailVar]||'').trim().toLowerCase();
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))fail(`${emailVar} is empty or not an e-mail address.`);
 if(email===DEMO_EMAIL)fail('the target is the shared demo account; run without --target-email-env.');
 let user=await findUser(db,email);
 if(!user&&rest.includes('--create-fixture-owner')&&email.endsWith('@contratacr.test')&&apply){
  const {data,error}=await db.auth.admin.createUser({email,password:crypto.randomUUID()+crypto.randomUUID(),email_confirm:true,user_metadata:{role:'professional',full_name:'Propietario de prueba',onboarding_completed:true,manual_test_account:'pro-demo-target-fixture'}});
  if(error)fail(`fixture owner: ${error.message}`);user=data.user;
  const {error:pe}=await db.from('profiles').upsert({id:user.id,email,full_name:'Propietario de prueba',role:'professional',is_provider:true,onboarding_completed:true,is_disabled:false,created_app_environment:'pro-demo-target'},{onConflict:'id'});
  if(pe)fail(`fixture owner profile: ${pe.message}`);
 }
 if(!user&&remove){console.log('nothing to remove: no such account on this project.');process.exit(0);}
 if(!user)fail(`no account with the e-mail in ${emailVar} on this project.`);
 const {data:profile,error}=await db.from('profiles').select('full_name,is_disabled').eq('id',user.id).maybeSingle();
 if(error||!profile)fail('the target account has no profile.');
 if(profile.is_disabled)fail('the target account is disabled.');
 // A record in progress keeps its generation; otherwise the next one after the last complete removal.
 const pending=await loadManifest(db,user.id);
 targetInfo=configureTarget({ownerId:user.id,ownerEmail:email,ownerName:String(profile.full_name||'').trim()||'Equipo ContrataCR',generation:pending?.generation??await readGeneration(db,user.id)});
 console.log(`target account ${user.id.slice(0,8)}… (company «ContrataCR»)`);
}
const log=(section,msg)=>console.log(`[${section}] ${msg}`);
// Target mode: the anchor day is fixed by the FIRST apply and kept in the record, so a rerun on another day replays
// the same dates (writers refuse a repeated action with a different payload).
const previousRecord=targetInfo?await loadManifest(db,targetInfo.ownerId):null;
if(targetInfo&&!arg('--anchor'))anchor=previousRecord?.anchor??crToday();

if(remove){
 const manifest=await loadManifest(db,targetInfo.ownerId);
 if(!manifest){console.log('nothing to remove: no record of a seed for this account.');process.exit(0);}
 const stats=await removeTarget(db,manifest,log);
 console.log(JSON.stringify({mode:'remove',rows:stats.rows,blocked:stats.blocked},null,1));
 if(stats.blocked.length)process.exitCode=1;
 process.exit();
}

const ctx={db,apply,anchor,target,owner:null,counts:{},log,created:{accounts:new Set(),singletons:new Set(),availability:new Set()}};
const uploads=[];let tables=null,before=null;
const who=async()=>({owner:targetInfo.ownerId,pro:(await db.from('professionals').select('id').eq('profile_id',targetInfo.ownerId).maybeSingle()).data?.id??null});
// Settings rows recorded by earlier runs and untouched since: this run may change them too, so their signature moves with it.
let untouched=[];
if(targetInfo&&apply){recordUploads(db,uploads);tables=await ownerTables();const w=await who();before=await snapshot(db,w,tables);
 for(const x of previousRecord?.singletons||[])if(x.seen!==undefined&&await signature(db,x,w)===x.seen)untouched.push(x);}
const results=[];
try{
 for(const name of SECTIONS){
  // core, team and client always run: every section builds on the accounts, the team grants and the client link.
  if(only&&!only.includes(name)&&!['core','team','client'].includes(name))continue;
  if(targetInfo&&TARGET_SKIP.has(name)){results.push([name,'skipped in target mode']);continue;}
  let mod;
  try{mod=await import(`./sections/${name}.mjs`);}catch(error){if(error?.code==='ERR_MODULE_NOT_FOUND'){results.push([name,'not implemented']);continue;}throw error;}
  if(name!=='core'&&!ctx.owner){results.push([name,'skipped: no demo account yet (run with --apply)']);continue;}
  // Sections are repeat-safe: a failure (often a timeout of the busy test database) gets one more try.
  let error=null;
  for(let attempt=1;attempt<=2;attempt++){try{await mod.seed(ctx);error=null;break;}catch(e){error=e;if(name==='core'||attempt===2)break;log(name,`failed (${e.message.slice(0,160)}), trying once more`);}}
  // Target mode: the ids generated so far are recorded after every section, so even a run that is killed (job
  // timeout) can be removed later.
  if(targetInfo&&apply){const old=await loadManifest(db,targetInfo.ownerId)??emptyManifest(targetInfo.ownerId,targetInfo.short);
   await saveManifest(db,{...mergeManifest(old,{uuids:[...RECORDED.uuids],tids:[...RECORDED.tids],accounts:[...ctx.created.accounts],availability:[...ctx.created.availability],uploads}),anchor:old.anchor??anchor,generation:targetInfo.generation});}
  if(!error)results.push([name,'ok']);
  else{results.push([name,`FAILED: ${error.message}`]);if(name==='core')break;}
 }
}finally{
 // Target mode: the record is saved even after a failure, so --remove can always undo a partial run.
 if(targetInfo&&apply){
  const now=await who(),after=await snapshot(db,now,tables);
  const {rows,singletons}=snapshotDiff(before,after,tables);
  for(const key of ctx.created.singletons){const [table,col]=key.split(':');singletons.push(await settingsRow(table,col));}
  // Each new settings row keeps the signature it has now: the removal deletes it only while it is unchanged.
  for(const x of singletons)x.seen=await signature(db,x,now);
  // In-app notices the seeded writers raised for this account must not reach its phone: drop their pending pushes now.
  const pushes=rows.notification_push_outbox?.ids||[];
  for(let i=0;i<pushes.length;i+=150)await db.from('notification_push_outbox').delete().eq('user_id',targetInfo.ownerId).eq('status','pending').in('id',pushes.slice(i,i+150));
  const run={uuids:[...RECORDED.uuids],tids:[...RECORDED.tids],rows,singletons,accounts:[...ctx.created.accounts],availability:[...ctx.created.availability],uploads};
  const old=await loadManifest(db,targetInfo.ownerId)??emptyManifest(targetInfo.ownerId,targetInfo.short);
  const merged=mergeManifest(old,run);
  for(const x of merged.singletons)if(untouched.some(u=>u.table===x.table&&u.col===x.col))x.seen=await signature(db,x,now);
  await saveManifest(db,{...merged,anchor:old.anchor??anchor,generation:targetInfo.generation});
  log('target',`record saved: ${Object.values(rows).reduce((n,r)=>n+r.ids.length,0)} new rows, ${run.singletons.length} settings rows, ${run.accounts.length} new accounts, ${uploads.length} files`);
 }
}
console.log(JSON.stringify({mode:apply?'apply':'dry-run',target,owner:targetInfo?`${ctx.owner?.slice(0,8)}…`:ctx.owner,counts:ctx.counts,sections:Object.fromEntries(results)},null,1));
if(results.some(([,r])=>r.startsWith('FAILED')))process.exitCode=1;
