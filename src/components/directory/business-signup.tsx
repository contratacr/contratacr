'use client';
import { verticalName } from "@/lib/directory/section-name";
import {useEffect,useMemo,useRef,useState} from 'react';
import dynamic from 'next/dynamic';
import {ChevronLeft,ChevronRight,MapPin,Search,Store} from 'lucide-react';
import {Navbar} from '@/components/layout/navbar';
import {SectionHeaderTitle} from '@/components/mobile/section-header-title';
import {FooterSoloWeb} from '@/components/landing/footer-solo-web';
import {useSiteFeatures} from '@/components/site-features';
import {SELECT_CLASS,SELECT_STYLE} from './select-style';
import {OwnerPhoneVerify} from './owner-phone-verify';
import {PLACE_SECTIONS} from '@/lib/directory/place-verticals';
import {PROVINCES,getCantonsByProvince} from '@/lib/data/cr-geography';
import {DISTRICTS} from '@/lib/data/cr-districts';
import {IconBadge} from '@/lib/visuals/icon-badge';

// The map (MapLibre) loads only when the person opens «Marcar en el mapa»: never on first paint.
const PinPicker=dynamic(()=>import('./place-pin-picker'),{ssr:false});

/**
 * «Negocio» at sign-up (owner 2026-11-27, directory on only): «Agregar o reclamar mi negocio».
 * 1. Search the directory by name (/api/negocio/buscar, every place section): a found business is claimed through
 *    the existing claim page (/negocios/<slug>/reclamar).
 * 2. Not found → «Crear mi negocio» (owner 2026-12-09, Yelp for Business model), signed in only (signed out goes to
 *    sign-in ONCE and comes back here with ?crear=1):
 *    «Paso 1 de 3: Datos del negocio» → POST /api/negocio/crear (likely duplicates of the same canton come back first with
 *    «Es este», which goes to that place's claim page) → the business is created OWNED by the person (draft);
 *    «Paso 2 de 3: Verifique el teléfono» (code to the business phone; correct code = published at once, or «Verificar
 *    después» = «Pendiente de verificación», visible only to the owner) → «Paso 3 de 3: Listo» with the profile editor.
 */
type Hit={slug:string;name:string;section:string;area:string};
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const field='min-h-12 w-full rounded-xl border border-[#d7e1ea] bg-white px-3.5 text-base text-[#162543] placeholder:text-[#94a3b8] focus:border-[#009FD9] focus:outline-none';
const label='flex flex-col gap-1.5 text-sm font-semibold text-[#162543]';
const primary=`inline-flex min-h-12 items-center justify-center rounded-full bg-[#009FD9] px-6 text-[15px] font-bold text-white hover:bg-[#0089bb] disabled:opacity-60 ${ring}`;
const secondary=`inline-flex min-h-12 items-center justify-center rounded-full border border-[#d7e1ea] bg-white px-6 text-[15px] font-bold text-[#162543] hover:border-[#9fd3ea] disabled:opacity-60 ${ring}`;

export function BusinessSignup({locale,signedIn,redirect,startCreating=false,smsEnabled=false}:{locale:string;signedIn:boolean;redirect:string|null;startCreating?:boolean;smsEnabled?:boolean}){
 const en=locale==='en',t=(es:string,english:string)=>en?english:es,prefix=en?'/en':'';
 const {directorySections}=useSiteFeatures();
 const sections=useMemo(()=>PLACE_SECTIONS.filter(s=>directorySections.includes(s.section)),[directorySections]);
 const back=prefix+`/registro?paso=profesional${redirect?`&redirect=${encodeURIComponent(redirect)}`:''}`;
 const backPath=`/registro?paso=profesional${redirect?`&redirect=${encodeURIComponent(redirect)}`:''}`;
 // Phones (owner 2026-11-27): a child screen of «Crear cuenta», so the bar is «← Agregar mi negocio» (server-painted)
 // and the arrow returns to the account-type step; the in-page «Volver» and the visible title stay only from lg.
 const barTitle=t('Agregar mi negocio','Add my business');

 const [q,setQ]=useState(''),[hits,setHits]=useState<Hit[]|null>(null),[searching,setSearching]=useState(false);
 useEffect(()=>{
  const term=q.trim();
  if(term.length<2)return;
  const ctrl=new AbortController();
  const timer=window.setTimeout(()=>{
   setSearching(true);
   fetch(`/api/negocio/buscar?locale=${en?'en':'es'}&q=${encodeURIComponent(term)}`,{signal:ctrl.signal})
    .then(r=>r.ok?r.json():{items:[]}).then((j:{items?:Hit[]})=>{
     setHits(j.items??[]);
    }).catch(()=>{}).finally(()=>setSearching(false));
  },300);
  return ()=>{window.clearTimeout(timer);ctrl.abort();};
 },[q,en]);

 const [creating,setCreating]=useState(startCreating&&signedIn);
 // Signed out: straight to sign-in ONCE, back to this page with the form open (same pattern as the claim page).
 const loginHref=`${prefix}/login?redirect=${encodeURIComponent(`${prefix}/registro/empresa?crear=1${redirect?`&redirect=${encodeURIComponent(redirect)}`:''}`)}`;
 if(creating)return <Shell barTitle={barTitle} backPath={backPath}>
  <CreateFlow en={en} t={t} locale={locale} sections={sections} prefix={prefix} initialName={q.trim()} smsEnabled={smsEnabled} onCancel={()=>setCreating(false)}/>
 </Shell>;
 return <Shell barTitle={barTitle} backPath={backPath}>
   <a href={back} data-business-signup-back className={`max-lg:hidden lg:inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#009FD9] hover:underline ${ring}`}><ChevronLeft aria-hidden className="h-4 w-4"/>{t('Volver','Back')}</a>
   <h1 className="max-lg:sr-only mt-2 text-[1.6rem] font-extrabold leading-tight tracking-tight sm:text-4xl">{t('Agregar o reclamar mi negocio','Add or claim my business')}</h1>
   <p className="text-[15px] leading-relaxed text-[#526277] lg:mt-2">{t('Busque su negocio por nombre. Si ya aparece en ContrataCR, reclámelo gratis; si no aparece, créelo usted mismo en un minuto.','Search for your business by name. If it is already on ContrataCR, claim it for free; if not, create it yourself in a minute.')}</p>

   <label className="relative mt-6 block">
    <span className="sr-only">{t('Nombre del negocio','Business name')}</span>
    <Search aria-hidden className="pointer-events-none absolute left-3.5 top-1/2 h-5 w-5 -translate-y-1/2 text-[#64748b]"/>
    <input type="search" value={q} onChange={e=>setQ(e.target.value)} maxLength={80} autoComplete="off" data-business-search
     placeholder={t('Ejemplo: Soda La Esquina','Example: Soda La Esquina')} className={`${field} pl-11`}/>
   </label>

   {hits&&q.trim().length>=2&&<div className="mt-4" aria-live="polite">
    {hits.length>0
     ?<HitList hits={hits} prefix={prefix} t={t}/>
     :!searching&&<p className="rounded-2xl bg-[#f7fafc] px-4 py-3 text-sm text-[#526277]" data-business-no-results>{t('No encontramos un negocio con ese nombre.','We did not find a business with that name.')}</p>}
   </div>}

   <div className="mt-8 flex flex-col items-start gap-3 border-t border-[#eef2f6] pt-6 sm:flex-row sm:items-center sm:justify-between">
    <div><p className="text-[16px] font-bold">{t('¿No aparece su negocio?','Is your business not listed?')}</p>
     <p className="text-sm text-[#526277]">{t('Créelo ahora: queda a su nombre de inmediato y se publica al verificar el teléfono.','Create it now: it is yours right away and it is published once you verify the phone.')}</p></div>
    {signedIn
     ?<button type="button" onClick={()=>setCreating(true)} data-business-create-open className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white hover:bg-[#0089bb] ${ring}`}>{t('Crear mi negocio','Create my business')}</button>
     :<a href={loginHref} data-business-create-login className={`inline-flex min-h-11 shrink-0 items-center justify-center rounded-full bg-[#009FD9] px-5 text-sm font-bold text-white hover:bg-[#0089bb] ${ring}`}>{t('Crear mi negocio','Create my business')}</a>}
   </div>
 </Shell>;
}

function Shell({barTitle,backPath,children}:{barTitle:string;backPath:string;children:React.ReactNode}){
 return <div className="ccr-account-page flex min-h-svh flex-col bg-white" data-business-signup>
  <Navbar mobileSearch={false} seccionInicial={{title:barTitle,centrado:true}}/><SectionHeaderTitle title={barTitle} fallbackHref={backPath} tambienEnLaWeb centrado/>
  <main id="contenido" className="mx-auto w-full max-w-2xl flex-1 px-4 pb-14 pt-6 text-[#162543] lg:pt-12">{children}</main>
  <FooterSoloWeb soloEscritorio/>
 </div>;
}

function HitList({hits,prefix,t,action}:{hits:Hit[];prefix:string;t:(es:string,english:string)=>string;action?:string}){
 return <ul className="divide-y divide-[#eef2f6] overflow-hidden rounded-2xl border border-[#e5e9ee]" data-business-results>
  {hits.map(h=><li key={h.slug}>
   <a href={`${prefix}/negocios/${h.slug}/reclamar`} data-business-claim={h.slug} className={`flex min-h-16 items-center gap-3 px-4 py-3 hover:bg-[#f7fafc] ${ring}`}>
    <IconBadge icon={Store} className="h-10 w-10" glyphClassName="h-5 w-5"/>
    <span className="min-w-0 flex-1">
     <span className="block break-words text-[15px] font-bold">{h.name}</span>
     <span className="flex flex-wrap items-center gap-1 break-words text-[13px] text-[#68778d]">{h.section}{h.area&&<><span aria-hidden>·</span><MapPin aria-hidden className="h-3.5 w-3.5 shrink-0"/>{h.area}</>}</span>
    </span>
    <span className="inline-flex shrink-0 items-center gap-0.5 text-[13px] font-bold text-[#007fae]">{action??t('Reclamar','Claim')}<ChevronRight aria-hidden className="h-4 w-4"/></span>
   </a></li>)}
 </ul>;
}

type Hours={open:boolean;opens:string;closes:string};
// Display order Monday → Sunday; weekday values as stored (0 = Sunday).
const WEEK=[1,2,3,4,5,6,0] as const;
const DAYS:Record<number,[string,string]>={1:['Lunes','Monday'],2:['Martes','Tuesday'],3:['Miércoles','Wednesday'],4:['Jueves','Thursday'],5:['Viernes','Friday'],6:['Sábado','Saturday'],0:['Domingo','Sunday']};
/** Section picker value of «Ópticas»: the health section with kind optician (the only health kind public while Salud is off). */
const OPTICA_VALUE='health:optician';
type Stage={kind:'data'}|{kind:'verify';placeId:string;slug:string}|{kind:'done';slug:string;published:boolean};

function CreateFlow({en,t,locale,sections,prefix,initialName,smsEnabled,onCancel}:{en:boolean;t:(es:string,english:string)=>string;locale:string;sections:typeof PLACE_SECTIONS[number][];prefix:string;initialName:string;smsEnabled:boolean;onCancel:()=>void}){
 const [stage,setStage]=useState<Stage>({kind:'data'});
 const [vertical,setVertical]=useState(''),[name,setName]=useState(initialName),[province,setProvince]=useState(''),[canton,setCanton]=useState(''),[district,setDistrict]=useState('');
 const [address,setAddress]=useState(''),[phone,setPhone]=useState(''),[whatsapp,setWhatsapp]=useState('');
 const [pin,setPin]=useState<{lat:number;lng:number}|null>(null),[showMap,setShowMap]=useState(false);
 const [showHours,setShowHours]=useState(false),[hours,setHours]=useState<Record<number,Hours>>(()=>Object.fromEntries(WEEK.map(d=>[d,{open:false,opens:'08:00',closes:'17:00'}])));
 const [busy,setBusy]=useState(false),[error,setError]=useState<string|null>(null);
 const [dups,setDups]=useState<{exact:boolean;items:Hit[]}|null>(null);
 const action=useRef<string|null>(null);
 const dirty=()=>{action.current=null;setError(null);setDups(null);};
 const provinceObj=PROVINCES.find(p=>p.name===province),cantons=provinceObj?getCantonsByProvince(provinceObj.id):[];
 const cantonObj=cantons.find(c=>c.name===canton),districts=cantonObj?DISTRICTS.filter(d=>d.cantonId===cantonObj.id).map(d=>d.name):[];
 const setDay=(d:number,patch:Partial<Hours>)=>{dirty();setHours(h=>({...h,[d]:{...h[d]!,...patch}}));};
 const reasons:Record<string,string>={name:t('Escriba el nombre del negocio.','Enter the business name.'),vertical:t('Elija la sección.','Choose the section.'),
  zone:t('Elija la provincia y el cantón.','Choose the province and canton.'),phone:t('Escriba el teléfono o el WhatsApp del negocio.','Enter the business phone or WhatsApp.'),
  whatsapp:t('Revise el número de WhatsApp.','Check the WhatsApp number.'),hours:t('Revise el horario: la hora de cierre debe ser después de la de apertura.','Check the hours: closing time must be after opening time.'),
  lat:t('Revise el punto en el mapa.','Check the map pin.'),lng:t('Revise el punto en el mapa.','Check the map pin.'),
  signup_cap:t('Alcanzó el máximo de negocios nuevos por hoy. Intente mañana.','You reached the daily limit of new businesses. Please try tomorrow.'),
  signup_open_cap:t('Ya tiene varios negocios pendientes de verificación. Verifique alguno antes de crear otro.','You already have several businesses pending verification. Verify one before creating another.'),
  owner_create_own_pending:t('Usted ya creó este negocio. Lo encuentra en "Mi negocio", pendiente de verificación.','You already created this business. You will find it in "My business", pending verification.'),
  migration_missing:t('Crear un negocio no está disponible en este momento. Intente más tarde.','Creating a business is not available right now. Please try later.')};
 const stepNo=stage.kind==='data'?1:stage.kind==='verify'?2:3;
 const stepTitle=stage.kind==='data'?t('Datos del negocio','Business details'):stage.kind==='verify'?t('Verifique el teléfono','Verify the phone'):t('Listo','Done');
 const heading=useRef<HTMLHeadingElement>(null),first=useRef(true);
 useEffect(()=>{if(first.current){first.current=false;return;}heading.current?.focus();},[stage.kind]);

 async function submit(ignoreDuplicates=false){
  setError(null);
  if(name.trim().length<2){setError(reasons.name!);return;}
  if(!vertical){setError(reasons.vertical!);return;}
  if(!province||!canton){setError(reasons.zone!);return;}
  if(!phone.trim()&&!whatsapp.trim()){setError(reasons.phone!);return;}
  action.current??=crypto.randomUUID();setBusy(true);
  const body={actionId:action.current,...(ignoreDuplicates?{ignoreDuplicates:true}:{}),
   place:{...(vertical===OPTICA_VALUE?{vertical:'health',kind:'optician'}:{vertical}),name:name.trim(),adminArea1:province,adminArea2:canton,...(district?{adminArea3:district}:{}),...(address.trim()?{addressLine:address.trim()}:{}),
    ...(pin?{lat:pin.lat,lng:pin.lng}:{}),...(phone.trim()?{phone:phone.trim()}:{}),...(whatsapp.trim()?{whatsapp:whatsapp.trim()}:{})},
   ...(showHours?{hours:WEEK.filter(d=>hours[d]!.open).map(d=>({weekday:d,opens:hours[d]!.opens,closes:hours[d]!.closes}))}:{})};
  try{
   const r=await fetch(`/api/negocio/crear?locale=${en?'en':'es'}`,{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify(body)});
   const j=await r.json().catch(()=>({})) as {reason?:string;error?:string;items?:(Hit&{exact?:boolean})[];placeId?:string;slug?:string};
   if(r.ok&&j.placeId&&j.slug){action.current=null;setStage({kind:'verify',placeId:j.placeId,slug:j.slug});return;}
   if(r.status===409&&(j.reason==='possible_duplicates'||j.reason==='duplicate_exact')){
    setDups({exact:j.reason==='duplicate_exact',items:j.items??[]});return;}
   if(r.status===400)action.current=null;
   const key=(j.reason??'').replace(/^invalid_/,'');
   setError(reasons[key]??(r.status===429?t('Espere un momento antes de intentarlo de nuevo.','Please wait a moment before trying again.'):r.status===401?t('Su sesión terminó. Inicie sesión de nuevo.','Your session ended. Please sign in again.'):t('No se pudo crear el negocio. Intente de nuevo.','The business could not be created. Please try again.')));
  }catch{setError(t('Problema de conexión. Intente de nuevo.','Connection problem. Please try again.'));}
  finally{setBusy(false);}
 }

 const editor=(slug:string)=>`${prefix}/dashboard/negocio/perfil?lugar=${encodeURIComponent(slug)}`;
 return <section aria-labelledby="business-create-step" data-business-create={stage.kind} className="space-y-5">
  {stage.kind==='data'&&<button type="button" onClick={onCancel} data-business-create-back className={`inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[#009FD9] hover:underline ${ring}`}><ChevronLeft aria-hidden className="h-4 w-4"/>{t('Volver a buscar','Back to search')}</button>}
  <div data-business-create-progress={stepNo}>
   <p className="text-[13px] font-bold text-[#007fae]" data-business-create-step>{t(`Paso ${stepNo} de 3`,`Step ${stepNo} of 3`)}</p>
   <div aria-hidden="true" className="mt-2 grid grid-cols-3 gap-1.5">{[1,2,3].map(i=><span key={i} className={`h-1.5 rounded-full ${i<=stepNo?'bg-[#009FD9]':'bg-[#d7e1ea]'}`}/>)}</div>
   <h1 id="business-create-step" ref={heading} tabIndex={-1} className="mt-3 text-[1.5rem] font-extrabold leading-tight outline-none sm:text-3xl">
    <span className="sr-only">{t(`Paso ${stepNo} de 3: `,`Step ${stepNo} of 3: `)}</span>{stepTitle}</h1>
  </div>

  {stage.kind==='data'&&<form onSubmit={e=>{e.preventDefault();void submit(false);}} noValidate data-business-create-form className="space-y-4">
   <p className="text-[15px] leading-relaxed text-[#526277]">{t('El negocio queda a su nombre al guardarlo. Después podrá agregar fotos, horario y descripción.','The business is yours as soon as you save it. Afterwards you can add photos, hours and a description.')}</p>
   <div className="grid gap-4 sm:grid-cols-2">
    <label className={`${label} sm:col-span-2`}>{t('Nombre del negocio','Business name')}
     <input name="name" className={field} value={name} maxLength={160} required autoComplete="organization" onChange={e=>{dirty();setName(e.target.value);}}/></label>
    <label className={`${label} sm:col-span-2`}>{t('Sección','Section')}
     <select name="vertical" className={`${field} ${SELECT_CLASS}`} style={SELECT_STYLE} value={vertical} onChange={e=>{dirty();setVertical(e.target.value);}}>
      <option value="">{t('Elija una sección','Choose a section')}</option>
      {sections.map(s=><option key={s.id} value={s.id}>{verticalName(s.id,en)}</option>)}
      {/* Ópticas (owner 2026-12-09): opticians can be created while Salud is off (health + kind optician); no other health kind. */}
      {!sections.some(s=>s.id==='health')&&<option value={OPTICA_VALUE}>{t('Ópticas','Opticians')}</option>}
     </select></label>
    <label className={label}>{t('Provincia','Province')}
     <select name="province" className={`${field} ${SELECT_CLASS}`} style={SELECT_STYLE} value={province} onChange={e=>{dirty();setProvince(e.target.value);setCanton('');setDistrict('');}}>
      <option value="">{t('Elija','Choose')}</option>{PROVINCES.map(p=><option key={p.id} value={p.name}>{p.name}</option>)}
     </select></label>
    <label className={label}>{t('Cantón','Canton')}
     <select name="canton" className={`${field} ${SELECT_CLASS}`} style={SELECT_STYLE} value={canton} disabled={!cantons.length} onChange={e=>{dirty();setCanton(e.target.value);setDistrict('');}}>
      <option value="">{t('Elija','Choose')}</option>{cantons.map(c=><option key={c.id} value={c.name}>{c.name}</option>)}
     </select></label>
    <label className={label}>{t('Distrito (opcional)','District (optional)')}
     <select name="district" className={`${field} ${SELECT_CLASS}`} style={SELECT_STYLE} value={district} disabled={!districts.length} onChange={e=>{dirty();setDistrict(e.target.value);}}>
      <option value="">{t('Elija','Choose')}</option>{districts.map(d=><option key={d} value={d}>{d}</option>)}
     </select></label>
    <label className={label}>{t('Dirección (opcional)','Address (optional)')}
     <input name="address" className={field} value={address} maxLength={300} onChange={e=>{dirty();setAddress(e.target.value);}}/></label>
   </div>
   <div className="space-y-2" data-business-create-map>
    {!showMap
     ?<button type="button" onClick={()=>setShowMap(true)} className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border border-[#d7e1ea] px-4 text-sm font-semibold ${ring}`}><MapPin aria-hidden className="h-4 w-4"/>{t('Marcar en el mapa (opcional)','Mark on the map (optional)')}</button>
     :<PinPicker lat={pin?.lat??null} lng={pin?.lng??null} locale={locale} hint={pin?t('Punto marcado. Toque otro lugar del mapa para moverlo.','Pin set. Tap elsewhere on the map to move it.'):t('Toque el mapa donde está su negocio.','Tap the map where your business is.')}
       failed={t('El mapa no se pudo cargar en este dispositivo. Puede continuar sin marcar el punto.','The map could not load on this device. You can continue without a pin.')} onPick={(lat,lng)=>{dirty();setPin({lat,lng});}}/>}
   </div>
   <div className="grid gap-4 sm:grid-cols-2">
    <label className={label}>{t('Teléfono del negocio','Business phone')}<input name="phone" type="tel" autoComplete="tel" className={field} value={phone} placeholder="2222-3333" onChange={e=>{dirty();setPhone(e.target.value);}}/></label>
    <label className={label}>{t('WhatsApp (opcional)','WhatsApp (optional)')}<input name="whatsapp" type="tel" className={field} value={whatsapp} placeholder="8888-7777" onChange={e=>{dirty();setWhatsapp(e.target.value);}}/></label>
   </div>
   <p className="text-[13px] text-[#526277]">{t('A este teléfono le enviaremos el código para publicar su negocio.','We will send the code to publish your business to this phone.')}</p>
   <div data-business-create-hours>
    {!showHours
     ?<button type="button" onClick={()=>setShowHours(true)} className={`inline-flex min-h-11 items-center rounded-full border border-[#d7e1ea] px-4 text-sm font-semibold ${ring}`}>{t('Agregar horario (opcional)','Add hours (optional)')}</button>
     :<fieldset className="space-y-2"><legend className="text-sm font-semibold">{t('Horario (opcional)','Hours (optional)')}</legend>
      <ul className="divide-y divide-[#eef2f6] rounded-xl border border-[#e5e9ee]">
       {WEEK.map(d=>{const h=hours[d]!,day=DAYS[d]![en?1:0];return <li key={d} className="flex flex-wrap items-center gap-2 px-3 py-2">
        <label className="flex min-h-11 w-32 items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-5 w-5" checked={h.open} onChange={e=>setDay(d,{open:e.target.checked})}/>{day}</label>
        {h.open?<><input aria-label={t(`${day}, abre`,`${day}, opens`)} type="time" className={`${field} w-32`} value={h.opens} onChange={e=>setDay(d,{opens:e.target.value})}/>
         <span aria-hidden="true">–</span>
         <input aria-label={t(`${day}, cierra`,`${day}, closes`)} type="time" className={`${field} w-32`} value={h.closes} onChange={e=>setDay(d,{closes:e.target.value})}/></>
         :<span className="text-sm text-[#68778d]">{t('Cerrado','Closed')}</span>}
       </li>;})}
      </ul></fieldset>}
   </div>
   {dups&&<div className="space-y-3 rounded-2xl border border-[#cfe3ee] bg-[#f7fbfe] p-4" role="status" data-business-create-duplicates={dups.exact?'exact':'possible'}>
    <p className="text-[15px] font-bold">{dups.exact?t('Este negocio ya aparece en ContrataCR.','This business is already on ContrataCR.'):t('¿Es alguno de estos su negocio?','Is one of these your business?')}</p>
    <p className="text-sm text-[#526277]">{dups.exact?t('Si es suyo, reclámelo gratis en lugar de crearlo de nuevo.','If it is yours, claim it for free instead of creating it again.'):t('Si su negocio ya aparece, reclámelo gratis. Si no es ninguno, continúe.','If your business is already listed, claim it for free. If it is none of these, continue.')}</p>
    {dups.items.length>0&&<HitList hits={dups.items} prefix={prefix} t={t} action={t('Es este','This is it')}/>}
    {!dups.exact&&<button type="button" disabled={busy} onClick={()=>void submit(true)} data-business-create-not-duplicate className={secondary}>{t('No es ninguno, crear mi negocio','None of these, create my business')}</button>}
   </div>}
   {error&&<p role="alert" data-business-create-error className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-800">{error}</p>}
   {!dups&&<button type="submit" disabled={busy} data-business-create-submit className={`${primary} w-full sm:w-auto`}>{busy?t('Creando…','Creating…'):t('Crear mi negocio','Create my business')}</button>}
  </form>}

  {stage.kind==='verify'&&<div className="space-y-4">
   <p role="status" className="rounded-2xl bg-emerald-50 p-4 text-[15px] font-semibold leading-relaxed text-emerald-900" data-business-created>{t(`"${name.trim()}" ya está a su nombre. Verifique el teléfono para publicarlo.`,`"${name.trim()}" is now yours. Verify the phone to publish it.`)}</p>
   <OwnerPhoneVerify placeId={stage.placeId} locale={locale} smsEnabled={smsEnabled} onVerified={()=>setStage({kind:'done',slug:stage.slug,published:true})}
    onSkip={()=>setStage({kind:'done',slug:stage.slug,published:false})} skipLabel={smsEnabled?t('Verificar después','Verify later'):t('Continuar','Continue')}/>
  </div>}

  {stage.kind==='done'&&<div className="space-y-4" role="status" data-business-create-done={stage.published?'published':'pending'}>
   {stage.published
    ?<p className="text-[15px] leading-relaxed">{t('Su negocio está publicado en ContrataCR. Agregue fotos, horario y una descripción para que los clientes lo encuentren y lo elijan.','Your business is published on ContrataCR. Add photos, hours and a description so customers find and choose it.')}</p>
    :<p className="rounded-2xl bg-amber-50 p-4 text-[15px] leading-relaxed text-amber-900" data-business-pending>{t('Su negocio quedó guardado como "Pendiente de verificación": solo usted lo ve. Se publica cuando verifique el teléfono desde "Mi negocio" o cuando el equipo de ContrataCR lo revise. Mientras tanto, puede completar el horario y la descripción; las fotos se agregan cuando esté publicado.','Your business is saved as "Pending verification": only you can see it. It is published once you verify the phone from "My business" or the ContrataCR team reviews it. Meanwhile, you can complete the hours and description; photos are added once it is published.')}</p>}
   <div className="flex flex-wrap gap-2">
    <a href={editor(stage.slug)} data-business-create-editor className={primary}>{t('Completar horario y descripción','Complete hours and description')}</a>
    {stage.published
     ?<><a href={`${prefix}/dashboard/negocio/fotos?lugar=${encodeURIComponent(stage.slug)}`} data-business-create-photos className={secondary}>{t('Agregar fotos','Add photos')}</a>
      <a href={`${prefix}/negocios/${stage.slug}`} data-business-create-public className={secondary}>{t('Ver ficha pública','Open public page')}</a></>
     :<a href={`${prefix}/dashboard/negocio`} data-business-create-hub className={secondary}>{t('Abrir Mi negocio','Open My business')}</a>}
   </div>
  </div>}
 </section>;
}
