import {DIRECTORY_LISTINGS_ENABLED,DIR_ENABLED} from '@/lib/directory/feature-flags';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import { readingPerson } from '@/lib/session/gateway';
import {dirFail,dirOk} from '@/lib/directory/public-route';

// Multivertical V7 (migration 599): the signed-in person's saved listings that are still public (newest first, 100 max),
// for Mi panel › Guardados. Only public fields (code, title, vertical, price, status).
export async function GET(){
 if(!DIR_ENABLED||!DIRECTORY_LISTINGS_ENABLED)return new Response(null,{status:404});
 const user=await readingPerson(await createClient());if(!user)return dirFail(401,'signin','Inicie sesión.');
 const db=createAdminClient();
 const saves=await db.from('dir_listing_saves').select('listing_id,created_at').eq('profile_id',user.id).order('created_at',{ascending:false}).limit(100);
 if(saves.error)return dirFail(503,'unavailable');
 const ids=(saves.data??[]).map(s=>s.listing_id as string);if(!ids.length)return dirOk({items:[]});
 const rows=await db.from('dir_listings').select('id,public_code,title,vertical,price_minor,currency,status,moderation_status,expires_at').in('id',ids);
 if(rows.error)return dirFail(503,'unavailable');
 const now=Date.now(),byId=new Map((rows.data??[]).map(r=>[r.id as string,r]));
 const items=ids.map(id=>byId.get(id)).filter((r):r is NonNullable<typeof r>=>!!r&&['published','reserved'].includes(r.status)&&['clear','approved'].includes(r.moderation_status)&&(!r.expires_at||Date.parse(r.expires_at)>now))
  .map(r=>({code:r.public_code as string,title:r.title as string,vertical:r.vertical as 'vehiculos'|'inmuebles',priceMinor:Number(r.price_minor),currency:r.currency as 'CRC'|'USD',status:r.status as 'published'|'reserved'}));
 return dirOk({items});
}
