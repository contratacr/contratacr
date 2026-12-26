'use client';
import { withBar } from "@/components/layout/tap-feedback";
import {useEffect,useState} from 'react';
import {useRouter} from 'next/navigation';
import {Bookmark,BookmarkCheck} from 'lucide-react';
import {secondaryButton,tr} from './listing-detail-parts';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

/**
 * Multivertical V7 (migration 599): "Guardar" on a listing. Signed out, it sends the person to log in and back here.
 * Saved listings appear in Mi panel › Guardados; the seller only sees how many people saved it, never who.
 */
type Estado={saved:boolean;signedIn:boolean};
// Signed-in answers only: signed out, the next visit asks again (the person may have logged in meanwhile).
const conocidos=new Map<string,Estado>();
export function ListingSaveButton({code,locale,path}:{code:string;locale:string;path:string}){
 const t=tr(locale),router=useRouter();
 // Once per session and listing (2026-12-23): coming back to a listing paints "Guardado" from the first frame instead of
 // asking again and flipping the button after the paint. The person's own taps keep the remembered answer current.
 const [state,setEstado]=useState<Estado|null>(()=>conocidos.get(code)??null),[busy,setBusy]=useState(false),[error,setError]=useState('');
 const setState=(next:Estado)=>{conocidos.set(code,next);setEstado(next);};
 useEffect(()=>{if(conocidos.has(code))return;let alive=true;fetch(`/api/anuncios/${encodeURIComponent(code)}/guardar`,{cache:'no-store'}).then(r=>r.ok?r.json():null)
  .then(j=>{if(!j)return;const next={saved:j.saved===true,signedIn:j.signedIn===true};if(next.signedIn)conocidos.set(code,next);if(alive)setEstado(next);}).catch(()=>{});return()=>{alive=false;};},[code]);
 async function toggle(){
  if(busy)return;
  if(state&&!state.signedIn){router.push(withBar(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(path)}`));return;}
  const next=!state?.saved;setBusy(true);setError('');
  try{
   const r=await fetch(`/api/anuncios/${encodeURIComponent(code)}/guardar`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({saved:next})});
   const j=await r.json().catch(()=>({})) as {saved?:boolean;reason?:string};
   if(r.status===401){router.push(withBar(`${prefijoDeIdioma(locale)}/login?redirect=${encodeURIComponent(path)}`));return;}
   if(!r.ok){setError(j.reason==='own_listing'?t('Este anuncio es suyo.','This is your own listing.'):t('No se pudo guardar. Intente de nuevo.','It could not be saved. Please try again.'));return;}
   setState({saved:j.saved===true,signedIn:true});
  }catch{setError(t('No se pudo guardar. Intente de nuevo.','It could not be saved. Please try again.'));}
  finally{setBusy(false);}
 }
 const saved=state?.saved===true;
 return <div className="space-y-1">
  <button type="button" className={secondaryButton} aria-pressed={saved} disabled={busy||!state} onClick={()=>void toggle()} data-listing-save={saved?'saved':'not-saved'}>
   {saved?<BookmarkCheck aria-hidden className="mr-2 size-5"/>:<Bookmark aria-hidden className="mr-2 size-5"/>}{saved?t('Guardado','Saved'):t('Guardar','Save')}</button>
  {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
 </div>;
}
