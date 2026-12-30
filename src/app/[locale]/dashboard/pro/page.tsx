import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {proJobRoutePath} from '@/lib/pro/job-route';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {cookies} from 'next/headers';
import {NegocioPanel} from '@/components/pro/negocio-panel';
import {negocioInicial} from '@/lib/pro/pro-space-profile';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {requirePro} from '@/lib/pro/server-access';
import {entradaPro} from '@/lib/pro/entrada-pro';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params,t=await getTranslations({locale,namespace:'pageTitles'});
 return {title:`${t('business')} | ContrataCR`,robots:{index:false,follow:false}};
}
/** «Mi negocio» is a panel of its own, with the look of the administration panel (owner 2026-12-29), drawn by
 * layout.tsx with every section inside; this page only answers who may enter and the old addresses. The sections keep their addresses
 * (?tab=…); the middleware already moved «no tab» to the home, tab=quotes to the Pro quotes and the sections of Mi panel to Mi panel.
 * Round 9: a job has its own route; the old query form (?tab=pro_agenda&cita=<id>) redirects there. */
export default async function ProPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!PRO_ENABLED)notFound();
 const {locale}=await params,query=await searchParams,search=new URLSearchParams();
 for(const [key,value] of Object.entries(query))if(typeof value==='string')search.set(key,value);
 const job=proJobRoutePath(locale,search);if(job)redirect(job);
 // Same access as before: signed out → login and back here; no Pro → Mi panel's own address.
 if(await entradaPro(locale))return null;
 const user=await requirePro({returnTo:prefijoDeIdioma(locale)+'/dashboard/pro'+(search.size?'?'+search:''),locale});
 // The visit that starts the membership (server-access.ts): the frame was not drawn yet, so this page draws it once.
 const miembro=!!(await cookies()).get(PRO_WS_COOKIE)?.value;
 return <NegocioPanel suelto cuenta={miembro?undefined:user.id} negocio={miembro?user.id:undefined} inicial={await negocioInicial(user,miembro)}/>;
}
