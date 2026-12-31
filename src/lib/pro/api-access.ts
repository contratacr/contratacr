import {safeGetUser} from '@/lib/pro/workspace-user';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getApiAdminKnown } from '@/lib/auth/admin-known';
import { proPermission } from './permission';
import { hasProAccess, proBannedFlag } from './access';
import {PRO_ADMINS_ONLY,PRO_ENABLED} from '@/lib/pro/enabled';
import {routeDb} from './core/door';
/** `ask`: proModuleAccess also asks whether the edition of the account has that module; `has` is filled only when that came with the answer. */
export async function proApiAccess(req: Request, adminOnly = false, ask?: { module: string; has?: boolean }) {
 if (!PRO_ENABLED) return { error: Response.json({error:'No disponible'}, {status:404}) };
 // Next may rewrite req.url to its internal hostname; Host retains the browser origin.
 const expectedOrigin = `${new URL(req.url).protocol}//${req.headers.get('host') || new URL(req.url).host}`;
 if (req.method !== 'GET' && req.headers.get('origin') !== expectedOrigin) return { error: Response.json({error:'Origen no autorizado'}, {status:403}) };
 const user = await safeGetUser(await createClient());
 if (!user) return { error: Response.json({error:'Inicie sesión'}, {status:401}) };
 const db = createAdminClient();
 // One question for the account (docs/infra/pro-permiso-una-pregunta.md, off by default). Without an answer, the questions of always.
 const known = await proPermission(db,user.id,ask?.module);
 const [{data:profile,error},banned] = known ? [{data:known.profile,error:null},known.banned] : await Promise.all([db.from('profiles').select('role,is_disabled,is_provider').eq('id',user.id).maybeSingle(),proBannedFlag(db,user.id)]);
 // Mirrors SQL pro_entitled: a banned/suspended professional (or an unreadable ban flag) never reaches Pro, admin included.
 if (error || !profile || profile.is_disabled || banned!==false) return { error: Response.json({error:'Sin acceso'}, {status:403}) };
 const isAdmin = profile.role === 'admin' && await getApiAdminKnown(known);
 if (adminOnly && !isAdmin || profile.role === 'admin' && !isAdmin) return { error: Response.json({error:'Se requiere acceso administrativo verificado'}, {status:403}) };
 // Pro «admins only» (PRO_ACCESS=admins): defence in depth behind the middleware gate; same 404 as Pro off.
 if (PRO_ADMINS_ONLY && !isAdmin) return { error: Response.json({error:'No disponible'}, {status:404}) };
 if (!isAdmin) {
  const {data:grant,error:grantError}=known ? {data:known.grant,error:null} : await db.from('pro_memberships').select('status,expires_at').eq('user_id',user.id).maybeSingle();
  if(grantError || !hasProAccess(profile,grant,banned)) return { error: Response.json({error:'Active Mi negocio para continuar'}, {status:403}) };
 }
 if (ask && typeof known?.module === 'boolean') ask.has = known.module;
 const mine=await routeDb(db,user.id,req);if(mine instanceof Response)return {error:mine};
 return {user,db:mine,isAdmin};
}
export function proDbFailure(error: {code?:string} | null) {
 return Response.json({error:error?.code==='40001'?'Los datos cambiaron. Recargue antes de guardar.':'No se pudo guardar. Intente de nuevo.'},{status:error?.code==='40001'?409:503});
}
