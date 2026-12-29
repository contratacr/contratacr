'use client';

import {useContext,useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {useLocale} from 'next-intl';
import {useAuth} from '@/hooks/use-auth';
import {setProNavigationAccount} from '@/lib/pro/navigation';
import {useLocalProAccess} from './use-local-pro-access';
import {TeamSpace} from './team-space';
import {CompanyTeamPanel} from './company-team';
import {ProSkeleton} from '@/components/ui/section-skeletons';
import {EnPanelDeNegocio} from './en-panel-de-negocio';

/** Round 7B (walkthrough 89): «Equipo» stays inside the Pro shell (same header and
 * side menu) for an account with Pro. A collaborator without a Pro plan keeps the
 * plain team page: membership is still checked by the scoped team API. */
export function TeamShell({accountId}:{accountId:string}){
 const en=useLocale()==='en',{user,loading}=useAuth(),access=useLocalProAccess(user?.id);
 const dentro=useContext(EnPanelDeNegocio);
 useEffect(()=>{if(dentro)return;setProNavigationAccount(user?.id??null);return()=>setProNavigationAccount(null);},[dentro,user?.id]);
 // Round 7C: company roles (members, roles, invitations, join) above the per-job collaborators.
 const space=<TeamSpace accountId={accountId} top={<CompanyTeamPanel/>}/>;
 // Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the plain «Cargando equipo…» line was replaced by the panel list skeleton, so the
 // section shows the same placeholder shape as the other Pro lists instead of a line of text that jumps.
 // Wait for the session and the access check so the team screen mounts once (never re-parented).
 // Fix 13: while the session loads, show a visible loading state instead of an empty frame.
 // Same gate as ProSpace (2026-12-01): it takes over from the route skeleton (loading.tsx), so it shows at once and
 // sits in <main> like the page that follows; the section skeleton after it then continues it (one skeleton, no blank).
 if(loading||user&&user.id===accountId&&!access.ready&&!access.error)return <Espera/>;
 if(!user||user.id!==accountId||!access.enabled)return space;
 // Owner 2026-12-12: ContrataCR Pro is part of Mi panel, so an account with Pro opens «Equipo» there (same header and menu).
 return <OpenTeamInPanel en={en}/>;
}

function OpenTeamInPanel({en}:{en:boolean}){
 const router=useRouter(),dentro=useContext(EnPanelDeNegocio);
 // Inside the panel the frame stays; alone, it is another page.
 useEffect(()=>{const ruta=prefijoDeIdioma(en?'en':'es')+'/dashboard/pro?tab=pro_team';if(dentro)router.replace(ruta);else window.location.replace(ruta);},[en,dentro,router]);
 return <Espera/>;
}

function Espera(){
 return useContext(EnPanelDeNegocio)?<ProSkeleton inmediato/>:<main aria-busy="true"><ProSkeleton inmediato/></main>;
}
