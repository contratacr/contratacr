import {unaVezPorTexto} from '@/lib/asistente/una-vez';

/** The ways the rules read a text without accents or capitals. One place, so each message is folded once and not once per rule. */
/** No accents, lower case. */
export const plegado=unaVezPorTexto((t:string)=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase(),600);
/** And no apostrophes: «don't» is «dont». */
export const sinComillas=unaVezPorTexto((t:string)=>plegado(t).replace(/['’´`]/g,''),600);
/** And one space between words; the signs stay. */
export const enLinea=unaVezPorTexto((t:string)=>sinComillas(t).replace(/\s+/g,' ').trim(),600);
/** Only letters and numbers. */
export const palabras=unaVezPorTexto((t:string)=>sinComillas(t).replace(/[^a-z0-9]+/g,' ').trim(),600);
/** The same, but «´» and «`» part a word. */
export const palabrasSueltas=unaVezPorTexto((t:string)=>plegado(t).replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim(),600);
/** The same, and every apostrophe parts a word. */
export const sinSignos=unaVezPorTexto((t:string)=>plegado(t).replace(/[^a-z0-9]+/g,' ').trim(),600);
/** The same length as the message, so what is found is in the same place in both. */
export const letraPorLetra=unaVezPorTexto((t:string)=>[...t].map(c=>{const y=c.normalize('NFD')[0]!.toLowerCase();return y.length===c.length?y:c;}).join(''),200);
/** A whole word among these. */
export const entera=(...x:string[])=>new RegExp(`(?<![a-z0-9])(?:${x.join('|')})(?![a-z0-9])`);
/** An amount as it is written in each language: «1.500,50», «1,500.50». */
export const cifra=(v:number,l:'es'|'en')=>{const [e,d]=(Math.round(v*100)/100).toFixed(2).split('.') as [string,string];return `${e.replace(/\B(?=(\d{3})+$)/g,l==='es'?'.':',')}${d==='00'?'':`${l==='es'?',':'.'}${d}`}`;};
