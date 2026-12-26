import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {lecturaDirecta,lugaresDelAsistente} from './assistant-places';
import {readBusiness} from './d1/business';
import {comparePrices,searchPriceItems} from './price-compare-server';
import {enforceRateLimit} from '@/lib/rate-limit';
import {directoryAnswer,planDirectoryCall,type DirectoryToolBackend,type DirectoryToolResult,type ToolLocale} from './assistant-tools';
import type {PublicPlace} from './types';

// LOCAL PRO ONLY (multivertical A1/A2): server backend of the assistant directory tools. Calls the same server functions
// as the public pages (places: D1 copy or cache, assistant-places.ts; dir_place_public, public_price_search/compare), never the
// HTTP API. Server flag DIR_ASSISTANT_TOOLS_ENABLED (feature-flags.ts): ON in development and on the test Worker, OFF in
// production by default.
import {DIR_ASSISTANT_TOOLS_ENABLED as DIRECTORY_ASSISTANT_ENABLED} from './feature-flags';

export const directoryToolBackend:DirectoryToolBackend={
 async searchPlaces({vertical,province,openNow,q,limit}){
  // Never a new section search in production (assistant-places.ts): the D1 copy or an answer already in the cache.
  return (await lugaresDelAsistente(vertical,{province,abierto:!!openNow,texto:q||undefined}))?.slice(0,limit)??null;
 },
 async getPlace(slug){
  const r=await readBusiness(createAdminClient()).rpc('dir_place_public',{p_slug:slug});
  return r.error?null:(r.data as PublicPlace|null);
 },
 async searchPriceItems(q,vertical){if(!lecturaDirecta())return null;const r=await searchPriceItems(q,vertical,5);return r.ok?r.result:null;},
 async comparePrices(item,{province,vertical}){const r=await comparePrices(item,{province,vertical,sort:'unit_price',limit:10});return r.ok?r.result:null;},
};

// Directory tools run database searches, so they have their own limit on top of the route's: 10 directory questions per
// minute and 200 per day per client, counted by the shared limiter (src/lib/rate-limit.ts, one counter for every Worker isolate). Over the
// limit, or when the limiter store cannot answer, the tools are skipped and the regular assistant answers instead.
export const DIRECTORY_TOOLS_LIMITS=[['ai-assistant-directory',10,60_000],['ai-assistant-directory-day',200,86_400_000]] as const;
export async function directoryAssistantAnswer(message:string,locale:ToolLocale,req?:Request):Promise<DirectoryToolResult|null>{
 if(!DIRECTORY_ASSISTANT_ENABLED)return null;
 if(!planDirectoryCall(message))return null;
 if(req)for(const [bucket,limit,windowMs] of DIRECTORY_TOOLS_LIMITS)if(await enforceRateLimit(req,bucket,limit,windowMs))return null;
 try{return await directoryAnswer(message,directoryToolBackend,locale);}
 catch(error){console.error('[ai-assistant] directory tools failed',error instanceof Error?error.message:String(error));return null;}
}
