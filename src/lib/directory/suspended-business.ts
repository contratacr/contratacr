import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';
import {mensajeDeError} from '@/lib/api-errors';

/** A professional that the team suspended publishes nothing as the business they manage (as refuseSuspended, lib/session/closed). With several ids (from a team:
 * who writes and the account written for) any of them is enough. A lookup that fails does not refuse: what D1 saves first is still saved while Supabase does not answer. */
export async function suspendedBusiness(req:Request,...ids:string[]):Promise<Response|null>{
 for(const id of new Set(ids)){
  const {data,error}=await createAdminClient().from('professionals').select('is_banned').eq('profile_id',id).maybeSingle();
  if(!error&&data?.is_banned)return Response.json({error:mensajeDeError(req,{es:'Su cuenta no tiene acceso.',en:'Your account has no access.'}),reason:'forbidden'},{status:403,headers:{'Cache-Control':'private, no-store'}});
 }
 return null;
}
