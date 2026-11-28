import {z} from 'zod';
import {DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {proActor,proBoundedJson,proRouteHeaders,proSameOrigin} from '@/lib/pro/route-common';
import {proHasModule} from '@/lib/pro/api-access-module';
import {listingRequestPageSchema,listingRequestSchema,listingRequestStatusSchema} from '@/lib/directory/listing-requests';

// Multivertical V5 (2026-11-28): the seller's requests on their vehicle/property listings (Pro inventory).
//  GET  ?vertical=vehiculos|inmuebles → {items, open} (dir_listing_request_owner_list; seller only, latest 200)
//  POST {requestId, status: seen|closed} → dir_listing_request_set_status (P0002 when the request is not theirs)
// Module gate like /api/pro/dir-listings: vehicles → auto_inventory, properties → property_inventory.
const fail=(status:number,reason:string,error:string)=>Response.json({error,reason},{status,headers:proRouteHeaders});
const verticalSchema=z.enum(['vehiculos','inmuebles']);
const moduleOf=(v:'vehiculos'|'inmuebles')=>v==='vehiculos'?'auto_inventory' as const:'property_inventory' as const;

export async function GET(req:Request){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const q=new URL(req.url).searchParams;if([...q.keys()].length!==1)return fail(400,'invalid','Consulta inválida.');
  const vertical=verticalSchema.safeParse(q.get('vertical'));if(!vertical.success)return fail(400,'invalid','Consulta inválida.');
  if(!await proHasModule(a.db,a.user.id,moduleOf(vertical.data)))return fail(403,'module_unavailable','Sin acceso.');
  const r=await a.db.rpc('dir_listing_request_owner_list',{p_actor:a.user.id,p_vertical:vertical.data});
  if(r.error)return fail(503,'unavailable','No se pudieron cargar las solicitudes.');
  const page=listingRequestPageSchema.safeParse(r.data);if(!page.success)return fail(503,'unavailable','Respuesta inválida.');
  return Response.json(page.data,{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudieron cargar las solicitudes.');}
}

export async function POST(req:Request){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 if(!proSameOrigin(req))return fail(403,'origin','Origen no autorizado.');
 try{
  const a=await proActor(req);if(a.error)return a.error;
  let raw:unknown;try{raw=await proBoundedJson(req,1024);}catch{return fail(400,'invalid','Solicitud inválida.');}
  const body=listingRequestStatusSchema.safeParse(raw);if(!body.success)return fail(400,'invalid','Solicitud inválida.');
  const r=await a.db.rpc('dir_listing_request_set_status',{p_actor:a.user.id,p_input:body.data});
  if(r.error)return r.error.code==='P0002'?fail(404,'not_found','La solicitud no está disponible.'):fail(503,'unavailable','No se pudo actualizar la solicitud.');
  const item=listingRequestSchema.safeParse(r.data);if(!item.success)return fail(503,'unavailable','Respuesta inválida.');
  return Response.json(item.data,{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudo actualizar la solicitud.');}
}
