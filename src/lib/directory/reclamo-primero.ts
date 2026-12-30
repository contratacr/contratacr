import 'server-only';
import {firstHere,settleItem,waitingOf} from '@/lib/contact/first';
import {placeToClaimFromCopy as placeOf} from './d1/claims';

// The claim of a business that the team reviews (cédula jurídica or documents), saved first in the encrypted base (docs/infra/negocio-primero-d1.md). Only loaded where CLAIMS_D1_WRITE was ever
// set. It grants nothing: whose the business is, is decided by the team, in Supabase. A claim with a code never comes here: the code needs Supabase.
type Result={data:unknown;error:{code?:string;hint?:string;message:string}|null};
export type ReviewedClaim={actionId:string;claimId:string;slug:string;method:'hacienda_juridica'|'document_review';evidence:Record<string,unknown>;note?:string};
const /** The limit is of 5 a day and 3 of each business in a month: with fewer than these waiting, there is hardly any doubt. */FEW=3,LASTS_MS=30*86_400_000;

/** dir_claim_open_reviewed (277). `usual`: the call to Supabase, as always. */
export async function claimFirst(actor:string,input:ReviewedClaim,usual:()=>PromiseLike<Result>):Promise<Result>{
 const place=await placeOf(actor,input.slug);
 const r=await firstHere<Result>({part:'claims',actor,act:input.actionId,item:place?.id??'',call:'dir_claim_open_reviewed',input,usual,
  ok:a=>!a.error?true:/^(P0002|22023|23505|23514|40001|42501|54000)$/.test(a.error.code??'')?false:null,judge:async()=>{
   if(!place||!place.free||place.mine+(await waitingOf(actor,'claims')).filter(w=>!w.parked).length>=FEW)return null;
   return{answer:{claimId:input.claimId,status:'open',method:input.method,isDispute:false,expiresAt:new Date(Date.now()+LASTS_MS).toISOString()},name:place.name};
  }});
 return 'usual' in r?r.usual:'error' in r?{data:null,error:r.error}:{data:r.data,error:null};
}
/** Before a claim with a code of the same business: what waited arrived first. False: it could not be sent now. */
export async function claimsArrive(actor:string,slug:string):Promise<boolean>{
 const place=await placeOf(actor,slug);return !place||settleItem(place.id,'claims');
}
/** The claims of this person that Supabase does not have yet, as openClaims gives them. */
export const claimsWaiting=async(actor:string)=>(await waitingOf(actor,'claims')).map(w=>({slug:String(w.input.slug),name:w.name??'',waitingCode:false}));
