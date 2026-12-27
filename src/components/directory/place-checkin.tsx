'use client';
import {useEffect,useState} from 'react';
import {MapPinCheck} from 'lucide-react';
import {BEEN_NAME,setSystemList} from '@/components/saved/lists-client';

/**
 * Yelp parity Y18 (migration 603): «Estoy aquí» in «Información». A signed-in person checks in once per place and day;
 * optionally the browser location confirms it was within 200 m of the place (only the yes/no result is kept, never the
 * coordinates). The place is then added to "He estado". Offers "al hacer check-in" show right after. No browser storage.
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const primary=`inline-flex min-h-11 items-center gap-2 rounded-full bg-[#162543] px-5 text-sm font-semibold text-white hover:bg-[#22355c] disabled:opacity-60 ${ring}`;
type Offer={id:string;title:string;terms:string;endsOn:string};
export function PlaceCheckin({slug,locale,signedIn,loginHref}:{slug:string;locale:string;signedIn:boolean;loginHref:string|null}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es;
 const [today,setToday]=useState<{at:string;verified:boolean}|null>(null),[useLocation,setUseLocation]=useState(false);
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null),[offers,setOffers]=useState<Offer[]>([]),[ready,setReady]=useState(!signedIn);
 useEffect(()=>{if(!signedIn)return;let alive=true;
  fetch(`/api/lugar/${encodeURIComponent(slug)}/checkin`,{cache:'no-store'}).then(r=>r.ok?r.json():null).then((j:{today:{at:string;verified:boolean}|null}|null)=>{if(alive){setToday(j?.today??null);setReady(true);}}).catch(()=>{if(alive)setReady(true);});
  return ()=>{alive=false;};},[slug,signedIn]);
 const time=(iso:string)=>new Date(iso).toLocaleTimeString(en?'en-US':'es-CR',{hour:'2-digit',minute:'2-digit',timeZone:'America/Costa_Rica'});
 const position=()=>new Promise<{lat:number;lng:number}|null>(resolve=>{
  if(!('geolocation' in navigator)){resolve(null);return;}
  navigator.geolocation.getCurrentPosition(p=>resolve({lat:p.coords.latitude,lng:p.coords.longitude}),()=>resolve(null),{enableHighAccuracy:true,timeout:10000,maximumAge:60000});
 });
 const checkIn=async()=>{
  setBusy(true);setError(null);
  try{
   const where=useLocation?await position():null;
   if(useLocation&&!where)setError(t('No se pudo leer su ubicación. Hicimos el check-in sin verificar.','Your location could not be read. We checked you in without verifying it.'));
   const r=await fetch(`/api/lugar/${encodeURIComponent(slug)}/checkin`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(where??{})});
   const j=await r.json().catch(()=>null) as {at?:string;verified?:boolean;offers?:Offer[];reason?:string}|null;
   if(!r.ok){setError(j?.reason==='checkin_own_place'?t('No puede hacer check-in en un negocio que usted administra.','You cannot check in at a business you manage.'):j?.reason==='account_disabled'?t('Su cuenta está deshabilitada. Si necesita ayuda, escriba a soporte.','Your account is disabled. If you need help, please contact support.'):r.status===429?t('Llegó al límite de check-ins de hoy.','You reached today\'s check-in limit.'):t('No se pudo hacer el check-in. Reintente.','Could not check in. Please retry.'));return;}
   setToday({at:j!.at!,verified:!!j!.verified});setOffers(j?.offers??[]);
   await setSystemList(BEEN_NAME,slug,true).catch(()=>null);
  }catch{setError(t('No se pudo hacer el check-in. Reintente.','Could not check in. Please retry.'));}finally{setBusy(false);}
 };
 return <section aria-labelledby="place-checkin-title" data-place-checkin data-ready={ready||undefined} className="space-y-3">
  <h2 id="place-checkin-title" className="text-xl font-extrabold text-[#162543]">{t('Estoy aquí','I am here')}</h2>
  {!signedIn?<p className="text-sm text-[#526277]"><a href={loginHref??'/login'} className={`font-semibold text-[#0083b0] underline ${ring}`} data-place-checkin-login>{t('Inicie sesión para hacer check-in','Sign in to check in')}</a></p>
  :today?<div role="status" data-place-checkin-done={today.verified?'verified':'unverified'} className="space-y-1 rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-[#065f46]">
    <p className="font-semibold">{t(`Hizo check-in hoy a las ${time(today.at)}.`,`You checked in today at ${time(today.at)}.`)}</p>
    <p className="text-sm">{today.verified?t('Confirmado con su ubicación. Lo agregamos a "He estado".','Confirmed with your location. We added it to "Been here".'):t('Sin verificar con la ubicación. Lo agregamos a "He estado".','Not verified with your location. We added it to "Been here".')}</p>
   </div>
  :<div className="space-y-3">
    <label className="flex items-start gap-2.5 text-sm text-[#334155]"><input type="checkbox" checked={useLocation} onChange={e=>setUseLocation(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#009FD9]" data-place-checkin-location/>
     <span>{t('Confirmar con mi ubicación (solo guardamos si estaba a menos de 200 m, nunca su ubicación).','Confirm with my location (we only keep whether you were within 200 m, never your location).')}</span></label>
    <button type="button" className={primary} disabled={busy} onClick={()=>void checkIn()} data-place-checkin-button><MapPinCheck aria-hidden className="h-4 w-4"/>{busy?t('Haciendo check-in...','Checking in...'):t('Hacer check-in','Check in')}</button>
   </div>}
  {offers.length>0&&<ul className="space-y-2" data-place-checkin-offers={offers.length}>{offers.map(o=><li key={o.id} className="rounded-2xl border border-[#009FD9] bg-[#eaf7fd] p-4 text-[#162543]">
   <p className="font-bold">{t('Promoción por su check-in: ','Check-in promotion: ')}{o.title}</p><p className="text-sm">{o.terms}</p></li>)}</ul>}
  {error&&<p role="alert" className="text-sm font-semibold text-red-700">{error}</p>}
 </section>;
}
