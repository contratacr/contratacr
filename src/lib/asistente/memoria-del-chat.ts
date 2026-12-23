import type {Busqueda,Memoria} from '@/lib/asistente/memoria';

type Mensaje={role:'user'|'assistant';busqueda?:Busqueda;items?:{title:string;subtitle?:string;href:string}[];foco?:string};
/** The browser's side: from the messages on screen to what is sent. */
export function memoriaDelChat(mensajes:readonly Mensaje[]):Memoria|undefined{
 const i=mensajes.findLastIndex(m=>!!m.busqueda),ultima=mensajes[i];if(!ultima?.busqueda)return undefined;
 // «No hay más»: the names are still those of the last answer that had any.
 const conLista=mensajes.findLast((m,n)=>n<=i&&!!m.items?.length&&m.busqueda?.tool===ultima.busqueda!.tool&&m.busqueda.input.que===ultima.busqueda!.input.que);
 const foco=mensajes.findLastIndex(m=>!!m.foco);
 return {...ultima.busqueda,items:(conLista?.items??[]).slice(0,8).map(({title,subtitle,href})=>({title,...(subtitle?{subtitle}:{}),href})),
  vistos:[...new Set(mensajes.flatMap(m=>m.busqueda?(m.items??[]).map(x=>x.href):[]))].slice(-80),foco:foco>i?mensajes[foco]!.foco!:null};
}
