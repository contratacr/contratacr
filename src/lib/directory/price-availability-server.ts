import 'server-only';
import { cleanCache } from '@/lib/edge-cache/clean-cache';
import {createAdminClient} from '@/lib/supabase/admin';
import {publicValue} from '@/lib/edge-cache/public-rpc';
import {SECTION_LAST_GOOD} from './read-deadline';
import {DIR_ENABLED} from './feature-flags';
import {somethingToCompare} from './d1/comparator';
import {pricedInTwoPlaces,pricedPlacesFromCopy} from './d1/prices';

// Price UI appears by itself only where there is data (owner 2026-12-10). Both checks are cached 10 minutes and answer
// «no» on any problem, so a failure only hides an entry point.
/** Section → vertical of the sections whose search filters by one product's price. */
const PRODUCT_VERTICAL:Record<string,string>={farmacias:'pharmacy',supermercados:'grocery',pulperias:'convenience',ferreterias:'hardware',veterinarias:'vet_pets'};
/** Places with current prices a section needs before phones offer «Precio de un producto». */
export const MIN_PRICED_PLACES=10;

// A failure is never cached, so after one both checks answer «no» for a minute instead of making every page wait on a
// database that is already struggling.
let failedUntil=0;
async function guarded<T>(read:()=>Promise<T>,fallback:T):Promise<T>{
 if(Date.now()<failedUntil)return fallback;
 try{return await read();}catch{failedUntil=Date.now()+60_000;return fallback;}
}

const comparable=cleanCache(()=>somethingToCompare(comparableFromDatabase),['price-comparable-v2'],{revalidate:600});
async function comparableFromDatabase():Promise<boolean>{
 // The copy of the prices (docs/infra/precios-d1.md) knows when no product is in two places: then this first question is not asked.
 if(await pricedInTwoPlaces()!==false){
  // Short bound: the layout waits for this answer, so a slow database only hides the links.
  const {data,error}=await createAdminClient({timeoutMs:1500}).rpc('public_price_overview',{p_vertical:null,p_category:null,p_limit:1});
  if(error){console.error('[precios] availability failed',(error as {code?:string}).code);throw new Error('public_price_overview');}
  // Products come ordered by number of stores: there is something to compare once the first one has two.
  if(((data as {items?:{offers:number}[]}|null)?.items?.[0]?.offers??0)>=2)return true;
 }
 // Or a catalogued product priced today by two online stores (price_offers_current: one row per item × store).
 // Answered by the database (migration 797); up to 1000 rows came here for this yes or no. Without the function, as before.
 const quick=await createAdminClient({timeoutMs:1500}).rpc('price_offers_comparable');
 if(!quick.error)return quick.data===true;
 if(quick.error.code!=='PGRST202')throw new Error('price_offers_comparable');// unknown, not «no»: never kept
 const now=new Date().toISOString();
 const web=await createAdminClient({timeoutMs:1500}).from('price_offers_current').select('item_id,price_items!inner(price_catalog!inner(item_id))')
  .gt('stale_after',now).order('item_id').limit(1000);
 if(web.error)throw new Error('price_offers_current');// unknown, not «no»: never kept
 const ids=(web.data as {item_id:string}[]).map(r=>r.item_id);
 return ids.some((id,i)=>i>0&&ids[i-1]===id);
}

/** Whether menus link to «Comparar precios»: at least one product with a current price in two stores. National fuel
 *  prices do not count (they are the same everywhere; /gasolineras shows them). */
export async function pricesComparable():Promise<boolean>{
 if(!DIR_ENABLED)return false;
 // Every page's layout waits for this before anything else: after a deploy or a quiet night it cost up to 3 s of cold reads
 // (2026-12-22). The last good answer (R2, public-rpc.ts) is used at once and refreshed behind.
 return guarded(()=>publicValue('price-comparable-v2',()=>comparable(),{freshSeconds:600,...SECTION_LAST_GOOD}),false);
}

const pricedPlaces=cleanCache(async(vertical:string):Promise<number>=>{
 const copied=await pricedPlacesFromCopy(vertical,MIN_PRICED_PLACES);if(copied!==null)return copied;
 // Only «are there at least MIN_PRICED_PLACES» matters (migration 797). Without the function, the rows as before.
 const quick=await createAdminClient({timeoutMs:1500}).rpc('price_places_count',{p_vertical:vertical,p_enough:MIN_PRICED_PLACES});
 if(!quick.error)return Number(quick.data)||0;
 if(quick.error.code!=='PGRST202'){console.error('[precios] priced places failed',quick.error.code);throw new Error('price_places_count');}
 const now=new Date().toISOString();
 const {data,error}=await createAdminClient({timeoutMs:1500}).from('price_observations').select('place_id,dir_places!inner(vertical_id,status)')
  .eq('moderation_status','published').eq('currency','CRC').eq('dir_places.vertical_id',vertical).eq('dir_places.status','published')
  .lte('valid_from',now).gt('stale_after',now).or(`valid_to.is.null,valid_to.gt.${now}`).limit(1000);
 if(error){console.error('[precios] priced places failed',error.code);throw new Error('price_observations');}
 return new Set((data??[]).map(r=>r.place_id)).size;
},['price-places-v1'],{revalidate:600});

export async function sectionHasProductPrices(section:string):Promise<boolean>{
 const vertical=PRODUCT_VERTICAL[section];
 if(!vertical)return false;
 return await guarded(()=>publicValue(`price-places-v1-${vertical}`,()=>pricedPlaces(vertical),{freshSeconds:600,...SECTION_LAST_GOOD}),0)>=MIN_PRICED_PLACES;
}
