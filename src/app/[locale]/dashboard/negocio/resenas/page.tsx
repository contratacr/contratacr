import type {Metadata} from 'next';
import {businessPage} from '@/lib/directory/business-page';
import {areaWasFirst,readArea} from '@/lib/data-d1';
import {readReviews} from '@/lib/directory/d1/reviews';
import {BusinessNav} from '@/components/directory/business-nav';
import {UnsavedChanges} from '@/components/directory/unsaved-changes';
import {BusinessPlaceSwitch} from '@/components/directory/business-place-switch';
import {OwnerReplyEditor} from '@/components/directory/place-review-actions';
import {ReviewerMessage} from '@/components/directory/reviewer-message';
import {ClaimPlaceNextStep} from '@/components/pro/place-next-step';
import type {ReplyTarget} from '@/lib/directory/review-schemas';

// Yelp parity Y32/Y33: «Mi negocio › Reseñas». Every published review of the claimed place, newest first, with its
// public reply (same editor and route as the public page: /api/negocio/respuestas) and, for reviews written with an
// account, «Escribir en privado» (/api/negocio/mensajes). ?filtro=sin-responder shows only the unanswered ones.
export const dynamic='force-dynamic';
export const metadata:Metadata={robots:{index:false,follow:false}};
type Row={id:string;rating:number;comment:string;author_name_snapshot:string|null;author_id:string|null;owner_reply:string|null;created_at:string};
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
export default async function BusinessReviewsRoute({params,searchParams}:{params:Promise<{locale:string}>;searchParams:Promise<{lugar?:string;filtro?:string}>}){
 const {locale}=await params,{lugar,filtro}=await searchParams;
 const {user,db,places,sections,prefix,en}=await businessPage(locale,'/resenas',true);
 const t=(es:string,english:string)=>en?english:es,base=prefix+'/dashboard/negocio/resenas';
 const place=places.find(p=>p.slug===lugar)??places[0],onlyOpen=filtro==='sin-responder';
 let rows:Row[]=[],targets=new Map<string,ReplyTarget>(),failed=false;
 if(place){
  // `places` was just read from the database for this account: that is the permission for the list below, also from the copy.
  let q=readArea('resenas',db).from('dir_reviews').select('id,rating,comment,author_name_snapshot,author_id,owner_reply,created_at').eq('place_id',place.id).eq('moderation_status','published').order('created_at',{ascending:false}).limit(200);
  if(onlyOpen)q=q.is('owner_reply',null);
  const [list,tg]=await Promise.all([q,readReviews(db).rpc('dir_review_reply_targets',{p_actor:user.id,p_slug:place.slug})]);
  failed=!!list.error||!!tg.error;rows=(list.data??[]) as Row[];
  targets=new Map(((tg.data??[]) as ReplyTarget[]).map(x=>[x.reviewId,x]));
  // An answer that was given a moment ago may be only there.
  if(areaWasFirst('respuestas'))rows=rows.map(r=>r.owner_reply||!targets.get(r.id)?.reply?r:{...r,owner_reply:targets.get(r.id)!.reply}).filter(r=>!onlyOpen||!r.owner_reply);
 }
 const fmt=(iso:string)=>new Date(iso).toLocaleDateString(en?'en-US':'es-CR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Costa_Rica'});
 return <main id="contenido" data-business-reviews-page={place?.slug} className="mx-auto max-w-4xl space-y-5 px-4 py-6 text-[#162543] sm:py-10">
  <BusinessNav locale={locale} current="reviews" sections={sections}/>
  <UnsavedChanges actor={user.id} parts={['replies']} locale={locale}/>
  <div className="space-y-2">
   <h1 className="text-2xl font-bold">{t('Reseñas','Reviews')}</h1>
   <p className="text-slate-700">{t('Responda en público a cada reseña o escriba en privado a quien la escribió. Las reseñas no se pueden borrar ni ocultar desde aquí; si una incumple las reglas, repórtela desde su ficha.','Reply in public to each review or write privately to its author. Reviews cannot be deleted or hidden from here; if one breaks the rules, report it from your page.')}</p>
   <p className="text-sm"><a data-review-guidelines-link className={`font-semibold text-[#0083b0] underline ${ring}`} href={`${prefix}/pautas-de-resenas`}>{t('Pautas de las reseñas','Review guidelines')}</a></p>
  </div>
  {!place?<div data-business-no-place><ClaimPlaceNextStep locale={locale} intro={{es:'Primero reclame su negocio. Luego verá aquí sus reseñas.',en:'First claim your business. Then you will see its reviews here.'}}/></div>:<>
   <BusinessPlaceSwitch locale={locale} places={places} current={place.slug} base={base}/>
   <nav aria-label={t('Filtro','Filter')}><ul className="flex flex-wrap gap-2">{([['todas',t('Todas','All')],['sin-responder',t('Sin responder','Unanswered')]] as const).map(([k,l])=>{const on=(k==='sin-responder')===onlyOpen;
    return <li key={k}><a data-business-reviews-filter={k} aria-current={on?'page':undefined} href={`${base}?lugar=${encodeURIComponent(place.slug)}${k==='sin-responder'?'&filtro=sin-responder':''}`}
     className={`inline-flex min-h-11 items-center rounded-full px-4 text-sm font-semibold ${ring} ${on?'bg-[#162543] text-white':'border border-slate-300 bg-white text-[#162543] hover:border-[#009FD9]'}`}>{l}</a></li>;})}</ul></nav>
   {failed&&<p role="alert" className="text-sm font-semibold text-red-700">{t('No se pudieron cargar las reseñas. Recargue la página.','Could not load the reviews. Please reload.')}</p>}
   {!failed&&rows.length===0&&<p data-business-reviews-empty className="rounded-2xl border border-slate-200 bg-white p-5 text-[#334155]">{onlyOpen?t('No tiene reseñas sin responder.','You have no unanswered reviews.'):t('Todavía no tiene reseñas. Cuando un cliente escriba una, la verá aquí y recibirá un aviso.','No reviews yet. When a customer writes one, you will see it here and get a notice.')}</p>}
   <ul className="space-y-3" data-business-reviews={rows.length}>{rows.map(r=>{const target=targets.get(r.id);return <li key={r.id} data-business-review={r.id} data-answered={r.owner_reply?'yes':'no'} className="rounded-2xl border border-slate-200 bg-white p-4">
    <p className="flex flex-wrap items-baseline justify-between gap-x-3"><span className="font-semibold">{r.author_name_snapshot??t('Cliente','Customer')} · <span aria-label={t(`${r.rating} de 5`,`${r.rating} out of 5`)}>{r.rating} ★</span></span><span className="text-xs text-[#68778d]">{fmt(r.created_at)}</span></p>
    <p className="mt-1 whitespace-pre-line text-[15px] text-[#334155] [overflow-wrap:anywhere]">{r.comment}</p>
    {r.owner_reply&&<p className="mt-2 rounded-xl bg-[#F7FAFC] p-3 text-sm text-[#334155]"><span className="font-semibold">{t('Su respuesta: ','Your reply: ')}</span>{r.owner_reply}</p>}
    {!r.owner_reply&&(!target||target.own)&&<p className="mt-2 text-xs font-semibold text-[#b45309]">{t('Sin responder','Unanswered')}</p>}
    {target&&<OwnerReplyEditor target={target} locale={locale} showUnanswered={!r.owner_reply}/>}
    {r.author_id&&r.author_id!==user.id&&<ReviewerMessage reviewId={r.id} locale={locale} messagesHref={`${prefix}/dashboard/negocio/mensajes?lugar=${encodeURIComponent(place.slug)}`}/>}
   </li>;})}</ul>
  </>}
 </main>;
}
