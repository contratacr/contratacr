#!/usr/bin/env node
// Old-model businesses → business profiles (owner 2026-12-07: "los negocios que ya existían deberían pasarse a la nueva
// versión"; one panel, the Pro panel). Needs migration 670 (supabase/migrations/670_dir_legacy_businesses.sql).
//
// Which providers: public.professionals whose MAIN category is in LEGACY_BUSINESS_CATEGORIES
// (src/lib/directory/service-business-sections.ts — the only list; this script sends it to the database).
// What each verdict means (dir_legacy_business_candidates):
//   create             no place of that section matches → a new place is created from the profile (owner = same account)
//   match_phone/email  one existing place has the same phone / e-mail → merged ONLY with --merge-matches (OFF by default,
//                      opt-in). A phone/e-mail match is not proof of ownership: the merge NEVER grants the owner role
//                      (grantOwner:false); the person becomes the owner through the normal claim flow.
//   match_name_canton  one place with the same name in the same canton → NEVER automatic: staff confirms (--place)
//   conflict_multiple  several places match; conflict_claimed: another account already owns the match;
//   conflict_name      unusable name → staff decides
//   skipped_hidden     banned, hidden from search or rejected → not migrated
//   already_*          a link exists (confirmed / suggested / rejected / rolled_back)
// Kept: owner account (approved claim + owner → the Pro panel shows the business tools), reviews and rating, portfolio
// photos, phone/WhatsApp/e-mail, address, coordinates, province/canton, opening hours, the old URL (permanent redirect
// /profesionales/<slug> → /negocios/<slug>) and the whole original row (legacy_snapshot: service area, bio, prices and
// avatar live only there). The provider row is never deleted; only oculto_del_buscador is set (rollback restores it).
// A provider with reviews the place rules reject (reviewsBlocked: over 300 characters or with links) is SKIPPED by default
// (owner 2026-12-09): no link is written, so the old profile stays public with its reviews and the redirect is NOT
// enabled for it. Only --include-blocked-reviews (a person's decision) migrates it anyway.
// Veterinarias and ópticas (veterinaria, tiendas_mascotas, optica_lentes) DO migrate to business profiles.
//
// Usage (dry run by default, writes nothing; prints counts per category and the cases that need a decision):
//   node scripts/directory/migrate-legacy-businesses.mjs [--category veterinaria] [--json]
//   node scripts/directory/migrate-legacy-businesses.mjs --apply --actor <staff uuid> [--merge-matches] [--unclaimed] [--include-blocked-reviews]
//   node scripts/directory/migrate-legacy-businesses.mjs --apply --actor <uuid> --professional <id> --place <place uuid>
//   node scripts/directory/migrate-legacy-businesses.mjs --rollback --actor <uuid> --professional <id> --reason "..."
// --unclaimed creates the places WITHOUT owner (claimable through the normal claim flow). Every call is idempotent: a
// second run skips what is already confirmed. One transaction per provider: a failure stops only that one.
// ROLLBACK: --rollback per provider (dir_legacy_business_rollback): hides copied reviews/photos, revokes the owner, hides a
// created place / restores the level of a merged one, ends the redirect; the provider shows in search again.
//
// --api [--remote-ok]: the same calls through supabase-js instead of psql (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and DATA_DOOR_URL as the other scripts; docs/infra/puerta-de-datos.md). These functions
// did not move to D1 (they write `professionals`): with `negocios` in D1 the plan is read from the copy and every migrate or rollback is refused, leaving nothing half done. Bring the area back to run them.
//
// Needs `psql` in PATH and the PG* variables (or SUPABASE_DB_URL). Refuses any host other than 127.0.0.1/localhost unless
// PRO_LOCAL_DB_OK is set: test or production ONLY with the owner's explicit OK and a fresh backup.
import {spawnSync} from 'node:child_process';
import {apiDb,todas} from './api-db.mjs';
import {readSource} from './_alias.mjs';
// The list is of the application, whose imports plain Node does not read by itself.
readSource();
const {LEGACY_BUSINESS_CATEGORIES}=await import('../../src/lib/directory/service-business-sections.ts');

const args=process.argv.slice(2);
const flag=n=>args.includes(n);
const value=n=>{const i=args.indexOf(n);return i>=0?args[i+1]:undefined;};
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function categoryMap(only){
 return Object.fromEntries(Object.entries(LEGACY_BUSINESS_CATEGORIES).filter(([id])=>!only||id===only)
  .map(([id,v])=>[id,{vertical:v.vertical,kind:v.kind??null}]));
}

/** Counts per category and verdict (dry-run table). */
export function summarize(rows){
 const out={};
 for(const r of rows){const c=out[r.category_id]??={total:0};c.total++;c[r.verdict]=(c[r.verdict]??0)+1;
  c.reviews=(c.reviews??0)+(r.detail?.reviews??0);c.reviewsBlocked=(c.reviewsBlocked??0)+(r.detail?.reviewsBlocked??0);c.photos=(c.photos??0)+(r.detail?.photos??0);}
 return out;
}

/** What --apply does with one plan row: the migrate input, or null when it needs a person. */
export function applyInput(row,{mergeMatches=false,unclaimed=false,includeBlockedReviews=false}={}){
 // Reviews the place rules reject (over 300 characters or with links) would stay behind a redirected profile: a person decides.
 if((row.detail?.reviewsBlocked??0)>0&&!includeBlockedReviews)return null;
 const base={professionalId:row.professional_id,categoryId:row.category_id,vertical:row.vertical,...(row.kind?{kind:row.kind}:{}),...(unclaimed?{grantOwner:false}:{})};
 if(row.verdict==='create')return base;
 // Owner 2026-12-09: a phone/e-mail match never grants ownership; the claim flow does.
 if(mergeMatches&&(row.verdict==='match_phone'||row.verdict==='match_email'))return {...base,grantOwner:false,placeId:row.place_id,matchMethod:row.verdict.slice(6)};
 return null;
}

const sqlText=s=>`'${String(s).replace(/'/g,"''")}'`;
function psql(sql){
 const host=process.env.PGHOST||new URL(process.env.SUPABASE_DB_URL||'postgresql://x@localhost/x').hostname;
 if(!['127.0.0.1','localhost',''].includes(host)&&!process.env.PRO_LOCAL_DB_OK){console.error(`Rechazado: la base ${host} no es local. / Refused: not a local database.`);process.exit(2);}
 const r=spawnSync('psql',[...(process.env.SUPABASE_DB_URL?[process.env.SUPABASE_DB_URL]:[]),'-X','-At','-v','ON_ERROR_STOP=1'],{input:sql,encoding:'utf8',maxBuffer:1<<28});
 if(r.status!==0)throw new Error(r.stderr.trim()||'psql failed');
 return r.stdout;
}
let api=null;
const plan=async only=>api?todas(()=>api.db.rpc('dir_legacy_business_candidates',{p_map:categoryMap(only)}).order('professional_id'))
 :JSON.parse(psql(`select coalesce(jsonb_agg(to_jsonb(c)),'[]') from public.dir_legacy_business_candidates(${sqlText(JSON.stringify(categoryMap(only)))}::jsonb) c;`)||'[]');
const call=async(fn,actor,input)=>{
 if(!api)return JSON.parse(psql(`select public.${fn}(${sqlText(actor)}::uuid,${sqlText(JSON.stringify(input))}::jsonb);`));
 const r=await api.db.rpc(fn,{p_actor:actor,p_input:input});if(r.error)throw new Error(r.error.message);return r.data;
};

async function main(){
 if(flag('--api'))api=apiDb({remoteOk:flag('--remote-ok')});
 const only=value('--category');
 if(only&&!LEGACY_BUSINESS_CATEGORIES[only]){console.error(`Categoría desconocida: ${only}`);process.exit(2);}
 const actor=value('--actor');
 if((flag('--apply')||flag('--rollback'))&&!UUID.test(actor??'')){console.error('--actor <uuid de una cuenta del equipo> es obligatorio');process.exit(2);}
 if(flag('--rollback')){
  const pro=value('--professional'),reason=value('--reason')??'';
  if(!UUID.test(pro??'')||reason.trim().length<3){console.error('--professional <uuid> y --reason "<motivo>" son obligatorios');process.exit(2);}
  console.log(JSON.stringify(await call('dir_legacy_business_rollback',actor,{professionalId:pro,reason})));return;
 }
 const rows=await plan(only);
 const summary=summarize(rows);
 if(flag('--json'))console.log(JSON.stringify({summary,rows},null,1));
 else{
  console.log('Por categoría / per category:');console.table(summary);
  const review=rows.filter(r=>/^(match_name|conflict)/.test(r.verdict)||(r.detail?.reviewsBlocked??0)>0);
  if(review.length){console.log('Necesitan una decisión / need a decision:');console.table(review.map(r=>({category:r.category_id,name:r.name,verdict:r.verdict,place:r.place_id,slug:r.detail?.slug,reviewsBlocked:r.detail?.reviewsBlocked})));}
 }
 if(!flag('--apply')){console.log('Simulación: no se escribió nada. / Dry run: nothing written.');return;}
 if(flag('--merge-matches'))console.warn('AVISO / WARNING: --merge-matches funde con lugares existentes por teléfono/correo; no otorga propiedad (reclamo normal). / merges into existing places by phone/e-mail; grants NO ownership (normal claim flow).');
 const skippedBlocked=rows.filter(r=>(r.detail?.reviewsBlocked??0)>0&&!flag('--include-blocked-reviews')).length;
 if(skippedBlocked)console.log(`Omitidos por reseñas que no pueden moverse (perfil antiguo intacto, sin redirección): ${skippedBlocked}. / Skipped: reviews cannot move (old profile kept, no redirect).`);
 const one=value('--professional'),place=value('--place');
 const todo=one
  ?rows.filter(r=>r.professional_id===one).map(r=>place?{professionalId:r.professional_id,categoryId:r.category_id,vertical:r.vertical,...(r.kind?{kind:r.kind}:{}),placeId:place,matchMethod:'staff',...(flag('--unclaimed')?{grantOwner:false}:{})}:applyInput(r,{mergeMatches:flag('--merge-matches'),unclaimed:flag('--unclaimed'),includeBlockedReviews:flag('--include-blocked-reviews')}))
  :rows.map(r=>applyInput(r,{mergeMatches:flag('--merge-matches'),unclaimed:flag('--unclaimed'),includeBlockedReviews:flag('--include-blocked-reviews')}));
 let ok=0,failed=0;
 for(const input of todo.filter(Boolean)){
  try{const res=await call('dir_legacy_business_migrate',actor,input);ok++;console.log(JSON.stringify(res));}
  catch(e){failed++;console.error(`FALLÓ ${input.professionalId}: ${e.message}`);}
 }
 console.log(`Migrados ${ok}, fallidos ${failed}. / Migrated ${ok}, failed ${failed}.`);
 if(failed)process.exitCode=1;
}

if(import.meta.url===`file://${process.argv[1]}`)await main();
