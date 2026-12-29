import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { safeGetUser } from '@/lib/supabase/get-user';
import { requireAdmin } from '@/lib/auth/admin';
import { cookies } from 'next/headers';
import { hasProAccess, proBannedFlag, proLaunchGrant } from './access';
import { PRO_WS_COOKIE } from './workspace-gate';
import {businessDb} from './core/door';
import {PRO_ADMINS_ONLY} from './enabled';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
export async function requirePro(options?:{returnTo:string;locale:string;/** Only looks: the first visit of a professional does not start its free membership (entrada-pro.ts). */sinEstrenar?:boolean}) {
 const user = await safeGetUser(await createClient());
 if (!user) redirect(options?prefijoDeIdioma(options.locale)+'/login?redirect='+encodeURIComponent(options.returnTo):'/login');
 const deniedTarget=options?prefijoDeIdioma(options.locale)+'/dashboard/profesional?tab=home':'/dashboard';
 const db = createAdminClient();
 const [{ data: profile, error }, banned] = await Promise.all([db.from('profiles').select('role,is_disabled,is_provider').eq('id', user.id).maybeSingle(), proBannedFlag(db, user.id)]);
 // Mirrors SQL pro_entitled: a banned/suspended professional (or an unreadable ban flag) never enters Pro, admin included.
 if (error || !profile || profile.is_disabled || banned !== false) redirect(deniedTarget);
 if (profile.role === 'admin') { await requireAdmin(); return user; }
 // Pro «admins only»: defence in depth behind the middleware gate, as in proApiAccess. A page can carry business content already drawn.
 if (PRO_ADMINS_ONLY) redirect(deniedTarget);
 // Round 7C: a company team member working in an owner's company (cookie chosen in Equipo) enters
 // that company's Pro space as the owner's workspace; its role is enforced on every /api/pro request.
 const workspace = (await cookies()).get(PRO_WS_COOKIE)?.value;
 if (workspace && workspace !== user.id) {
  const { data: ws, error: wsError } = await (await businessDb(db,user.id)).rpc('pro_team_workspace_resolve', { p_member: user.id, p_owner: workspace });
  if (!wsError && ws && typeof ws === 'object' && (ws as {ownerId?:string}).ownerId === workspace) return { ...user, id: workspace };
 }
 // An account that has not set up its business yet does that first and lands back in Pro.
 if (options && !profile.is_provider && profile.role !== 'professional') redirect(prefijoDeIdioma(options.locale)+'/registro/profesional?redirect='+encodeURIComponent(options.returnTo));
 const { grant, error: grantError } = await proLaunchGrant(db, user.id, options?.sinEstrenar ? null : profile);
 if (grantError || !hasProAccess(profile, grant, banned)) redirect(deniedTarget);
 return user;
}
