// Run: node --test scripts/asistente/buscar_opciones_mezcla.test.mjs
// The answer of the one search with invented results (no network): mixed, best rated first, and honest when it knows nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
const modulo=cargar(new URL('../../',import.meta.url),{
 '@/lib/queries/professionals':'export const searchProfessionals=async f=>globalThis.__perfiles(f);',
 '@/lib/directory/assistant-places':'export const seccionesDelAsistente=()=>["belleza","restaurantes","ferreterias","farmacias"];export const lugaresDelAsistente=async(s,o)=>globalThis.__lugares(s,o);',
});
const tool=(await modulo('lib/asistente/tools/buscar/buscar_opciones.ts')).default;
const perfil=(fullName,ratingAvg,reviewCount,x={})=>({id:fullName,slug:fullName.toLowerCase().replace(/ /g,'-'),fullName,businessName:null,ratingAvg,reviewCount,verificationStatus:null,provinceName:'Heredia',cantonName:'Heredia',...x});
const lugar=(name,average,count,openNow=null)=>({kind:'place',slug:name.toLowerCase().replace(/ /g,'-'),name,rating:{average,count},signals:{verificationStatus:null},address:{adminArea1:'Heredia',adminArea2:'Heredia'},openNow});
const pedir=(que,lugarTxt,o={})=>tool.propose(tool.input.parse({que,lugar:lugarTxt,...o}),{locale:o.locale??'es',user:null,today:{date:'2026-12-22',weekday:'martes'}});
const pon=(perfiles,lugares)=>{globalThis.__perfiles=async f=>perfiles(f);globalThis.__lugares=async(s,o)=>lugares(s,o);};

test('one list, best rated first, wherever each one comes from',async()=>{
 pon(()=>[perfil('Ana Ficticia',4.9,60),perfil('Beto Ficticio',null,0)],()=>[lugar('Salon Ejemplo',4.8,300,true),lugar('Studio Muestra',4.0,20,false)]);
 const r=await pedir('uñas','Heredia');
 assert.equal(r.items.length,4);assert.equal(r.items.at(-1).title,'Beto Ficticio');
 const orden=r.items.map(i=>i.title);assert.ok(orden.indexOf('Studio Muestra')>orden.indexOf('Ana Ficticia'));
 assert.match(r.items.find(i=>i.title==='Salon Ejemplo').subtitle,/Heredia, Heredia · 4\.8 ★ \(300\) · Abierto ahora$/);
 assert.doesNotMatch(JSON.stringify([r.text,...r.items.map(i=>i.subtitle)]),/profesional|negocio/i);
 if(process.env.VER)console.log(JSON.stringify(r,null,1));
});
test('English: text, category, open state and links',async()=>{
 pon(()=>[],()=>[lugar('Ferreteria Ejemplo',4.6,90,true)]);
 const r=await pedir('hardware store','Heredia',{locale:'en'});
 assert.match(r.text,/^Hardware stores in Heredia:/i);assert.match(r.items[0].subtitle,/Open now$/);assert.match(r.items[0].href,/^\/en\/negocios\//);assert.match(r.href,/^\/en\/ferreterias\?kind=hardware.*&province=Heredia/);
 if(process.env.VER)console.log(JSON.stringify(r,null,1));
});
test('a list that could not be read is never reported as empty',async()=>{
 pon(()=>[],()=>null);
 const r=await pedir('sushi','Escazú');
 assert.doesNotMatch(r.text,/no encontré/i);assert.match(r.href,/^\/restaurantes\?/);
});
test('nothing in the canton: the same province, and it says so; nothing at all: a way forward',async()=>{
 pon(()=>[],(s,o)=>o.canton?[]:[lugar('Ferreteria Lejana',4.1,8)]);
 const cerca=await pedir('ferretería','Barva');
 assert.match(cerca.text,/No encontré .* en Barva.*misma provincia/);assert.equal(cerca.items.length,1);
 pon(()=>[],()=>[]);
 const servicio=await pedir('plomero','Atenas');assert.equal(servicio.href,null);assert.equal(servicio.followUps[0].text,'Publicar una solicitud');
 const sitio=await pedir('ferretería','Atenas');assert.match(sitio.href,/^\/ferreterias/);
 for(const r of [servicio,sitio])assert.equal(r.items.length,0);
});
test('few in the canton: theirs first, then the nearest cantons of the province, up to five and never twice',async()=>{
 const en=(name,canton)=>({...lugar(name,4,9),address:{adminArea1:'Heredia',adminArea2:canton}}),pedidos=[];
 const todas=[en('Lejos Sarapiqui','Sarapiquí'),en('Junto Santa Barbara','Santa Bárbara'),en('Propia Barva','Barva'),en('Lejos Dos','Sarapiquí'),en('Centro Heredia','Heredia'),en('Sobra','Sarapiquí')];
 pon(()=>[],(s,o)=>{pedidos.push([o.province,o.canton]);return o.canton?todas.filter(x=>x.address.adminArea2===o.canton):todas;});
 const r=await pedir('ferretería','Barva'),orden=r.items.map(i=>i.title);
 assert.equal(orden[0],'Propia Barva');assert.equal(orden.length,5);assert.equal(new Set(orden).size,5);
 assert.deepEqual(orden.slice(1,3).sort(),['Centro Heredia','Junto Santa Barbara']);
 assert.match(r.text,/en Barva y en los cantones más cercanos:$/);assert.match(r.href,/canton=Barva/);
 assert.ok(pedidos.every(([p])=>p==='Heredia'));
 // A full canton needs no second search.
 pedidos.length=0;pon(()=>[],(s,o)=>{pedidos.push(o.canton);return [1,2,3,4,5,6].map(n=>en(`Barva ${n}`,'Barva'));});
 assert.doesNotMatch((await pedir('ferretería','Barva')).text,/cercanos/);assert.ok(pedidos.length&&pedidos.every(Boolean));
});
test('without a zone: search near me and post, as two buttons',async()=>{
 pon(()=>[perfil('Ana Ficticia',5,9)],()=>[]);
 const r=await pedir('electricista','');assert.deepEqual(r.followUps.map(x=>x.label),['Buscar cerca de mí','Publicar solicitud']);assert.match(r.followUps[0].text,/ cerca de mí$/);
});
test('open now drops what is known to be closed; failing sources do not break the answer',async()=>{
 pon(()=>{throw Error('down');},()=>[lugar('Cerrado Ejemplo',5,50,false),lugar('Abierto Ejemplo',4,5,true)]);
 const r=await pedir('farmacia','Heredia',{abierto_ahora:'sí'});
 assert.deepEqual(r.items.map(i=>i.title),['Abierto Ejemplo']);
});
test('open now: a profile, or a place without known hours, is not presented as open',async()=>{
 pon(()=>[perfil('Ana Ficticia',5,90)],(s,o)=>[lugar('Sin Horario',4.9,80),lugar('Abierto Ejemplo',4,5,true)]);
 assert.deepEqual((await pedir('uñas','Heredia',{abierto_ahora:'sí'})).items.map(i=>i.title),['Abierto Ejemplo']);
 pon(()=>[perfil('Ana Ficticia',5,90)],()=>[]);
 const r=await pedir('uñas','Heredia',{abierto_ahora:'sí'});assert.match(r.text,/^No encontré opciones con horario abierto confirmado/);assert.equal(r.items[0].title,'Ana Ficticia');
});
test('nobody open: the same places with their state, and the answer says so',async()=>{
 pon(()=>[],(s,o)=>o.abierto?[]:[lugar('Cerrado Ejemplo',5,50,false)]);
 const r=await pedir('farmacia','Heredia',{abierto_ahora:'sí'});
 assert.match(r.text,/horario abierto confirmado/);assert.match(r.items[0].subtitle,/Cerrado ahora/);assert.doesNotMatch(r.href,/openNow/);
});
test('follow-ups: 3 at most, tied to the answer, and each whole message is understood on its own',async()=>{
 const {decidir}=await modulo('lib/asistente/decidir.ts');
 pon(()=>[perfil('Ana Ficticia',4.9,60)],()=>[lugar('Salon Ejemplo',4.8,300,true)]);
 for(const locale of ['es','en'])for(const zona of ['','Heredia']){
  const r=await pedir('uñas',zona,{locale});
  assert.ok(r.followUps.length&&r.followUps.length<=3);
  for(const f of r.followUps){
   const antes=(locale==='en'?'nails':'uñas')+(zona?` ${locale==='en'?'in':'en'} ${zona}`:'');
   const d=decidir(f.text,{pagina:locale,user:null,anterior:antes,anteriores:[antes]});
   assert.equal(d.idioma,locale,f.text);
   if(d.via==='pregunta'){assert.ok(d.que,f.text);continue;}
   if(d.via==='flujo'){assert.equal(d.flujo,'crear_solicitud');assert.equal(d.datos.servicio,'unhas',f.text);if(zona)assert.equal(d.datos.zona,'provincia:he',f.text);continue;}
   assert.equal(d.plan.objetivo.servicio,'unhas',f.text);
   if(zona)assert.match(d.input.lugar,/Heredia/,f.text);
   assert.ok(d.input.abierto_ahora,f.text);
  }
 }
 pon(()=>[],()=>[]);assert.equal((await pedir('ferretería','Heredia')).followUps,undefined);
});
