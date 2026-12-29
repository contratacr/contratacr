'use client';
import { useEffect,useRef,useState } from 'react';
import { useLocale } from 'next-intl';
import { SelectMenu } from '@/components/ui/select-menu';

const pad=(n:number)=>String(n).padStart(2,'0');
const valid=(v:string)=>/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(v);
/** Evento que permite a otros botones (duración) fijar el valor sin tocar el estado interno. */
export const CR_DATETIME_SET='cr-datetime-set';

/**
 * Fecha y hora siempre en español (es-CR), sin depender del idioma del teléfono.
 * Guarda `AAAA-MM-DDTHH:mm` (hora de Costa Rica) en un campo oculto con el nombre dado,
 * igual que el `datetime-local` nativo, para que los formularios existentes no cambien.
 */
export function CrDateTimeField({name,label,defaultValue,required,onCommit}:{name:string;label:string;defaultValue:string;required?:boolean;onCommit?:()=>void}){
 const en=useLocale()==='en',loc=en?'en-US':'es-CR';
 const [value,setValue]=useState(valid(defaultValue)?defaultValue:'');
 const hidden=useRef<HTMLInputElement>(null);
 // Only a change counts: mounting must not write a draft (the development server runs effects twice).
 const committed=useRef(value);
 useEffect(()=>{const el=hidden.current;if(!el)return;const on=(e:Event)=>{const v=String((e as CustomEvent<string>).detail??'');setValue(valid(v)?v:'');};el.addEventListener(CR_DATETIME_SET,on);return()=>el.removeEventListener(CR_DATETIME_SET,on);},[]);
 useEffect(()=>{if(committed.current===value)return;committed.current=value;onCommit?.();},[value]); // eslint-disable-line react-hooks/exhaustive-deps
 const [date='',time='']=value.split('T');
 const [y,m,d]=date.split('-'),[hh,mm]=time.split(':');
 const hour24=hh?Number(hh):NaN;
 const pm=Number.isFinite(hour24)&&hour24>=12;
 const hour12=Number.isFinite(hour24)?(hour24%12||12):NaN;
 const now=new Date().getFullYear();
 const years=new Set<number>();for(let i=now-1;i<=now+3;i++)years.add(i);if(y)years.add(Number(y));
 const months=Array.from({length:12},(_,i)=>({value:pad(i+1),label:new Intl.DateTimeFormat(loc,{month:'long',timeZone:'UTC'}).format(new Date(Date.UTC(2026,i,1)))}));
 const dim=y&&m?new Date(Number(y),Number(m),0).getDate():31;
 function set(next:{y?:string;m?:string;d?:string;h12?:string;min?:string;pm?:boolean}){
  /* With no date yet the year is '' (not undefined): the first part chosen fills the rest. */const Y=next.y||y||String(now),M=next.m||m||pad(new Date().getMonth()+1);
  let D=Number(next.d||d||1)||1;D=Math.min(D,new Date(Number(Y),Number(M),0).getDate());
  const h12=Number(next.h12??(Number.isFinite(hour12)?hour12:9)),isPm=next.pm??(Number.isFinite(hour24)?pm:false);
  const H=(h12%12)+(isPm?12:0);
  setValue(`${Y}-${M}-${pad(D)}T${pad(H)}:${next.min??mm??'00'}`);
 }
 let preview='';
 if(valid(value)){const at=new Date(value+':00Z');preview=new Intl.DateTimeFormat(loc,{weekday:'long',day:'numeric',month:'long',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true,timeZone:'UTC'}).format(at);}
 const minutes=Array.from({length:12},(_,i)=>pad(i*5));if(mm&&!minutes.includes(mm))minutes.push(mm),minutes.sort();
 return <div data-cr-datetime={name} className="block min-w-0 text-[13px] font-bold">
  <span>{label}{required&&<span aria-hidden className="text-red-500"> *</span>}</span>
  <input ref={hidden} name={name} value={value} tabIndex={-1} aria-label={label} autoComplete="off" onChange={e=>setValue(valid(e.target.value)?e.target.value:'')} className="sr-only" />
  {/* The month needs the room: with three equal columns «diciembre» broke in two lines on a phone. */}
  <div className="mt-1 grid grid-cols-[minmax(0,5fr)_minmax(0,9fr)_minmax(0,6fr)] gap-2 font-normal">
   <SelectMenu value={d??''} onChange={v=>set({d:v})} placeholder={en?'Day':'Día'} options={Array.from({length:dim},(_,i)=>({value:pad(i+1),label:String(i+1)}))}/>
   <SelectMenu value={m??''} onChange={v=>set({m:v})} placeholder={en?'Month':'Mes'} options={months}/>
   <SelectMenu value={y??''} onChange={v=>set({y:v})} placeholder={en?'Year':'Año'} options={[...years].sort().map(n=>({value:String(n),label:String(n)}))}/>
  </div>
  <div className="mt-2 grid grid-cols-3 gap-2 font-normal">
   <SelectMenu value={Number.isFinite(hour12)?String(hour12):''} onChange={v=>set({h12:v})} placeholder={en?'Hour':'Hora'} options={Array.from({length:12},(_,i)=>({value:String(i+1),label:String(i+1)}))}/>
   <SelectMenu value={mm??''} onChange={v=>set({min:v})} placeholder="Min." options={minutes.map(v=>({value:v,label:v}))}/>
   <SelectMenu value={Number.isFinite(hour24)?(pm?'pm':'am'):''} onChange={v=>set({pm:v==='pm'})} placeholder={en?'AM':'a. m.'} options={[{value:'am',label:en?'AM':'a. m.'},{value:'pm',label:en?'PM':'p. m.'}]}/>
  </div>
  {preview?<p className="mt-2 whitespace-normal break-words text-[13px] font-normal text-[#52627a]">{preview}{en?' · Costa Rica time':' · hora de Costa Rica'}</p>:<p className="mt-2 text-[13px] font-normal text-[#68778d]">{required?(en?'Choose date and time.':'Elija la fecha y la hora.'):(en?'No date set.':'Sin fecha definida.')}</p>}
  {!required&&value&&<button type="button" onClick={()=>setValue('')} className="mt-1 min-h-11 text-[13px] font-semibold text-[#52627a]">{en?'Clear date':'Quitar fecha'}</button>}
 </div>;
}

/** `HH:mm` as people read it: «2:30 p. m.», and «2:30 PM» in English. */
export const hm12=(t:string,en=false)=>{const h=Number(t.slice(0,2));return `${h%12||12}:${t.slice(3,5)} ${h>=12?(en?'PM':'p. m.'):(en?'AM':'a. m.')}`;};
/** Hora `HH:mm` con selector propio en formato 12 horas (a. m./p. m.), en lugar del campo nativo que sale en el idioma del teléfono. */
/** `label` names a visually hidden HH:mm field with the same value (as CrDateTimeField), so the time can also be typed. */
export function CrTimeSelect({value,onChange,step=15,placeholder='Hora',disabled,label}:{value:string;onChange:(v:string)=>void;step?:number;placeholder?:string;disabled?:boolean;label?:string}){
 const en=useLocale()==='en',options=[];for(let m=0;m<24*60;m+=step){const t=`${pad(Math.floor(m/60))}:${pad(m%60)}`;options.push({value:t,label:hm12(t,en)});}
 if(value&&!options.some(o=>o.value===value))options.push({value,label:hm12(value,en)});
 const menu=<SelectMenu value={value} onChange={onChange} options={options} placeholder={placeholder} disabled={disabled}/>;
 if(!label)return menu;
 return <><input aria-label={label} value={value} tabIndex={-1} autoComplete="off" disabled={disabled} onChange={e=>{if(/^\d{2}:\d{2}$/.test(e.target.value))onChange(e.target.value);}} className="sr-only"/>{menu}</>;
}
