import {z} from 'zod';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {businessContext} from '@/lib/directory/business-access';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {messageTextOk} from '@/lib/directory/place-messages';
import {readOffers,writeOffer} from '@/lib/directory/place-write';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Yelp parity Y39 (migration 603): «Mi negocio › Ofertas». Owner/managers of a claimed place (as themselves).
//  GET ?placeId=<uuid> → {offers:[{id,title,terms,startsOn,endsOn,onCheckin,status}]}
//  POST {op:'create', offerId, placeId, title, terms, startsOn, endsOn, onCheckin} | {op:'end', offerId, placeId}
// Offers never change the order of any list (dir_search only filters by them with offers=1).
const uuid=z.string().uuid(),day=z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const schema=z.discriminatedUnion('op',[
 z.object({op:z.literal('create'),offerId:uuid,placeId:uuid,title:z.string().trim().min(3).max(80),terms:z.string().trim().min(1).max(500),startsOn:day,endsOn:day,onCheckin:z.boolean()}).strict(),
 z.object({op:z.literal('end'),offerId:uuid,placeId:uuid}).strict(),
]);
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor}=c.ctx;
 const limited=await enforceRateLimit(req,'dir-business-offers-read-'+actor,60,60_000);if(limited)return limited;
 const placeId=new URL(req.url).searchParams.get('placeId');if(!uuid.safeParse(placeId).success)return dirFail(400,'invalid');
 const r=await readOffers(db,actor,placeId!);
 return r.error?dirDbError(r.error):dirOk({offers:r.data??[]});
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor}=c.ctx;
 const limited=await enforceRateLimit(req,'dir-business-offers-'+actor,20,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,4096);}catch{return dirFail(400,'invalid');}
 const body=schema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 if(body.data.op==='create'&&!messageTextOk(body.data.title,body.data.terms))return dirFail(400,'invalid');
 // A suspended professional may stop what is published, not publish it (as /api/offers).
 if(body.data.op==='create'){const suspended=await suspendedBusiness(req,actor);if(suspended)return suspended;}
 const r=await writeOffer(db,actor,body.data);
 return r.error?dirDbError(r.error):dirOk(r.data);
}
