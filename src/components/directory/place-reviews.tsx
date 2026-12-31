'use client';
import {useCallback,useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {useRouter} from 'next/navigation';
import {Camera} from 'lucide-react';
import {PlacePhotoUpload,uploadPlacePhotos} from './place-photo-upload';
import {ReviewPhotoFields} from '@/components/reviews/review-photo-fields';
import {PlaceAttributeQuestion} from './place-attribute-question';
import type {PublicPlaceReview,PublicPlaceReviews,ReplyTarget} from '@/lib/directory/review-schemas';
import {FlagReview,OwnerReplyEditor} from './place-review-actions';
import {ReviewCard,ReviewHelpfulButton,ReviewSortControl,ReviewsEmpty,ReviewsSummary,type ReviewSortKey,REVIEW_EXTRAS} from '@/components/professionals/review-section';
import type {ReviewVoteResult} from '@/lib/directory/review-votes';
import {LeaveReviewModal,RESENA_NECESITA_CODIGO} from '@/components/professionals/leave-review-modal';
import {formatReviewerName} from '@/lib/display-name';
import {ReviewFinder,ReviewReactions,filterReviews,type StarFilter} from '@/components/profile-page/review-extras';
import {guestReviewMark} from '@/lib/directory/guest-review-mark';
import type {ReviewReactionMap} from '@/lib/directory/review-reactions';

/**
 * LOCAL PRO ONLY (multivertical F5): reviews of a place. Same rules as professional reviews (half stars, 300
 * characters, no links). With an account the profile name is used; without one, after contacting the business from
 * ContrataCR on this device, or (2026-12-10) after choosing Google, Apple or an e-mail code in the card itself. Names show as «María R.». After sending, the page refreshes so the new review shows in the list.
 * M1: the business (manage = dir_review_reply_targets, only for its managers) replies once per review and may edit the
 * reply («editada»); everyone else can report a review to the moderators.
 *
 * Look (owner 2026-11-27, «la reseña debe de ser igual a la de los profesionales… sigue siendo diferente»): built from the
 * SAME components as the professional profile's Reseñas tab — ReviewsSummary, the embedded LeaveReviewModal card,
 * ReviewCard and ReviewsEmpty (review-section.tsx / leave-review-modal.tsx). Only the data and the submit call differ:
 * the card posts to /api/lugar/<slug>/resenas through its `enviar` prop.
 */
const REASONS:Record<string,[string,string]>={
 review_contact_required:['Para reseñar sin cuenta, contacte primero al negocio desde ContrataCR (botón "Llamar") o inicie sesión.','To review without an account, first contact the business from ContrataCR ("Call" button) or sign in.'],
 review_own_place:['No puede reseñar un negocio que usted administra.','You cannot review a business you manage.'],
 review_restricted:['Su cuenta tiene una restricción temporal y por ahora no puede hacer esto. Si necesita ayuda, escriba a soporte.','Your account has a temporary restriction and cannot do this for now. If you need help, contact support.'],
 review_cap:['Alcanzó el máximo de reseñas por hoy.','You reached the daily limit of reviews.'],
 name_required:['Escriba su nombre.','Please write your name.'],
 reload:['La reseña cambió en otra pestaña. Recargue la página.','The review changed in another tab. Please reload the page.'],
 unavailable:['No se pudo enviar. Intente de nuevo.','Could not send. Please try again.'],
};
const noSubscribe=()=>()=>{};
/** dir_place_reviews_sorted item (migration 604): the public item + «Útil» count and the visitor's own state. */
type VotedReview=PublicPlaceReview&{helpful:number;votedByMe:boolean;mine:boolean};
/** The page's list when it came from dir_place_reviews_sorted('recientes') (it carries canVote); null for the plain list. */
type VotedState={items:VotedReview[];canVote:boolean};
function seeded(initial:PublicPlaceReviews&{canVote?:boolean}):VotedState|null{
 return typeof initial.canVote==='boolean'?{items:initial.items as VotedReview[],canVote:initial.canVote}:null;
}

export function PlaceReviews({slug,locale,initial,signedIn,manage=null,note,distribution=null,placeName,vertical,questions=[],reactions:initialReactions=null,own=null}:{/** This person's own review of the place: the card opens as «Editar su reseña» with it. */own?:{rating:number;comment:string}|null;/** 720 (2026-12-09): «Gracias / Me encanta / Uy» counts read by the page with the list; null = not available, hidden. */reactions?:ReviewReactionMap|null;/** 548: open «¿Sabe si este lugar…?» keys, asked after the review is posted. */questions?:string[];/** 547: section of the place (photo categories of the «¿Tiene fotos?» prompt). */vertical?:string;slug:string;locale:string;initial:PublicPlaceReviews&{/** Present when the page read dir_place_reviews_sorted (items then carry helpful/votedByMe/mine). */canVote?:boolean};signedIn:boolean;manage?:ReplyTarget[]|null;note?:string;distribution?:number[]|null;placeName?:string}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const router=useRouter();
 const [askPhotos,setAskPhotos]=useState(false),[posted,setPosted]=useState(false),[photos,setPhotos]=useState<File[]>([]),[photoNote,setPhotoNote]=useState<string|null>(null),[rights,setRights]=useState(false);
 const sectionRef=useRef<HTMLElement>(null),action=useRef('');
 const ready=useSyncExternalStore(noSubscribe,()=>true,()=>false);
 // Yelp parity Y12/Y13 (migration 604): sort + «Útil» votes.
 // Carga inmediata (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the list used to be fetched again after mount and after every
 // router.refresh(), and the «Útil» counts and the visitor's votes appeared late (count stays null until then). The
 // page now sends the newest-first list WITH counts and votes, so it is used as is; the list is read again only when
 // the person changes the sort, or after a refresh while another sort is chosen.
 const [sort,setSort]=useState<ReviewSortKey>('recientes'),[voted,setVoted]=useState<VotedState|null>(()=>seeded(initial)),[sorting,setSorting]=useState(false);
 const request=useRef(0),sortRef=useRef(sort);
 const load=useCallback((next:ReviewSortKey)=>{
  const n=++request.current;
  fetch(`/api/lugar/${encodeURIComponent(slug)}/resenas?orden=${next}`,{cache:'no-store'})
   .then(r=>r.ok?r.json():null)
   .then((data:{items?:VotedReview[];canVote?:boolean}|null)=>{if(n!==request.current)return;if(data&&Array.isArray(data.items))setVoted({items:data.items,canVote:!!data.canVote});setSorting(false);})
   .catch(()=>{if(n===request.current)setSorting(false);});
 },[slug]);
 // A new server list (router.refresh() after the person's own review): on «Más recientes» it is the list, already with
 // counts; on another sort the sorted list is read again (also when the page sent the plain list without counts).
 const [shown,setShown]=useState(initial);
 if(shown!==initial){setShown(initial);const fresh=seeded(initial);if(sort==='recientes'&&fresh)setVoted(fresh);}
 useEffect(()=>{if(sortRef.current==='recientes'&&seeded(initial))return;load(sortRef.current);},[initial,load]);
 const changeSort=(next:ReviewSortKey)=>{sortRef.current=next;setSorting(true);setSort(next);load(next);};
 const toggleHelpful=async(review:VotedReview):Promise<'limit'|'error'|'login'|null>=>{
  try{
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/resenas/votos`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({reviewId:review.id,helpful:!review.votedByMe})});
   if(r.status===401)return 'login';if(r.status===429)return 'limit';
   const data=await r.json().catch(()=>null) as ReviewVoteResult|null;
   if(!r.ok||!data)return 'error';
   setVoted(prev=>prev&&{...prev,items:prev.items.map(x=>x.id===data.reviewId?{...x,helpful:data.helpful,votedByMe:data.votedByMe}:x)});
   return null;
  }catch{return 'error';}
 };
 const allItems:(PublicPlaceReview&Partial<VotedReview>)[]=voted?.items??initial.items;
 // 2026-12-09 (Yelp pattern): search inside the loaded reviews and a stars filter; reactions next to «Útil».
 const [query,setQuery]=useState(''),[stars,setStars]=useState<StarFilter>(0);
 const items=filterReviews(allItems,query,stars);
 const [reactions,setReactions]=useState<ReviewReactionMap|null>(initialReactions);
 // «Reseñar» (#escribir-resena, bottom bar) brings the write card into view.
 useEffect(()=>{
  const fromHash=()=>{if(window.location.hash!=='#escribir-resena')return;
   requestAnimationFrame(()=>{const box=sectionRef.current?.querySelector('[data-place-review-form]');box?.scrollIntoView({block:'center'});(box?.querySelector('button') as HTMLElement|null)?.focus({preventScroll:true});});};
  fromHash();window.addEventListener('hashchange',fromHash);return()=>window.removeEventListener('hashchange',fromHash);
 },[]);
 // Written without an account and not published yet: only the device that wrote it has the mark, and only then is it asked.
 const [unpublished,setUnpublished]=useState<{estado:'espera'|'detenida'|'rechazada';rating:number;comment:string}|null>(null);
 useEffect(()=>{
  if(signedIn||!document.cookie.includes(`${guestReviewMark(slug)}=1`))return;
  fetch(`/api/lugar/${encodeURIComponent(slug)}/resenas?propia=1`,{cache:'no-store'}).then(r=>r.ok?r.json():null).then((d:{propia?:typeof unpublished}|null)=>{if(d)setUnpublished(d.propia??null);}).catch(()=>{});
 },[signedIn,slug]);
 const enviar=async({rating,comment,nombre,verificado,actionId}:{rating:number;comment:string;nombre?:string;verificado?:boolean;actionId?:string}):Promise<string|null>=>{
  // 2026-12-10: right after the e-mail code the person already has a session (the page still says signed out until the refresh).
  const conSesion=signedIn||!!verificado;
  // Same rights rule as the place photo uploader: attached photos need the confirmation.
  if(signedIn&&photos.length&&!rights)return t('Confirme que tomó estas fotos o tiene permiso para publicarlas.','Please confirm you took these photos or have permission to publish them.');
  if(actionId)action.current=actionId;
  if(!action.current)action.current=crypto.randomUUID();
  try{
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/resenas`,{method:'POST',headers:{'content-type':'application/json','accept-language':en?'en':'es'},
    body:JSON.stringify({actionId:action.current,rating,comment,...(conSesion?{}:{authorName:nombre??''})})});
   const data=await r.json().catch(()=>({})) as {reason?:string;error?:string;status?:string};
   action.current=crypto.randomUUID();
   if(r.ok){
    setUnpublished(!conSesion&&data.status==='waiting'?{estado:'espera',rating,comment}:null);
    // 547 (Google Maps model): a review posted without photos is followed by «¿Tiene fotos? Agréguelas».
    if(conSesion&&!photos.length)setAskPhotos(true);
    if(conSesion)setPosted(true);
    // Photos of the review (launch round 2026-11-18): uploaded after the review exists; they wait for staff approval.
    if(signedIn&&photos.length){const up=await uploadPlacePhotos(slug,photos,{review:true,en});setPhotos([]);setRights(false);
     if(up.pending>0)setPhotoNote(t(`${up.pending===1?'Su foto quedó pendiente':`Sus ${up.pending} fotos quedaron pendientes`} de revisión.`,`${up.pending===1?'Your photo is':`Your ${up.pending} photos are`} awaiting review.`));}
    return null;
   }
   // 2026-12-10: without a session and without a prior contact, the card asks for the e-mail code instead of this error.
   if(!conSesion&&data.reason==='review_contact_required')return RESENA_NECESITA_CODIGO;
   return data.reason==='invalid'&&data.error?data.error:(REASONS[data.reason??'']??REASONS.unavailable)![en?1:0];
  }catch{action.current=crypto.randomUUID();return REASONS.unavailable![en?1:0];}
 };
 const closeOwn=()=>{document.cookie=`${guestReviewMark(slug)}=; Max-Age=0; path=/`;setUnpublished(null);};
 const count=initial.summary.count,avg=initial.summary.average??0;
 return <section ref={sectionRef} id="resenas" aria-label={t('Reseñas','Reviews')} className="scroll-mt-32" data-place-reviews={count}>
  <span id="escribir-resena" className="block scroll-mt-32" aria-hidden="true"/>
  <ReviewsSummary reviewCount={count} ratingAvg={avg} distribution={distribution&&distribution.length===5?distribution:null} hooks
   note={note?<p role="note" data-place-review-note className="rounded-2xl border border-slate-200 bg-slate-50 p-3 text-sm text-slate-800">{note}</p>:null}/>
  {/* «¿Ha visitado o contratado este negocio?» (2026-12-09): «Sí» brings the write card below into view. */}
  {/* The write card ABOVE the list, the professional profile's own component. */}
  <div className="mb-6">
   {manage?<p className="rounded-2xl bg-[#F7FAFC] p-4 text-sm text-slate-700" data-place-review-manager tabIndex={-1}>{t('Usted administra este negocio: puede responder las reseñas, pero no reseñarlo.','You manage this business: you can reply to reviews, but not review it.')}</p>
   :<div data-place-review-form data-ready={ready||undefined}>
    <LeaveReviewModal professionalId={`lugar:${slug}`} professionalName={placeName??''} embedded isAuthenticated={signedIn} verificarCorreo
     pregunta={placeName?t(`Deje su reseña de ${placeName}`,`Review ${placeName}`):t('Deje su reseña','Write a review')} initialReview={own} enviar={enviar} onClose={()=>undefined} onSuccess={()=>router.refresh()}
     // Owner 2026-11-27: the photo invitation right after the stars, before the text; optional, reviewed before publishing.
     extra={signedIn?<div data-place-review-photos><ReviewPhotoFields title={t('Agregue una foto y ayude a otros a conocer este lugar','Add a photo and help others get to know this place')} files={photos} onFiles={setPhotos} rights={rights} onRights={setRights} en={en}/></div>:null}/>
    {unpublished&&<div role="status" className="mt-3 space-y-1 rounded-2xl bg-[#f3f9fc] p-4 text-sm text-[#526277]" data-place-review-unpublished={unpublished.estado}>
     <p className="font-semibold text-[#162543]">{unpublished.estado==='espera'?t('Su reseña quedó guardada. La publicaremos en unos minutos.','Your review was saved. We will publish it in a few minutes.'):unpublished.estado==='detenida'?t('Su reseña está guardada, pero todavía no pudimos publicarla. Nuestro equipo lo está revisando. No hace falta enviarla de nuevo.','Your review is saved, but we have not been able to publish it yet. Our team is looking into it. You do not need to send it again.'):t('No pudimos publicar su reseña.','We could not publish your review.')}</p>
     <p className="break-words">&quot;{unpublished.comment}&quot;</p>
     {unpublished.estado==='rechazada'&&<><p>{t('Puede enviarla de nuevo o escribir a soporte si necesita ayuda.','You can send it again, or contact support if you need help.')}</p>
      <button type="button" onClick={closeOwn} className="min-h-11 font-semibold text-[#0083b0]">{t('Entendido','Got it')}</button></>}
    </div>}
    {photoNote&&<p role="status" className="mt-2 text-sm text-[#526277]" data-place-review-photos-pending>{photoNote}</p>}
    {askPhotos&&<div className="mt-3 space-y-2 rounded-2xl bg-[#f3f9fc] p-4 text-sm" data-place-review-ask-photos>
     <p className="flex items-start gap-2 font-semibold text-[#162543]"><Camera aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-[#0083b0]"/>{t('Gracias por su reseña. ¿Tiene fotos? Agréguelas','Thank you for your review. Do you have photos? Add them')}</p>
     <p className="text-[#526277]">{t('Sus fotos del lugar ayudan a otras personas a decidir. Se revisan antes de publicarse.','Your photos of the place help other people decide. They are reviewed before they are published.')}</p>
     <PlacePhotoUpload slug={slug} locale={locale} signedIn loginHref={null} isManager={false} vertical={vertical}/></div>}
    {posted&&questions.length>0&&<div className="mt-3"><PlaceAttributeQuestion slug={slug} locale={locale} keys={questions} signedIn={signedIn} loginHref={null} where="review"/></div>}
   </div>}
  </div>
  {/* Flat list with thin dividers (owner 2026-11-27, «en plano y con divisiones»): the production professional profile's
      review rows (ReviewCard classic), one under the other. */}
  {REVIEW_EXTRAS&&initial.items.length>1&&<ReviewSortControl value={sort} onChange={changeSort} busy={sorting}/>}
  {REVIEW_EXTRAS&&initial.items.length>1&&<ReviewFinder en={en} query={query} onQuery={setQuery} stars={stars} onStars={setStars} shown={items.length} total={allItems.length}/>}
  <div className="flex flex-col" data-review-list={sort}>
   {items.map(r=><div key={r.id} data-place-review={r.id} className="border-b border-[#eef2f6] py-4 first:pt-0 last:border-b-0">
    <ReviewCard directory={false} wrap name={formatReviewerName(r.name)} rating={r.rating} createdAt={r.createdAt} comment={r.comment}
     subtitle={r.guest?t('Sin cuenta, contactó al negocio','No account, contacted the business'):null}
     report={manage||r.mine?null:<FlagReview slug={slug} reviewId={r.id} locale={locale}/>}
     helpful={!REVIEW_EXTRAS?undefined:<div className="flex flex-wrap items-start gap-2" data-review-actions><ReviewHelpfulButton reviewId={r.id} count={voted?r.helpful??0:null} voted={!!r.votedByMe} signedIn={signedIn}
      blocked={!!manage||!!r.mine||(!!voted&&signedIn&&!voted.canVote)} onToggle={()=>toggleHelpful(r as VotedReview)}/>
      <ReviewReactions kind="place" reviewId={r.id} counts={reactions?.[r.id]??null} signedIn={signedIn} en={en}
       blocked={!!manage||!!r.mine||(!!voted&&signedIn&&!voted.canVote)} onChange={next=>setReactions(prev=>prev&&{...prev,[r.id]:next})}/></div>}>
     {r.ownerReply&&<div className="mt-3 rounded-xl border-l-[3px] border-[#009FD9] bg-[#f5fafd] px-4 py-3 text-sm" data-owner-reply>
      <p className="mb-1 text-[12px] font-extrabold uppercase tracking-wide text-[#0083b0]">{t('Respuesta del negocio','Reply from the business')}</p>
      <p className="break-words leading-6 text-[#1f2937]">{r.ownerReply.text}</p>
      <p className="mt-1 text-xs text-slate-600">{new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'America/Costa_Rica'}).format(new Date(r.ownerReply.at))}{r.ownerReply.edited?` · ${t('editada','edited')}${r.ownerReply.editedAt?` ${new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'America/Costa_Rica'}).format(new Date(r.ownerReply.editedAt))}`:''}`:''}</p></div>}
     {manage?(()=>{const target=manage.find(m=>m.reviewId===r.id);return target?<OwnerReplyEditor target={target} locale={locale}/>:null;})():null}
    </ReviewCard>
   </div>)}
   {initial.items.length===0&&(!unpublished||unpublished.estado==='rechazada')&&<div data-place-reviews-empty><ReviewsEmpty/></div>}
  </div>
 </section>;
}
