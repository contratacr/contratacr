import {z} from 'zod';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {businessContext} from '@/lib/directory/business-access';
import {closeUnsaved} from '@/lib/directory/unsaved-changes';
import {dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// «Entendido» in the notice of a change that was not saved in the end (docs/infra/lo-del-dueno-primero-d1.md, section 6).
//  POST {part, placeId, at} → {ok:true}. Each account closes only its own, also of a business that it no longer manages.
const schema=z.object({part:z.string().regex(/^[a-z]{2,20}$/),placeId:z.string().uuid(),at:z.number().int().min(0)}).strict();
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const c=await businessContext(req);if(c.error)return c.error;
 const limited=await enforceRateLimit(req,'dir-business-unsaved-'+c.ctx.actor,30,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,1024);}catch{return dirFail(400,'invalid');}
 const body=schema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 try{await closeUnsaved(c.ctx.actor,body.data);}catch{return dirFail(503,'unavailable','No disponible en este momento.');}
 return dirOk({ok:true});
}
