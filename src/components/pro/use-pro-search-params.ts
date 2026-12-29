'use client';
import {createContext,useContext,useMemo,useState,useSyncExternalStore} from 'react';
import {usePathname,useSearchParams} from 'next/navigation';
import {PRO_PATH_CHANGED,proCanonicalPath,proJobRoute} from '@/lib/pro/navigation';
import {onPopstateFirst} from '@/lib/popstate-first';
let traversalGuard:((event:PopStateEvent)=>boolean)|null=null;
// External-store updates can synchronously replace the active modal guard. A
// single browser traversal must keep the decision made before those updates.
const traversalDecisions=new WeakMap<PopStateEvent,boolean>();
function blocksTraversal(event:PopStateEvent){
 if(traversalDecisions.has(event))return traversalDecisions.get(event)!;
 const blocked=traversalGuard?.(event)??false;traversalDecisions.set(event,blocked);return blocked;
}
// N1: Next's own popstate listener commits the popped URL synchronously (React
// renders transitions started in popstate immediately), which unmounted a dirty
// editor and its guard before the bubbling store listener could ask it. The guard
// decides in a listener registered before Next's (lib/popstate-first: on window a
// capture flag does not reorder listeners); a blocking guard stops Next's traversal.
onPopstateFirst(event=>{blocksTraversal(event);});
export function registerProTraversalGuard(guard:(event:PopStateEvent)=>boolean){traversalGuard=guard;return()=>{if(traversalGuard===guard)traversalGuard=null;};}
function subscribe(update:()=>void){const notify=(event:Event)=>{if(event.type==='popstate'&&blocksTraversal(event as PopStateEvent))return;update();};window.addEventListener('popstate',notify);window.addEventListener(PRO_PATH_CHANGED,notify);return()=>{window.removeEventListener('popstate',notify);window.removeEventListener(PRO_PATH_CHANGED,notify);};}
// Round 9: a job route (/dashboard/pro/trabajo/<id>/<section>) reads as its query form
// (tab=pro_agenda&cita=<id>&vistaTrabajo=<section>), so every Pro screen keeps one address model.
const canonicalSearch=(path:string)=>{const canonical=proCanonicalPath(path),index=canonical.indexOf('?');return index<0?'':canonical.slice(index);};
/** The page of an address: a project is one page in all its sections, and the prefix of the default language does not count. */
const pageKey=(path:string)=>{const job=proJobRoute(path);return job?'job:'+job.id:path.replace(/^\/es(?=\/|$)/,'').replace(/\/$/,'');};
const snapshot=()=>canonicalSearch(window.location.pathname+window.location.search);
/** A section kept mounted while hidden (pro-keep-alive.tsx) belongs to one `tab`: an address of another section
 * never reaches it (nor does an open project, whose address reads as tab=pro_agenda), so its open record, filters and view are still there when it is shown again. */
export const ProSectionTabContext=createContext<string|null|undefined>(undefined);
// Pro uses query-only screens. After a history traversal Next can retain the
// rendered search of its cached tree; the browser URL remains authoritative.
export function useProSearchParams(enabled=true,additionalTabs:readonly string[]=[]){
 const next=useSearchParams(),pathname=usePathname()??'';
 const stored=useSyncExternalStore(subscribe,snapshot,()=>canonicalSearch(pathname+'?'+next.toString()));
 // While the router opens another page of the panel (a section ↔ an open project) it renders before the browser has the new address:
 // the address of that render is the router's, or a section would read for a moment the address that is being left.
 const live=typeof window!=='undefined'&&pageKey(window.location.pathname)!==pageKey(pathname)?canonicalSearch(pathname+'?'+next.toString()):stored;
 const section=useContext(ProSectionTabContext),mine=section===undefined||!proJobRoute(pathname)&&new URLSearchParams(live).get('tab')===section;
 const [own,setOwn]=useState(live);
 if(mine&&section!==undefined&&own!==live)setOwn(live);
 const search=mine?live:own;
 const params=useMemo(()=>new URLSearchParams(search),[search]);
 const localScreen=additionalTabs.includes(params.get('tab')||'')||additionalTabs.includes(next.get('tab')||'');
 return enabled||localScreen?params:next;
}
