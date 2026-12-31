// node --test scripts/asistente/publicar_promocion.test.mjs — publish a promotion in the chat.
import test from 'node:test';
import assert from 'node:assert/strict';
import {applyConfirmed,conServidor,dbFalsa,ctxDe,cliente,pro,visitante} from './_crear-helpers.mjs';
import {conversar,valorDe} from './_flujos.mjs';
const src=new URL('../../src/',import.meta.url).href;
const motor=await import(src+'lib/asistente/flujos/motor.ts'),{getFlujo}=await import(src+'lib/asistente/flujos/registro.ts');
const flujo=getFlujo('publicar_promocion'),registry={applyConfirmed};
const con=(professions=['limpieza'],ruta=()=>({ok:true,status:200,data:{id:'o-1'}}))=>conServidor({db:dbFalsa({userId:pro.id,tablas:{professionals:{id:'pro-1',professions}}}),ruta});
const foto={respuesta:{campo:'fotos',valor:['https://ejemplo.supabase.co/storage/v1/object/public/promo/1.jpg']}};
const todo='Publicar una promoción de limpieza de sillones a 15 mil, antes 20 mil, hasta el 15 de enero, en Heredia';

test('one message: type, description and photo are left; price and photo are required',async()=>{
 const ll=con();const c=conversar(motor,flujo,ctxDe(pro));await c.abre(todo);
 assert.deepEqual([c.estado.datos.titulo,c.estado.datos.precio,c.estado.datos.antes,c.estado.datos.vence,c.estado.datos.servicio],['Limpieza de sillones','15000','20000','2027-01-15','limpieza']);
 assert.match(c.ultima.text,/paquete/);await c.dice('Servicio');assert.match(c.ultima.text,/incluye/);
 await c.dice('Incluye lavado y secado de un sillón de tres plazas.');assert.match(c.ultima.text,/foto/);assert.equal(c.ultima.flujo.subida.tipo,'promocion');
 await c.dice('omitir');assert.equal(c.ultima.kind,'question','the photo cannot be skipped');
 await c.dice('',foto);assert.equal(c.ultima.kind,'confirm');assert.equal(ll.rutas.length,0);
 const r=await c.confirma(registry);assert.equal(r.ok,true);assert.equal(r.href,'/promociones/o-1');
 const b=ll.rutas[0].body;assert.equal(ll.rutas[0].path,'/api/offers');
 assert.deepEqual([b.professional_id,b.price_now,b.price_before,b.offer_type,b.price_unit,b.valid_until,b.status,b.image_urls.length],['pro-1',15000,20000,'service_offer','total','2027-01-15','published',1]);
});
for(const [locale,pasos] of [['es',['publicar una promoción','Limpieza de sillones','Limpieza','Servicio','15 mil','omitir','omitir','Incluye lavado y secado de un sillón.','omitir']],['en',['publish a promotion','Sofa cleaning','Cleaning','Service','15,000','skip','skip','Includes washing and drying one sofa.','skip']]])test(`step by step (${locale})`,async()=>{
 con(['limpieza','plomeria']);const c=conversar(motor,flujo,ctxDe(pro,{locale}));await c.abre(pasos[0]);
 for(const p of pasos.slice(1)){
  assert.equal(c.ultima.kind,'question',p);if(locale==='en')assert.doesNotMatch([c.ultima.text,...c.ultima.chips.map(x=>x.label)].join(' ').replace(/San José|Limón/g,''),/[¿ñáéíóú]/);
  await c.dice(c.estado.campo==='servicio'?c.ultima.chips[0].text:p);
 }
 await c.dice('',foto);assert.equal(c.ultima.kind,'confirm');assert.equal(c.estado.datos.precio,'15000');assert.ok(valorDe(c.ultima,locale==='es'?'Vence':'Ends'));
});
test('correction and cancel; the previous price must be higher',async()=>{
 con();const c=conversar(motor,flujo,ctxDe(pro));await c.abre(todo);await c.dice('Servicio');await c.dice('Incluye lavado y secado de un sillón de tres plazas.');await c.dice('',foto);
 await c.dice('cambiar precio de promoción a 12 mil');assert.equal(c.estado.datos.precio,'12000');
 await c.dice('cambiar precio anterior a 5 mil');assert.notEqual(c.estado.datos.antes,'5000');
 assert.equal((await c.dice('cancelar')).via,'cancelado');
});
test('no session: photos after signing in; a client is sent to create the profile; model unavailable',async()=>{
 con();const c=conversar(motor,flujo,ctxDe(visitante),{extraer:async()=>{throw Error('x');}});await c.abre(todo);await c.dice('Servicio');await c.dice('Incluye lavado y secado de un sillón de tres plazas.');
 assert.equal(c.ultima.card.pideSesion,true);c.ctx.user=pro;await c.dice('');assert.match(c.ultima.text,/foto/);
 const d=conversar(motor,flujo,ctxDe(cliente));await d.abre(todo);assert.equal(d.ultima.kind,'answer');assert.match(d.ultima.href,/registro/);
});
test('the answer of «Confirmar» was lost: the repeat gives the link and publishes nothing',async()=>{
 const ll=con();const c=conversar(motor,flujo,{...ctxDe(pro),unaVez:async()=>'repetida'});await c.abre(todo);await c.dice('Servicio');await c.dice('Incluye lavado y secado de un sillón de tres plazas.');await c.dice('',foto);
 const db=dbFalsa({userId:pro.id,tablas:{professionals:{id:'pro-1',professions:['limpieza']},professional_offers:[{id:'o-7'}]}});const ll2=conServidor({db});
 const r=await c.confirma(registry);assert.equal(r.ok,true);assert.equal(r.href,'/promociones/o-7');assert.equal(ll.rutas.length+ll2.rutas.length,0);
});
test('the only service of the account is taken when the promotion is about it, and asked when it names another trade',async()=>{
 const servicio=async(professions,texto)=>{con(professions);const c=conversar(motor,flujo,ctxDe(pro));await c.abre(texto);return c.estado.datos.servicio;};
 assert.equal(await servicio(['electricidad'],'publicar promoción: corte de cabello a 5 mil'),undefined);
 assert.equal(await servicio(['peluqueria'],'publicar promoción: corte de cabello a 5 mil'),'peluqueria');
 assert.equal(await servicio(['limpieza'],todo),'limpieza');assert.equal(await servicio(['electricidad'],'publicar promoción: descuento de fin de año a 5 mil'),'electricidad');
 // Categories loaded from the database may come without a group: no group in common is not the same trade.
 const {setCustomCategories,getAllCategories}=await import(src+'lib/data/categories.ts');
 setCustomCategories(getAllCategories().filter(x=>['electricidad','fotografia'].includes(x.id)).map(x=>({...x,groupId:undefined})),[]);
 assert.equal(await servicio(['electricidad'],'publicar promoción: sesión de fotos a 5 mil'),undefined);
});
// Ronda 134: the promotion needs a real price (₡100 or more). It is said when asked, and no answer goes around in circles.
for(const [locale,abre,titulo,tipo,malos,bueno] of [
 ['es','publicar una promoción','Limpieza de sillones','Servicio',['1','₡0','-1000','50 colones','gratis','a convenir','10 dólares'],'5 mil'],
 ['en','publish a promotion','Sofa cleaning','Service',['1','$0','-1000','50 colones','free','to be agreed','10 dollars'],'5,000'],
])for(const malo of malos)test(`price under ₡100 (${locale}): ${malo}`,async()=>{
 con();const c=conversar(motor,flujo,ctxDe(pro,{locale}));await c.abre(abre);await c.dice(titulo);await c.dice(tipo);
 assert.match(c.ultima.text,/₡100/,'the question says the minimum');
 await c.dice(malo);assert.match(c.ultima.text,/(de ₡100 en adelante|₡100 or more)/);assert.equal(c.estado.campo,'precio');assert.equal(c.estado.datos.precio,undefined);
 // Said again: the price is left for the end, and the previous price is not asked without it.
 await c.dice(malo);assert.equal(c.estado.campo,'vence');assert.doesNotMatch(c.ultima.text,/(costaba antes|much was it before)/);
 for(const p of ['omitir','Incluye lavado y secado de un sillón.','omitir'])await c.dice(p);
 await c.dice('',foto);assert.equal(c.estado.campo,'precio');assert.match(c.ultima.text,/₡100/);
 await c.dice(bueno);assert.equal(c.estado.datos.precio,'5000');
});
test('both prices in one answer, and the old one is changed without touching the price',async()=>{
 for(const [locale,abre,titulo,tipo,dos,cambia] of [['es','publicar una promoción','Limpieza de sillones','Servicio','8 mil antes 12 mil','cambiar precio anterior a 15000'],['en','publish a promotion','Sofa cleaning','Service','fine, 8000, old price 12000','actually make the old price 15000']]){
  con();const c=conversar(motor,flujo,ctxDe(pro,{locale}));await c.abre(abre);await c.dice(titulo);await c.dice(tipo);await c.dice(dos);
  assert.deepEqual([c.estado.datos.precio,c.estado.datos.antes],['8000','12000']);
  await c.dice(cambia);assert.deepEqual([c.estado.datos.precio,c.estado.datos.antes],['8000','15000']);
 }
});
