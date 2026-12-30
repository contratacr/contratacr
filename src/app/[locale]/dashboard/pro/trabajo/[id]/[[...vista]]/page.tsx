import type {Metadata} from 'next';
import {getTranslations} from 'next-intl/server';
import {notFound,redirect} from 'next/navigation';
import {cookies} from 'next/headers';
import {NegocioPanel} from '@/components/pro/negocio-panel';
import {negocioInicial} from '@/lib/pro/pro-space-profile';
import {requirePro} from '@/lib/pro/server-access';
import {entradaPro} from '@/lib/pro/entrada-pro';
import {PRO_WS_COOKIE} from '@/lib/pro/workspace-gate';
import {JOB_SECTIONS,proJobCanonicalPath,validJobId} from '@/lib/pro/job-route';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {PRO_ENABLED} from '@/lib/pro/enabled';
export const dynamic='force-dynamic';
/** Same tab title as the rest of «Mi negocio» (it said «Mi panel»). */
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params,t=await getTranslations({locale,namespace:'pageTitles'});
 return {title:`${t('business')} | ContrataCR`,robots:{index:false,follow:false}};
}
/**
 * Round 9: the job page is its own route and document — /dashboard/pro/trabajo/<id>[/<section>] (ES/EN).
 * The Pro space renders the job workspace directly (no dialog). Screens read the address in its query
 * form (src/lib/pro/navigation.ts translates both ways), so guards and Back/Forward stay unchanged.
 * Data access is unchanged: the job is read through the same authorized /api/pro routes.
 */
export default async function JobPage({params,searchParams}:{params:Promise<{locale:string;id:string;vista?:string[]}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!PRO_ENABLED)notFound();
 const {locale,id,vista}=await params,query=await searchParams;
 let job:string;try{job=decodeURIComponent(id);}catch{notFound();}
 if(!validJobId(job)||(vista?.length??0)>1)notFound();
 const section=vista?.[0];if(section&&!JOB_SECTIONS.has(section))notFound();
 const search=new URLSearchParams();for(const [key,value] of Object.entries(query))if(typeof value==='string'&&!['tab','cita'].includes(key))search.set(key,value);
 const base=prefijoDeIdioma(locale)+'/dashboard/pro/trabajo/'+encodeURIComponent(job);
 // An explicit «summary» or a section passed as a query parameter use the canonical route form. The middleware
 // already answers these with a 307; this is only the fallback (here the redirect lands after loading.tsx streamed).
 const canonical=proJobCanonicalPath(locale,id,section,search);if(canonical)redirect(canonical);
 const returnTo=base+(section?'/'+section:'')+(search.size?'?'+search:'');
 // The project is one more screen of the panel, which layout.tsx draws; this page draws it only on the visit that starts the membership.
 if(await entradaPro(locale))return null;
 const user=await requirePro({returnTo,locale}),miembro=!!(await cookies()).get(PRO_WS_COOKIE)?.value;
 return <NegocioPanel suelto cuenta={miembro?undefined:user.id} negocio={miembro?user.id:undefined} inicial={await negocioInicial(user,miembro)}/>;
}
