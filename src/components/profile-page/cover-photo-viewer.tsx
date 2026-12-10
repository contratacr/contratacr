'use client';
import {useState} from 'react';
import {ImagePreviewDialog} from '@/components/ui/image-preview-dialog';

/** The whole cover photo is the button (owner 2026-12-10): tap it and the photos open large, one by one. */
export function CoverPhotoViewer({photos,alt,en}:{photos:string[];alt:string;en:boolean}){
 const [open,setOpen]=useState<number|null>(null);
 const n=photos.length;
 if(!n)return null;
 const step=(by:number)=>setOpen(i=>((i??0)+by+n)%n);
 return <>
  <button type="button" onClick={()=>setOpen(0)} data-cover-photos
   aria-label={n===1?(en?'See the photo':'Ver la foto'):(en?`See all ${n} photos`:`Ver las ${n} fotos`)}
   className="absolute inset-0 z-10 cursor-zoom-in focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-white"/>
  <ImagePreviewDialog src={photos[open??0]} alt={alt} closeLabel={en?'Close':'Cerrar'} open={open!==null} onOpenChange={o=>{if(!o)setOpen(null);}}
   {...(n>1?{onPrev:()=>step(-1),onNext:()=>step(1),counter:`${(open??0)+1}/${n}`,prevLabel:en?'Previous photo':'Foto anterior',nextLabel:en?'Next photo':'Foto siguiente'}:{})}/>
 </>;
}
