import {logoUrl} from '@/lib/files/logos';
import {readArea} from '@/lib/data-d1';
import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {BusinessNav} from '@/components/directory/business-nav';
import {BusinessPlaceSwitch} from '@/components/directory/business-place-switch';
import {BusinessPhotoActions} from '@/components/directory/business-photo-actions';
import {PlacePhotoUpload} from '@/components/directory/place-photo-upload';
import {BusinessLogoEditor} from '@/components/directory/business-logo-editor';
import {BusinessCoverButton} from '@/components/directory/business-cover-button';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';
import {placePhotoSrc,type PhotoCategory} from '@/lib/directory/place-photos';
import {menuSectionOf} from '@/lib/directory/place-menu-link';

// Yelp parity Y36: «Mi negocio › Fotos». The photos of the claimed place that are public: the business's own (published
// at once, removable here) and the approved ones from customers (only reportable). Upload uses the same real-photo flow
// as the public page (rights confirmation, re-encoded, no EXIF). Only real photos of the business: no stock, no street
// view, no placeholders; imported open-licence photos are not listed here.
// 2026-12-10: also the business's own logo, and «Usar como portada» on its photos (negative `sort`).
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
type Row={id:string;url:string;origin:'owner'|'user';category:PhotoCategory|null;caption:string|null;created_at:string;sort:number};
type Logo={id:string;url:string;origin:string};
const CAT:Record<string,[string,string]>={menu:['Menú','Menu'],food:['Comida y bebida','Food and drinks'],interior:['Interior','Inside'],exterior:['Exterior','Outside'],other:['Otro','Other']};
export default async function BusinessPhotosRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string}>}){
 const {locale}=await params,{lugar}=await searchParams;
 const {db,places,sections,prefix,en}=await businessPage(locale,'/fotos',true);
 const t=(es:string,english:string)=>en?english:es;
 const place=places.find(p=>p.slug===lugar)??places[0];
 let rows:Row[]=[],logos:Logo[]=[],failed=false,kind:unknown=undefined;
 if(place){
  // The place is one that this person manages (businessPage, always live). Its photos may come from their copy (docs/infra/ficha-d1.md).
  const pdb=readArea('ficha',db);
  const [r,pl,lg]=await Promise.all([pdb.from('dir_place_media').select('id,url,origin,category,caption,created_at,sort').eq('place_id',place.id).eq('kind','photo').eq('status','active').in('origin',['owner','user']).order('created_at',{ascending:false}).limit(200),
   db.from('dir_places').select('attributes').eq('id',place.id).maybeSingle(),
   // Same order as the public cards: the owner's (sort 0) before an imported one (sort 100).
   pdb.from('dir_place_media').select('id,url,origin').eq('place_id',place.id).eq('kind','logo').eq('status','active').order('sort',{ascending:true}).order('created_at',{ascending:false}).limit(3)]);
  failed=!!r.error||!!lg.error;rows=(r.data??[]) as Row[];logos=(lg.data??[]) as Logo[];kind=(pl.data?.attributes as Record<string,unknown>|null)?.kind;
 }
 const own=rows.filter(r=>r.origin==='owner'),theirs=rows.filter(r=>r.origin==='user');
 const fmt=(iso:string)=>new Date(iso).toLocaleDateString(en?'en-US':'es-CR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Costa_Rica'});
 const grid=(list:Row[],mine:boolean)=><ul className="grid gap-3 sm:grid-cols-2" data-business-photos={mine?'own':'customer'} data-count={list.length}>{list.map(r=><li key={r.id} data-business-photo={r.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
  {/* eslint-disable-next-line @next/next/no-img-element -- approved place photo served by /api/fotos-lugar */}
  <img src={placePhotoSrc(r.url,320)} alt={r.caption??(en?`Photo of ${place!.name}`:`Foto de ${place!.name}`)} loading="lazy" className="aspect-[4/3] w-full rounded-xl bg-slate-100 object-cover"/>
  <p className="text-sm text-[#334155] [overflow-wrap:anywhere]">{[r.category&&CAT[r.category]?CAT[r.category]![en?1:0]:null,r.caption,fmt(r.created_at)].filter(Boolean).join(' · ')}</p>
  <div className="flex flex-wrap items-start gap-2">
   {mine&&r.category!=='menu'&&<BusinessCoverButton slug={place!.slug} mediaId={r.id} current={r.sort<0} locale={locale}/>}
   <BusinessPhotoActions slug={place!.slug} mediaId={r.id} own={mine} locale={locale}/>
  </div></li>)}</ul>;
 return <main id="contenido" data-business-photos-page={place?.slug} className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="photos" sections={sections}/>
  <div className="space-y-2">
   <h1 className="text-2xl font-bold">{t('Fotos','Photos')}</h1>
   <p className="text-slate-700">{t('Suba fotos reales de su negocio: el local, sus productos y su menú. Se publican de inmediato. No use fotos de internet ni de otros negocios.','Upload real photos of your business: the place, your products and your menu. They are published at once. Do not use photos from the internet or from other businesses.')}</p>
  </div>
  {!place?<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Primero reclame su negocio. Luego podrá subir y ordenar sus fotos aquí.',en:'First claim your business. Then you can upload and manage its photos here.'}}/></div>:<>
   <BusinessPlaceSwitch locale={locale} places={places} current={place.slug} base={prefix+'/dashboard/negocio/fotos'}/>
   {!failed&&<BusinessLogoEditor key={'logo-'+place.id} slug={place.slug} name={place.name} vertical={place.vertical} logo={logos[0]?logoUrl(logos[0].url):null} ownLogoId={logos[0]?.origin==='owner'?logos[0].id:null} locale={locale}/>}
   <PlacePhotoUpload slug={place.slug} locale={locale} signedIn loginHref={null} isManager vertical={menuSectionOf(place.vertical,kind)??place.vertical}/>
   {failed&&<p role="alert" className="text-sm font-semibold text-red-700">{t('No se pudieron cargar las fotos. Recargue la página.','Could not load the photos. Please reload.')}</p>}
   <section aria-labelledby="business-photos-own" className="space-y-3">
    <h2 id="business-photos-own" className="text-lg font-bold">{t(`Sus fotos (${own.length})`,`Your photos (${own.length})`)}</h2>
    {own.length>0&&<p className="text-sm text-[#52627a]">{t('La portada es la foto grande de su ficha y la primera de sus resultados. Elíjala con "Usar como portada".','The cover is the large photo of your page and the first one in your results. Choose it with "Use as cover".')}</p>}
    {own.length?grid(own,true):<p data-business-photos-empty className="text-sm text-[#52627a]">{t('Todavía no subió fotos. Su ficha muestra el ícono de su sección hasta que suba la primera.','You have not uploaded photos yet. Your page shows your section\'s icon until you upload the first one.')}</p>}
   </section>
   <section aria-labelledby="business-photos-customers" className="space-y-3">
    <h2 id="business-photos-customers" className="text-lg font-bold">{t(`Fotos de clientes (${theirs.length})`,`Customer photos (${theirs.length})`)}</h2>
    <p className="text-sm text-[#52627a]">{t('El equipo de ContrataCR las revisa antes de publicarlas. Usted no puede quitarlas, pero puede reportar una que no sea de su negocio.','The ContrataCR team reviews them before publishing. You cannot remove them, but you can report one that is not of your business.')}</p>
    {theirs.length?grid(theirs,false):null}
   </section>
  </>}
 </main>;
}
