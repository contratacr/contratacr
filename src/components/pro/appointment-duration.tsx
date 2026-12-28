'use client';
import {StatusFilterTabs} from '@/components/dashboard/status-filter-tabs';
import {Input} from '@/components/ui/input';
import {useLocale} from 'next-intl';
import {appointmentCopy} from './appointment-copy';
export function AppointmentDuration({value,onChange,disabled=false}:{value:number;onChange:(value:number)=>void;disabled?:boolean}){
 const copy=appointmentCopy[useLocale()==='en'?'en':'es'];
 return <fieldset disabled={disabled} className="min-w-0 space-y-2"><legend className="text-sm font-semibold">{copy.duration}</legend><StatusFilterTabs tabs={[30,60,90,120].map(minutes=>({id:String(minutes)}))} value={String(value)} onChange={minutes=>onChange(Number(minutes))} labelFor={minutes=>minutes+' min'} variant="chips" limpiable={false}/><Input aria-label={copy.duration} type="number" min={15} max={480} step={15} required value={Number.isFinite(value)?value:''} onChange={event=>onChange(event.target.value===''?NaN:Number(event.target.value))}/><p className="text-xs text-[#68778d]">{copy.durationHelp}</p></fieldset>;
}
