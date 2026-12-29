'use client';
import {useEffect,useSyncExternalStore} from 'react';

/**
 * «Modo sencillo» in the browser: the last known value paints at once (localStorage) and the server value follows
 * (`useProSimpleModeState` asks for it once per page load). Small on purpose: Mi panel's header reads
 * it for the title of a business section without loading any business code.
 */
const SIMPLE_KEY='pro-simple-mode',SIMPLE_EVENT='pro-simple-mode';
export function storeSimpleMode(value:boolean){try{if(localStorage.getItem(SIMPLE_KEY)!==String(value)){localStorage.setItem(SIMPLE_KEY,String(value));window.dispatchEvent(new Event(SIMPLE_EVENT));}}catch{}}
const subscribe=(change:()=>void)=>{window.addEventListener(SIMPLE_EVENT,change);window.addEventListener('storage',change);return()=>{window.removeEventListener(SIMPLE_EVENT,change);window.removeEventListener('storage',change);};};
// When the server could not be asked and this browser knows nothing, the whole menu shows (nothing stays hidden by mistake).
let unreachable=false;
const read=()=>{try{return localStorage.getItem(SIMPLE_KEY)??(unreachable?'false':null);}catch{return unreachable?'false':null;}};
/** The value this browser last knew: true, false, or null when it has never been read (first visit). No request. */
export function useStoredSimpleMode():boolean|null{
 const stored=useSyncExternalStore(subscribe,read,()=>null);
 return stored==='true'?true:stored==='false'?false:null;
}

let asked:Promise<void>|null=null;
/** The server has just said it with the page: painted at once, stored, and not asked again. */
export function serverSimpleMode(value:boolean){storeSimpleMode(value);asked??=Promise.resolve();}
// It can now leave together with the access probe, so it follows the same rule: one 401 while the session settles is asked once more.
const askServer=async()=>{const ask=()=>fetch('/api/pro/field-flow',{cache:'no-store'}),first=await ask();if(first.status!==401)return first;await new Promise(resolve=>setTimeout(resolve,800));return ask();};
/** The stored value, and one request per page load for the server's. `ask` false: only the stored value (Mi panel passes
 * it outside the business space, so it is only asked by who opens a business section; without access the server answers no). */
export function useProSimpleModeState(ask=true):boolean|null{
 const stored=useStoredSimpleMode();
 useEffect(()=>{if(!ask)return;asked??=askServer().then(async response=>{if(!response.ok)throw Error();const body=await response.json() as {simpleMode?:unknown};if(typeof body.simpleMode==='boolean')storeSimpleMode(body.simpleMode);}).catch(()=>{asked=null;unreachable=true;window.dispatchEvent(new Event(SIMPLE_EVENT));});},[ask]);
 return stored;
}
/** Saves «Modo sencillo» alone (the WhatsApp texts and the tracking statuses stay as they are). False when it could not be saved. */
export async function saveProSimpleMode(simpleMode:boolean):Promise<boolean>{
 try{const response=await fetch('/api/pro/field-flow',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'prefs',simpleMode})});if(!response.ok)return false;const saved=await response.json() as {simpleMode?:unknown};if(typeof saved.simpleMode!=='boolean')return false;storeSimpleMode(saved.simpleMode);return true;}
 catch{return false;}
}
