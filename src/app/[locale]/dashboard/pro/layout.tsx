import type {ReactNode} from 'react';
import {cookies} from 'next/headers';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {entradaPro} from '@/lib/pro/entrada-pro';
import {negocioInicial} from '@/lib/pro/pro-space-profile';
import {NegocioPanel} from '@/components/pro/negocio-panel';
/** The frame of «Mi negocio» (owner 2026-12-29), shared by its sections, an open project, the team, the restaurant and the inventory: it
 * stays mounted when one opens from another. It decides nothing about access: whoever requirePro does not let in gets the page
 * alone, with the page's own check. */
export default async function NegocioLayout({children,params}:{children:ReactNode;params:Promise<{locale:string}>}){
 const user=PRO_ENABLED?await entradaPro((await params).locale):null;
 if(!user)return children;
 // A team member works in the owner's company: requirePro answers with the owner, so that session keeps its own check in the browser.
 const miembro=!!(await cookies()).get(PRO_WS_COOKIE)?.value;
 return <NegocioPanel cuenta={miembro?undefined:user.id} negocio={miembro?user.id:undefined} inicial={await negocioInicial(user,miembro)}>{children}</NegocioPanel>;
}
