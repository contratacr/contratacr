import {Buffer} from 'node:buffer';
import {WORK_FILE_MAX_BYTES} from './work-files';
import {proPhotoBytes} from './photo-canonical';
/** Server-only normalization. PDF boundary checks are not a structural sanitizer. Photos: photo-canonical.ts (a
 * refused photo throws ProDocRejected, whose proDocRejectedMessage tells the person what to do). */
export async function normalizeCompanyFile(raw:Buffer){
 if(raw.length===0||raw.length>WORK_FILE_MAX_BYTES)throw Error('Invalid company file size');
 if(/^%PDF-[12]\.[0-9]/.test(raw.subarray(0,8).toString('latin1'))){
  if(!/%%EOF[\t\r\n ]*$/.test(raw.subarray(Math.max(0,raw.length-1024)).toString('latin1')))throw Error('PDF EOF missing');
  return{bytes:Buffer.from(raw),mimeType:'application/pdf' as const};
 }
 return{bytes:await proPhotoBytes(raw),mimeType:'image/jpeg' as const};
}
