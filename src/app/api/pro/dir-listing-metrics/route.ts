import {z} from 'zod';
import {DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {proActor,proRouteHeaders} from '@/lib/pro/route-common';
import {listingMetricsSchema} from '@/lib/directory/listing-inventory';
import {listingViewsFrom} from '@/lib/counters/server';

// Multivertical V7 (migration 599): seller metrics of their own listings — views (once per device and day, never bots
// or the seller), requests by type and saves. GET ?vertical=vehiculos|inmuebles&days=7|30|90. Aggregates only; no
// person behind a count is ever returned. Seller-only data, so no edition module is needed (private sellers too).
const fail=(status:number,reason:string,error:string)=>Response.json({error,reason},{status,headers:proRouteHeaders});
const querySchema=z.object({vertical:z.enum(['vehiculos','inmuebles']),days:z.enum(['7','30','90']).default('30')}).strict();
export async function GET(req:Request){
 if(!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404,headers:proRouteHeaders});
 try{
  const a=await proActor(req);if(a.error)return a.error;
  const q=querySchema.safeParse(Object.fromEntries(new URL(req.url).searchParams));if(!q.success)return fail(400,'invalid','Consulta inválida.');
  const r=await a.db.rpc('dir_listing_owner_metrics',{p_actor:a.user.id,p_vertical:q.data.vertical,p_days:Number(q.data.days)});
  if(r.error)return fail(503,'unavailable','No se pudieron cargar las estadísticas.');
  const page=listingMetricsSchema.safeParse(r.data);if(!page.success)return fail(503,'unavailable','Respuesta inválida.');
  // Only the person's own listings (the database chose them); with the counters in Durable Objects, their views come from there.
  return Response.json(await listingViewsFrom(page.data),{headers:proRouteHeaders});
 }catch{return fail(503,'unavailable','No se pudieron cargar las estadísticas.');}
}
