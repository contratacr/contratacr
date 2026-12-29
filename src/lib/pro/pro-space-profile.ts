import 'server-only';
import {requirePro} from '@/lib/pro/server-access';
import {createClient} from '@/lib/supabase/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {safeGetUser} from '@/lib/supabase/get-user';
import {loadFieldFlowPrefs} from '@/lib/pro/field-flow-server';
import {proPlaceHubState} from '@/lib/directory/pro-place-hub';
import type {ProPlaceHub} from '@/lib/pro/hub-sections';
import type {ProSpaceProfile} from '@/components/pro/pro-space';
type Account={id:string;email?:string|null;user_metadata?:Record<string,unknown>};
/** The business of the account requirePro let in: name, public address and whether it takes calls. */
async function businessOf(user:Account){
 // Contact columns are read by the server only (migration 781); requirePro already decided whose profile this is.
 const result=await createAdminClient().from('professionals').select('id,business_name,slug,allow_phone_call,call_phone,whatsapp').eq('profile_id',user.id).maybeSingle();
 if(result.error)throw new Error('Could not load Pro profile');
 const pro=result.data;
 return {name:String(pro?.business_name||user.user_metadata?.full_name||'ContrataCR Pro'),slug:(pro?.slug??null) as string|null,professional:!!pro?.id,callsEnabled:!!pro?.allow_phone_call&&!!(pro?.call_phone||pro?.whatsapp)};
}
/** Pro space profile for the Pro document and the job route (Round 9: shared by both pages). */
export async function proSpaceProfile(returnTo:string,locale:string):Promise<ProSpaceProfile>{
 const user=await requirePro({returnTo,locale});
 const db=await createClient();
 // Round 7C: a company member working in this owner's company (requirePro returned the owner's id).
 const real=await safeGetUser(db),memberId=real&&real.id!==user.id?real.id:null;
 return {actorId:user.id,...await businessOf(user),memberId};
}
export type NegocioInicial={nombre:string;slug:string|null;profesional:boolean;sencillo:boolean|undefined;lugar:ProPlaceHub|null};
/** What the panel of «Mi negocio» paints first (owner 2026-12-29): its business, «Modo sencillo» and the directory entries of its menu.
 * `miembro`: the session works in another account's company; its directory entries depend on its role, so the browser asks for them.
 * What cannot be read is left out, and the panel asks again on its own. */
export async function negocioInicial(user:Account,miembro:boolean):Promise<NegocioInicial>{
 const db=createAdminClient();
 const [negocio,sencillo,lugar]=await Promise.all([
  businessOf(user).catch(()=>null),
  // A member session never stores a default for the owner: it only reads (field-flow-server.ts).
  loadFieldFlowPrefs(db,miembro?{id:user.id}:user).then(prefs=>prefs.simpleMode,()=>undefined),
  miembro?null:proPlaceHubState(db,user.id,null).catch(()=>null),
 ]);
 return {nombre:negocio?.name??'',slug:negocio?.slug??null,profesional:negocio?.professional??false,sencillo,lugar};
}
