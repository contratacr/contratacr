import {DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proActor,proBoundedJson,proRouteHeaders,proSameOrigin} from '@/lib/pro/route-common';
import {writeArea} from '@/lib/data-d1';
import {proHasModule} from '@/lib/pro/api-access-module';
import {LISTING_ERROR_HINTS} from '@/lib/directory/listing-schemas';
import {dealerFinancingSchema,listingFinancingSchema} from '@/lib/directory/listing-inventory';

// Multivertical V7 (migration 599): financing DECLARED by a dealer for its business page (dir_listing_financing).
//  GET  → {items:[{placeId,name,slug,financing|null}]} for the vehicle-dealer pages the actor actively manages.
//  POST listingFinancingSchema → dir_listing_financing_set (own financing or a bank with its name, annual rate, maximum
//       term, minimum down payment; financing:null withdraws it). CAS by revision (40001 → 409), idempotent actionId.
// Needs the auto_inventory module (edition Autos). ContrataCR never verifies these terms: every public surface says so.
const fail=(status:number,reason:string,error:string)=>Response.json({error,reason},{status,headers:proRouteHeaders});
function dbError(error:{code?:string;hint?:string}){
 const hint=error.hint as keyof typeof LISTING_ERROR_HINTS|undefined;
 if(hint&&hint in LISTING_ERROR_HINTS){const m=LISTING_ERROR_HINTS[hint];return fail(m.status,m.code,'No se pudo completar la operación.');}
 switch(error.code){
  case '40001':return fail(409,'conflict','Las condiciones cambiaron. Recargue antes de guardar.');
  case 'P0002':return fail(404,'not_found','La ficha no está disponible.');
  case '22023':case '23514':case '22P02':return fail(400,'invalid','Revise las condiciones.');
  default:return fail(503,'unavailable','No se pudo completar la operación.');
 }
}
export async function GET(req:Request){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 try{
  const a=await proActor(req);if(a.error)return a.error;
  if(!await proHasModule(a.db,a.user.id,'auto_inventory'))return fail(403,'module_unavailable','Sin acceso.');
  const managed=await a.db.from('dir_place_managers').select('place_id').eq('user_id',a.user.id).eq('status','active');
  if(managed.error)return fail(503,'unavailable','No se pudo cargar.');
  const ids=(managed.data??[]).map(m=>m.place_id as string);if(!ids.length)return Response.json({items:[]},{headers:proRouteHeaders});
  const [places,fin]=await Promise.all([
   a.db.from('dir_places').select('id,name,slug,status').in('id',ids).eq('vertical_id','vehicle_dealer').neq('status','removed'),
   a.db.from('dir_listing_financing').select('place_id,revision,status,annual_rate_pct,max_term_months,min_down_payment_pct,provider_kind,provider_name,declared_at').in('place_id',ids),
  ]);
  if(places.error||fin.error)return fail(503,'unavailable','No se pudo cargar.');
  const byPlace=new Map((fin.data??[]).map(f=>[f.place_id as string,f]));
  const items=(places.data??[]).map(p=>{const f=byPlace.get(p.id as string);return {placeId:p.id as string,name:p.name as string,slug:p.slug as string,
   financing:f?{revision:Number(f.revision),status:f.status as 'active'|'withdrawn',annualRatePct:Number(f.annual_rate_pct),maxTermMonths:Number(f.max_term_months),
    minDownPaymentPct:Number(f.min_down_payment_pct),providerKind:(f.provider_kind==='bank'?'bank':'own') as 'own'|'bank',providerName:(f.provider_name as string|null)??null,declaredAt:String(f.declared_at)}:null};});
  return Response.json(dealerFinancingSchema.parse({items}),{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudo cargar.');}
}
export async function POST(req:Request){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 if(!proSameOrigin(req))return fail(403,'origin','Origen no autorizado.');
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const limited=await enforceRateLimit(req,'dir-listing-financing-'+a.user.id,30,60_000);if(limited)return limited;
  if(!await proHasModule(a.db,a.user.id,'auto_inventory'))return fail(403,'module_unavailable','Sin acceso.');
  let raw:unknown;try{raw=await proBoundedJson(req,2048);}catch{return fail(400,'invalid','Revise las condiciones.');}
  const parsed=listingFinancingSchema.safeParse(raw);
  if(!parsed.success)return fail(422,parsed.error.issues.some(i=>i.path.includes('providerName'))?'listing_financing_provider':'listing_financing_range','Revise las condiciones.');
  const r=await writeArea('anuncios',()=>a.db.rpc('dir_listing_financing_set',{p_actor:a.user.id,p_input:parsed.data}));
  return r.error?dbError(r.error):Response.json(r.data,{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudo comprobar el guardado. Reintente la misma operación.');}
}
