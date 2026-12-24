import 'server-only';
import type {createAdminClient} from '@/lib/supabase/admin';
import {dirFail} from './public-route';

/** A closed account can still hold an open session: it reads and writes nothing private (as businessContext does for a business). */
export async function closedAccount(db:ReturnType<typeof createAdminClient>,id:string):Promise<Response|null>{
 const p=await db.from('profiles').select('is_disabled').eq('id',id).maybeSingle();
 if(p.error)return dirFail(503,'unavailable','No disponible en este momento.');
 return !p.data||p.data.is_disabled?dirFail(403,'forbidden','Sin acceso.'):null;
}
