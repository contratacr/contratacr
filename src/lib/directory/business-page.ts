import {prefijoDeIdioma} from '../prefijo-de-idioma';
import 'server-only';
import {notFound,redirect} from 'next/navigation';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {sessionClosed} from '@/lib/auth/session-mfa';
import {DIR_ENABLED} from './feature-flags';
import {businessPlaces,businessSections,shownPlaces} from './business-access';

// Launch without Pro (2026-11-18): shared start of every «Mi negocio» page (/dashboard/negocio/*): directory launch flag,
// sign-in (back to the same page), and the claimed places the account manages as itself (no Pro workspace).
// `live`: the page itself shows data of the place without asking the database about the person again.
export async function businessPage(locale:string,path:string,live=false){
 if(!DIR_ENABLED)notFound();
 const prefix=prefijoDeIdioma(locale);
 const user=await knownPerson(await createClient());
 const login=prefix+'/login?redirect='+encodeURIComponent(prefix+'/dashboard/negocio'+path);
 if(!user)redirect(login);
 // The layout already asked about the account in this same render (session-mfa.ts): a closed one is seen as signed out.
 const db=createAdminClient(),[closed,places]=await Promise.all([sessionClosed(),(live?businessPlaces:shownPlaces)(db,user.id)]);
 if(closed)redirect(login);
 return {user,db,places,sections:businessSections(places),prefix,en:locale==='en'};
}
