// Target mode of the Pro demo seed (2026-12-14): bookkeeping that makes seeding an EXISTING account reversible.
// Removal deletes only what the seed itself created, never the account's own data:
//   * ids the seed generated (lib.mjs uuid()/tid(), namespaced by the target account id, so they cannot collide);
//   * rows that appeared in the account's pro_* tables DURING a seed run (before/after snapshot of their ids);
//   * per-account singleton rows (no id column) that did not exist before the run;
//   * fictitious team/client accounts, workspace items, availability slots and storage files the run created.
// The record (manifest) is kept in the private storage bucket `pro-demo-seed`, one JSON file per target account.
import {must} from './lib.mjs';

const BUCKET='pro-demo-seed';
const OWNER_COLUMNS=['owner_id','user_id'];
// Never deleted as a whole: the workspace document is filtered item by item (it also holds the account's own data).
const NEVER_DELETE=new Set(['pro_workspaces']);
const CHUNK=150;

export function emptyManifest(ownerId,short){
 return {version:1,ownerId,short,uuids:[],tids:[],rows:{},singletons:[],accounts:[],availability:[],uploads:[]};
}

/** Tables (and their columns) exposed by PostgREST, from its OpenAPI description. */
export async function listTables(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL.trim().replace(/\/+$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
 const res=await fetch(`${url}/rest/v1/`,{headers:{apikey:key,Authorization:`Bearer ${key}`,Accept:'application/openapi+json'}});
 if(!res.ok)throw new Error(`schema read failed (${res.status})`);
 const spec=await res.json();
 return Object.entries(spec.definitions||{}).map(([name,def])=>({name,columns:Object.keys(def.properties||{})}));
}

/** pro_* tables with an owner column: {table:{col,hasId}}. */
export async function ownerTables(){
 const out={};
 for(const t of await listTables()){
  if(!t.name.startsWith('pro_'))continue;
  const col=OWNER_COLUMNS.find(c=>t.columns.includes(c));if(!col)continue;
  out[t.name]={col,hasId:t.columns.includes('id')};
 }
 return out;
}

/** {table:{ids:Set|null,count}} of the owner's rows in every owner table. Unreadable tables (views, grants) are skipped. */
export async function snapshot(db,ownerId,tables){
 const out={};
 for(const [name,{col,hasId}] of Object.entries(tables)){
  if(!hasId){const {count,error}=await db.from(name).select('*',{count:'exact',head:true}).eq(col,ownerId);if(!error)out[name]={ids:null,count:count??0};continue;}
  const ids=new Set();let failed=false;
  for(let from=0;;from+=1000){
   const {data,error}=await db.from(name).select('id').eq(col,ownerId).order('id').range(from,from+999);
   if(error){failed=true;break;}
   for(const r of data)ids.add(String(r.id));if(data.length<1000)break;
  }
  if(!failed)out[name]={ids,count:ids.size};
 }
 return out;
}

/** Rows created between two snapshots. */
export function snapshotDiff(before,after,tables){
 const rows={},singletons=[];
 for(const [name,a] of Object.entries(after)){
  const b=before[name];if(!b||NEVER_DELETE.has(name))continue;
  if(a.ids){const added=[...a.ids].filter(id=>!b.ids.has(id));if(added.length)rows[name]={col:tables[name].col,ids:added};}
  else if(b.count===0&&a.count>0)singletons.push(`${name}:${tables[name].col}`);
 }
 return {rows,singletons};
}

/** Union of an older manifest and this run's record. */
export function mergeManifest(old,run){
 const m=structuredClone(old);
 const union=(a,b)=>[...new Set([...(a||[]),...(b||[])])];
 for(const k of ['uuids','tids','singletons','accounts','availability'])m[k]=union(m[k],run[k]);
 m.uploads=[...new Map([...(m.uploads||[]),...(run.uploads||[])].map(u=>[`${u.bucket}/${u.path}`,u])).values()];
 for(const [t,r] of Object.entries(run.rows||{}))m.rows[t]={col:r.col,ids:union(m.rows[t]?.ids,r.ids)};
 return m;
}

export async function loadManifest(db,ownerId){
 const {data,error}=await db.storage.from(BUCKET).download(`${ownerId}.json`);
 if(error||!data)return null;
 return JSON.parse(await data.text());
}
export async function saveManifest(db,manifest){
 const {error:bucketError}=await db.storage.getBucket(BUCKET);
 if(bucketError){const {error}=await db.storage.createBucket(BUCKET,{public:false});if(error&&!/already exists/i.test(error.message))throw new Error(`manifest bucket: ${error.message}`);}
 const body=new Blob([JSON.stringify(manifest)],{type:'application/json'});
 const {error}=await db.storage.from(BUCKET).upload(`${manifest.ownerId}.json`,body,{upsert:true,contentType:'application/json'});
 if(error)throw new Error(`manifest save: ${error.message}`);
}

/** Wraps db.storage.from(bucket).upload so the run records every object it stores. */
export function recordUploads(db,uploads){
 const original=db.storage.from.bind(db.storage);
 db.storage.from=bucket=>{const api=original(bucket);const upload=api.upload.bind(api);
  api.upload=async(path,...rest)=>{const r=await upload(path,...rest);if(!r.error)uploads.push({bucket,path});return r;};return api;};
}

const chunks=list=>{const out=[];for(let i=0;i<list.length;i+=CHUNK)out.push(list.slice(i,i+CHUNK));return out;};

/** Deletes what the manifest lists. Several passes, because foreign keys may block a parent until its children go. */
export async function removeTarget(db,manifest,log){
 const owner=manifest.ownerId,prefix=`ccr${manifest.short}-`,stats={rows:0,blocked:[]};
 const all=await listTables();
 // Child tables without an owner column, reached through a seeded project id (work_id).
 const childTables=all.filter(t=>t.name.startsWith('pro_')&&!OWNER_COLUMNS.some(c=>t.columns.includes(c))&&t.columns.includes('work_id')).map(t=>t.name);
 const tids=manifest.tids||[];
 for(let pass=1;pass<=5;pass++){
  let deleted=0;const blocked=[];
  const del=async(label,query)=>{const {data,error}=await query.select('*');if(error){if(!['42P01','PGRST205','42703','PGRST204'].includes(error.code))blocked.push(`${label}: ${error.code||''} ${error.message}`);return;}deleted+=data?.length||0;};
  for(const [name,r] of Object.entries(manifest.rows||{}))for(const ids of chunks(r.ids))await del(name,db.from(name).delete().eq(r.col,owner).in('id',ids));
  for(const name of childTables)for(const ids of chunks(tids))await del(name,db.from(name).delete().in('work_id',ids));
  for(const s of manifest.singletons||[]){const [name,col]=s.split(':');await del(name,db.from(name).delete().eq(col,owner));}
  stats.rows+=deleted;stats.blocked=blocked;
  log('remove',`pass ${pass}: ${deleted} rows deleted${blocked.length?`, ${blocked.length} blocked`:''}`);
  if(!blocked.length||!deleted)break;
 }
 // Workspace document: drop only the seeded items (ids with this target's prefix) and the seeded availability slots.
 const ws=await must('workspace',db.from('pro_workspaces').select('document,revision').eq('user_id',owner).maybeSingle());
 if(ws?.document){
  const doc=structuredClone(ws.document),slots=new Set(manifest.availability||[]);let removed=0;
  for(const [key,list] of Object.entries(doc)){
   if(!Array.isArray(list))continue;
   const keep=list.filter(item=>!(item&&typeof item==='object'&&((typeof item.id==='string'&&item.id.startsWith(prefix))||(key==='availability'&&slots.has(item.start)))));
   removed+=list.length-keep.length;doc[key]=keep;
  }
  if(removed){await must('workspace save',db.rpc('pro_save_workspace',{p_user:owner,p_document:doc,p_revision:ws.revision}));log('remove',`workspace: ${removed} seeded items removed`);}
 }
 // Stored files the seed uploaded.
 const byBucket={};for(const u of manifest.uploads||[])(byBucket[u.bucket]??=[]).push(u.path);
 for(const [bucket,paths] of Object.entries(byBucket))for(const list of chunks(paths)){const {error}=await db.storage.from(bucket).remove(list);if(error)stats.blocked.push(`storage ${bucket}: ${error.message}`);}
 // Fictitious accounts this seed created (only those carrying its marker).
 for(const id of manifest.accounts||[]){
  const {data}=await db.auth.admin.getUserById(id);
  if(data?.user?.user_metadata?.manual_test_account!=='pro-demo-target'){stats.blocked.push(`account ${id.slice(0,8)}: marker missing, kept`);continue;}
  const {error}=await db.auth.admin.deleteUser(id);if(error)stats.blocked.push(`account ${id.slice(0,8)}: ${error.message}`);
 }
 if(!stats.blocked.length){await db.storage.from(BUCKET).remove([`${owner}.json`]);log('remove','manifest deleted');}
 else log('remove','manifest kept (something was blocked); fix and run the removal again');
 return stats;
}

export async function findUser(db,email){
 const want=email.trim().toLowerCase();
 for(let page=1;page<=50;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000});if(error)throw error;
  const u=data.users.find(x=>x.email?.toLowerCase()===want);if(u)return u;if(data.users.length<1000)return null;
 }
 return null;
}
