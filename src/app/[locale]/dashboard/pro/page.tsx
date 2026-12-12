import {notFound,redirect} from 'next/navigation';
import {proJobRoutePath} from '@/lib/pro/job-route';
import {PRO_ENABLED} from '@/lib/pro/enabled';
import {requirePro} from '@/lib/pro/server-access';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
export const dynamic='force-dynamic';
/** ContrataCR Pro is part of Mi panel (owner 2026-12-12): this old address sends the person to Mi panel with the same section open,
 * so e-mails, notifications and bookmarks keep working (on test the Pro Worker serves it, with the Pro sections built in).
 * The middleware already moved «no tab» to the business groups and tab=quotes to the Pro quotes tab. Round 9: a job of
 * the Pro space has its own route; the old query form (?tab=pro_agenda&cita=<id>) redirects there. */
export default async function ProPage({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<Record<string,string|string[]|undefined>>}){
 if(!PRO_ENABLED)notFound();
 const {locale}=await params,query=await searchParams,search=new URLSearchParams();
 for(const [key,value] of Object.entries(query))if(typeof value==='string')search.set(key,value);
 const job=proJobRoutePath(locale,search);if(job)redirect(job);
 // Same access as before: signed out → login and back here; no Pro → Mi panel's own address.
 await requirePro({returnTo:prefijoDeIdioma(locale)+'/dashboard/pro'+(search.size?'?'+search:''),locale});
 // Mi panel lives at its own address (main Worker); this old one only checks access and sends the person there with the
 // same section, so the Pro Worker does not have to carry Mi panel (size budget, 2026-12-12).
 redirect(prefijoDeIdioma(locale)+'/dashboard/profesional'+(search.size?'?'+search:''));
}
