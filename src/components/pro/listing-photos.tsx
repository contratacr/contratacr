'use client';
import {useId,useRef,useState} from 'react';
import {Camera,ImagePlus,X} from 'lucide-react';
import {PUBLIC_IMAGE_OPTIONS,prepareImageForUpload} from '@/lib/client-image-upload';
import {makePlaceVariants} from '@/lib/client-image-variants';
import {listingPhotoUrl} from '@/lib/directory/listing-photo-url';
import {MAX_LISTING_PHOTOS,MIN_PHOTOS_TO_PUBLISH,inventoryErrorText,type InventoryItem} from '@/lib/directory/listing-inventory';

/**
 * Multivertical V3 (2026-11-28): photos of one vehicle/property listing in the Pro inventory editor. The browser makes
 * the 1600/800/320 variants (same helper as place photos, storage plan 2026-11-26) and posts them to
 * /api/negocio/anuncios?fotos=1, which validates, strips metadata, hashes and stores them in the private bucket; the
 * database keeps the order and the 4-photo rule to publish. Remove goes through the same route (JSON). Each upload has
 * its own uploadId, so a retry never duplicates a photo. Thumbnails come from /api/anuncios/foto/<id> (the seller sees
 * the photos of their drafts).
 */
type Photo=NonNullable<InventoryItem['photos']>[number];
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';

export function ListingPhotos({item,locale,actor,disabled,onChanged}:{item:InventoryItem;locale:string;actor:string;disabled?:boolean;onChanged:()=>void}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,inputId=useId(),input=useRef<HTMLInputElement>(null);
 const [photos,setPhotos]=useState<Photo[]>(()=>[...(item.photos??[])].sort((a,b)=>a.sort-b.sort));
 const [busy,setBusy]=useState(false),[progress,setProgress]=useState(''),[errors,setErrors]=useState<string[]>([]);
 const headers={'X-Pro-Expected-Actor':actor,'accept-language':en?'en':'es'};
 const room=MAX_LISTING_PHOTOS-photos.length;

 async function upload(files:File[]){
  if(!files.length||busy)return;setBusy(true);setErrors([]);
  const out:string[]=[],added:Photo[]=[];
  const batch=files.slice(0,Math.max(0,room));
  if(files.length>batch.length)out.push(t(`Solo se pueden tener ${MAX_LISTING_PHOTOS} fotos por anuncio.`,`A listing can have at most ${MAX_LISTING_PHOTOS} photos.`));
  try{
   for(const [i,original] of batch.entries()){
    setProgress(t(`Subiendo foto ${i+1} de ${batch.length}`,`Uploading photo ${i+1} of ${batch.length}`));
    let variants=await makePlaceVariants(original).catch(()=>null),file:File;
    if(variants)file=variants.v1600;
    else{
     try{file=await prepareImageForUpload(original,PUBLIC_IMAGE_OPTIONS);}catch{out.push(`${original.name}: ${t('no se pudo leer la foto.','the photo could not be read.')}`);continue;}
     variants=await makePlaceVariants(file).catch(()=>null);if(variants)file=variants.v1600;
    }
    const form=new FormData();form.set('file',file);if(variants){form.set('v800',variants.v800);form.set('v320',variants.v320);}
    form.set('listingId',item.id);form.set('uploadId',crypto.randomUUID());
    try{
     const r=await fetch('/api/negocio/anuncios?fotos=1',{method:'POST',body:form,headers});
     const j=await r.json().catch(()=>({})) as {reason?:string;error?:string;photo?:Photo&{status?:string}};
     if(r.ok&&j.photo){added.push({...j.photo,sort:photos.length+added.length});continue;}
     out.push(`${original.name}: ${j.reason?.startsWith('photo_')&&j.error?j.error:inventoryErrorText(j.reason,locale)}`);
    }catch{out.push(`${original.name}: ${t('no se pudo subir. Intente de nuevo.','it could not be uploaded. Please try again.')}`);}
   }
  }finally{
   setPhotos(p=>[...p,...added]);setErrors(out);setProgress('');setBusy(false);
   if(input.current)input.current.value='';
   if(added.length)onChanged();
  }
 }
 async function remove(photo:Photo){
  if(busy)return;setBusy(true);setErrors([]);
  try{
   const r=await fetch('/api/negocio/anuncios?fotos=1',{method:'POST',headers:{...headers,'Content-Type':'application/json'},
    body:JSON.stringify({action:'remove',actionId:crypto.randomUUID(),listingId:item.id,mediaId:photo.id})});
   const j=await r.json().catch(()=>({})) as {reason?:string};
   if(!r.ok){setErrors([inventoryErrorText(j.reason,locale)]);return;}
   setPhotos(p=>p.filter(x=>x.id!==photo.id));onChanged();
  }catch{setErrors([t('No se pudo quitar la foto. Intente de nuevo.','The photo could not be removed. Please try again.')]);}
  finally{setBusy(false);}
 }

 const missing=Math.max(0,MIN_PHOTOS_TO_PUBLISH-photos.length);
 return <div className="space-y-3 sm:col-span-2" data-inventory-photos={photos.length}>
  <p className="text-sm text-slate-700">{missing>0
   ?t(`Tiene ${photos.length} de ${MIN_PHOTOS_TO_PUBLISH} fotos necesarias para publicar.`,`You have ${photos.length} of the ${MIN_PHOTOS_TO_PUBLISH} photos needed to publish.`)
   :t(`${photos.length} fotos. Ya puede publicar.`,`${photos.length} photos. You can publish now.`)}
   {' '}{t('Use fotos reales de este anuncio; la primera es la portada.','Use real photos of this listing; the first one is the cover.')}</p>
  {photos.length>0&&<ul className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3 sm:grid-cols-4" data-inventory-photo-list>
   {photos.map((p,i)=><li key={p.id} className="relative overflow-hidden rounded-xl border border-[#d7e1ea] bg-[#f6f9fc]" data-inventory-photo={p.id}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={listingPhotoUrl(p.path320)} alt={(en?p.altEn:p.altEs)??t(`Foto ${i+1}`,`Photo ${i+1}`)} className="aspect-[4/3] w-full object-cover" loading="lazy"/>
    {i===0&&<span className="absolute left-1 top-1 rounded-full bg-[#162543] px-2 py-0.5 text-xs font-semibold text-white">{t('Portada','Cover')}</span>}
    <button type="button" disabled={busy||disabled} onClick={()=>void remove(p)} className={`absolute right-1 top-1 inline-flex size-11 items-center justify-center rounded-full bg-white/95 text-[#162543] shadow disabled:opacity-50 ${ring}`}
     aria-label={t(`Quitar la foto ${i+1}`,`Remove photo ${i+1}`)} data-inventory-photo-remove><X aria-hidden className="size-5"/></button>
   </li>)}
  </ul>}
  {room>0&&<div>
   <input ref={input} id={inputId} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif" multiple className="sr-only" disabled={busy||disabled}
    onChange={e=>void upload([...(e.target.files??[])])} data-inventory-photo-input/>
   <label htmlFor={inputId} aria-disabled={busy||disabled} className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-full border border-[#d7e1ea] bg-white px-4 text-sm font-semibold text-[#162543] ${busy||disabled?'pointer-events-none opacity-50':''} ${ring}`}>
    {photos.length?<ImagePlus aria-hidden className="size-4"/>:<Camera aria-hidden className="size-4"/>}{photos.length?t('Agregar más fotos','Add more photos'):t('Agregar fotos','Add photos')}</label>
  </div>}
  {progress&&<p role="status" className="text-sm">{progress}</p>}
  {errors.length>0&&<ul role="alert" className="space-y-1 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-800" data-inventory-photo-error>{errors.map((e,i)=><li key={i} className="break-words">{e}</li>)}</ul>}
 </div>;
}
