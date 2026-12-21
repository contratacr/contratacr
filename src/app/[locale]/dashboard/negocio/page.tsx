import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {placeSectionById} from '@/lib/directory/place-verticals';
import {BusinessNav} from '@/components/directory/business-nav';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';
import {PendingVerificationBanner} from '@/components/directory/owner-phone-verify';
import {DIR_CLAIM_SMS_ENABLED} from '@/lib/directory/feature-flags';
import {BadgePercent,CalendarCheck,CalendarDays,ChartNoAxesColumn,Clock,ExternalLink,Images,MessageSquareText,Star,UtensilsCrossed,type LucideIcon} from 'lucide-react';
import {ROW_ICON_SM} from '@/lib/visuals/row-icon';
import {ReclamoPendienteAviso} from '@/components/directory/reclamo-pendiente-aviso';

// Launch without Pro (2026-11-18): «Mi negocio» hub — the free owner tools of the claimed places this account manages
// (owner or manager), outside ContrataCR Pro. 2026-11-28 (Yelp parity): statistics, reviews inbox and messages.
// 2026-12-09: a business created with «Crear mi negocio» and not verified yet (draft) shows «Pendiente de verificación»
// with the phone code step, and no «Ver ficha pública» nor «Fotos» (photos need a published place: dir_place_photo_add).
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const row=`flex h-full min-h-14 items-center gap-3 rounded-2xl border border-slate-200 bg-white px-3 py-2 text-[15px] font-semibold leading-snug text-[#162543] hover:border-[#009FD9] ${ring}`;
/** The improved icon that labels each row of the hub. */
const icon=(Icon:LucideIcon)=><span aria-hidden="true" className={ROW_ICON_SM}><Icon/></span>;
export default async function BusinessHubRoute({params}:{params:Promise<{locale:string}>}){
 const {locale}=await params;
 const {places,sections,prefix,en,db,user}=await businessPage(locale,'');
 // Owner test 2026-12-21: claims this account opened and that are still waiting (code or staff review) are listed as
 // such: they grant nothing until approved. Read-only, fails soft (no list on error).
 const open=places.length?[]:await openClaims(db,user.id);
 const t=(es:string,english:string)=>en?english:es,base=prefix+'/dashboard/negocio';
 return <main id="contenido" data-business-hub className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="hub" sections={sections}/>
  <div className="space-y-2">
   <h1 className="text-2xl font-bold sm:text-3xl">{t('Mi negocio','My business')}</h1>
   <p className="text-slate-700">{t('Herramientas gratuitas para los negocios que usted administra en el directorio. El orden y la visibilidad de su ficha nunca dependen de pagos.','Free tools for the businesses you manage in the directory. The order and visibility of your page never depend on payment.')}</p>
  </div>
  {!places.length&&open.length>0&&<ul className="space-y-2" data-business-open-claims={open.length}>{open.map(c=><li key={c.slug} data-business-open-claim={c.slug} className="rounded-2xl border border-[#cfe3ee] bg-[#F7FAFC] p-4">
   <p className="font-bold">{c.waitingCode?t('Reclamo pendiente de completar','Claim not finished'):t('Reclamo en revisión','Claim under review')}</p>
   <p className="break-words text-sm text-[#52627a]">{c.waitingCode?t(`Su reclamo de "${c.name}" está pendiente del código: aún no administra este negocio.`,`Your claim for "${c.name}" is waiting for the code: you do not manage this business yet.`)
    :t(`Su reclamo de "${c.name}" está en revisión: aún no administra este negocio. El equipo de ContrataCR le avisará cuando lo revise.`,`Your claim for "${c.name}" is under review: you do not manage this business yet. The ContrataCR team will let you know once it is reviewed.`)}</p>
  </li>)}</ul>}
  {!places.length&&!open.length&&<ReclamoPendienteAviso locale={locale}/>}
  {!places.length?<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Todavía no administra ningún negocio. Reclame su ficha gratis y vuelva aquí para editar su contacto, horario, menú, reservas y eventos.',en:'You do not manage any business yet. Claim your page for free and come back here to edit your contact details, hours, menu, reservations and events.'}}/></div>
  :<ul className="space-y-4">{places.map(p=>{const s=placeSectionById(p.vertical),dining=p.vertical==='restaurant'||p.vertical==='cafe_bar';
   return <li key={p.id} data-business-place={p.slug} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
    <div className="flex flex-wrap items-baseline justify-between gap-2">
     <h2 className="text-lg font-bold">{p.name}</h2>
     <p className="text-sm text-[#52627a]">{s?(en?s.nameEn:s.nameEs):''} · {p.role==='owner'?t('Dueño','Owner'):t('Administrador','Manager')}</p>
    </div>
    {p.status==='draft'&&<PendingVerificationBanner placeId={p.id} locale={locale} smsEnabled={DIR_CLAIM_SMS_ENABLED}/>}
    <ul className="grid gap-2 sm:grid-cols-2">
     <li><a className={row} data-business-link="stats" href={`${base}/estadisticas?lugar=${p.slug}`}>{icon(ChartNoAxesColumn)}<span className="min-w-0">{t('Estadísticas','Statistics')}</span></a></li>
     <li><a className={row} data-business-link="reviews" href={`${base}/resenas?lugar=${p.slug}`}>{icon(Star)}<span className="min-w-0">{t('Reseñas','Reviews')}</span></a></li>
     <li><a className={row} data-business-link="offers" href={`${base}/ofertas?lugar=${p.slug}`}>{icon(BadgePercent)}<span className="min-w-0">{t('Promociones','Promotions')}</span></a></li>
     {p.status!=='draft'&&<li><a className={row} data-business-link="photos" href={`${base}/fotos?lugar=${p.slug}`}>{icon(Images)}<span className="min-w-0">{t('Fotos','Photos')}</span></a></li>}
     <li><a className={row} data-business-link="messages" href={`${base}/mensajes?lugar=${p.slug}`}>{icon(MessageSquareText)}<span className="min-w-0">{t('Mensajes y cotizaciones','Messages and quotes')}</span></a></li>
     <li><a className={row} href={`${base}/perfil?lugar=${p.slug}`}>{icon(Clock)}<span className="min-w-0">{t('Contacto, horario y descripción','Contact, hours and description')}</span></a></li>
     {dining&&<li><a className={row} href={`${base}/menu?lugar=${p.slug}`}>{icon(UtensilsCrossed)}<span className="min-w-0">{t('Menú','Menu')}</span></a></li>}
     {dining&&<li><a className={row} href={`${base}/reservas`}>{icon(CalendarCheck)}<span className="min-w-0">{t('Reservas de mesa','Table reservations')}</span></a></li>}
     {p.vertical!=='banking'&&<li><a className={row} href={`${base}/lugar`}>{icon(CalendarDays)}<span className="min-w-0">{t('Eventos y "Pedir"','Events and "Order"')}</span></a></li>}
     {p.status!=='draft'&&<li><a data-business-public className={row} href={`${prefix}/negocios/${p.slug}`}>{icon(ExternalLink)}<span className="min-w-0">{t('Ver ficha pública','Open public page')}</span></a></li>}
    </ul>
   </li>;})}</ul>}
 </main>;
}

/** Claims of this account still waiting (code sent or staff review), with the place name. Any error → none. */
async function openClaims(db:Awaited<ReturnType<typeof businessPage>>['db'],userId:string):Promise<{slug:string;name:string;waitingCode:boolean}[]>{
 try{
  const c=await db.from('dir_place_claims').select('place_id,status,method').eq('claimant_id',userId).in('status',['open','code_sent']).order('created_at',{ascending:false}).limit(5);
  const rows=(c.data??[]) as {place_id:string;status:string;method:string}[];if(c.error||!rows.length)return [];
  const p=await db.from('dir_places').select('id,slug,name').in('id',[...new Set(rows.map(r=>r.place_id))]);
  const byId=new Map(((p.data??[]) as {id:string;slug:string;name:string}[]).map(x=>[x.id,x]));
  const seen=new Set<string>(),out:{slug:string;name:string;waitingCode:boolean}[]=[];
  for(const r of rows){const x=byId.get(r.place_id);if(!x||seen.has(x.slug))continue;seen.add(x.slug);
   out.push({slug:x.slug,name:x.name,waitingCode:['email_listed','email_domain','phone_listed'].includes(r.method)});}
  return out;
 }catch{return [];}
}
