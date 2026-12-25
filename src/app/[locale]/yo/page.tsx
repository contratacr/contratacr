import type {Metadata} from 'next';
import {notFound,redirect} from 'next/navigation';
import {cookies,headers} from 'next/headers';
import {createAdminClient} from '@/lib/supabase/admin';
import {createClient} from '@/lib/supabase/server';
import {pageUser} from '@/lib/session/gateway';
import {DirectoryShell} from '@/components/directory/directory-shell';
import {MeHome,type MeCounts,type MePhoto} from '@/components/account/me-home';
import {canOffer} from '@/lib/auth/capabilities';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {readArea} from '@/lib/data-d1';
import {reviewsByFromCopy} from '@/lib/directory/d1/reviews';
import {photosByFromCopy} from '@/lib/directory/d1/place';
import {EMPLEOS_VISIBLE} from '@/lib/feature-flags';

// «Yo» (Mi cuenta): the Me tab of the directory app. Needs a session; never indexed. Counters come from the person's own
// directory reviews/photos; a counter the server cannot read is hidden by the page, never faked.
export const dynamic='force-dynamic';
export async function generateMetadata({params}:{params:Promise<{locale:string}>}):Promise<Metadata>{
 const {locale}=await params,en=locale==='en';return {title:en?'Me':'Yo',robots:{index:false,follow:false}};
}
async function count(table:string,col:string,id:string,extra?:{col:string;value:string}):Promise<number|null>{
 try{
  let q=readArea(table==='dir_place_media'?'ficha':'resenas',createAdminClient()).from(table).select('id',{count:'exact',head:true}).eq(col,id);
  if(extra)q=q.eq(extra.col,extra.value);
  // A business logo lives in the same table and is not a photo.
  if(table==='dir_place_media')q=q.eq('kind','photo');
  const r=await q;return r.error?null:(r.count??0);
 }catch{return null;}
}
/** Yelp parity Y19: the person's own published place reviews, newest first (place name and link, stars, text, date). */
type MyReview={id:string;rating:number;comment:string;createdAt:string;edited:boolean;placeName:string;slug:string;replied:boolean};
async function myReviews(id:string):Promise<MyReview[]|null>{
 try{
  const copied=await reviewsByFromCopy(id,50);
  const r=copied?{data:copied,error:null}:await createAdminClient().from('dir_reviews').select('id,rating,comment,created_at,revision,owner_reply,owner_reply_status,dir_places(name,slug)').eq('author_id',id).eq('moderation_status','published').order('created_at',{ascending:false}).limit(50);
  if(r.error)return null;
  return (r.data??[]).flatMap(x=>{const p=(Array.isArray(x.dir_places)?x.dir_places[0]:x.dir_places) as {name?:string;slug?:string}|null;
   return p?.slug?[{id:x.id as string,rating:Number(x.rating),comment:x.comment as string,createdAt:x.created_at as string,edited:Number(x.revision)>1,placeName:p.name??p.slug,slug:p.slug,replied:!!x.owner_reply&&x.owner_reply_status==='published'}]:[];});
 }catch{return null;}
}
/** 547: the person's 12 latest place photos (any state but removed) with the place, for «Impacto · Fotos». */
async function latestPhotos(id:string):Promise<MePhoto[]>{
 try{
  const copied=await photosByFromCopy(id);
  const r=copied?{data:copied,error:null}:await createAdminClient().from('dir_place_media').select('id,status,dir_places(name,slug)').eq('uploader_id',id).eq('kind','photo').neq('status','removed').order('created_at',{ascending:false}).limit(12);
  if(r.error)return [];
  return (r.data??[]).flatMap(m=>{const p=(Array.isArray(m.dir_places)?m.dir_places[0]:m.dir_places) as {name?:string;slug?:string}|null;
   return p?.slug?[{id:m.id as string,status:(m.status==='active'?'approved':m.status) as MePhoto['status'],placeName:p.name??p.slug,slug:p.slug}]:[];});
 }catch{return [];}
}
export default async function MeRoute({params}:{params:Promise<{locale:string}>}){
 if(!DIR_ENABLED)notFound();
 const {locale}=await params,en=locale==='en',prefix=en?'/en':'';
 const user=await pageUser(await createClient(),(await cookies()).getAll());// only to paint them
 if(!user)redirect(`${prefix}/login?redirect=${encodeURIComponent(prefix+'/yo')}`);
 // Instant load (2026-11-29, docs/qa/carga-inmediata-2026-11-29.md): the four reads go out together (they were two waves).
 const [reviews,photos,myPhotos,reviewsList]=await Promise.all([count('dir_reviews','author_id',user.id,{col:'moderation_status',value:'published'}),count('dir_place_media','uploader_id',user.id,{col:'status',value:'active'}),latestPhotos(user.id),myReviews(user.id)]);
 const counts:MeCounts={reviews,photos,added:null};
 const meta=user.user_metadata??{},name=String(meta.full_name??meta.name??user.email?.split('@')[0]??(en?'Me':'Yo')).trim()||(en?'Me':'Yo');
 const isPro=canOffer(user),h=await headers(),host=h.get('host')??'localhost',proto=h.get('x-forwarded-proto')??'http';
 return <DirectoryShell><main id="contenido">
  <MeHome locale={locale} name={name} counts={counts} isPro={isPro} empleos={EMPLEOS_VISIBLE} shareUrl={`${proto}://${host}${prefix}/`} dashboardHref={isPro?'/dashboard/profesional?mode=offer':'/dashboard/profesional?mode=use'} beenCount={null} myPhotos={myPhotos}/>
  {reviewsList&&<section aria-labelledby="me-reviews-title" data-me-reviews={reviewsList.length} className="mx-auto max-w-2xl space-y-3 px-4 pb-24 text-[#162543]">
   <h2 id="me-reviews-title" className="text-xl font-extrabold">{en?'My reviews':'Mis reseñas'}</h2>
   {reviewsList.length===0?<p data-me-reviews-empty className="text-[15px] text-slate-700">{en?'You have not reviewed any business yet. Open a business and write your first review.':'Todavía no ha reseñado ningún negocio. Abra un negocio y escriba su primera reseña.'}</p>
   :<ul className="space-y-2">{reviewsList.map(r=><li key={r.id} data-me-review={r.id} className="rounded-2xl border border-[#e5e9ee] bg-white px-4 py-3">
    <a href={`${prefix}/negocios/${r.slug}#resenas`} className="block font-bold text-[#162543] underline-offset-2 hover:underline [overflow-wrap:anywhere]">{r.placeName}</a>
    <p className="text-sm text-[#526277]"><span aria-label={en?`${r.rating} out of 5`:`${r.rating} de 5`}>{r.rating} ★</span> · {new Date(r.createdAt).toLocaleDateString(en?'en-US':'es-CR',{day:'numeric',month:'long',year:'numeric',timeZone:'America/Costa_Rica'})}{r.edited?(en?' · edited':' · editada'):''}{r.replied?(en?' · the business replied':' · el negocio respondió'):''}</p>
    <p className="mt-1 whitespace-pre-line text-[15px] text-[#334155] [overflow-wrap:anywhere]">{r.comment}</p></li>)}</ul>}
  </section>}
 </main></DirectoryShell>;
}
