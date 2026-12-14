#!/usr/bin/env node
// TEST ONLY (2026-11-28). Imports the OSM place sections the encrypted seed package predates (Parqueos, Lavacar,
// Atracciones, Tiendas, Centros comerciales, Mercados y carnicerías, Trámites, Educación, Transporte and Hospedaje
// «por días») into the database psql points to, the same way the local import of 2026-11-26 did:
//   1. places   stage-import.mjs buildPayloads (--admin-areas, --inside-only, --fuel-points, --only <sections>)
//               → dir_import_stage + dir_import_commit {publish:true}. Rows whose OSM ref (or same name within 75 m)
//               already exists come back «duplicate»; removed places stay out («rejected»).
//   2. extras   stage-osm-extras.mjs buildExtrasPayloads (opening hours, website, e-mail) for the same OSM elements
//               → dir_import_extras_stage + dir_import_extras_commit (never overwrites owner data).
//   3. tours → attraction and auto_services → car_wash  dir_import_reclassify for places the seed filed under the older
//      section that classify into the new one today (kind kept
//               from the classifier; unclaimed only; other sections are skipped by the RPC).
// Idempotent: batch and action ids are derived from the file hash and part; a part already committed is skipped and a
// staged one is committed. Dry run by default: every part is staged AND committed inside a transaction that is rolled
// back, so the write path (actor, dir_place_mutate, slugs, attributes) is exercised and the exact counts are printed.
// LEAN by default (migrations 770/771, docs/infra/directory-lean.md): stage/commit/reclassify get lean:true, so the DB keeps
// places, hours and provenance but no receipts, no history and no import rows (deleted after each commit); all of that goes
// to <audit-dir>/osm-import-sections-<project>-<time>.jsonl.gz (default ~/contratacr-archivo/audit; --r2-via copies it to R2).
// --full-audit = the old behaviour. Without migration 771 in the database it warns and runs the old way.
// --sample (test holds a ~300 place sample since 2026-12-14; run-test-data.mjs passes it unless --full): NO new places;
// extras only for OSM references that already have a place; the reclassify step only touches existing places anyway.
// Usage: node scripts/directory/osm-import-sections.mjs --pois <osm-pois.json> --admin-areas <osm-admin-areas.json> [--sample] [--apply]
// Needs `psql` in PATH. Refuses any host other than 127.0.0.1/localhost unless PRO_LOCAL_DB_OK is set (run-test-data.mjs
// sets it only after checking the test project).
import {createHash,randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {buildPayloads,loadAdminAreas,loadFuelPoints} from './stage-import.mjs';
import {buildExtrasPayloads} from './stage-osm-extras.mjs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {leanArgs,withLean,batchAuditEntries,warnIfNotLean,stripAudit,rowReport,taggedJson,saveAudit,projectTag,LEAN_READY_SQL} from './lean-audit.mjs';

const ACTOR='c0a7f0e5-0000-4000-8000-000000000536';// the system actor the importer already uses
export const SECTIONS=Object.freeze(['parking','car_wash','attraction','retail','mall','food_shop','government','education','transport','lodging']);
const args=process.argv.slice(2),apply=args.includes('--apply'),val=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:null;};
const poisPath=val('--pois'),areasPath=val('--admin-areas'),sample=args.includes('--sample'),lean=leanArgs(args);
if(!poisPath||!areasPath){console.error('Uso / usage: osm-import-sections.mjs --pois <osm-pois.json> --admin-areas <osm-admin-areas.json> [--apply]');process.exit(2);}

const host=process.env.PGHOST||'';
if(!['127.0.0.1','localhost',''].includes(host)&&!process.env.PRO_LOCAL_DB_OK){console.error(`Rechazado: la base ${host} no es local. / Refused: not a local database.`);process.exit(2);}
function psql(sql){
 const r=spawnSync('psql',['-X','-q','-At','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',maxBuffer:1<<28});
 if(r.status!==0){console.error((r.stderr||'').slice(0,4000));process.exit(1);}
 return r.stdout;
}
const uuidOf=s=>{const h=createHash('sha256').update(s).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const lit=json=>{const text=JSON.stringify(json);let tag;do tag=`p${randomBytes(6).toString('hex')}`;while(text.includes(tag));return `$${tag}$${text}$${tag}$::jsonb`;};
const q=s=>`'${String(s).replace(/'/g,"''")}'`;
const HEAD="set statement_timeout=0; set lock_timeout='30s';\n";

const text=readFileSync(poisPath,'utf8');
const opts={allowPhone:true,insideOnly:true,adminAreas:loadAdminAreas(readFileSync(areasPath,'utf8')),only:[...SECTIONS],review:[],fuelPoints:loadFuelPoints(text)};
const built=buildPayloads(text,'osm','osm-pois.json',opts);
const sha=built.payloads[0]?.fileSha256;
// Parts start at 101 so they never collide with an earlier import of the same extract file (unique source+sha+part).
const payloads=built.payloads.map(p=>({...p,part:100+p.part,actionId:uuidOf(`osm-sections:stage:${p.fileSha256}:${p.part}`),batchId:uuidOf(`osm-sections:batch:${p.fileSha256}:${p.part}`)}));
console.log(`Mode: ${apply?'APPLY':'dry run (rolled back)'} · rows: ${built.total} · parts: ${payloads.length} · outside CR: ${built.outside} · near fuel: ${built.nearFuel} · nearby duplicates: ${built.deduped}`);
const perVertical={};for(const p of payloads)for(const r of p.rows)perVertical[r.vertical]=(perVertical[r.vertical]??0)+1;
console.log('Candidates per section:',JSON.stringify(perVertical));
if(!payloads.length){console.log('Nothing to import.');process.exit(0);}

let isLean=!lean.fullAudit;
if(isLean&&psql(LEAN_READY_SQL).trim()!=='t'){isLean=false;console.log('AVISO: la base no tiene las migraciones 770/771 (lean): se guardan recibos, historial y filas de importación como antes.');}
console.log(`Lean: ${isLean?'sí (auditoría en archivo)':'no (--full-audit o base sin 771)'} · muestra / sample: ${sample?'sí, sin lugares nuevos':'no'}`);
const archive=(fn,input,data)=>{if(!isLean||!apply)return;lean.audit.push(...batchAuditEntries('osm-import-sections',ACTOR,fn,input,data));warnIfNotLean(lean.audit,data,fn);};
const before=JSON.parse(psql(`select coalesce(jsonb_object_agg(vertical_id,n),'{}') from (select vertical_id,count(*) n from public.dir_places where status='published' group by 1) t;`)||'{}');

// ---- 1. places
const report=`select coalesce(jsonb_object_agg(k,n),'{}') from (select vertical_id||' '||status||coalesce(':'||reason,'') k,count(*) n from public.dir_import_rows where batch_id=%BID% group by 1) t;`;
const totals={};
if(sample)console.log('Lugares: omitido en modo muestra (--sample): no se crean lugares nuevos.');
for(const p of sample?[]:payloads){
 const state=psql(`select status from public.dir_import_batches where source_id='osm' and file_sha256=${q(sha)} and part=${p.part};`).trim();
 if(state==='committed'){console.log(`part ${p.part}: already committed, skipped`);continue;}
 const commit={actionId:uuidOf(`osm-sections:commit:${sha}:${p.part}`),batchId:p.batchId,publish:true};
 let bid=p.batchId;
 if(state==='staged'){bid=psql(`select id from public.dir_import_batches where source_id='osm' and file_sha256=${q(sha)} and part=${p.part};`).trim();commit.batchId=bid;}
 const stageIn=withLean(p,isLean),commitIn=withLean(commit,isLean);
 const sql=HEAD+'begin;\n'+(state?'':`select 'stage|'||public.dir_import_stage(${q(ACTOR)}::uuid,${lit(stageIn)})::text;\n`)+
  `select 'commit|'||public.dir_import_commit(${q(ACTOR)}::uuid,${lit(commitIn)})::text;\n`+(isLean?'':`select 'report|'||(${report.replace('%BID%',`${q(bid)}::uuid`).replace(/;$/,'')})::text;\n`)+(apply?'commit;':'rollback;');
 const t=taggedJson(psql(sql));
 if(t.stage)archive('dir_import_stage',stageIn,t.stage);
 archive('dir_import_commit',commitIn,t.commit);
 const out=isLean?rowReport(t.commit?.audit?.rows):t.report??{};
 for(const [k,n] of Object.entries(out))totals[k]=(totals[k]??0)+n;
 console.log(`part ${p.part}: ${JSON.stringify(out)}`);
}
console.log('Places, total:',JSON.stringify(totals,Object.keys(totals).sort()));

// ---- 2. extras (hours, website, e-mail) for the same OSM elements
let refs=new Set(payloads.flatMap(p=>p.rows.map(r=>r.ref)));
if(sample){// only references that already have a place (the sample); the rest would stage rows for nothing
 const have=JSON.parse(psql(`select coalesce(jsonb_agg(distinct f.source_ref),'[]') from public.dir_field_provenance f where f.source_id='osm' and f.field='name' and f.source_ref in(select jsonb_array_elements_text(${lit([...refs])}));`)||'[]');
 refs=new Set(have);console.log(`Extras en modo muestra: ${refs.size} referencias con lugar.`);
}
const elements=JSON.parse(text).elements.filter(e=>refs.has(`${e.type}/${e.id}`));
const extrasText=JSON.stringify({elements});
if(!elements.length)console.log('Extras: nada que preparar.');
const {payloads:extras,stats}=buildExtrasPayloads(extrasText,'osm','osm-pois-sections.json',{partStart:101});
console.log(`Extras: hours ${stats.hoursParsed} · website ${stats.websiteValid} · e-mail ${stats.emailValid} · parts ${extras.length}`);
if(apply){
 for(const x of extras){
  const xs=x.fileSha256,state=psql(`select status||' '||id from public.dir_import_extra_batches where source_id='osm' and file_sha256=${q(xs)} and part=${x.part};`).trim();
  if(state.startsWith('committed')){console.log(`extras part ${x.part}: already committed, skipped`);continue;}
  const payload=withLean({...x,actionId:uuidOf(`osm-sections:extras-stage:${xs}:${x.part}`),batchId:uuidOf(`osm-sections:extras-batch:${xs}:${x.part}`)},isLean);
  const bid=state?state.split(' ')[1]:payload.batchId;
  const commitIn=withLean({actionId:uuidOf(`osm-sections:extras-commit:${xs}:${x.part}`),batchId:bid},isLean);
  const sql=HEAD+'begin;\n'+(state?'':`select 'stage|'||public.dir_import_extras_stage(${q(ACTOR)}::uuid,${lit(payload)})::text;\n`)+
   `select 'commit|'||public.dir_import_extras_commit(${q(ACTOR)}::uuid,${lit(commitIn)})::text;\ncommit;`;
  const t=taggedJson(psql(sql));
  if(t.stage)archive('dir_import_extras_stage',payload,t.stage);
  archive('dir_import_extras_commit',commitIn,t.commit);
  console.log(`extras part ${x.part}: ${JSON.stringify(stripAudit(t.commit))}`);
 }
}else console.log('Extras: dry run, not staged (they attach to the places above).');

// ---- 3. places that the seed filed under an older section: tours → attraction; auto_services → car_wash (until
// 2026-11-26 amenity=car_wash was a «Talleres» kind). Only rows of the target section move; others are skipped by the RPC.
for(const [from,to] of [['tours','attraction'],['auto_services','car_wash']]){
 const moves=payloads.flatMap(p=>p.rows.filter(r=>r.vertical===to)).map(r=>r.attributes?.kind?{ref:r.ref,attributes:{kind:r.attributes.kind}}:{ref:r.ref});
 for(let i=0;i<moves.length;i+=5000){
  const input={sourceId:'osm',from,to,rows:moves.slice(i,i+5000)};
  const call=withLean({actionId:uuidOf(`osm-sections:${from}-${to}:${createHash('sha256').update(JSON.stringify(input)).digest('hex')}`),...input},isLean);
  const t=taggedJson(psql(HEAD+`begin;\nselect 'moved|'||public.dir_import_reclassify(${q(ACTOR)}::uuid,${lit(call)})::text;\n${apply?'commit;':'rollback;'}`));
  archive('dir_import_reclassify',call,t.moved);
  console.log(`${from} → ${to}: ${JSON.stringify(stripAudit(t.moved))}`);
 }
}

const after=JSON.parse(psql(`select coalesce(jsonb_object_agg(vertical_id,n),'{}') from (select vertical_id,count(*) n from public.dir_places where status='published' group by 1) t;`)||'{}');
console.table([...new Set([...Object.keys(before),...Object.keys(after)])].sort().map(v=>({section:v,before:before[v]??0,after:after[v]??0})));
if(apply)await saveAudit(lean,join(homedir(),'contratacr-archivo'),projectTag(),null,'osm-import-sections');
if(!apply)console.log('Dry run: nothing was written. Use --apply.');
