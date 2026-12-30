'use client';
import {useEffect,useRef,useState,type InputHTMLAttributes} from 'react';
import {useLocale} from 'next-intl';
import {FutureDatePicker} from '@/components/ui/future-date-picker';
import {CrTimeSelect} from './cr-datetime-field';

type Changed={target:{value:string};currentTarget:{value:string}};
type Props=Omit<InputHTMLAttributes<HTMLInputElement>,'onChange'|'value'|'type'|'className'|'min'|'max'>&{value:string;min?:string;max?:string;onChange:(event:Changed)=>void;[data:`data-${string}`]:string|undefined};
const whole=/^\d{4}-\d{2}-\d{2}$/;
const emit=(value:string)=>({target:{value},currentTarget:{value}});

/**
 * A date written like `<input type="date">` (`value`, `min`, `max`, `required`, `onChange` with `target.value`) and drawn
 * with the date picker of the site: day, month and year. Only a whole date (AAAA-MM-DD) or nothing is reported. A visually
 * hidden field keeps the name, the `data-*` and the browser's validation, so a date out of range still stops the form.
 */
export function CampoFecha({value,min,max,required,disabled,onChange,...rest}:Props){
 const en=useLocale()==='en',field=useRef<HTMLInputElement>(null);
 const [draft,setDraft]=useState(value),[seen,setSeen]=useState(value);
 if(seen!==value){setSeen(value);setDraft(value);}
 const day=(date:string)=>new Intl.DateTimeFormat(en?'en-US':'es-CR',{dateStyle:'medium',timeZone:'UTC'}).format(new Date(date+'T12:00:00Z'));
 const problem=draft&&!whole.test(draft)?(en?'Choose day, month and year.':'Elija día, mes y año.')
  :draft&&min&&draft<min?(en?'Choose a date from ':'Elija una fecha desde el ')+day(min)+'.'
  :draft&&max&&draft>max?(en?'Choose a date up to ':'Elija una fecha hasta el ')+day(max)+'.':'';
 useEffect(()=>{field.current?.setCustomValidity(problem);},[problem]);
 function change(next:string){setDraft(next);if(next===''||whole.test(next)){if(next!==value)onChange(emit(next));}}
 const now=new Date().getFullYear(),own=Number(value.slice(0,4))||now,first=min?Number(min.slice(0,4)):0,last=max?Number(max.slice(0,4)):9999;
 const back=Math.max(now-Math.max(now-5,first),now-own,0),ahead=Math.max(Math.min(now+5,last)-now,own-now,0);
 return <span className="mt-1 block min-w-0 font-normal">
  <input {...rest} ref={field} value={draft} required={required} disabled={disabled} tabIndex={-1} autoComplete="off" onChange={event=>change(event.target.value)} className="sr-only"/>
  <fieldset disabled={disabled} className="mx-0 mt-0 min-w-0 border-0 p-0"><FutureDatePicker value={draft} onChange={change} yearsBack={back} yearsAhead={ahead} clearable={!required}/></fieldset>
  {problem&&whole.test(draft)&&<span role="status" className="mt-1 block text-[13px] text-red-700">{problem}</span>}
 </span>;
}

/** The same for a date with its time (`AAAA-MM-DDTHH:mm`, Costa Rica time). */
export function CampoFechaHora({value,max,required,disabled,onChange,...rest}:Props){
 const en=useLocale()==='en',[day='',time='']=value.split('T');
 return <span className="block min-w-0"><CampoFecha {...rest} value={day} max={max?.slice(0,10)} required={required} disabled={disabled} onChange={event=>onChange(emit(event.target.value?event.target.value+'T'+(time||'09:00'):''))}/>
  {day&&<span className="mt-2 block font-normal"><CrTimeSelect value={time.slice(0,5)} step={15} disabled={disabled} placeholder={en?'Time':'Hora'} label={en?'Time':'Hora'} onChange={next=>onChange(emit(day+'T'+next))}/></span>}</span>;
}
