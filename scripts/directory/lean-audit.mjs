// Lean directory writes, shared by every script under scripts/directory that writes to the database (owner 2026-12-14,
// docs/infra/directory-lean.md, migrations 770 + 771). Lean is the DEFAULT: dir_place_mutate and the batch import RPCs
// (dir_import_stage/commit, dir_import_extras_stage/commit, dir_import_reclassify) get lean:true, honored only for the
// system importer actor, so the DB keeps places, hours and provenance but no receipts (dir_place_actions), no
// before/after snapshots (dir_place_history) and no import rows (dir_import_rows / dir_import_extra_rows). What those
// tables would have held goes to a gzip JSONL audit file: <audit-dir>/<importer>-<project>-<time>.jsonl.gz (mode 600)
// and, with --r2-via, R2 dir-archive/audit/<project>/ through the Worker route /api/internal/place-photo-put.
// --full-audit = the old behaviour (everything in the DB, no file).
import {mkdirSync,writeFileSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {gzipSync} from 'node:zlib';

export const SYSTEM_ACTOR='c0a7f0e5-0000-4000-8000-000000000536';// the only actor migrations 770/771 accept lean from
const R2_PART_MAX=6*1024*1024;

/** --full-audit, --audit-dir <dir>, --r2-via <https://test.contratacr.com> from an argv array. */
export function leanArgs(argv){
 const val=n=>{const i=argv.indexOf(n);return i>=0?argv[i+1]??null:null;};
 return {fullAudit:argv.includes('--full-audit'),auditDir:val('--audit-dir'),r2Via:val('--r2-via')?.replace(/\/+$/,'')??null,audit:[]};
}
/** The RPC input with lean:true unless --full-audit. */
export const withLean=(input,lean=true)=>lean?{...input,lean:true}:input;
/** SQL fragment appended to a jsonb input expression (psql scripts). */
export const leanSql=(lean=true)=>lean?`||'{"lean":true}'::jsonb`:'';

/** One audit line for a lean dir_place_mutate call: what the DB would have kept in dir_place_actions + dir_place_history. */
export function auditEntry(importer,actor,input,data){
 const {audit,...result}=data??{};
 return {at:new Date().toISOString(),importer,actor,actionId:input.actionId,placeId:input.placeId,action:input.action,input,result,
  before:audit?.before??null,after:audit?.after??null,leanApplied:data?.lean===true};
}
/** Audit lines for a lean batch RPC (771): the call's own receipt, each inner place call, and each deleted import row. */
export function batchAuditEntries(importer,actor,fn,input,data){
 const {audit,...result}=data??{};const at=new Date().toISOString();
 const out=[{at,importer,actor,kind:'receipt',fn,actionId:input.actionId,input,result,leanApplied:data?.lean===true}];
 for(const c of audit?.calls??[])out.push(c.input?{...auditEntry(importer,actor,c.input,{...c.result,audit:{before:c.before,after:c.after}}),fn}
  :{at,importer,actor,kind:'history',fn,actionId:input.actionId,placeId:c.placeId,ref:c.ref??null,revision:c.revision,before:c.before??null,after:c.after??null,leanApplied:true});
 for(const row of audit?.rows??[])out.push({at,importer,actor,kind:'import_row',fn,batchId:row.batch_id,row});
 return out;
}
/** Removes result.audit (already archived) from an RPC result. */
export const stripAudit=data=>{if(!data||typeof data!=='object')return data;const {audit:_a,...rest}=data;return rest;};

/** Warns once when the database ignored lean (migration 770/771 not applied there): that call DID write receipts. */
export function warnIfNotLean(audit,data,what='dir_place_mutate'){
 if(data?.lean===true||audit.warned)return;
 audit.warned=true;
 console.log(`AVISO: la base no aplicó lean en ${what} (¿faltan las migraciones 770/771?): esa llamada sí guardó recibo e historial en la base.`);
}

/** dir_place_mutate through supabase-js, lean unless lean=false; the audit line goes to `audit`. */
export async function mutate(db,input,{lean=true,audit=[],importer,actor=SYSTEM_ACTOR}={}){
 const body=withLean(input,lean);
 const r=await db.rpc('dir_place_mutate',{p_actor:actor,p_input:body});
 if(r.error)throw new Error(`dir_place_mutate: ${r.error.message}`);
 if(lean){audit.push(auditEntry(importer,actor,body,r.data));warnIfNotLean(audit,r.data);}
 return stripAudit(r.data);
}

/** psql: the last stdout line that is a JSON value (psql -At also prints BEGIN/COMMIT tags). */
export function lastJson(stdout){
 const line=String(stdout??'').trim().split('\n').reverse().find(l=>/^[[{]/.test(l.trim()));
 if(!line)throw new Error('psql: no JSON in the output');
 return JSON.parse(line);
}
/**
 * psql: one statement that calls dir_place_mutate for every row of `fromSql` and returns [{input,data}] as JSON.
 * inputSql is a jsonb expression over the row (it must not end in a lean flag: this adds it).
 */
export function mutateEachSql({actor=SYSTEM_ACTOR,inputSql,fromSql,lean=true}){
 return `select coalesce(jsonb_agg(jsonb_build_object('input',i,'data',public.dir_place_mutate('${actor}'::uuid,i))),'[]') from (select (${inputSql})${leanSql(lean)} i ${fromSql}) q;`;
}
/** Audit lines from mutateEachSql output; returns the number of calls. */
export function collectMutateEach(rows,{importer,actor=SYSTEM_ACTOR,lean=true,audit}){
 for(const {input,data} of rows){if(lean){audit.push(auditEntry(importer,actor,input,data));warnIfNotLean(audit,data);}}
 return rows.length;
}

/** psql: 't' when the database has migrations 770 + 771 (lean in dir_place_mutate and the batch import RPCs). */
export const LEAN_READY_SQL=`select coalesce(count(*)=4 and bool_and(prosrc like '%lean%'),false) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where n.nspname='public' and p.proname in('dir_place_mutate','dir_import_commit','dir_import_extras_commit','dir_import_reclassify');`;
/** Import-row report {"<vertical> <status>[:<reason>]": n} from the rows a lean commit returned (same keys as the SQL one). */
export function rowReport(rows){
 const out={};for(const r of rows??[]){const k=`${r.vertical_id} ${r.status}${r.reason?':'+r.reason:''}`;out[k]=(out[k]??0)+1;}
 return out;
}
/** Splits psql lines tagged «label|json» into {label: value} (later labels win). */
export function taggedJson(stdout){
 const out={};
 for(const l of String(stdout??'').split('\n')){const m=/^([a-z][a-z0-9 >_-]*)\|([[{].*)$/i.exec(l.trim());if(m)out[m[1]]=JSON.parse(m[2]);}
 return out;
}

/**
 * OSM reference → place, from the name provenance (what dir_import_ref_place reads). The import rows are archived and
 * deleted after each lean commit (and the test trim emptied them), so they are no longer a map of references.
 */
export async function osmPlaceRefs(db,{page=1000,call=f=>f()}={}){
 const out=[];let last=0;
 for(;;){
  const r=await call(()=>db.from('dir_field_provenance').select('id,source_ref,place_id').eq('source_id','osm').eq('field','name').not('source_ref','is',null).gt('id',last).order('id').limit(page));
  if(r.error)throw r.error;
  for(const x of r.data)out.push({source_ref:x.source_ref,place_id:x.place_id});
  if(r.data.length<page)break;last=r.data.at(-1).id;
 }
 return out;
}

/** Project tag for file names and the R2 prefix: the Supabase project ref when it can be read, else the host. */
export function projectTag({supabaseUrl=null,pgHost=process.env.PGHOST,pgUser=process.env.PGUSER}={}){
 if(supabaseUrl)try{return new URL(supabaseUrl).hostname.split('.')[0];}catch{/* fall through */}
 const user=/^postgres\.([a-z0-9]{20})$/.exec(pgUser??'');if(user)return user[1];
 const direct=/^db\.([a-z0-9]{20})\.supabase\.co$/.exec(pgHost??'');if(direct)return direct[1];
 return (pgHost||'local').replace(/[^0-9a-z_-]/gi,'-').toLowerCase()||'local';
}

/** Writes the audit lines as gzip JSONL (mode 600); returns {file,bytes,gz,text} or null when there is nothing to write. */
export function writeAudit(dir,name,entries){
 if(!entries.length)return null;
 mkdirSync(dir,{recursive:true});
 const text=entries.map(e=>JSON.stringify(e)).join('\n')+'\n',file=join(dir,name),gz=gzipSync(text,{level:9});
 writeFileSync(file,gz,{mode:0o600});
 return {file,bytes:gz.length,gz,text};
}

/** Lean audit → <audit-dir>/<importer>-<project>-<time>.jsonl.gz and, with args.r2Via, R2 dir-archive/audit/<project>/… */
export async function saveAudit(args,root,host,report,importer){
 if(!args.audit?.length)return null;
 const tag=host.split('.')[0].toLowerCase();
 const stamp=new Date().toISOString().replace(/[:.]/g,'-');
 const name=`${importer}-${tag}-${stamp}.jsonl.gz`;
 const w=writeAudit(resolve(args.auditDir??join(root,'audit')),name,args.audit);
 const info={file:w.file,lines:args.audit.length,bytes:w.bytes};
 if(report)report.audit=info;
 console.log(`Auditoría (fuera de la base): ${w.file} · ${args.audit.length} líneas`);
 if(args.r2Via){
  const {putArchivePart,splitJsonl}=await import('./dir-archive-r2.mjs');
  const parts=w.gz.length<=R2_PART_MAX?[{gz:w.gz}]:splitJsonl(w.text);
  try{
   const paths=[];
   for(const [i,p] of parts.entries()){
    const key=`dir-archive/audit/${tag}/${parts.length>1?name.toLowerCase().replace(/\.jsonl\.gz$/,`-part${i+1}.jsonl.gz`):name.toLowerCase()}`;
    paths.push((await putArchivePart(args.r2Via,args.serviceKey,key,p.gz)).path);
   }
   info.r2=paths.length===1?paths[0]:paths;
   console.log('  copia en R2:',paths.join(', '));
  }catch(e){info.r2Error=String(e?.message??e);console.log('  AVISO: no se copió a R2:',info.r2Error);}
 }
 return info;
}
