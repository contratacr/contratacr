'use client';
import {useState} from 'react';
import {SelectMenu,type SelectMenuOption} from '@/components/ui/select-menu';

/**
 * The shared `SelectMenu` inside a form that is read with FormData (visual contract of Mi negocio: no native select).
 * A hidden input carries the chosen value under `name`, so the form sends what the native control used to send.
 * Controlled (`value` + `onChange`) or not (`defaultValue`). `campo` is how specs and focus find the button; it defaults
 * to `name`.
 */
export function CampoDeLista({name,campo,label,value,defaultValue='',onChange,options,placeholder,disabled}:{
 name?:string;campo?:string;label?:string;value?:string;defaultValue?:string;onChange?:(value:string)=>void;
 options:SelectMenuOption[];placeholder?:string;disabled?:boolean;
}){
 const [own,setOwn]=useState(defaultValue),current=value??own;
 return <>
  <SelectMenu campo={campo??name} label={label} value={current} placeholder={placeholder} disabled={disabled} options={options} onChange={next=>{if(value===undefined)setOwn(next);onChange?.(next);}}/>
  {name&&<input type="hidden" name={name} value={current}/>}
 </>;
}
