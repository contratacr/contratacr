import {z} from 'zod';
import {buildPlaceCreateInput} from './admin-place-create';
import {requestPlaceId,requestPlaceSlug} from './place-request';

// «Crear mi negocio» (owner 2026-12-09, Yelp for Business model). POST /api/negocio/crear → dir_place_owner_create
// (migration 680): a draft place owned at once by the person (approved 'owner_created' claim + owner row, like a
// completed claim), published when its phone is verified (/api/negocio/crear/codigo + /verificar). Unverified places stay
// «Pendiente de verificación» (draft, visible only to the owner) and the team still sees them in «Lugares nuevos».

const hour=z.object({weekday:z.number().int().min(0).max(6),opens:z.string().max(5),closes:z.string().max(5)}).strict();
export const ownerCreateSchema=z.object({
 actionId:z.string().uuid(),
 /** true after the person saw the likely duplicates and answered "No es ninguno". Exact duplicates stay refused. */
 ignoreDuplicates:z.boolean().optional(),
 place:z.object({
  vertical:z.string().max(40),name:z.string().max(160),kind:z.string().max(30).optional(),
  adminArea1:z.string().max(80),adminArea2:z.string().max(80),adminArea3:z.string().max(80).optional(),
  addressLine:z.string().max(300).optional(),lat:z.number().nullable().optional(),lng:z.number().nullable().optional(),
  phone:z.string().max(30).optional(),whatsapp:z.string().max(30).optional(),
 }).strict(),
 hours:z.array(hour).max(28).optional(),
}).strict();

/** Same checks as the team's form (placeMutationSchema via buildPlaceCreateInput) plus: zone and a phone are required. */
export function buildOwnerCreate(raw:unknown):{ok:true;actionId:string;ignoreDuplicates:boolean;place:Record<string,unknown>;hours:{weekday:number;opens:string;closes:string}[]}|{ok:false;field:string}{
 const req=ownerCreateSchema.safeParse(raw);
 if(!req.success)return {ok:false,field:String(req.error.issues[0]?.path.slice(-1)[0]??'invalid')};
 const p=req.data.place;
 if(p.name.trim().length<2)return {ok:false,field:'name'};
 if(!p.adminArea1.trim()||!p.adminArea2.trim())return {ok:false,field:'zone'};
 if(!(p.phone??'').trim()&&!(p.whatsapp??'').trim())return {ok:false,field:'phone'};
 const built=buildPlaceCreateInput({kind:'place_create',actionId:req.data.actionId,place:p,hours:req.data.hours??[]});
 return built.ok?{ok:true,actionId:built.input.actionId,ignoreDuplicates:req.data.ignoreDuplicates===true,place:built.input.place,hours:built.input.hours}:built;
}

/** Stable ids for one creation (a retry with the same actionId never creates a second place). */
export async function ownerCreateIds(actor:string,actionId:string,name:string){
 const placeId=await requestPlaceId(actor,`owner-create:${actionId}`),claimId=await requestPlaceId(actor,`owner-claim:${actionId}`);
 return {placeId,claimId,slug:requestPlaceSlug(name,placeId)};
}

const STOP=new Set(['el','la','los','las','de','del','y','en','the','and','of','soda','bar','tienda','restaurante','servicio','servicios','sa','srl']);
export const normName=(v:string)=>v.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
/** Significant words of a name (for the likely-duplicate lookup in the same canton). */
export const nameWords=(v:string)=>[...new Set(normName(v).split(' ').filter(w=>w.length>=3&&!STOP.has(w)))].slice(0,4);
export const phoneDigits=(v:unknown)=>typeof v==='string'?v.replace(/\D/g,'').slice(-8):'';

/** Hash namespace of the phone code (never the same input as a claim code). */
export const ownerPhoneCodeKey=(placeId:string)=>`owner-phone-${placeId}`;

/** Database without migration 680: PostgREST «function not found» / Postgres undefined function. */
export const isMissingFunction=(e:{code?:string}|null|undefined)=>e?.code==='PGRST202'||e?.code==='42883';
