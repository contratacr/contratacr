import {notFound,redirect} from 'next/navigation';
import {proJobRoutePath} from '@/lib/pro/job-route';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {requirePro} from '@/lib/pro/server-access';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {MiPanelEnPro} from '@/components/pro/mi-panel-en-pro';
export const dynamic='force-dynamic';
/** ContrataCR Pro is part of Mi panel (owner 2026-12-12): this address renders Mi panel with the same section open
 * (on test the Pro Worker serves it, with the Pro sections built in; the main Worker opens business sections here).
 * The middleware already moved «no tab» to the business groups and tab=quotes to the Pro quotes tab. Round 9: a job of
 * the Pro space has its own route; the old query form (?tab=pro_agenda&cita=<id>) redirects there. */
export default async function ProPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!PRO_ENABLED)notFound();
 const {locale}=await params,query=await searchParams,search=new URLSearchParams();
 for(const [key,value] of Object.entries(query))if(typeof value==='string')search.set(key,value);
 const job=proJobRoutePath(locale,search);if(job)redirect(job);
 // Same access as before: signed out → login and back here; no Pro → Mi panel's own address.
 await requirePro({returnTo:prefijoDeIdioma(locale)+'/dashboard/pro'+(search.size?'?'+search:''),locale});
 // Never redirect to /dashboard/profesional: on test that page sends business sections here, a reload loop (2026-12-12).
 return <MiPanelEnPro/>;
}
