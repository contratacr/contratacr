'use client';
import {useCallback,useEffect,useState} from 'react';
import {Landmark} from 'lucide-react';
import {dealerFinancingSchema,inventoryErrorText,listingFinancingSchema,type DealerFinancing} from '@/lib/directory/listing-inventory';
import {formatDate} from '@/lib/directory/listing-public';

/**
 * Multivertical V7 (migration 599): financing DECLARED by the dealer for each vehicle-dealer page it manages — own
 * financing or a bank / finance company (with its name), annual rate, maximum term and minimum down payment. It feeds
 * the payment calculator of the listings that offer financing. Always labelled as declared by the seller: ContrataCR
 * does not verify it. Shown in the vehicle inventory only when the account manages a dealer page (edition Autos).
 */
const ring='focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#009FD9]';
const field=`mt-1 block min-h-11 w-full min-w-0 rounded-xl border border-[#d7e1ea] bg-white px-3 py-2 text-base text-[#162543] ${ring}`;
const btn=`inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold disabled:opacity-50 ${ring}`;
type Item=DealerFinancing['items'][number];
type Form={providerKind:'own'|'bank';providerName:string;rate:string;term:string;down:string};
const toForm=(i:Item):Form=>({providerKind:i.financing?.status==='active'?i.financing.providerKind:'own',providerName:i.financing?.providerName??'',
 rate:i.financing?.status==='active'?String(i.financing.annualRatePct):'',term:i.financing?.status==='active'?String(i.financing.maxTermMonths):'',down:i.financing?.status==='active'?String(i.financing.minDownPaymentPct):''});
const num=(v:string)=>v.trim()===''?NaN:Number(v.replace(',','.'));

export function ListingFinancingPanel({locale,actor}:{locale:string;actor:string}){
 const en=locale==='en',t=useCallback((es:string,english:string)=>en?english:es,[en]);
 const [items,setItems]=useState<Item[]|null>(null),[forms,setForms]=useState<Record<string,Form>>({}),[busy,setBusy]=useState<string|null>(null);
 const [message,setMessage]=useState<{place:string;kind:'ok'|'error';text:string}|null>(null);
 const load=useCallback(async()=>{
  try{const r=await fetch('/api/pro/dir-listing-financing',{cache:'no-store',headers:{'X-Pro-Expected-Actor':actor}});if(!r.ok){setItems([]);return;}
   const page=dealerFinancingSchema.parse(await r.json());setItems(page.items);setForms(Object.fromEntries(page.items.map(i=>[i.placeId,toForm(i)])));}
  catch{setItems([]);}
 },[actor]);
 useEffect(()=>{const timer=setTimeout(()=>void load(),0);return()=>clearTimeout(timer);},[load]);
 if(!items?.length)return null;
 async function send(item:Item,withdraw:boolean){
  const f=forms[item.placeId]!;setMessage(null);
  const body=listingFinancingSchema.safeParse({actionId:crypto.randomUUID(),placeId:item.placeId,revision:item.financing?.revision??0,
   financing:withdraw?null:{annualRatePct:num(f.rate),maxTermMonths:num(f.term),minDownPaymentPct:num(f.down),...f.providerKind==='bank'?{providerKind:'bank',providerName:f.providerName.trim()}:{providerKind:'own'}}});
  if(!body.success){setMessage({place:item.placeId,kind:'error',text:inventoryErrorText(body.error.issues.some(i=>i.path.includes('providerName'))?'listing_financing_provider':'listing_financing_range',locale)});return;}
  setBusy(item.placeId);
  try{
   const r=await fetch('/api/pro/dir-listing-financing',{method:'POST',headers:{'Content-Type':'application/json','X-Pro-Expected-Actor':actor},body:JSON.stringify(body.data)});
   const j=await r.json().catch(()=>({})) as {reason?:string};
   if(!r.ok){setMessage({place:item.placeId,kind:'error',text:inventoryErrorText(j.reason,locale)});if(r.status===409)await load();return;}
   setMessage({place:item.placeId,kind:'ok',text:withdraw?t('Financiamiento retirado de sus anuncios.','Financing withdrawn from your listings.'):t('Condiciones guardadas. Se muestran en los anuncios que ofrecen financiamiento.','Terms saved. They show on the listings that offer financing.')});
   await load();
  }catch{setMessage({place:item.placeId,kind:'error',text:t('No se pudo confirmar el guardado. Intente de nuevo.','Saving could not be confirmed. Please try again.')});}
  finally{setBusy(null);}
 }
 const set=(id:string,patch:Partial<Form>)=>setForms(all=>({...all,[id]:{...all[id]!,...patch}}));
 return <section aria-labelledby="listing-financing-title" className="space-y-4 rounded-2xl border border-[#d7e1ea] p-4 text-[#162543]" data-listing-financing>
  <header className="space-y-1"><h3 id="listing-financing-title" className="flex items-center gap-2 text-lg font-bold"><Landmark aria-hidden className="size-5"/>{t('Financiamiento que ofrece','Financing you offer')}</h3>
   <p className="text-sm text-slate-700">{t('Declárelo por cada agencia. Se muestra como "declarado por el vendedor": ContrataCR no lo comprueba. Alimenta la calculadora de cuota de los anuncios que marcan "Ofrece financiamiento propio".','Declare it per dealer page. It is shown as "declared by the seller": ContrataCR does not verify it. It feeds the payment calculator of the listings marked "Offers own financing".')}</p></header>
  {items.map(item=>{const f=forms[item.placeId]!;const active=item.financing?.status==='active';return <form key={item.placeId} data-listing-financing-place={item.slug} className="space-y-3 rounded-xl bg-[#f6f9fc] p-3" onSubmit={e=>{e.preventDefault();void send(item,false);}}>
   <p className="break-words font-semibold">{item.name}</p>
   {active&&item.financing&&<p className="text-xs text-slate-700">{t('Declarado el','Declared on')} {formatDate(item.financing.declaredAt,locale)}. {t('Se oculta en los anuncios después de 180 días sin actualizar.','It is hidden from listings after 180 days without an update.')}</p>}
   <fieldset className="space-y-1"><legend className="text-sm font-medium">{t('Quién financia','Who provides the financing')}</legend>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" className="size-5" name={'kind-'+item.placeId} checked={f.providerKind==='own'} onChange={()=>set(item.placeId,{providerKind:'own'})}/>{t('Financiamiento propio de la agencia','Own financing of the dealer')}</label>
    <label className="flex min-h-11 items-center gap-2 text-sm"><input type="radio" className="size-5" name={'kind-'+item.placeId} checked={f.providerKind==='bank'} onChange={()=>set(item.placeId,{providerKind:'bank'})}/>{t('Banco o financiera','Bank or finance company')}</label>
   </fieldset>
   {f.providerKind==='bank'&&<label className="block text-sm font-medium">{t('Nombre del banco o financiera','Name of the bank or finance company')}<input className={field} value={f.providerName} maxLength={80} onChange={e=>set(item.placeId,{providerName:e.target.value})} data-financing-provider-name/></label>}
   <div className="grid gap-3 sm:grid-cols-3">
    <label className="block text-sm font-medium">{t('Tasa anual (%)','Annual rate (%)')}<input className={field} inputMode="decimal" value={f.rate} onChange={e=>set(item.placeId,{rate:e.target.value})} data-financing-rate/></label>
    <label className="block text-sm font-medium">{t('Plazo máximo (meses)','Maximum term (months)')}<input className={field} inputMode="numeric" value={f.term} onChange={e=>set(item.placeId,{term:e.target.value})} data-financing-term/></label>
    <label className="block text-sm font-medium">{t('Prima mínima (%)','Minimum down payment (%)')}<input className={field} inputMode="decimal" value={f.down} onChange={e=>set(item.placeId,{down:e.target.value})} data-financing-down/></label>
   </div>
   {message?.place===item.placeId&&<p role={message.kind==='ok'?'status':'alert'} className={`text-sm ${message.kind==='ok'?'text-emerald-800':'text-red-700'}`} data-financing-message={message.kind}>{message.text}</p>}
   <div className="flex flex-wrap gap-2">
    <button type="submit" disabled={busy===item.placeId} className={`${btn} bg-[#162543] text-white`} data-financing-save>{busy===item.placeId?t('Guardando…','Saving…'):t('Guardar condiciones','Save terms')}</button>
    {active&&<button type="button" disabled={busy===item.placeId} onClick={()=>void send(item,true)} className={`${btn} border border-[#d7e1ea] bg-white`} data-financing-withdraw>{t('Retirar financiamiento','Withdraw financing')}</button>}
   </div>
  </form>;})}
 </section>;
}
