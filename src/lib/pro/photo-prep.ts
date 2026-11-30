'use client';
import {sniffPhoto} from '@/lib/directory/photo-pipeline';
import {PRO_PHOTO_MAX_SIDE,isPreparedProPhoto} from './photo-check';
export {PRO_PHOTO_MAX_SIDE,isPreparedProPhoto} from './photo-check';
import {stripImageMetadata} from '@/lib/media/strip-image-metadata';
/**
 * Every Pro photo is prepared in the browser before upload (2026-11-30, docs/security-review.md "Pro photos in the
 * Worker"): the Worker has no image library, so this is where the photo is decoded with its EXIF orientation applied,
 * fitted inside 1600 px, drawn on white (PNG transparency) and re-encoded to JPEG at quality 0.8, the same output the
 * server's sharp pipeline produced. Canvas output carries no EXIF/GPS/XMP/IPTC: the privacy rule. The server checks the
 * result again (photo-canonical.ts) and refuses anything that still has metadata.
 *  - Documents, videos and other files pass through untouched.
 *  - A JPEG that is already prepared (fits 1600 px, no metadata) is sent as is, so a retry sends the same bytes.
 *  - HEIC: converted where the browser decodes it (Safari); elsewhere ProPhotoPrepError('heic') with a clear message.
 */
export const PRO_PHOTO_JPEG_QUALITY=0.8;
/** Tried in order until the JPEG fits the caller's limit (sides: 1600, 1280, 1024). */
const STEPS:readonly [number,number][]=[[PRO_PHOTO_MAX_SIDE,PRO_PHOTO_JPEG_QUALITY],[PRO_PHOTO_MAX_SIDE,0.65],[PRO_PHOTO_MAX_SIDE,0.5],[1280,0.65],[1280,0.5],[1024,0.5]];
export type ProPhotoPrepReason='heic'|'unreadable'|'size';
export class ProPhotoPrepError extends Error{constructor(readonly reason:ProPhotoPrepReason){super(reason);}}
type Decoded={source:CanvasImageSource;width:number;height:number;close:()=>void};
/** Same arithmetic as sharp's fit:'inside' + withoutEnlargement (and fitBox in client-image-variants.ts). */
export function fitInside(width:number,height:number,box=PRO_PHOTO_MAX_SIDE){
 const s=Math.min(1,box/Math.max(width,height));return{width:Math.max(1,Math.round(width*s)),height:Math.max(1,Math.round(height*s))};
}
async function decode(file:Blob):Promise<Decoded|null>{
 if(typeof createImageBitmap==='function'){
  try{const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});return{source:bitmap,width:bitmap.width,height:bitmap.height,close:()=>bitmap.close()};}
  catch{/* Some browsers decode HEIC only through <img>: fall through. */}
 }
 if(typeof Image==='undefined'||typeof URL==='undefined')return null;
 const url=URL.createObjectURL(file);
 // <img> applies the EXIF orientation by default (CSS image-orientation: from-image).
 return new Promise(resolve=>{const image=new Image();
  image.onload=()=>resolve({source:image,width:image.naturalWidth,height:image.naturalHeight,close:()=>URL.revokeObjectURL(url)});
  image.onerror=()=>{URL.revokeObjectURL(url);resolve(null);};image.src=url;});
}
async function encodeJpeg(source:CanvasImageSource,width:number,height:number,quality:number):Promise<Blob|null>{
 const offscreen=typeof OffscreenCanvas!=='undefined'?new OffscreenCanvas(width,height):null;
 const canvas=offscreen??(typeof document!=='undefined'?Object.assign(document.createElement('canvas'),{width,height}):null);
 const ctx=canvas?.getContext('2d') as CanvasRenderingContext2D|OffscreenCanvasRenderingContext2D|null|undefined;
 if(!canvas||!ctx)return null;
 ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality='high';
 ctx.fillStyle='#ffffff';ctx.fillRect(0,0,width,height);ctx.drawImage(source,0,0,width,height);
 try{
  const blob=offscreen?await offscreen.convertToBlob({type:'image/jpeg',quality})
   :await new Promise<Blob|null>(resolve=>(canvas as HTMLCanvasElement).toBlob(resolve,'image/jpeg',quality));
  return blob&&blob.type==='image/jpeg'?blob:null;
 }catch{return null;}
}
/** The file to upload: a prepared JPEG for a photo (JPEG, PNG, WebP, HEIC), the same file for anything else. With
 * `maxBytes` the photo is re-encoded smaller until it fits what the server stores. */
export async function prepareProPhoto(file:File,options:{maxBytes?:number}={}):Promise<File>{
 const maxBytes=options.maxBytes??Infinity;
 const bytes=new Uint8Array(await file.arrayBuffer()),kind=sniffPhoto(bytes);
 if(kind==='other')return file;
 if(kind==='image/jpeg'&&bytes.length<=maxBytes&&isPreparedProPhoto(bytes))return file;
 const decoded=await decode(file);
 if(!decoded||!decoded.width||!decoded.height)throw new ProPhotoPrepError(kind==='heic'?'heic':'unreadable');
 try{
  for(const [side,quality] of STEPS){
   const size=fitInside(decoded.width,decoded.height,side),blob=await encodeJpeg(decoded.source,size.width,size.height,quality);
   if(!blob)throw new ProPhotoPrepError('unreadable');
   let out=new Uint8Array(await blob.arrayBuffer());
   // A browser encoder that adds its own APP segments gets them removed losslessly (pure TS). Fail closed: only a clean
   // JPEG (no EXIF/GPS/XMP/IPTC) is ever sent.
   if(!isPreparedProPhoto(out)){const stripped=stripImageMetadata(out);if(stripped.ok)out=new Uint8Array(stripped.bytes);}
   if(!isPreparedProPhoto(out))throw new ProPhotoPrepError('unreadable');
   if(out.length>maxBytes)continue;
   const base=file.name.replace(/\.[^.]+$/,'').trim()||'foto';
   return new File([out],`${base}.jpg`,{type:'image/jpeg',lastModified:Date.now()});
  }
  throw new ProPhotoPrepError('size');
 }finally{decoded.close();}
}
/** The message for a photo the browser could not prepare, in both languages ("usted"). */
export function proPhotoPrepText(error:unknown):{es:string;en:string}{
 const reason=error instanceof ProPhotoPrepError?error.reason:'unreadable';
 if(reason==='heic')return{es:'Este navegador no puede convertir fotos HEIC. Elija la foto en formato JPG (en el iPhone: Ajustes, Cámara, Formatos, "Más compatible") e inténtelo de nuevo.',
  en:'This browser cannot convert HEIC photos. Choose the photo as JPG (on iPhone: Settings, Camera, Formats, "Most Compatible") and try again.'};
 if(reason==='size')return{es:'No se pudo reducir esta foto al tamaño permitido. Elija otra e inténtelo de nuevo.',en:'This photo could not be reduced to the allowed size. Choose another one and try again.'};
 return{es:'No se pudo leer esta foto. Elija otra en JPG, PNG o WebP e inténtelo de nuevo.',en:'This photo could not be read. Choose another photo in JPG, PNG or WebP and try again.'};
}
export function proPhotoPrepMessage(error:unknown,en=false){const text=proPhotoPrepText(error);return en?text.en:text.es;}
/** prepareProPhoto for many files (multi-upload pickers); the first failure stops and is thrown. */
export async function prepareProPhotos(files:File[]){const out:File[]=[];for(const file of files)out.push(await prepareProPhoto(file));return out;}
