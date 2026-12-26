// Ayudas de las pruebas de las herramientas «crear» (no es una prueba). Sin red: Supabase y las rutas son dobles.
import './_json.mjs';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
// The tests written for the flows and drafts keep exercising that code, which is still there (a-la-herramienta.ts). What the
// assistant does by default, only guiding, is asked for with ASISTENTE_FLUJOS='' (solo_guia.test.mjs).
process.env.ASISTENTE_FLUJOS??='on';

const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 if(spec.startsWith('@/')){
  const base=src+spec.slice(2);
  // As the bundler does: a file, or the index of a folder (@/lib/data-d1).
  if(/\.[a-z]+$/i.test(spec))return next(base,ctx);
  return next(existsSync(fileURLToPath(base+'.ts'))||!existsSync(fileURLToPath(base+'/index.ts'))?base+'.ts':base+'/index.ts',ctx);
 }
 // Imports relativos sin extensión dentro de src (./model en lib/cv/documento.ts).
 if(spec.startsWith('.')&&ctx.parentURL?.endsWith('.ts')&&!/\.[a-z]+$/i.test(spec)){
  const url=new URL(spec+'.ts',ctx.parentURL);if(existsSync(fileURLToPath(url)))return next(url.href,ctx);
 }
 return next(spec,ctx);
}});

export const {getTool,proposeCall,applyConfirmed,parseCalls,toolsFor}=await import(src+'lib/asistente/registry.ts');
export const {servidor}=await import(src+'lib/asistente/tools/crear/_comun.ts');
export const comun=await import(src+'lib/asistente/tools/crear/_comun.ts');

export const today={date:'2026-12-16',weekday:'miércoles'};
export const visitante=null;
export const cliente={id:'u-cliente',isProfessional:false,isAdminPro:false};
export const pro={id:'u-pro',isProfessional:true,isAdminPro:false};
export const ctxDe=(user,extra={})=>({locale:'es',user,today,...extra});

/** Llama propose a través del registro (permiso + validación zod), como lo hará la ruta. */
export const proponer=(nombre,input,ctx)=>proposeCall({tool:getTool(nombre),input},ctx);

/**
 * Supabase falso: guarda cada escritura en `writes` y responde las lecturas con `tablas[tabla]`.
 * Soporta lo que usan las herramientas: from().select().eq().maybeSingle(), update().eq(), insert(), rpc(), auth.getUser().
 */
export function dbFalsa({userId,email='persona@example.com',tablas={},rpc={},error=null}={}){
 const writes=[];
 const db={
  writes,
  auth:{async getUser(){return {data:{user:userId?{id:userId,email}:null}};}},
  async rpc(nombre){return {data:nombre==='get_my_profile'&&tablas.profiles?{id:userId,...tablas.profiles}:rpc[nombre]??null,error:null};},
  from(tabla){
   let op='select',payload=null;const filtros=[];
   const q={
    // As in the database (migration 047): the private columns are not readable with a session.
    select(cols=''){if(tabla==='profiles'&&/phone|cedula|email|client_identity/.test(cols)||tabla==='professionals'&&/whatsapp|call_phone/.test(cols))throw Error(`permission denied for table ${tabla}`);return q;},
    eq(col,val){filtros.push([col,val]);if(op!=='select')return fin();return q;},
    update(p){op='update';payload=p;return q;},
    insert(p){op='insert';payload=p;return fin();},
    async maybeSingle(){return {data:tablas[tabla]??null,error:null};},
    order(){return q;},gte(){return q;},lte(){return q;},in(){return q;},
    limit(){return Promise.resolve({data:[tablas[tabla]??[]].flat(),error:null});},
   };
   function fin(){writes.push({tabla,op,payload,filtros});return Promise.resolve({data:null,error});}
   return q;
  },
 };
 return db;
}

/** Reemplaza el servidor de las herramientas por dobles y devuelve lo que se llamó. */
export function conServidor({db=null,ruta=null,enLaApp=true}={}){
 const llamadas={rutas:[],refrescos:0};
 servidor.db=async()=>db;
 servidor.ruta=async(_cargar,path,body,ctx)=>{llamadas.rutas.push({path,body});return ruta?ruta(path,body,ctx):{ok:false,status:500,data:{}};};
 servidor.formulario=async(_cargar,path,campos,ctx)=>{llamadas.rutas.push({path,body:campos});return ruta?ruta(path,campos,ctx):{ok:false,status:500,data:{}};};
 servidor.recibeEnLaApp=async()=>enLaApp;
 servidor.refrescarPerfiles=async()=>{llamadas.refrescos++;};
 return llamadas;
}
