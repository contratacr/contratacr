import {z} from 'zod';
import {enforceRateLimit} from '@/lib/rate-limit';
import {proBoundedJson,proSameOrigin} from '@/lib/pro/route-common';
import {businessContext,shownPlaces} from '@/lib/directory/business-access';
import {suspendedBusiness} from '@/lib/directory/suspended-business';
import {readFacts,writeAttributes,writeContact,writeHours} from '@/lib/directory/facts-write';
import {readAbout,writeAbout} from '@/lib/directory/place-write';
import {overlappingWeekday} from '@/lib/directory/hours-overlap';
import {dirDbError,dirEnabledOnly,dirFail,dirOk} from '@/lib/directory/public-route';

// Launch without Pro (2026-11-18): public contact data and opening hours of a claimed place, edited by its owner or
// managers (acting as themselves). SQL: dir_owner_place_read / dir_owner_place_update (directory-owner-profile-local.sql:
// claimed place + active manager, strict keys, CAS by revision → 409, idempotent actionId, owner provenance).
//  GET (no placeId)        → {places}
//  GET ?placeId=<uuid>     → {placeId, slug, name, revision, phone, website, email, addressLine, hours}
//  POST {actionId, placeId, revision, action:'contact', place:{phone,website,email,addressLine}}
//  POST {actionId, placeId, revision, action:'hours', hours:[{weekday 0-6 (0 = domingo), opens HH:MM, closes HH:MM}]}
const uuid=z.string().uuid(),text=(max:number)=>z.string().trim().max(max).nullable();
const hhmm=z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
// 2026-11-28 (Yelp parity Y35, migration 581): «Sobre el negocio», a separate CAS (dir_owner_place_about_write).
//  GET ?placeId=<uuid>&parte=descripcion → {about, revision}
//  POST {actionId, placeId, revision, action:'about', about}   ('' removes it; 1-1500 characters, no links)
const aboutSchema=z.object({action:z.literal('about'),actionId:uuid,placeId:uuid,revision:z.number().int().min(0),about:z.string().max(1500)}).strict();
// 2026-11-28 (Yelp parity Y35, migration 582): yes/no facts of the section («Servicios y facilidades»), the place's own value.
//  GET ?placeId=<uuid>&parte=atributos → {revision, vertical, keys, values:{key:bool|null}}
//  POST {actionId, placeId, revision, action:'attributes', attributes:{key:true|false|null}}
const attributesSchema=z.object({action:z.literal('attributes'),actionId:uuid,placeId:uuid,revision:z.number().int().min(1),
 attributes:z.record(z.string().regex(/^[a-zA-Z]{2,40}$/),z.boolean().nullable())}).strict();
const ownerPlaceSchema=z.discriminatedUnion('action',[
 z.object({action:z.literal('contact'),actionId:uuid,placeId:uuid,revision:z.number().int().min(1),
  place:z.object({phone:text(30).optional(),website:text(500).optional(),email:text(254).optional(),addressLine:text(300).optional()}).strict()}).strict(),
 z.object({action:z.literal('hours'),actionId:uuid,placeId:uuid,revision:z.number().int().min(1),
  hours:z.array(z.object({weekday:z.number().int().min(0).max(6),opens:hhmm,closes:hhmm}).strict()).max(28)}).strict(),
]);
export async function GET(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 const limited=await enforceRateLimit(req,'dir-business-profile-read',60,60_000);if(limited)return limited;
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor}=c.ctx;
 const placeId=new URL(req.url).searchParams.get('placeId');
 if(!placeId)return dirOk({places:await shownPlaces(db,actor)});
 if(!uuid.safeParse(placeId).success)return dirFail(400,'invalid');
 if(new URL(req.url).searchParams.get('parte')==='atributos'){
  const a=await readFacts(db,actor,placeId,'dir_owner_place_attributes_read');
  return a.error?dirDbError(a.error):dirOk(a.data);
 }
 if(new URL(req.url).searchParams.get('parte')==='descripcion'){
  const a=await readAbout(db,actor,placeId!);
  return a.error?dirDbError(a.error):dirOk(a.data);
 }
 const r=await readFacts(db,actor,placeId,'dir_owner_place_read');
 return r.error?dirDbError(r.error):dirOk(r.data);
}
export async function POST(req:Request){
 const off=dirEnabledOnly();if(off)return off;
 if(!proSameOrigin(req))return dirFail(403,'origin','Origen no autorizado.');
 const c=await businessContext(req);if(c.error)return c.error;const {db,actor}=c.ctx;
 const limited=await enforceRateLimit(req,'dir-business-profile-'+actor,30,60_000);if(limited)return limited;
 let raw:unknown;try{raw=await proBoundedJson(req,8192);}catch{return dirFail(400,'invalid');}
 const suspended=await suspendedBusiness(req,actor);if(suspended)return suspended;
 const attrs=attributesSchema.safeParse(raw);
 if(attrs.success){
  const {action:_a,...input}=attrs.data;void _a;
  const a=await writeAttributes(db,actor,input);
  return a.error?dirDbError(a.error):dirOk(a.data);
 }
 const about=aboutSchema.safeParse(raw);
 if(about.success){
  const {action:_action,...input}=about.data;void _action;
  const a=await writeAbout(db,actor,input);
  return a.error?dirDbError(a.error):dirOk(a.data);
 }
 const body=ownerPlaceSchema.safeParse(raw);if(!body.success)return dirFail(400,'invalid');
 if(body.data.action==='hours'&&overlappingWeekday(body.data.hours)!==null)return dirFail(400,'hours_overlap','Hay franjas del mismo día que se enciman.');
 const change=JSON.parse(JSON.stringify(body.data)) as typeof body.data,r=change.action==='hours'?await writeHours(db,actor,change):await writeContact(db,actor,change);
 return r.error?dirDbError(r.error):dirOk(r.data);
}
