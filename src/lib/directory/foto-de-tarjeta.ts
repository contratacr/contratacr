import {getTranslations} from 'next-intl/server';
import {createAdminClient} from '@/lib/supabase/admin';
import {readListings} from '@/lib/directory/d1/listings';
import {codeFromSegment,formatMoney,mapPublicListing,mapPublicPhotos} from '@/lib/directory/listing-public';
import {listingPhotoUrl} from '@/lib/directory/listing-photo-url';
import {DIR_ENABLED,DIRECTORY_LISTINGS_ENABLED} from '@/lib/directory/feature-flags';
import {placePhotoSrc} from '@/lib/directory/place-photos';
import type {PublicPlace} from '@/lib/directory/types';
import {dibujarTarjeta} from '@/lib/seo/tarjeta';
import {fotoParaTarjeta,fotoPropia} from '@/lib/seo/tarjeta-de-ficha';
import {tarjetaDePantalla} from '@/lib/seo/tarjeta-de-seccion';

// Images for shared links of the directory (src/lib/seo/tarjeta.tsx draws them).

// The Worker that draws the card cannot request its own site over the network: the photo routes are called directly.
async function fotoSinRed(url:string):Promise<Response>{
 const {pathname}=new URL(url),params=Promise.resolve({id:pathname.split('/').pop()??''});
 const {GET}=pathname.startsWith('/api/anuncios/foto/')?await import('@/app/api/anuncios/foto/[id]/route'):await import('@/app/api/fotos-lugar/[id]/route');
 return GET(new Request(url),{params});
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
