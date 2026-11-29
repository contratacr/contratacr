import 'server-only';
import {createAdminClient} from '@/lib/supabase/admin';

// Multivertical V5 (migration 598): in-app notice to the SELLER when a request arrives on one of their listings
// (interest, test drive, visit). IN-APP ONLY: data.push_suppressed=true, so the push outbox marks it suppressed and
// nothing goes out by push, e-mail or SMS. One notice per request (id derived from the request id). Never throws.
// Stored in Spanish; the list re-renders it in the reader's language (localized-notification.ts).
type Db=ReturnType<typeof createAdminClient>;
async function derivedId(text:string){
 const h=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))).slice(0,16);
 h[6]=(h[6]&0x0f)|0x50;h[8]=(h[8]&0x3f)|0x80;
 const x=Array.from(h,b=>b.toString(16).padStart(2,'0')).join('');
 return `${x.slice(0,8)}-${x.slice(8,12)}-${x.slice(12,16)}-${x.slice(16,20)}-${x.slice(20)}`;
}
const KIND_ES={interest:'Alguien está interesado',test_drive:'Solicitud de prueba de manejo',visit:'Solicitud de visita'} as const;
export async function notifyListingRequestReceived(db:Db,requestId:string){
 try{
  const r=await db.from('dir_listing_requests').select('id,kind,listing_id').eq('id',requestId).maybeSingle();
  if(r.error||!r.data)return;
  const l=await db.from('dir_listings').select('seller_profile_id,title,public_code,vertical').eq('id',r.data.listing_id).maybeSingle();
  if(l.error||!l.data)return;
  const kind=r.data.kind as keyof typeof KIND_ES,title=l.data.title as string,vertical=l.data.vertical as 'vehiculos'|'inmuebles';
  await db.from('notifications').upsert({id:await derivedId(`dir-listing-request:${requestId}`),user_id:l.data.seller_profile_id as string,
   type:'dir_listing_request_received',title:KIND_ES[kind]??'Nueva solicitud en su anuncio',message:`"${title}" recibió una solicitud.`,
   data:{link:`/dashboard/pro/inventario/${vertical}`,listing_title:title,listing_code:l.data.public_code,request_kind:kind,vertical,push_suppressed:true}},
   {onConflict:'id',ignoreDuplicates:true});
 }catch(e){console.error('[listing-request-notice]',e instanceof Error?e.message:'error');}
}
