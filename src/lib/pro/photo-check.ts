import {readHeader,scanMetadata,sniffPhoto} from '@/lib/directory/photo-pipeline';
/** Pure checks of a prepared Pro photo (photo-prep.ts). No "use client": recovery code and routes import this too. */
export const PRO_PHOTO_MAX_SIDE=1600;
const endsWithEoi=(b:Uint8Array)=>b.length>4&&b[b.length-2]===0xff&&b[b.length-1]===0xd9;
/** True for a JPEG the browser would send unchanged (the server's canonical check, minus the size limit). */
export function isPreparedProPhoto(bytes:Uint8Array){
 if(sniffPhoto(bytes)!=='image/jpeg'||!endsWithEoi(bytes))return false;
 const header=readHeader(bytes);
 return !!header&&!header.animated&&Math.max(header.width,header.height)<=PRO_PHOTO_MAX_SIDE&&scanMetadata(bytes).length===0;
}
/** A photo saved by an older version of the page (PNG, EXIF, HEIC): the server refuses it, so it must be chosen again. */
export function needsPhotoAgain(bytes:Uint8Array){return sniffPhoto(bytes)!=='other'&&!isPreparedProPhoto(bytes);}
export function base64Bytes(data:string){const text=atob(data),bytes=new Uint8Array(text.length);for(let i=0;i<text.length;i++)bytes[i]=text.charCodeAt(i);return bytes;}
export const photoAgainText={es:'Esta foto quedó pendiente de una versión anterior y ya no se puede enviar así. No se guardó. Elíjala de nuevo.',
 en:'This photo was left pending by an earlier version and can no longer be sent as it is. It was not saved. Choose it again.'};
