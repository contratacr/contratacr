// The accounts of those who manage a business, over small invented tables that filter for real (eq, in): what the assistant shows is
// what the queries of the site let that account see. No network or database.
import {readFileSync} from 'node:fs';
import {enlacesDe} from './_destinos.mjs';
const G=globalThis.__asistente,U=n=>`00000000-0000-4000-8000-0000000000${n}`;
const lugar=(id,slug,name,vertical_id,status='published',claim_status='claimed')=>({id,slug,name,vertical_id,status,claim_status});
const LUGARES=[lugar('p1','soda-la-esquina','Soda La Esquina','restaurant'),lugar('p2','hotel-brisas','Hotel Brisas','lodging'),lugar('p3','ferreteria-el-clavo','Ferretería El Clavo','hardware'),lugar('p4','cafe-nuevo','Café Nuevo','cafe_bar','draft')];
const m=(place_id,role='owner',status='active')=>({place_id,role,status});
/** `managers`, `claims`: the rows of that account. `ajenas` are always there: the ones of somebody else must never show. */
export const CUENTAS={
 visita:null,cliente:{n:20,cliente:true},pro:{n:21},
 soda:{n:22,cliente:true,managers:[m('p1')]},dos:{n:23,cliente:true,managers:[m('p1'),m('p2')]},encargado:{n:24,cliente:true,managers:[m('p1','manager')]},
 tienda:{n:25,cliente:true,managers:[m('p3')]},borrador:{n:26,cliente:true,managers:[m('p4')]},retirado:{n:27,managers:[m('p1','manager','revoked')]},
 reclamo:{n:28,cliente:true,claims:[{place_id:'p1',status:'open',method:'manual_review'}]},codigo:{n:29,cliente:true,claims:[{place_id:'p1',status:'code_sent',method:'email_listed'}]},
 bloqueada:{n:30,managers:[m('p1')],is_disabled:true},proConLugar:{n:31,managers:[m('p1')]},
 admin:{n:32,role:'admin',admin:true},admin2:{n:33,role:'admin',admin:true,managers:[m('p1')]},sinCodigo:{n:34,role:'admin',admin:false,managers:[m('p1')]},
};
const AJENAS=[{user_id:U(99),place_id:'p2',role:'owner',status:'active'},{user_id:U(99),place_id:'p3',role:'owner',status:'active'}];
export const consultas=[],idDe=q=>U(CUENTAS[q].n);
/** The tables as they are now; `cambios` lets a test revoke somebody between two requests. */
export function tablas(cambios={}){
 const todas=Object.entries(CUENTAS).filter(([,c])=>c).map(([k,c])=>[k,{...c,...cambios[k]}]);
 return {
  profiles:todas.map(([,c])=>({id:U(c.n),role:c.role??'user',is_provider:!c.cliente,is_disabled:!!c.is_disabled})),
  dir_place_managers:[...AJENAS,...todas.flatMap(([,c])=>(c.managers??[]).map(x=>({...x,user_id:U(c.n)})))],
  dir_place_claims:todas.flatMap(([,c])=>(c.claims??[]).map(x=>({...x,claimant_id:U(c.n),created_at:'2026-12-20'}))),
  dir_places:LUGARES,
 };
}
export async function conNegocio(quien,f,cambios={}){
 const c=CUENTAS[quien],T=tablas(cambios),antes=G.tabla;
 if(c===undefined)throw Error(`no hay cuenta ${quien}`);
 G.user=c?{id:U(c.n),cliente:c.cliente,admin:c.admin}:null;
 G.tabla=t=>{if(!T[t])return null;const f=[];
  const da=()=>T[t].filter(r=>f.every(x=>x(r))),q=new Proxy({},{get:(_,k)=>
   k==='then'?(ok,mal)=>Promise.resolve({data:da(),error:null}).then(ok,mal):k==='maybeSingle'||k==='single'?async()=>({data:da()[0]??null,error:null})
   :k==='eq'?(a,b)=>{f.push(r=>r[a]===b);consultas.push([t,a,b]);return q;}:k==='in'?(a,b)=>{f.push(r=>b.includes(r[a]));return q;}:['insert','update','upsert','delete'].includes(k)?()=>{throw Error(`no se guarda nada: ${t}.${k}`);}:()=>q});
  return q;};
 try{return await f();}finally{G.user=null;G.tabla=antes;}
}
export const PREGUNTAS=JSON.parse(readFileSync(new URL('preguntas/ronda37-negocio.json',import.meta.url),'utf8')).preguntas;
export async function preguntar(ruta,{t,l,c,path},extra={}){
 ruta.contadas=0;
 const r=await ruta.pedir({action:'propose',text:t,locale:l,platform:'web',history:[],context:{surface:'asistente',contexto:c,path:path??(c==='negocio'?'/dashboard/pro':'/asistente')},...extra}),j=await r.json();
 return {estado:r.status,replies:j.replies??[],error:j.error,modelo:ruta.contadas};
}
/** The addresses of an answer as the browser opens them: in the page's language, without its prefix. */
export const destinosDe=r=>r.replies.flatMap(enlacesDe).map(e=>e.href);
