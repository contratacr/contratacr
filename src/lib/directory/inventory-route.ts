import {z} from 'zod';
import {DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proActor,proBoundedJson,proRouteHeaders,proSameOrigin} from '@/lib/pro/route-common';
import {LISTING_ERROR_HINTS,listingMutationSchema,type ListingMutationInput} from '@/lib/directory/listing-schemas';
import {inventoryPageSchema,listingAssignAgentSchema} from '@/lib/directory/listing-inventory';
import {writeArea} from '@/lib/data-d1';
import type {Area} from '@/lib/data-d1/areas';
import {proHasModule} from '@/lib/pro/api-access-module';

// Inventory of vehicle/property listings of a seller. Served at /api/negocio/anuncios (main Worker) and, for the screens already open, at /api/pro/dir-listings (aux).
//  GET  ?vertical=vehiculos|inmuebles → InventoryPage (dir_listing_owner_list)
//  POST listingMutationSchema (create/update/status/renew → dir_listing_mutate) | listingAssignAgentSchema
//       (assign_agent → dir_listing_assign_agent). CAS by `revision` (40001 → 409 conflict);
//       idempotent by `actionId` (same input → same answer; other input → 22023 → 400).
// `first`: only at the main Worker, which has the encrypted base, and only where LISTINGS_D1_WRITE was ever set (docs/infra/anuncios-primero-d1.md): what is saved goes there first.
// Errors answer {error, reason}; the UI translates `reason` with inventoryErrorText().
export type First=()=>Promise<typeof import('./anuncio-primero')>;
/** The copy that judges what is saved first: it must know what was saved by the usual way. */
export const OWN:readonly Area[]=['inventario'];
const fail=(status:number,reason:string,error:string)=>Response.json({error,reason},{status,headers:proRouteHeaders});

// Module gate (F4): vehicles → auto_inventory (edition autos), properties → property_inventory (bienes raíces).
// pro_has_module builds on pro_entitled, so expired or banned accounts are refused. Pro is free at launch
// (paywall off): any module of the chosen edition is on.
const proModuleAccess=(db:Parameters<typeof proHasModule>[0],actor:string,module:'auto_inventory'|'property_inventory')=>proHasModule(db,actor,module);

function dbError(error:{code?:string;hint?:string;message?:string}){
 const hint=error.hint as keyof typeof LISTING_ERROR_HINTS|undefined;
 if(hint&&hint in LISTING_ERROR_HINTS){const m=LISTING_ERROR_HINTS[hint];return fail(m.status,m.code,'No se pudo completar la operación.');}
 switch(error.code){
  case '40001':return fail(409,'conflict','El anuncio cambió. Recargue antes de guardar.');
  case 'P0002':return fail(404,'not_found','El anuncio no está disponible.');
  case '54000':return fail(409,'listing_limit_private','Alcanzó el límite de anuncios.');
  case '22023':case '23514':case '22P02':return fail(400,'invalid','Revise los datos del anuncio.');
  case '42501':return fail(403,'module_unavailable','Sin acceso.');
  default:return fail(503,'unavailable','No se pudo completar la operación.');
 }
}
type Db=Extract<Awaited<ReturnType<typeof proActor>>,{error:null}>['db'];
const verticalSchema=z.enum(['vehiculos','inmuebles']);
const moduleOf=(v:'vehiculos'|'inmuebles')=>v==='vehiculos'?'auto_inventory' as const:'property_inventory' as const;

export async function readInventory(req:Request,first?:First){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const q=new URL(req.url).searchParams;if([...q.keys()].length!==1)return fail(400,'invalid','Consulta inválida.');
  const vertical=verticalSchema.safeParse(q.get('vertical'));if(!vertical.success)return fail(400,'invalid','Consulta inválida.');
  const hasModule=await proModuleAccess(a.db,a.user.id,moduleOf(vertical.data));
  const own=await first?.(),left=await own?.listingsWaiting(a.user.id);
  // Expiry: dir_listing_expire_due needs a staff actor; the owner reader reports published rows past expires_at as 'expired'.
  const result=await a.db.rpc('dir_listing_owner_list',{p_actor:a.user.id,p_vertical:vertical.data});
  if(result.error)return dbError(result.error);
  const page=inventoryPageSchema.safeParse(result.data);if(!page.success)return fail(503,'unavailable','Respuesta inválida.');
  // V6/R3 (2026-11-29): without the module, a PRIVATE seller (no managed business page) still uses the inventory within
  // the private limits of the SQL (dir_listing_limits); businesses need the edition module.
  if(!hasModule&&page.data.sellerKind!=='private')return fail(403,'module_unavailable','Sin acceso.');
  return Response.json(own&&left?.length?own.inventoryNow(page.data,left):page.data,{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudo cargar el inventario. Reintente.');}
}

/** To the database, as always. */
async function save(db:Db,actor:string,input:ListingMutationInput,copies:readonly Area[]):Promise<Response>{
 // Module by vertical: create carries it; other actions read it from the owner's listing (P0002 if not theirs).
 let vertical:'vehiculos'|'inmuebles',privateSeller:boolean;
 if(input.action==='create'){vertical=input.listing.vertical;privateSeller=input.listing.sellerKind==='private'&&!input.listing.placeId;}
 else{
  const own=await db.from('dir_listings').select('vertical,status,seller_profile_id,seller_kind').eq('id',input.listingId).maybeSingle();
  if(own.error)return dbError(own.error);
  if(!own.data||own.data.seller_profile_id!==actor)return fail(404,'not_found','El anuncio no está disponible.');
  vertical=own.data.vertical as 'vehiculos'|'inmuebles';privateSeller=own.data.seller_kind==='private';
  // The minimum of photos to publish is enforced by dir_listing_mutate (hint dir_listing_photos_missing → 422).
 }
 // V6/R3: private listings (no business page) need no Pro module; the SQL applies the private limits.
 if(!privateSeller&&!await proModuleAccess(db,actor,moduleOf(vertical)))return fail(403,'module_unavailable','Sin acceso.');
 // `guardados`: whoever saved this listing sees its new title, price or status (docs/infra/guardados-d1.md); `anuncios`: and its public page (anuncios-d1.md).
 // place_id must be a place this seller actively manages: dir_listing_mutate checks it (42501 dir_listing_place_not_managed).
 const result=await writeArea([...copies,'guardados','anuncios'],()=>db.rpc('dir_listing_mutate',{p_actor:actor,p_input:input}));
 if(result.error)return dbError(result.error);
 return Response.json(result.data,{headers:proRouteHeaders});
}

export async function writeInventory(req:Request,first?:First){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 if(!proSameOrigin(req))return fail(403,'origin','Origen no autorizado.');
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const limited=await enforceRateLimit(req,'dir-listings-'+a.user.id,120,60000);if(limited)return limited;
  let raw:unknown;try{raw=await proBoundedJson(req,32768);}catch{return fail(400,'invalid','Revise los datos del anuncio.');}
  const copies=first?OWN:[],assign=listingAssignAgentSchema.safeParse(raw);
  if(assign.success){
   if(!await proModuleAccess(a.db,a.user.id,'property_inventory'))return fail(403,'module_unavailable','Sin acceso.');
   // They share the revision: what waited goes before.
   if(first&&!await (await first()).listingArrives(assign.data.listingId))return fail(503,'unavailable','No se pudo completar la operación.');
   const result=await writeArea([...copies,'anuncios'],()=>a.db.rpc('dir_listing_assign_agent',{p_actor:a.user.id,p_input:assign.data}));
   return result.error?dbError(result.error):Response.json(result.data,{headers:proRouteHeaders});
  }
  const parsed=listingMutationSchema.safeParse(raw);if(!parsed.success)return fail(400,'invalid','Revise los datos del anuncio.');
  const input=parsed.data;
  if(!first)return await save(a.db,a.user.id,input,copies);
  const r=await (await first()).listingFirst(a.user.id,input,()=>save(a.db,a.user.id,input,copies));
  return 'usual' in r?r.usual:'error' in r?dbError(r.error):Response.json(r.data,{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudo comprobar el guardado. Reintente la misma operación.');}
}
