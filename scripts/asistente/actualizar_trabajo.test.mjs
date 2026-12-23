// Run: node --test scripts/asistente/actualizar_trabajo.test.mjs
// Estados de seguimiento (migración 773) y el aviso por WhatsApp (actualizar_trabajo).
import './_json.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {existsSync} from 'node:fs';
import {fileURLToPath} from 'node:url';

// '@/…' → src/…; imports relativos sin extensión (los de src/lib/pro) → .ts. Puro: sin red ni base de datos.
const src=new URL('../../src/',import.meta.url).href;
registerHooks({resolve(spec,ctx,next){
 let url=null;
 if(spec.startsWith('@/'))url=src+spec.slice(2);
 else if(spec.startsWith('.')&&ctx.parentURL?.startsWith(src))url=new URL(spec,ctx.parentURL).href;
 if(!url)return next(spec,ctx);
 if(!/\.[a-z]+$/i.test(url))for(const ext of ['.ts','.tsx'])if(existsSync(fileURLToPath(url+ext)))return next(url+ext,ctx);
 return next(url,ctx);
}});
const c=await import(src+'lib/asistente/tools/negocio/_comun.ts');
const ff=await import(src+'lib/pro/field-flow.ts');
const statuses=[...ff.DEFAULT_TRACKING_STATUSES];

test('el estado escrito libremente cae en uno de la lista del negocio, o se pregunta',()=>{
 const cases={'en proceso':'En proceso','ya empezamos':'En proceso','terminado':'Listo para entregar','listo':'Listo para entregar','ya lo entregamos':'Entregado','entregado':'Entregado',
  'esperando el repuesto':'Esperando repuesto o material','en diagnóstico':'En diagnóstico','lo estamos revisando':'En diagnóstico','recibido':'Recibido'};
 for(const [text,status] of Object.entries(cases))assert.equal(c.estadoDeSeguimiento(text,statuses),status,text);
 assert.equal(c.estadoDeSeguimiento('xyz',statuses),null);
 assert.equal(c.estadoDeSeguimiento('',statuses),null);
});
test('estados propios del negocio: coincidencia exacta o por sinónimo dentro de SU lista',()=>{
 const own=['Pendiente','Pintando','Terminado'];
 assert.equal(c.estadoDeSeguimiento('pintando',own),'Pintando');
 assert.equal(c.estadoDeSeguimiento('ya terminamos',own),'Terminado');
 assert.equal(c.estadoDeSeguimiento('entregado',own),'Terminado','el último estado');
});
test('«Avisar por WhatsApp»: plantilla tracking_update con usted y enlace wa.me solo para números de Costa Rica',()=>{
 const text=ff.fillTemplate(ff.DEFAULT_WHATSAPP_TEMPLATES.tracking_update,{cliente:ff.firstName('Juan Pérez'),negocio:'Pinturas Solís',estado:'listo para entregar',enlace:'https://test.contratacr.com/seguimiento/x'});
 assert.equal(text,'Buen día, Juan. Le saluda Pinturas Solís. Su trabajo ahora está: listo para entregar. Puede ver el detalle aquí: https://test.contratacr.com/seguimiento/x');
 assert.match(ff.whatsappUrl('8888-1234',text),/^https:\/\/wa\.me\/50688881234\?text=Buen%20d/);
 assert.equal(ff.whatsappUrl('',text),null);
});
