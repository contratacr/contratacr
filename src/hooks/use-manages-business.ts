'use client';
import {useAuth} from '@/hooks/use-auth';
import {useDatoDeSesion} from '@/lib/use-dato-de-sesion';
import {SESSION_KEY_PREFIX,setDashboardCache} from '@/lib/dashboard-prefetch-cache';

// Launch without Pro (2026-11-18): the claimed places this account manages (GET /api/negocio), for «Mi negocio» in
// the account menu and the entry card in Mi panel. Any error, 401 or 404 (directory off) → no places, so both stay
// hidden. One request per session and account, shared by every mount (docs/diseno/reglas.md §12.1): the header and
// Mi panel remount per screen, and fetching again each time made the card appear late and push the panel down.
export type BusinessHub={places:{id:string;slug:string;name:string}[];claims?:{slug:string;name:string;waitingCode:boolean}[]};
const sinNegocios:BusinessHub={places:[],claims:[]};
async function cargarNegocios():Promise<BusinessHub>{
 const r=await fetch('/api/negocio',{cache:'no-store'}).catch(()=>null);
 if(!r)throw new Error('negocio-red');
 if(!r.ok)return sinNegocios;
 const j=await r.json().catch(()=>null) as BusinessHub|null;
 return Array.isArray(j?.places)?{places:j.places.map(p=>({id:p.id,slug:p.slug,name:p.name})),claims:Array.isArray(j.claims)?j.claims.map(c=>({slug:String(c.slug),name:String(c.name),waitingCode:c.waitingCode===true})):[]}:sinNegocios;
}
const clave=(userId:string)=>`mi-negocio:${userId}`;
/** Asked while signing in (warm-panel.ts): the card of Mi panel is there from its first paint. */
export async function warmMyBusinesses(userId:string):Promise<void>{setDashboardCache(SESSION_KEY_PREFIX+clave(userId),await cargarNegocios());}
export function useMyBusinesses(signedIn:boolean):BusinessHub|null{
 const userId=useAuth().user?.id??null;
 return useDatoDeSesion<BusinessHub>(signedIn&&userId?clave(userId):null,cargarNegocios).valor??null;
}
export function useManagesBusiness(signedIn:boolean){
 return (useMyBusinesses(signedIn)?.places.length??0)>0;
}
