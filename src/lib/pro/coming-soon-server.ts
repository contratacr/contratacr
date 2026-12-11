import type {createAdminClient} from '@/lib/supabase/admin';
import {isProInternalTester} from './coming-soon';

/** Server side of «Próximamente» (see coming-soon.ts). */
type Db=ReturnType<typeof createAdminClient>;
export const PRO_COMING_SOON='Próximamente: esta función todavía no está disponible.';
/**
 * Whether the account (the workspace owner for team members, who carry no e-mail) is an internal test account.
 * The e-mail comes from the verified session or from Auth, never from an editable profile row. Fails closed.
 */
export async function proIsInternalTester(db:Db,account:{id:string;email?:string|null}):Promise<boolean>{
 if(account.email)return isProInternalTester(account.email);
 try{const found=await db.auth.admin.getUserById(account.id);return !found.error&&isProInternalTester(found.data.user?.email);}catch{return false;}
}
export function proComingSoonResponse(error:string=PRO_COMING_SOON){
 return Response.json({error,reason:'coming_soon'},{status:409,headers:{'Cache-Control':'no-store, private','X-Content-Type-Options':'nosniff'}});
}
/** `const soon=await proComingSoon(a.db,a.user);if(soon)return soon;` — null for internal test accounts. */
export async function proComingSoon(db:Db,account:{id:string;email?:string|null},error?:string):Promise<Response|null>{
 return await proIsInternalTester(db,account)?null:proComingSoonResponse(error);
}
