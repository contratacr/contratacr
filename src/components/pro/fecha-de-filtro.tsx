'use client';
import {useState} from 'react';
import {FutureDatePicker} from '@/components/ui/future-date-picker';

/**
 * A date of a list filter or of a form with the shared date picker (day, month, year) instead of the browser's own.
 * The picker reports each part as it is chosen; the filter only receives a whole date (AAAA-MM-DD) or nothing, so a
 * half-chosen date never reaches the address or the server.
 */
export function FechaDeFiltro({label,value,onChange,yearsBack=5,yearsAhead=0,disabled=false,clearable=true}:{label:string;value:string;onChange:(value:string)=>void;yearsBack?:number;yearsAhead?:number;disabled?:boolean;/** `false` for a required date: it is changed, never removed. */clearable?:boolean}){
 const [draft,setDraft]=useState(value),[seen,setSeen]=useState(value);
 // The filter changed from outside (cleared, or loaded from the address): the picker follows it.
 if(seen!==value){setSeen(value);setDraft(value);}
 return <fieldset disabled={disabled} className="min-w-0 space-y-1.5 border-0 p-0 max-sm:[&_button[aria-haspopup]]:pl-2.5 max-sm:[&_button[aria-haspopup]]:pr-7 max-sm:[&_button[aria-haspopup]>svg]:right-2"><legend className="text-sm font-medium text-[#374151]">{label}</legend>
  <FutureDatePicker label={label} clearable={clearable} yearsBack={yearsBack} yearsAhead={yearsAhead} value={draft} onChange={next=>{setDraft(next);if(next===''||/^\d{4}-\d{2}-\d{2}$/.test(next))onChange(next);}}/>
 </fieldset>;
}
