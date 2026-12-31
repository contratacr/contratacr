import 'server-only';
import {requirePro} from '@/lib/pro/server-access';
import {createClient} from '@/lib/supabase/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {safeGetUser} from '@/lib/supabase/get-user';
import {cookies} from 'next/headers';
import {businessDb,inItsObject} from '@/lib/pro/core/door';
import {homeAccess,readHomeSteps} from '@/lib/pro/home-guide-data';
import {STEPS_COOKIE,readStepsCookie,stepsLeft,stepsScope,type StepsLeft} from '@/lib/pro/home-guide';
import {loadFieldFlowPrefs} from '@/lib/pro/field-flow-server';
import {proPlaceHubState} from '@/lib/directory/pro-place-hub';
import type {ProPlaceHub} from '@/lib/pro/hub-sections';
import {formatBusinessName,formatFullPersonName} from '@/lib/display-name';
import type {ProSpaceProfile} from '@/components/pro/pro-space';
type Account={id:string;email?:string|null;user_metadata?:Record<string,unknown>};
/** The business of the account requirePro let in: name, public address and whether it takes calls. */
async function businessOf(user:Account){
 // Contact columns are read by the server only (migration 781); requirePro already decided whose profile this is.
 const result=await createAdminClient().from('professionals').select('id,business_name,slug,allow_phone_call,call_phone,whatsapp').eq('profile_id',user.id).maybeSingle();
 if(result.error)throw new Error('Could not load Pro profile');
 const pro=result.data;
 return {name:formatBusinessName(pro?.business_name)||formatFullPersonName(String(user.user_metadata?.full_name??''))||'ContrataCR',slug:(pro?.slug??null) as string|null,professional:!!pro?.id,callsEnabled:!!pro?.allow_phone_call&&!!(pro?.call_phone||pro?.whatsapp)};
}
/** Pro space profile for the Pro document and the job route (Round 9: shared by both pages). */
export async function proSpaceProfile(returnTo:string,locale:string):Promise<ProSpaceProfile>{
 const user=await requirePro({returnTo,locale});
 const db=await createClient();
 // Round 7C: a company member working in this owner's company (requirePro returned the owner's id).
 const real=await safeGetUser(db),memberId=real&&real.id!==user.id?real.id:null;
 return {actorId:user.id,...await businessOf(user),memberId};
}
export type NegocioInicial={nombre:string;slug:string|null;profesional:boolean;sencillo:boolean|undefined;/** It is in its own object: what is not connected there is not offered (use-has-route.ts). */enSuObjeto:boolean;lugar:ProPlaceHub|null;/** The first steps still missing, painted with the home (home-guide.tsx). */pasos:StepsLeft};
/** From the cookie this browser keeps after each answer; the records are read only the first time in a browser. */
async function pasosQueFaltan(db:ReturnType<typeof createAdminClient>,owner:string,miembro:boolean):Promise<StepsLeft>{
 // With the business kept outside these tables its route does not answer either (core/routes.ts).
 if(await inItsObject(owner)!==false)return null;
 const known=readStepsCookie((await cookies()).get(STEPS_COOKIE)?.value,stepsScope(owner,miembro));if(known!==undefined)return known;
 const person=miembro?(await safeGetUser(await createClient()))?.id:null;if(miembro&&(!person||person===owner))return null;
 const access=await homeAccess(db,owner,person??null);if(access===undefined)return null;
 const [steps,saved]=await Promise.all([readHomeSteps(db,owner,access),db.from('pro_home_memory').select('memory').eq('owner_id',owner).eq('person_id',person??owner).maybeSingle()]);
 return (saved.data?.memory as {finished?:boolean}|undefined)?.finished?null:stepsLeft(steps);
}
/** What the panel of «Mi negocio» paints first (owner 2026-12-29): its business, «Modo sencillo» and the directory entries of its menu.
 * `miembro`: the session works in another account's company; its directory entries depend on its role, so the browser asks for them.
 * What cannot be read is left out, and the panel asks again on its own. */
export async function negocioInicial(user:Account,miembro:boolean):Promise<NegocioInicial>{
 const db=createAdminClient();
 const [negocio,sencillo,lugar,pasos,there]=await Promise.all([
  businessOf(user).catch(()=>null),
  // A member session never stores a default for the owner: it only reads (field-flow-server.ts).
  businessDb(db,user.id).then(mine=>loadFieldFlowPrefs(mine,miembro?{id:user.id}:user)).then(prefs=>prefs.simpleMode,()=>undefined),
  miembro?null:proPlaceHubState(db,user.id,null).catch(()=>null),
  pasosQueFaltan(db,user.id,miembro).catch(()=>null),
  inItsObject(user.id).catch(()=>null),
 ]);
 return {nombre:negocio?.name??'',slug:negocio?.slug??null,profesional:negocio?.professional??false,sencillo,lugar,pasos,enSuObjeto:there===true};
}
