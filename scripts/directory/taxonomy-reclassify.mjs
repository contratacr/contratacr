#!/usr/bin/env node
// TEST ONLY (2026-12-09, taxonomy study rollout steps 3 and 4, owner OK). Re-files places that are ALREADY imported into the
// subtypes of the new taxonomy. Two kinds of rules, each counted and sampled in the dry run before anything is written:
//   3. OSM rules (need the OSM extract the import used: --pois, the same osm-pois.json run-test-data.mjs builds in CI from
//      the Geofabrik extract with osm-pbf-to-json.py; raw tags are not stored in the database). stage-import.mjs
//      classifyTags() is the single source of truth: a place changes only when classifyTags(tags) now gives a different
//      vertical:kind AND that transition is in the reviewed allowlist TRANSITIONS (never a generic re-classification):
//        retail kinds split out of their neighbour or «other» (RETAIL_BEFORE_TAXONOMY → RETAIL), bakery → pastry,
//        attraction other → cave; Supermercados greengrocers → Mercados (food_shop greengrocer) and floor/tile shops
//        → Ferreterías (hardware tiles) change SECTION, so they go through dir_import_reclassify (unclaimed places only,
//        slug, reviews and photos stay); wholesale stores keep Supermercados with format «wholesale» (Mayoristas);
//        restaurants with diet:vegetarian / diet:vegan = yes|only get the «vegetariana» cuisine (added to the list).
//   4. Name rules (no OSM needed; the only rules when --pois is not given): «Oficina de gobierno» split by institution
//      (governmentKindFromName: municipality, registry, post office, police, courts, institution); restaurants WITHOUT a
//      cuisine get one from the name (pizz, marisquer, sushi, pollo, taquer…); cafés named as a bar or pub become «bar» /
//      «pub»; «ropa americana» clothes shops become second-hand; «agroservicio» / «vivero» stores leave «Otra tienda».
// Eligible places: published, unclaimed, no active manager, no staff/owner attribute edit (same rule as
// osm-filter-attributes.mjs). Writes: dir_place_mutate 'update' (revision check, history, provenance osm + ref, or
// 'contratacr' for places without an OSM ref) and dir_import_reclassify for section changes. Deterministic action ids
// (rule set + place + revision + patch), and every rule requires the OLD value, so a re-run changes nothing.
// The dry run executes the same writes inside a transaction that is rolled back, so the database validates them.
//   node scripts/directory/taxonomy-reclassify.mjs [--pois <osm-pois.json>] [--samples 12] [--apply] [--api [--remote-ok]]
// --api: the same through supabase-js instead of psql (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and, with `negocios` in D1, DATA_DOOR_URL; docs/infra/puerta-de-datos.md). Its dry run only says
// what it would change: there is no transaction to roll back there.
// LEAN by default (migrations 770/771, docs/infra/directory-lean.md): no receipt/history in the DB, audit (on --apply) to
// ~/contratacr-archivo/audit/*.jsonl.gz (--audit-dir, --r2-via); --full-audit = old behaviour.
// Refuses any database host other than 127.0.0.1/localhost unless PRO_LOCAL_DB_OK is set (run-test-data.mjs sets it only
// after checking that the database is the test project).
import {readFileSync,existsSync} from 'node:fs';
import {createHash,randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {pathToFileURL} from 'node:url';
import {classifyTags,osmMisHit,RETAIL,RETAIL_BEFORE_TAXONOMY,governmentKindFromName} from './stage-import.mjs';
import {fold} from './osm-filter-attributes.mjs';
import {homedir} from 'node:os';
import {join} from 'node:path';
import {leanArgs,leanSql,collectMutateEach,batchAuditEntries,warnIfNotLean,stripAudit,saveAudit,projectTag,LEAN_READY_SQL,mutate,withLean} from './lean-audit.mjs';
import {apiDb,todas,trozos} from './api-db.mjs';

export const RULES='taxonomy-v1';
const ACTOR='c0a7f0e5-0000-4000-8000-000000000536';// the system actor the importer already uses
export const VERTICALS=Object.freeze(['retail','cafe_bar','grocery','attraction','restaurant','government']);

/** Reviewed OSM transitions `fromVertical:fromKind>toVertical:toKind` (empty kind = the section has none). */
export const TRANSITIONS=new Set([
 ...Object.keys(RETAIL_BEFORE_TAXONOMY).filter(shop=>RETAIL[shop]!==RETAIL_BEFORE_TAXONOMY[shop]).map(shop=>`retail:${RETAIL_BEFORE_TAXONOMY[shop]}>retail:${RETAIL[shop]}`),
 'retail:other>hardware:tiles','cafe_bar:bakery>cafe_bar:pastry','grocery:>food_shop:greengrocer','attraction:other>attraction:cave',
]);
const DIET=new Set(['yes','only']);

/** Step 3. One place + its OSM tags → {rule, patch} (same section), {rule, move:{to, attributes}} or null. */
export function osmChange(place,tags){
 if(!tags||!Object.keys(tags).length)return null;
 const a=place.attributes??{},v=place.vertical_id;
 if(v==='restaurant'){
  const diet=['diet:vegan','diet:vegetarian'].find(k=>DIET.has(tags[k]));
  const have=Array.isArray(a.cuisines)?a.cuisines:[];
  return diet&&!have.includes('vegetariana')?{rule:`osm:restaurant:${diet}=${tags[diet]}`,patch:{cuisines:[...have,'vegetariana']}}:null;
 }
 if(osmMisHit(tags))return null;// osm-reclassify-cleanup.mjs owns those (hidden or moved elsewhere)
 const cls=classifyTags(tags);if(!cls)return null;
 if(v==='grocery'&&cls.vertical==='grocery'){
  const f=cls.attributes?.format;
  return f&&!('format' in a)?{rule:`osm:grocery:format=${f}`,patch:{format:f}}:null;
 }
 const key=`${v}:${a.kind??''}>${cls.vertical}:${cls.attributes?.kind??''}`;
 if(!TRANSITIONS.has(key))return null;
 return cls.vertical===v?{rule:`osm:${key}`,patch:{kind:cls.attributes.kind}}:{rule:`osm:${key}`,move:{to:cls.vertical,attributes:{kind:cls.attributes.kind}}};
}

// Step 4 name rules. [slug, regex over the folded name]; every match is added (a «Pizza y Pollo» gets both).
export const CUISINE_NAME_RULES=Object.freeze([
 ['pizza',/\bpizz/],['mariscos',/\b(marisquer|cevicher|mariscos\b)/],['japonesa',/\b(sushi|ramen)\b/],['pollo',/\b(pollos?|polleria|chicken)\b/],
 ['mexicana',/\b(taquer|tacos?\b|mexican)/],['comida-tipica',/\bchicharroner/],['hamburguesas',/\b(hamburgues|burgers?\b)/],['china',/\b(chino|wok|chop suey)\b/],
]);
export const cuisinesFromName=name=>{const f=fold(name);return CUISINE_NAME_RULES.filter(([,re])=>re.test(f)).map(([slug])=>slug);};
const BAR_NAME=/\b(bar|cantina|taberna|licorera)\b/,PUB_NAME=/\b(pub|cerveceria|brewery|brewpub|beer)\b/;
// A «Café Bar», a juice/snack/sushi «bar» or a bakery named «… bar» stays a café: only clear bars move.
const NOT_A_BAR=/\b(cafe|cafes|coffee|cafeteria|espresso|reposteria|panaderia|pasteleria|jugos?|batidos?|smoothies?|snack|snacks|sushi|ensaladas?|salad|helados?|heladeria|yogurt|tea|te)\b/;
export function barKindFromName(name){
 const f=fold(name);if(!f||NOT_A_BAR.test(f))return null;
 return PUB_NAME.test(f)?'pub':BAR_NAME.test(f)?'bar':null;
}
const SECOND_HAND_NAME=/\b(ropa americana|tienda americana|ropa usada|segunda mano|second hand|thrift)\b/;
const AGRARIAN_NAME=/\b(agroservicios?|agropecuaria|agroveterinaria|agroinsumos|agro insumos)\b/,GARDEN_NAME=/\bviveros?\b/;

/** Step 4. One place → {rule, patch} or null (name only). */
export function nameChange(place){
 const a=place.attributes??{},f=fold(place.name);if(!f)return null;
 switch(place.vertical_id){
  case 'government':{if(a.kind!=='office')return null;const k=governmentKindFromName(place.name);return k?{rule:`name:government:office>${k}`,patch:{kind:k}}:null;}
  case 'restaurant':{if(Array.isArray(a.cuisines)&&a.cuisines.length)return null;const c=cuisinesFromName(place.name);return c.length?{rule:`name:restaurant:cuisine=${c.join('+')}`,patch:{cuisines:c}}:null;}
  case 'cafe_bar':{if(a.kind!=='cafe')return null;const k=barKindFromName(place.name);return k?{rule:`name:cafe_bar:cafe>${k}`,patch:{kind:k}}:null;}
  case 'retail':
   if(a.kind==='clothes'&&SECOND_HAND_NAME.test(f))return {rule:'name:retail:clothes>second_hand',patch:{kind:'second_hand'}};
   if(a.kind==='other'&&AGRARIAN_NAME.test(f))return {rule:'name:retail:other>agrarian',patch:{kind:'agrarian'}};
   if(a.kind==='other'&&GARDEN_NAME.test(f))return {rule:'name:retail:other>garden_centre',patch:{kind:'garden_centre'}};
   return null;
 }
 return null;
}

/** Pure plan: OSM rule first; a name rule only fills what the OSM rule left alone (one write per place). */
export function planPlace(place,tags){
 const osm=osmChange(place,tags);
 if(osm?.move)return {rules:[osm.rule],move:osm.move};
 const after={...place,attributes:{...place.attributes,...(osm?.patch??{})}};
 const byName=nameChange(after);
 const keysOsm=Object.keys(osm?.patch??{});
 const name=byName&&!Object.keys(byName.patch).some(k=>keysOsm.includes(k))?byName:null;
 const rules=[osm?.rule,name?.rule].filter(Boolean);
 return rules.length?{rules,patch:{...(osm?.patch??{}),...(name?.patch??{})}}:null;
}

/** Pure: places + tags by ref → {updates, moves, report:{rule:{n, samples}}}. */
export function buildPlan(places,tagsByRef,{samples=12}={}){
 const updates=[],moves=[],report={};
 const note=(rule,p)=>{const r=report[rule]??={n:0,samples:[]};r.n++;if(r.samples.length<samples)r.samples.push(`${p.name} (${p.ref??p.id})`);};
 for(const p of places){
  const plan=planPlace(p,p.ref?tagsByRef?.get(p.ref):undefined);if(!plan)continue;
  for(const rule of plan.rules)note(rule,p);
  if(plan.move){if(p.ref)moves.push({from:p.vertical_id,to:plan.move.to,ref:p.ref,attributes:plan.move.attributes});continue;}
  updates.push({pid:p.id,revision:p.revision,ref:p.ref??null,attrs:{...p.attributes,...plan.patch},
   aid:uuidOf(`${RULES}:${p.id}:${p.revision}:${JSON.stringify(plan.patch)}`)});
 }
 return {updates,moves,report};
}

export const uuidOf=s=>{const h=createHash('sha256').update(s).digest('hex');return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const lit=json=>{const text=JSON.stringify(json);let tag;do tag=`t${randomBytes(6).toString('hex')}`;while(text.includes(tag));return `$${tag}$${text}$${tag}$::jsonb`;};
function psql(sql){
 const host=process.env.PGHOST||'';
 if(!['127.0.0.1','localhost',''].includes(host)&&!process.env.PRO_LOCAL_DB_OK){console.error(`Rechazado: la base ${host} no es local. / Refused: not a local database.`);process.exit(2);}
 const r=spawnSync('psql',['-X','-q','-At','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',maxBuffer:1<<28});
 if(r.status!==0){console.error((r.stderr||'').slice(0,4000));process.exit(1);}
 return r.stdout;
}

/**
 * The places that may change, read through the API: published, unclaimed, without an active manager nor a staff/owner
 * attribute edit, with their OSM reference. With `ids`, those only (and as they are now, also with `negocios` in D1).
 */
export async function apiPlaces(db,ids=null){
 const query=()=>db.from('dir_places').select('id,name,vertical_id,attributes,revision').eq('status','published').eq('claim_status','unclaimed').in('vertical_id',[...VERTICALS]).order('id');
 let places=[];
 if(ids)for(const part of trozos(ids,200))places.push(...await todas(()=>query().in('id',part)));
 else places=await todas(query);
 const managed=new Set(),edited=new Set(),refs=new Map();
 for(const part of trozos(places.map(p=>p.id),200)){
  for(const m of await todas(()=>db.from('dir_place_managers').select('id,place_id').in('place_id',part).eq('status','active').order('id')))managed.add(m.place_id);
  for(const f of await todas(()=>db.from('dir_field_provenance').select('id,place_id,field,source_id,source_ref').in('place_id',part).in('field',['name','attributes']).order('id'))){
   if(f.field==='attributes'&&f.source_id!=='osm')edited.add(f.place_id);
   if(f.field==='name'&&f.source_id==='osm'&&!refs.has(f.place_id))refs.set(f.place_id,f.source_ref);
  }
 }
 return places.filter(p=>!managed.has(p.id)&&!edited.has(p.id)).map(p=>({...p,ref:refs.get(p.id)??null}));
}

/** The writes of a plan through the API: the same calls, action ids and audit as the SQL. A place that changed meanwhile is left for the next run. */
export async function apiApply(db,{updates,moves},{lean=true,audit=[]}={}){
 const out={updated:0,changed:0,moved:0,skipped:{}};
 for(const u of updates){
  try{await mutate(db,{action:'update',actionId:u.aid,placeId:u.pid,revision:u.revision,place:{attributes:u.attrs},source:u.ref===null?{id:'contratacr'}:{id:'osm',ref:u.ref,observedAt:new Date().toISOString()}},{lean,audit,importer:'taxonomy-reclassify',actor:ACTOR});out.updated++;}
  catch(e){if(!/Place changed/.test(e.message))throw e;out.changed++;}
 }
 const groups=new Map();for(const m of moves){const k=`${m.from}>${m.to}`;if(!groups.has(k))groups.set(k,[]);groups.get(k).push({ref:m.ref,attributes:m.attributes});}
 for(const [k,all] of groups){const [from,to]=k.split('>');
  for(const rows of trozos(all,100)){const input={sourceId:'osm',from,to,rows};
   const call=withLean({actionId:uuidOf(`${RULES}:move:${createHash('sha256').update(JSON.stringify(input)).digest('hex')}`),...input},lean);
   const r=await db.rpc('dir_import_reclassify',{p_actor:ACTOR,p_input:call});if(r.error)throw new Error(`${k}: ${r.error.message}`);
   if(lean){audit.push(...batchAuditEntries('taxonomy-reclassify',ACTOR,'dir_import_reclassify',call,r.data));warnIfNotLean(audit,r.data,'dir_import_reclassify');}
   out.moved+=r.data?.moved??0;for(const [why,n] of Object.entries(r.data?.skipped??{}))out.skipped[why]=(out.skipped[why]??0)+n;
  }
 }
 return out;
}

async function main(){
 const args=process.argv.slice(2),apply=args.includes('--apply'),val=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:null;};
 const poisPath=val('--pois'),samples=Number(val('--samples')??12)||12,lean=leanArgs(args);
 const api=args.includes('--api')?apiDb({remoteOk:args.includes('--remote-ok')}):null;
 // Without migration 771 the old dir_import_reclassify rejects the lean key: then everything runs the old way. Through the API, the answer says so (warnIfNotLean).
 let isLean=!lean.fullAudit;if(!api&&isLean&&psql(LEAN_READY_SQL).trim()!=='t'){isLean=false;console.log('AVISO: la base no tiene las migraciones 770/771 (lean): se guardan recibos e historial como antes.');}
 const tagsByRef=new Map();
 if(poisPath&&existsSync(poisPath)){for(const e of JSON.parse(readFileSync(poisPath,'utf8')).elements??[])if(e.tags)tagsByRef.set(`${e.type}/${e.id}`,e.tags);}
 else console.log('Sin --pois: solo reglas por nombre (paso 4). / No --pois: name rules only (step 4).');
 const places=api?await apiPlaces(api.db):JSON.parse(psql(`select coalesce(jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'vertical_id',p.vertical_id,'attributes',p.attributes,'revision',p.revision,
  'ref',(select f.source_ref from dir_field_provenance f where f.place_id=p.id and f.source_id='osm' and f.field='name' order by f.id limit 1))),'[]')
  from dir_places p where p.status='published' and p.claim_status='unclaimed' and p.vertical_id in(${VERTICALS.map(v=>`'${v}'`).join(',')})
   and not exists(select 1 from dir_place_managers m where m.place_id=p.id and m.status='active')
   and not exists(select 1 from dir_field_provenance f where f.place_id=p.id and f.field='attributes' and f.source_id<>'osm');`)||'[]');
 const {updates,moves,report}=buildPlan(places,tagsByRef,{samples});
 console.log(`Lugares revisados / checked: ${places.length} · OSM tags: ${tagsByRef.size} · actualizar / update: ${updates.length} · mover de sección / move: ${moves.length}`);
 for(const [rule,{n,samples:s}] of Object.entries(report).sort(([a],[b])=>a.localeCompare(b))){
  console.log(`\n${rule}: ${n}`);for(const x of s)console.log(`   ${x}`);
 }
 if(!updates.length&&!moves.length){console.log('\nNada que cambiar. / Nothing to change.');return;}
 if(api){
  if(!apply){console.log('\nSimulación: no se escribió nada. Use --apply. / Dry run: nothing was written. Use --apply.');return;}
  // The list of the whole directory comes from the mirror, a few seconds behind: what is going to change is read again by its id, and decided again.
  const ids=places.filter(p=>planPlace(p,p.ref?tagsByRef.get(p.ref):undefined)).map(p=>p.id);
  lean.serviceKey=api.key;
  console.log(`\nAplicado. / Applied. ${JSON.stringify(await apiApply(api.db,buildPlan(await apiPlaces(api.db,ids),tagsByRef,{samples}),{lean:isLean,audit:lean.audit}))}`);
  await saveAudit(lean,join(homedir(),'contratacr-archivo'),projectTag({supabaseUrl:api.url}),null,'taxonomy-reclassify');
  return;
 }
 // Same writes in both modes; the dry run rolls them back (the database still validates every one).
 let sql="set statement_timeout=0; set lock_timeout='30s';\nbegin;\n";
 if(updates.length)sql+=`select 'updated|'||coalesce(jsonb_agg(jsonb_build_object('input',i,'data',dir_place_mutate('${ACTOR}'::uuid,i))),'[]')::text from (select jsonb_build_object('action','update','actionId',aid,'placeId',pid,'revision',revision,
  'place',jsonb_build_object('attributes',attrs),'source',case when ref is null then jsonb_build_object('id','contratacr') else jsonb_build_object('id','osm','ref',ref,'observedAt',now()) end)${leanSql(isLean)} i
  from jsonb_to_recordset(${lit(updates)}) as x(pid uuid,revision integer,ref text,attrs jsonb,aid uuid)) q;\n`;
 const moveCalls=[];const groups=new Map();for(const m of moves){const k=`${m.from}>${m.to}`;if(!groups.has(k))groups.set(k,[]);groups.get(k).push({ref:m.ref,attributes:m.attributes});}
 for(const [k,rows] of groups){const [from,to]=k.split('>');
  for(let i=0;i<rows.length;i+=5000){const input={sourceId:'osm',from,to,rows:rows.slice(i,i+5000)};
   const call={actionId:uuidOf(`${RULES}:move:${createHash('sha256').update(JSON.stringify(input)).digest('hex')}`),...input,...(isLean?{lean:true}:{})};
   moveCalls.push(call);sql+=`select 'moved ${k}|'||public.dir_import_reclassify('${ACTOR}'::uuid,${lit(call)})::text;\n`;}
 }
 sql+=apply?'commit;':'rollback;';
 console.log('');
 for(const line of psql(sql).trim().split('\n').filter(l=>l.includes('|'))){
  const cut=line.indexOf('|'),label=line.slice(0,cut),data=JSON.parse(line.slice(cut+1));
  if(label==='updated'){console.log(`updated: ${collectMutateEach(data,{importer:'taxonomy-reclassify',actor:ACTOR,lean:isLean,audit:lean.audit})}`);continue;}
  if(isLean){lean.audit.push(...batchAuditEntries('taxonomy-reclassify',ACTOR,'dir_import_reclassify',moveCalls.shift()??{},data));warnIfNotLean(lean.audit,data,'dir_import_reclassify');}
  console.log(`${label}: ${JSON.stringify(stripAudit(data))}`);
 }
 if(apply)await saveAudit(lean,join(homedir(),'contratacr-archivo'),projectTag(),null,'taxonomy-reclassify');
 console.log(apply?'Aplicado. / Applied.':'Simulación: se revirtió todo. Use --apply. / Dry run: rolled back. Use --apply.');
}
if(import.meta.url===pathToFileURL(process.argv[1]??'').href)await main();
