// Target mode of the Pro demo seed (2026-12-14): bookkeeping that makes seeding an EXISTING account reversible.
// Removal deletes only what the seed itself created, never the account's own data:
//   * rows that appeared DURING a seed run in the account's pro_* tables, its in-app notices and push queue, and the
//     quotes of its professional profile (before/after snapshot of their id or action_id);
//   * rows of any pro_* table tied to a seeded project or document id (work_id in the namespaced tid() ids);
//   * one-per-account settings rows that did not exist before the run, and only while they are unchanged since
//     (revision/updated_at signature), so a setting the person edited afterwards is kept;
//   * fictitious team/client accounts, workspace items, availability slots and storage files the run created.
// The record (manifest) is kept in the private storage bucket `pro-demo-seed`, one JSON file per target account.
import {must,TEST_REF,PRODUCTION_REF} from './lib.mjs';

const BUCKET='pro-demo-seed';
const OWNER_COLUMNS=['owner_id','user_id'];
// Never deleted as a whole: the workspace document is filtered item by item (it also holds the account's own data).
const NEVER_DELETE=new Set(['pro_workspaces']);
// Outside pro_*: tables the seeded writers and their triggers reach for this account.
const EXTRA={notifications:{col:'user_id',by:'owner'},notification_push_outbox:{col:'user_id',by:'owner'},quotes:{col:'professional_id',by:'pro'}};
const CHUNK=150;

export function emptyManifest(ownerId,short){
 return {version:2,ownerId,short,uuids:[],tids:[],rows:{},singletons:[],accounts:[],availability:[],uploads:[]};
}

/** Tables (and their columns) exposed by PostgREST, from its OpenAPI description. */
export async function listTables(){
 const url=process.env.NEXT_PUBLIC_SUPABASE_URL.trim().replace(/\/+$/,''),key=process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
 const res=await fetch(`${url}/rest/v1/`,{headers:{apikey:key,Authorization:`Bearer ${key}`,Accept:'application/openapi+json'}});
 if(!res.ok)throw new Error(`schema read failed (${res.status})`);
 const spec=await res.json();
 return Object.entries(spec.definitions||{}).map(([name,def])=>({name,columns:Object.keys(def.properties||{})}));
}
const describe=(t,col,by)=>({col,by,key:t.columns.includes('id')?'id':t.columns.includes('action_id')?'action_id':null,work:t.columns.includes('work_id'),
 sig:t.columns.includes('revision')?'revision':t.columns.includes('updated_at')?'updated_at':null});

/** Tables the snapshot watches: {table:{col,by:'owner'|'pro',key,work,sig}}. */
export async function ownerTables(){
 const out={};
 for(const t of await listTables()){
  if(EXTRA[t.name]&&t.columns.includes(EXTRA[t.name].col)){out[t.name]=describe(t,EXTRA[t.name].col,EXTRA[t.name].by);continue;}
  if(!t.name.startsWith('pro_'))continue;
  const col=OWNER_COLUMNS.find(c=>t.columns.includes(c));if(!col)continue;
  out[t.name]=describe(t,col,'owner');
 }
 return out;
}

/** {table:{keys:Set|null,count}} of the account's rows. who = {owner, pro}; a missing value reads as no rows. */
export async function snapshot(db,who,tables){
 const out={};
 for(const [name,t] of Object.entries(tables)){
  const value=who[t.by];
  if(!value){out[name]={keys:t.key?new Set():null,count:0};continue;}
  if(!t.key){const {count,error}=await db.from(name).select('*',{count:'exact',head:true}).eq(t.col,value);if(!error)out[name]={keys:null,count:count??0};continue;}
  const keys=new Set();let failed=false;
  for(let from=0;;from+=1000){
   const {data,error}=await db.from(name).select(t.key).eq(t.col,value).order(t.key).range(from,from+999);
   if(error){failed=true;break;}
   for(const r of data)keys.add(String(r[t.key]));if(data.length<1000)break;
  }
  if(!failed)out[name]={keys,count:keys.size};
 }
 return out;
}

/** Rows created between two snapshots. Keyless tables tied to a project are left to the work_id removal. */
export function snapshotDiff(before,after,tables){
 const rows={},singletons=[];
 for(const [name,a] of Object.entries(after)){
  const b=before[name],t=tables[name];if(!b||NEVER_DELETE.has(name))continue;
  if(a.keys){const added=[...a.keys].filter(k=>!b.keys.has(k));if(added.length)rows[name]={col:t.col,by:t.by,key:t.key,ids:added};}
  else if(!t.work&&b.count===0&&a.count>0)singletons.push({table:name,col:t.col,by:t.by,sig:t.sig});
 }
 return {rows,singletons};
}

/** A settings row created by the seed itself (core: Pro grant, hidden professional row). */
export async function settingsRow(table,col){
 const t=(await listTables()).find(x=>x.name===table);
 return {table,col,by:'owner',sig:t?.columns.includes('revision')?'revision':t?.columns.includes('updated_at')?'updated_at':null};
}

/** Current signature (revision/updated_at of the account's rows) of a settings row; null when unreadable. */
export async function signature(db,s,who){
 const value=who[s.by];if(!value)return null;
 const {data,error}=await db.from(s.table).select(s.sig||'*').eq(s.col,value);
 if(error)return null;
 return JSON.stringify((data||[]).map(r=>s.sig?r[s.sig]:r));
}

/** Union of an older manifest and this run's record. */
export function mergeManifest(old,run){
 const m=structuredClone(old);
 const union=(a,b)=>[...new Set([...(a||[]),...(b||[])])];
 for(const k of ['uuids','tids','accounts','availability'])m[k]=union(m[k],run[k]);
 // A settings row keeps its FIRST recorded signature: if the person changed it since, the removal keeps it.
 m.singletons=[...(m.singletons||[])];for(const x of run.singletons||[])if(!m.singletons.some(y=>y.table===x.table&&y.col===x.col))m.singletons.push(x);
 m.uploads=[...new Map([...(m.uploads||[]),...(run.uploads||[])].map(u=>[`${u.bucket}/${u.path}`,u])).values()];
 for(const [t,r] of Object.entries(run.rows||{}))m.rows[t]={...r,ids:union(m.rows[t]?.ids,r.ids)};
 return m;
}

/** Generation of the account's seed ids (0 until the first complete removal). */
export async function readGeneration(db,ownerId){
 const {data,error}=await db.storage.from(BUCKET).download(`${ownerId}.generation.json`);
 if(error||!data)return 0;
 return Number(JSON.parse(await data.text()).generation)||0;
}
async function writeGeneration(db,ownerId,generation){
 await saveManifestFile(db,`${ownerId}.generation.json`,{generation});
}
async function saveManifestFile(db,path,value){
 const {error:bucketError}=await db.storage.getBucket(BUCKET);
 if(bucketError){const {error}=await db.storage.createBucket(BUCKET,{public:false});if(error&&!/already exists/i.test(error.message))throw new Error(`manifest bucket: ${error.message}`);}
 const {error}=await db.storage.from(BUCKET).upload(path,new Blob([JSON.stringify(value)],{type:'application/json'}),{upsert:true,contentType:'application/json'});
 if(error)throw new Error(`manifest save: ${error.message}`);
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

const NAME=/^[a-z0-9_]+$/;
const lit=v=>`'${String(v).replace(/'/g,"''")}'`;
/** One transaction as the database owner, with triggers and foreign-key checks off for the session
 * (session_replication_role = replica): the Pro history tables are append-only by trigger, so the API cannot delete
 * them. Every statement names exact ids, the account's namespaced prefix or (settings) the account itself. */
async function deleteWithSql(specs,generated,log){
 const {spawnSync}=await import('node:child_process');
 const url=process.env.SUPABASE_DB_URL;
 if(url.includes(PRODUCTION_REF)||!url.includes(TEST_REF))throw new Error('SUPABASE_DB_URL is not the test project');
 const lines=['begin;','set local session_replication_role = replica;','create temp table seed_ids(v text primary key) on commit drop;'];
 for(const ids of chunks(generated))lines.push(`insert into seed_ids values ${ids.map(v=>`(${lit(v)})`).join(',')} on conflict do nothing;`);
 // Every pro_* id-like column (id, *_id) holding an id this seed generated: those ids are namespaced by the account,
 // so a match is the seed's row (receipts and history included), never the account's own.
 lines.push(`do $x$ declare c record; n bigint; total bigint := 0; begin
  for c in select col.table_name, col.column_name from information_schema.columns col join information_schema.tables t on t.table_schema=col.table_schema and t.table_name=col.table_name
   where col.table_schema='public' and t.table_type='BASE TABLE' and col.table_name like 'pro\\_%' and (col.column_name='id' or col.column_name like '%\\_id') and col.data_type in ('uuid','text')
  loop
   begin execute format('delete from public.%I where %I::text in (select v from seed_ids)', c.table_name, c.column_name); get diagnostics n = row_count; total := total + n;
   exception when others then raise notice 'kept %.%: %', c.table_name, c.column_name, sqlerrm; end;
  end loop;
  raise notice 'deleted % generated-id rows', total; end $x$;`);
 for(const s of specs){
  if(!NAME.test(s.table)||s.where.some(([c])=>!NAME.test(c)))throw new Error('unsafe name in the record');
  const where=s.where.map(([c,op,v])=>op==='in'?`${c}::text in (${v.map(lit).join(',')})`:op==='like'?`${c}::text like ${lit(v)}`:`${c}::text = ${lit(v)}`).join(' and ');
  lines.push(`do $x$ declare n bigint; begin delete from public.${s.table} where ${where}; get diagnostics n = row_count; if n>0 then raise notice 'deleted % %', n, '${s.table}'; end if; exception when others then raise notice 'kept %: %', '${s.table}', sqlerrm; end $x$;`);
 }
 lines.push('commit;');
 const r=spawnSync('psql',[url,'-X','-q','-v','ON_ERROR_STOP=1'],{input:lines.join('\n'),encoding:'utf8',maxBuffer:64*1024*1024});
 if(r.error||r.status!==0)return {rows:0,blocked:[`sql: ${(r.error?.message||r.stderr||'').slice(0,300)}`]};
 let rows=0;const kept=[];
 for(const line of (r.stderr||'').split('\n')){const d=/NOTICE:\s+deleted (\d+)/.exec(line);if(d)rows+=Number(d[1]);const k=/NOTICE:\s+kept (.*)/.exec(line);if(k)kept.push(k[1]);}
 // A table that is missing or a view is not an error; anything else is reported and keeps the record.
 const blocked=kept.filter(k=>!/does not exist|cannot delete from view/.test(k));
 log('remove',`sql: ${rows} rows deleted${blocked.length?`, ${blocked.length} kept`:''}`);
 for(const b of [...new Set(blocked.map(x=>x.slice(0,220)))].slice(0,25))log('remove',`kept ${b}`);
 return {rows,blocked};
}
/** Same deletes through the API (local runs without a database URL); append-only history tables stay. */
async function deleteWithRest(db,specs,log){
 let rows=0,blocked=[];
 for(let pass=1;pass<=5;pass++){
  let deleted=0;blocked=[];
  for(const s of specs){
   let q=db.from(s.table).delete();
   for(const [c,op,v] of s.where)q=op==='in'?q.in(c,v):op==='like'?q.like(c,v):q.eq(c,v);
   const {data,error}=await q.select();
   if(error){if(!['42P01','PGRST205','42703','PGRST204'].includes(error.code))blocked.push(`${s.table}: ${error.code||''} ${error.message}`);continue;}
   deleted+=data?.length||0;
  }
  rows+=deleted;log('remove',`pass ${pass}: ${deleted} rows deleted${blocked.length?`, ${blocked.length} blocked`:''}`);
  if(!blocked.length||!deleted)break;
 }
 for(const b of [...new Set(blocked.map(x=>x.slice(0,220)))].slice(0,25))log('remove',`blocked ${b}`);
 return {rows,blocked};
}

/** Deletes what the manifest lists. Several passes, because foreign keys may block a parent until its children go. */
export async function removeTarget(db,manifest,log){
 const owner=manifest.ownerId,prefix=`ccr${manifest.short}-`,stats={rows:0,blocked:[]};
 const pro=(await db.from('professionals').select('id').eq('profile_id',owner).maybeSingle()).data?.id??null,who={owner,pro};
 const all=await listTables(),tids=manifest.tids||[];
 // Any pro_* row tied to a seeded project or document id (the ids carry this account's namespace).
 const workTables=all.filter(t=>t.name.startsWith('pro_')&&t.columns.includes('work_id')&&!NEVER_DELETE.has(t.name)).map(t=>t.name);
 // Text ids of the workspace (clients, catalogue, movements, quotes, projects live in their own tables) carry this
 // account's prefix: rows with such an id are the seed's, whatever table holds them.
 const textIdTables=all.filter(t=>t.name.startsWith('pro_')&&t.columns.includes('id')&&OWNER_COLUMNS.some(c=>t.columns.includes(c))&&!NEVER_DELETE.has(t.name))
  .map(t=>({name:t.name,col:OWNER_COLUMNS.find(c=>t.columns.includes(c))}));
 // Settings rows: deleted only while unchanged since the seed (decided here, before anything is deleted).
 const settings=[];
 for(const x of manifest.singletons||[]){
  const now=await signature(db,x,who);
  if(now===null){stats.blocked.push(`${x.table}: unreadable, kept`);continue;}
  if(now==='[]')continue;
  if(x.seen!==undefined&&now!==x.seen){log('remove',`${x.table}: changed since the seed, kept`);continue;}
  const value=who[x.by||'owner'];if(value)settings.push({table:x.table,where:[[x.col,'eq',value]]});
 }
 // What to delete: [{table, where:[[column, 'eq'|'in'|'like', value(s)]]}].
 const specs=[];
 for(const [name,r] of Object.entries(manifest.rows||{})){const value=who[r.by||'owner'];if(value)for(const ids of chunks(r.ids))specs.push({table:name,where:[[r.col,'eq',value],[r.key||'id','in',ids]]});}
 for(const name of workTables)for(const ids of chunks(tids))specs.push({table:name,where:[['work_id','in',ids]]});
 for(const t of textIdTables)specs.push({table:t.name,where:[[t.col,'eq',owner],['id','like',`${prefix}%`]]});
 specs.push(...settings);
 const generated=[...new Set([...(manifest.uuids||[]),...tids])];
 const done=process.env.SUPABASE_DB_URL?await deleteWithSql(specs,generated,log):await deleteWithRest(db,specs,log);
 stats.rows+=done.rows;stats.blocked.push(...done.blocked);
 // Workspace document: drop only the seeded items (ids with this target's prefix) and the seeded availability slots.
 const ws=await must('workspace',db.from('pro_workspaces').select('document,revision').eq('user_id',owner).maybeSingle());
 if(ws?.document){
  const doc=structuredClone(ws.document),slots=new Set(manifest.availability||[]);let removed=0;
  for(const [key,list] of Object.entries(doc)){
   if(!Array.isArray(list))continue;
   const keep=list.filter(item=>!(item&&typeof item==='object'&&((typeof item.id==='string'&&item.id.startsWith(prefix))||(key==='availability'&&slots.has(item.start)))));
   removed+=list.length-keep.length;doc[key]=keep;
  }
  if(removed){const {error}=await db.rpc('pro_save_workspace',{p_user:owner,p_document:doc,p_revision:ws.revision});
   if(error)log('remove',`workspace document not rewritten (${error.message}); its seeded rows were deleted above`);else log('remove',`workspace: ${removed} seeded items removed`);}
 }
 // Stored files the seed uploaded.
 const byBucket={};for(const u of manifest.uploads||[])(byBucket[u.bucket]??=[]).push(u.path);
 for(const [bucket,paths] of Object.entries(byBucket))for(const list of chunks(paths)){const {error}=await db.storage.from(bucket).remove(list);if(error)stats.blocked.push(`storage ${bucket}: ${error.message}`);}
 // Fictitious accounts this seed created (only this company's reserved .test addresses).
 for(const id of manifest.accounts||[]){
  const {data,error:readError}=await db.auth.admin.getUserById(id);
  if(readError&&/not.found/i.test(readError.message))continue;
  // Only this company's fictitious addresses (…ccr<8 hex>@contratacr.test) can be deleted here.
  if(!String(data?.user?.email||'').toLowerCase().endsWith(`.ccr${manifest.short}@contratacr.test`)){stats.blocked.push(`account ${id.slice(0,8)}: not a fictitious account of this company, kept`);continue;}
  // Deleting an account cascades through many rows; a gateway timeout may still have finished, so check and retry.
  let last=null;
  for(let attempt=1;attempt<=3;attempt++){
   const {error}=await db.auth.admin.deleteUser(id);if(!error){last=null;break;}last=error;
   await new Promise(r=>setTimeout(r,5000*attempt));
   const {error:gone}=await db.auth.admin.getUserById(id);if(gone&&/not.found/i.test(gone.message)){last=null;break;}
  }
  if(last)stats.blocked.push(`account ${id.slice(0,8)}: ${last.message}`);
 }
 if(!stats.blocked.length){
  await writeGeneration(db,owner,(manifest.generation??0)+1);
  await db.storage.from(BUCKET).remove([`${owner}.json`]);log('remove','manifest deleted');}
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
