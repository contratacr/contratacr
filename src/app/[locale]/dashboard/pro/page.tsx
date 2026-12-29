import type {Metadata} from 'next';
import {cookies} from 'next/headers';
import {notFound,redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {proJobRoutePath} from '@/lib/pro/job-route';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {requirePro} from '@/lib/pro/server-access';
import {negocioInicial} from '@/lib/pro/pro-space-profile';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {NegocioPanel} from '@/components/pro/negocio-panel';
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params,t=await getTranslations({locale,namespace:'pageTitles'});
 return {title:`${t('business')} | ContrataCR`,robots:{index:false,follow:false}};
}
/** «Mi negocio» is a panel of its own, with the look of the administration panel (owner 2026-12-29). Its sections keep their addresses
 * (?tab=…); the middleware already moved «no tab» to the home, tab=quotes to the Pro quotes and the sections of Mi panel to Mi panel.
 * Round 9: a job has its own route; the old query form (?tab=pro_agenda&cita=<id>) redirects there. */
export default async function ProPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!PRO_ENABLED)notFound();
 const {locale}=await params,query=await searchParams,search=new URLSearchParams();
 for(const [key,value] of Object.entries(query))if(typeof value==='string')search.set(key,value);
 const job=proJobRoutePath(locale,search);if(job)redirect(job);
 // Same access as before: signed out → login and back here; no Pro → Mi panel's own address.
 const user=await requirePro({returnTo:prefijoDeIdioma(locale)+'/dashboard/pro'+(search.size?'?'+search:''),locale});
 // A team member works in the owner's company: requirePro answers with the owner, so that session keeps its own check in the browser.
 const miembro=!!(await cookies()).get(PRO_WS_COOKIE)?.value;
 return <NegocioPanel cuenta={miembro?undefined:user.id} inicial={await negocioInicial(user,miembro)}/>;
}
