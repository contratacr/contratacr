import {Buffer} from 'node:buffer';
import {loadSharp} from './sharp-lazy';
import {readHeader,scanMetadata,sniffPhoto} from '@/lib/directory/photo-pipeline';
import {PRO_FILE_MAX_BYTES} from './file-limit';
/**
 * Pro photos on the server (2026-11-30, docs/security-review.md "Pro photos in the Worker").
 *
 * The browser prepares every Pro photo before upload (src/lib/pro/photo-prep.ts): EXIF orientation applied, fitted
 * inside PRO_PHOTO_MAX_SIDE, re-encoded to JPEG, so no EXIF/GPS/XMP/IPTC survives. That prepared JPEG is "canonical".
 *  - Cloudflare Worker (test/production): no native modules. A canonical JPEG is checked with pure-JS header parsing
 *    (magic bytes, dimensions, metadata blocks, end-of-image marker) and stored as is; anything else is refused with
 *    a reason the routes turn into a clear message. HEIC is refused (the browser converts it where it can).
 *  - Node (next dev, Pro Local suites): sharp, loaded lazily, re-encodes exactly as before (old clients, API tests).
 */
export const PRO_PHOTO_MAX_SIDE=1600;
export const PRO_PHOTO_MAX_PIXELS=24_000_000;
export type ProDocRejectReason='type'|'macro'|'size'|'mismatch'|'heic'|'prepare'|'metadata';
export class ProDocRejected extends Error{constructor(readonly reason:ProDocRejectReason){super(reason);}}
/** workerd answers navigator.userAgent === 'Cloudflare-Workers'; Node has no such value. */
export function inWorkerRuntime(){return typeof navigator!=='undefined'&&navigator.userAgent==='Cloudflare-Workers';}
const endsWithEoi=(b:Uint8Array)=>b.length>4&&b[b.length-2]===0xff&&b[b.length-1]===0xd9;
/** Why a photo is not a canonical prepared JPEG, or null when it is. Pure JS: runs in the Worker and the browser. */
export function canonicalPhotoProblem(raw:Uint8Array,maxBytes=PRO_FILE_MAX_BYTES):ProDocRejectReason|null{
 const kind=sniffPhoto(raw);
 if(kind==='heic')return 'heic';
 if(kind==='other')return 'type';
 if(raw.length>maxBytes)return 'size';
 const header=readHeader(raw);if(!header)return 'type';
 if(header.animated)return 'type';
 if(scanMetadata(raw).length)return 'metadata';
 if(kind!=='image/jpeg'||Math.max(header.width,header.height)>PRO_PHOTO_MAX_SIDE||header.width*header.height>PRO_PHOTO_MAX_PIXELS||!endsWithEoi(raw))return 'prepare';
 return null;
}
export type ProPhotoOptions={quality?:number;flatten?:boolean;maxBytes?:number;formats?:readonly string[]};
/**
 * The stored bytes of a Pro photo (always image/jpeg). Worker: the canonical check above. Node: sharp re-encode
 * (orientation applied, fitted inside 1600 px, optional white background, JPEG at `quality`), as every route did.
 */
export async function proPhotoBytes(raw:Uint8Array,options:ProPhotoOptions={}):Promise<Buffer>{
 const maxBytes=options.maxBytes??PRO_FILE_MAX_BYTES;
 if(inWorkerRuntime()){const problem=canonicalPhotoProblem(raw,maxBytes);if(problem)throw new ProDocRejected(problem);return Buffer.from(raw);}
 let bytes:Buffer;
 try{
  const image=(await loadSharp())(Buffer.from(raw),{limitInputPixels:PRO_PHOTO_MAX_PIXELS,animated:false}),meta=await image.metadata();
  if(!(options.formats??['jpeg','png','webp']).includes(meta.format||'')||(meta.pages??1)>1)throw new ProDocRejected('type');
  const fitted=image.rotate().resize({width:PRO_PHOTO_MAX_SIDE,height:PRO_PHOTO_MAX_SIDE,fit:'inside',withoutEnlargement:true});
  bytes=await (options.flatten===false?fitted:fitted.flatten({background:'#ffffff'})).jpeg({quality:options.quality??80}).toBuffer();
 }catch(error){throw error instanceof ProDocRejected?error:new ProDocRejected(sniffPhoto(raw)==='heic'?'heic':'type');}
 if(bytes.length>maxBytes)throw new ProDocRejected('size');
 return bytes;
}
/** Pixel size of a stored JPEG/PNG/WebP from its header (no decoding). */
export function photoSize(raw:Uint8Array){const header=readHeader(raw);return header?{width:header.width,height:header.height}:null;}
/** Spanish ("usted") message for a refused file; the photo reasons tell the person what to do next. */
export function proDocRejectedMessage(error:unknown){
 const reason=error instanceof ProDocRejected?error.reason:'type';
 switch(reason){
  case 'macro':return 'No se aceptan archivos de Office con macros.';
  case 'size':return 'El archivo pesa más de 20 MB.';
  case 'mismatch':return 'La extensión no coincide con el contenido del archivo.';
  case 'heic':return 'No se pudo convertir la foto HEIC en este navegador. Elíjala en formato JPG (en el iPhone: Ajustes, Cámara, Formatos, "Más compatible") e inténtelo de nuevo.';
  case 'prepare':return 'La foto no llegó preparada. Vuelva a elegirla e inténtelo de nuevo; la aplicación la ajusta antes de subirla.';
  case 'metadata':return 'La foto todavía trae datos de la cámara o de ubicación. Vuelva a elegirla e inténtelo de nuevo; la aplicación los quita antes de subirla.';
  default:return 'Formato no aceptado o archivo dañado.';
 }
}
/** The specific message for a photo refused in the Worker (HEIC, not prepared, metadata left), else null: the
 * route keeps its own generic text for the other failures. */
export function proPhotoRefusal(error:unknown){return error instanceof ProDocRejected&&['heic','prepare','metadata'].includes(error.reason)?proDocRejectedMessage(error):null;}
