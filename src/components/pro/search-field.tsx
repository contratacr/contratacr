'use client';
import {useRef} from 'react';
import {useTranslations} from 'next-intl';
import {Search,X} from 'lucide-react';
import {Input} from '@/components/ui/input';

/** The search of a list of Mi negocio: the shared `Input` with the magnifier on the left and a button to clear it. */
export function ProSearchField({label,placeholder,value,onChange,disabled=false,maxLength=160,atributos}:{label:string;placeholder?:string;value:string;onChange:(value:string)=>void;disabled?:boolean;maxLength?:number;/** `data-*` the specs use to find the field. */atributos?:Record<`data-${string}`,string>}){
 const input=useRef<HTMLInputElement>(null),copy=useTranslations('ProUsability');
 return <Input {...atributos} ref={input} aria-label={label} placeholder={placeholder??label} value={value} maxLength={maxLength} disabled={disabled} onChange={event=>onChange(event.target.value)}
  leftIcon={<Search aria-hidden className="h-5 w-5"/>} className="min-h-11 text-[15px]"
  rightIcon={value&&!disabled?<button type="button" aria-label={copy('clearSearch')} onClick={()=>{onChange('');input.current?.focus();}} className="-mr-2 grid h-9 w-9 place-items-center rounded-lg text-[#52627a] hover:bg-[#eef6fb] focus-visible:outline-2 focus-visible:outline-[#009FD9]"><X aria-hidden className="h-5 w-5"/></button>:undefined}/>;
}
