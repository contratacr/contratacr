'use client';
import {useEffect,useState} from 'react';
import {useLocale} from 'next-intl';
import {proMoney} from '@/lib/pro/money';

type Charge={id:string;status:string;totalCents:number};
/** A project may be charged as a whole and also by progress, for extras: that is not prevented, but whoever charges reads it before. `self`: the invoice already saved that is on screen. */
export function OverAgreed({workId,totalCents,self}:{workId:string;totalCents:number;self?:string}){
 const en=useLocale()==='en',[data,setData]=useState<{agreed:number|null;charges:Charge[]}|null>(null);
 useEffect(()=>{
  let alive=true;const query='?'+new URLSearchParams({workId}),read=(path:string)=>fetch('/api/pro/'+path+query,{cache:'no-store'}).then(r=>{if(!r.ok)throw Error();return r.json();});
  void Promise.all([read('client-balance'),read('work-invoices')]).then(([balance,invoices]:[{agreedCents:number|null},{items:Charge[]}])=>{if(alive)setData({agreed:balance.agreedCents,charges:invoices.items});}).catch(()=>{});
  return()=>{alive=false;};
 },[workId,self]);
 const saved=data?.charges.find(c=>c.id===self);
 // One that was made with several things does not say its job: it is the one of the page where it was opened, if it is in its list.
 if(!data||data.agreed===null||totalCents<=0||self&&(!saved||saved.status==='void'||saved.status==='paid'))return null;
 const before=data.charges.reduce((sum,c)=>c.id===self||c.status==='void'?sum:sum+c.totalCents,0);
 if(before+totalCents<=data.agreed)return null;
 const money=(cents:number)=>proMoney(cents/100,en);
 return <div role="status" data-over-agreed className="space-y-1 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-[#7a4a00]">
  <p className="font-bold">{en?'This invoice goes over the agreed amount':'Con este cobro se pasa de lo acordado'}</p>
  <p>{en?`Agreed: ${money(data.agreed)}. Other invoices for this project: ${money(before)}. This invoice: ${money(totalCents)}.`:`Acordado: ${money(data.agreed)}. Otros cobros de este proyecto: ${money(before)}. Este cobro: ${money(totalCents)}.`}</p>
  <p>{en?'If it is for extra work, you can go on.':'Si es por trabajo adicional, puede continuar.'}</p>
 </div>;
}
