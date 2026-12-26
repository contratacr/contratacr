import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {readListings} from '@/lib/directory/d1/listings';
import {codeFromSegment,formatMoney,mapPublicListing,mapPublicPhotos} from '@/lib/directory/listing-public';
import {listingPhotoUrl} from '@/lib/directory/listing-photo-url';
import {DIR_ENABLED,DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {PLACE_PHOTO_BUCKET,placePhotoSrc} from '@/lib/directory/place-photos';
import {placePhotoStoreOf} from '@/lib/directory/place-photo-store';
import {listingPhotoFromCopy,type ListingPhotoFiles} from '@/lib/directory/d1/listings';
import {PHOTO_BUCKET} from '@/lib/directory/photo-pipeline';
import {publicRpc} from '@/lib/edge-cache/public-rpc';
import {fileBucket} from '@/lib/files';
import type {PublicPlace} from '@/lib/directory/types';
import {dibujarTarjeta} from '@/lib/seo/tarjeta';
import {fotoParaTarjeta,fotoPropia} from '@/lib/seo/tarjeta-de-ficha';
import {tarjetaDePantalla} from '@/lib/seo/tarjeta-de-seccion';

// Images for shared links of the directory (src/lib/seo/tarjeta.tsx draws them).

// The Worker that draws the card cannot request its own site over the network, and its build carries no API routes: the
// photo is read from the store here, with the same «only while public» rule as /api/fotos-lugar and /api/anuncios/foto.
const nada=()=>new Response(null,{status:404});
const tipo=(path:string)=>path.endsWith('.jpg')?'image/jpeg':path.endsWith('.avif')?'image/avif':'image/webp';
async function fotoSinRed(direccion:string):Promise<Response>{
 const url=new URL(direccion),id=url.pathname.split('/').pop()??'',s=url.searchParams.get('s'),size=s==='320'||s==='1600'?s:'800';
 if(!/^[0-9a-f-]{36}$/i.test(id))return nada();
 const db=createAdminClient();
 if(url.pathname.startsWith('/api/anuncios/foto/')){
  let files=await listingPhotoFromCopy(id);
  if(!files){
   const media=(await db.from('dir_listing_media').select('listing_id,status,path_1600,path_800,path_320').eq('id',id).maybeSingle()).data;
   if(!media||media.status!=='active')return nada();
   const l=(await db.from('dir_listings').select('status,moderation_status,expires_at').eq('id',media.listing_id).maybeSingle()).data;
   if(!l||!['published','reserved'].includes(l.status)||!['clear','approved'].includes(l.moderation_status)||l.expires_at&&new Date(l.expires_at).getTime()<=Date.now())return nada();
   files=media as ListingPhotoFiles;
  }
  const path=files[`path_${size}`],file=await fileBucket(db,PHOTO_BUCKET).download(path);
  return file.data?new Response(await file.data.arrayBuffer(),{headers:{'Content-Type':tipo(path)}}):nada();
 }
 const row=(await publicRpc('dir_place_photo_object',{p_id:id,p_staff:false},{freshSeconds:300,maxStaleSeconds:600,maxErrorSeconds:3_600})).data as (Record<string,string>&{attribution?:Credit|null})|null;
 if(!row)return nada();
 if(url.searchParams.get('meta')==='1')return Response.json({attribution:row.attribution&&typeof row.attribution==='object'?row.attribution:null});
 const path=row['path'+size];
 if(typeof path!=='string'||/^(respaldo|dir-archive|mensajes-voz)\//i.test(path)||path.includes('..'))return nada();
 const file=await (await placePhotoStoreOf(db.storage.from(PLACE_PHOTO_BUCKET),row.store))?.get(path);
 return file?new Response(file.bytes as Uint8Array<ArrayBuffer>,{headers:{'Content-Type':tipo(path)}}):nada();
}

type Credit={author:string|null;license:string|null;sourceUrl:string|null;provider:string|null};
/**
 * The first photo of the business that can be drawn, with the credit its licence asks for written on the image. A photo whose
 * credit cannot be read is not used, and never a street view or a stock photo in its place. The image library reads JPEG and
 * PNG only: a photo stored as WebP is converted when the Worker has the Cloudflare Images binding (src/lib/seo/foto-webp.ts);
 * without it, or on any error, the card shows the name and the brand symbol.
 */
export async function fotoDeNegocio(media:PublicPlace['media'],locale:string):Promise<{foto:string|null;credito?:string|null}>{
 const url=media.find(m=>m.kind==='photo')?.url,src=url?placePhotoSrc(url,800):'';
 if(!src.startsWith('/api/fotos-lugar/'))return{foto:null};
 const foto=await fotoPropia(src,placePhotoSrc(url!,1600),fotoSinRed);if(!foto)return{foto:null};
 try{
  const meta=await fotoSinRed(fotoParaTarjeta(src.replace(/\?.*$/,'?meta=1'))!);
  if(!meta.ok)return{foto:null};
  const a=((await meta.json()) as {attribution:Credit|null}).attribution;
  const partes=a?[a.author,a.license,a.provider??(a.sourceUrl?'Wikimedia Commons':null)].filter(Boolean):[];
  return{foto,credito:partes.length?(await getTranslations({locale,namespace:'tarjetaSocial'}))('credito',{autor:partes.join(' · ')}).slice(0,90):null};
 }catch{return{foto:null};}
}

/** A vehicle or property listing: its title, price, place and own photo. */
export async function tarjetaDeAnuncio(locale:string,seccion:'vehiculos'|'inmuebles',segmento:string){
 const code=DIR_ENABLED&&DIRECTORY_LISTINGS_ENABLED?codeFromSegment(segmento):null;
 const row=code?(await readListings(createAdminClient()).rpc('dir_listing_public',{p_code:code})).data as Record<string,unknown>|null:null;
 const anuncio=row?mapPublicListing(row,mapPublicPhotos(row.photos,listingPhotoUrl)):null;
 if(!anuncio||anuncio.vertical!==seccion)return tarjetaDePantalla(locale,seccion);
 return dibujarTarjeta({titulo:anuncio.title,precio:formatMoney(anuncio.priceMinor,anuncio.currency,locale),
  detalle:[anuncio.adminArea2,anuncio.adminArea1].filter((v,i,a)=>v&&a.indexOf(v)===i).join(', '),foto:await fotoPropia(anuncio.photos[0]?.url800??anuncio.photos[0]?.url,anuncio.photos[0]?.url,fotoSinRed)});
}
