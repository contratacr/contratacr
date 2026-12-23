// node --test scripts/asistente/flujos_motor.test.mjs — the engine of the guided flows, with two small flows of its own.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {cargar} from './_carga.mjs';
import {conversar,hoy,valorDe} from './_flujos.mjs';
const src=cargar(new URL('../../',import.meta.url));
const motor=await src('lib/asistente/flujos/motor.ts'),{definirFlujo}=await src('lib/asistente/flujos/tipos.ts'),{leerFecha,leerTelefono}=await src('lib/asistente/flujos/leer.ts');
const usuario={id:'u1',isProfessional:false,isAdminPro:false};
const ctx=(o={})=>({locale:'es',user:usuario,today:hoy,...o});
const t2=(es,en=es)=>({es,en});
let guardados=[];
const doc=definirFlujo({id:'doc_prueba',titulo:t2('Documento','Document'),description:'d',auth:'signed_in',empieza:/hacer documento/,confirmar:t2('Guardar','Save'),
 campos:[
  {clave:'cliente',tipo:'texto',etiqueta:t2('Cliente','Client'),pregunta:t2('¿Para quién?','Who for?')},
  {clave:'lineas',tipo:'grupo',etiqueta:t2('Líneas','Lines'),pregunta:t2('¿Qué incluye?','What is included?'),
   leer:t=>{const f=[...t.matchAll(/(\d+) ([a-z]+)(?: a (\d+))?/g)].map(m=>({cosa:m[2],cantidad:m[1],...(m[3]?{precio:m[3]}:{})}));return f.length?f:null;},
   campos:[{clave:'cosa',tipo:'texto',etiqueta:t2('Trabajo'),pregunta:t2('¿Qué trabajo?')},{clave:'cantidad',tipo:'numero',etiqueta:t2('Cantidad'),pregunta:t2('¿Cuántos?'),obligatorio:false},{clave:'precio',tipo:'monto',etiqueta:t2('Precio'),pregunta:t2('¿A qué precio?')}]},
  {clave:'vence',tipo:'fecha',etiqueta:t2('Vence'),pregunta:t2('¿Hasta cuándo?'),obligatorio:false},
  {clave:'texto',tipo:'texto',etiqueta:t2('Texto'),pregunta:t2(''),generado:true},
 ],
 async preparar(d){doc.veces=(doc.veces??0)+1;return {...d,texto:`Para ${d.cliente}`};},
 corregir(t,d){const m=/a (\d+) mil/.exec(t);return m?{...d,lineas:d.lineas.map(x=>({...x,precio:m[1]+'000'}))}:null;},
 documento:{campo:'id',esSuyo:async id=>id==='doc-1'},
 async execute(d){guardados.push(d);return {ok:true,text:'listo',datos:{id:d.id??'doc-1'},archivo:{name:'a.pdf',mime:'application/pdf',generar:{tipo:'x',datos:{id:'doc-1'}}}};},
});
const tool=motor.herramientaDeFlujo(doc);
const registry={applyConfirmed:(card,c)=>tool.apply(tool.input.parse(card.input),c)};

test('dates and phones as people write them',()=>{
 for(const [t,f] of [['mañana','2026-12-23'],['tomorrow','2026-12-23'],['15 de enero','2027-01-15'],['January 15','2027-01-15'],['31/12','2026-12-31'],['en 2 semanas','2027-01-05'],['fin de mes','2026-12-31'],['in 3 days','2026-12-25'],['viernes','2026-12-25'],['next friday','2026-12-25'],['30 de febrero',null],['no sé',null]])assert.equal(leerFecha(t,hoy.date),f,t);
 assert.equal(leerTelefono('mi número es 8888-1234'),'88881234');assert.equal(leerTelefono('+506 8888 1234'),'88881234');assert.equal(leerTelefono('123'),null);
});
test('rows without a price stay and each is asked for what it lacks',async()=>{
 guardados=[];doc.veces=0;const c=conversar(motor,doc,ctx());
 await c.abre('hacer documento');assert.match(c.ultima.text,/quién/);
 await c.dice('Ana');
 await c.dice('2 tomas a 5000, 3 lamparas y 1 breaker');
 assert.match(c.ultima.text,/lamparas: ¿A qué precio/);assert.equal(c.estado.datos.lineas.length,3);
 await c.dice('8000');assert.match(c.ultima.text,/breaker: ¿A qué precio/);
 await c.dice('no sé');assert.match(c.ultima.text,/monto[\s\S]*breaker/);
 await c.dice('20 mil');assert.match(c.ultima.text,/Agrega otra/);
 await c.dice('no');assert.match(c.ultima.text,/cuándo/);
 await c.dice('Omitir');
 assert.equal(c.ultima.kind,'confirm');assert.equal(valorDe(c.ultima,'Texto'),'Para Ana');assert.match(valorDe(c.ultima,'Líneas'),/breaker · 1 · ₡20 000/);
 assert.equal(doc.veces,1);assert.equal(guardados.length,0);
});
test('after saving, a change goes to the same record; a repeated confirm does not save twice',async()=>{
 guardados=[];doc.veces=0;const usadas=new Set();
 const c=conversar(motor,doc,ctx({unaVez:async k=>usadas.has(k)?'repetida':(usadas.add(k),'nueva')}));
 await c.abre('hacer documento');await c.dice('Ana');await c.dice('2 tomas a 5000');await c.dice('no');await c.dice('omitir');
 const tarjeta=c.ultima;
 const [a,b]=await Promise.all([c.confirma(registry),registry.applyConfirmed(tarjeta.card,c.ctx)]);
 assert.equal([a,b].filter(x=>x.ok).length,1);assert.equal(guardados.length,1);assert.equal(a.archivo.name,'a.pdf');
 assert.equal((await c.dice('un plomero en Heredia')).via,'libre');
 const r=await c.dice('las tomas a 18 mil');assert.equal(r.result.kind,'confirm');assert.match(valorDe(r.result,'Líneas'),/18 000/);
 assert.equal(doc.veces,1+1,'the answers changed: the text is written again');
 const ok=await c.confirma(registry);assert.equal(ok.ok,true);assert.equal(guardados[1].id,'doc-1');
});
test('a record of someone else is refused',async()=>{
 guardados=[];const datos={cliente:'Ana',lineas:[{cosa:'toma',precio:'5000'}],texto:'x',id:'ajeno'};
 const r=await registry.applyConfirmed({input:{datos,omitidos:['vence']}},ctx());
 assert.equal(r.ok,false);assert.equal(guardados.length,0);
});
test('change, cancel, a question in the middle, and going back',async()=>{
 const c=conversar(motor,doc,ctx());
 await c.abre('hacer documento');
 const duda=await c.dice('¿cuánto cuesta esto?');assert.equal(duda.via,'duda');assert.match(duda.pregunta.text,/quién/);
 await c.dice('Ana');
 await c.dice('cambiar cliente');assert.match(c.ultima.text,/quién/);
 await c.dice('Luis');await c.dice('1 toma a 9000');await c.dice('no');await c.dice('omitir');
 await c.dice('Cambiar algo');assert.match(c.ultima.text,/cambiar/);assert.ok(c.ultima.chips.some(x=>x.text==='Cambiar cliente'));
 await c.dice('cambiar cliente a Marta');assert.equal(valorDe(c.ultima,'Cliente'),'Marta');
 assert.equal((await c.dice('')).result.kind,'confirm','back from signing in: the same point');
 assert.equal((await c.dice('cancelar')).via,'cancelado');
});
test('what the browser sends back is checked again',async()=>{
 const r=await motor.turno(doc,{id:'doc_prueba',datos:{cliente:'Ana',vence:'2020-01-01',otro:'x',lineas:[{cosa:'t'}]},campo:null,omitidos:['vence']},'',ctx());
 assert.equal(r.result.kind,'question');assert.equal(r.result.flujo.estado.datos.vence,undefined);assert.equal(r.result.flujo.estado.datos.otro,undefined);
 const s=await registry.applyConfirmed({input:{datos:{cliente:'Ana'},omitidos:[]}},ctx());assert.equal(s.ok,false);assert.equal(s.siguiente.kind,'question');
});

test('changing a group: which row, what of it, and the rest stays',async()=>{
 const cv=(await src('lib/asistente/flujos/documentos/cv.ts')).default;
 const datos={puesto:'Cajera',trabajos:[{puesto:'Cajera',lugar:'Walmart',fechas:'2019 - 2022',funciones:'Cobrar'},{puesto:'Salonera',lugar:'Soda Lila',fechas:'2017 - 2018',funciones:'Atender'}],habilidades:['Excel']};
 const ctx={locale:'es',user:null,today:{date:'2026-12-22',weekday:'martes'}},omitidos=['estudios','idiomas','plantilla'];
 const c=conversar(motor,cv,ctx);
 const inicio=async()=>{await c.abre('hacer mi currículum',datos);for(let i=0;i<4&&c.ultima.kind!=='confirm';i++)await c.dice('omitir');assert.equal(c.ultima.kind,'confirm',c.ultima.text);};
 await inicio();
 await c.dice('Cambiar experiencia');assert.deepEqual(c.ultima.chips.map(x=>x.label),['Cajera, Walmart (2019 - 2022)','Salonera, Soda Lila (2017 - 2018)','Agregar otra']);
 await c.dice('Salonera, Soda Lila (2017 - 2018)');assert.deepEqual(c.ultima.chips.map(x=>x.label),['Trabajo','Lugar','Años','Qué hacía','Quitar']);
 await c.dice('Lugar');assert.match(c.ultima.text,/Ahora dice: Soda Lila/);await c.dice('Soda Rosa');
 assert.equal(c.ultima.kind,'confirm');assert.deepEqual(c.estado.datos.trabajos,[datos.trabajos[0],{...datos.trabajos[1],lugar:'Soda Rosa'}]);
 await c.dice('Cambiar experiencia');await c.dice('la de Walmart');await c.dice('Quitar');assert.equal(c.ultima.kind,'confirm');assert.equal(c.estado.datos.trabajos.length,1);
 await c.dice('Cambiar experiencia');assert.match(c.ultima.text,/¿Qué cambia de "Salonera/,'one row: no need to choose it');
 await c.dice('Quitar');assert.equal(c.ultima.kind,'confirm');assert.equal(c.estado.datos.trabajos,undefined);
 await inicio();
 await c.dice('Cambiar experiencia: en Walmart fue de 2018 a 2023');assert.equal(c.ultima.kind,'confirm');assert.match(c.estado.datos.trabajos[0].fechas,/2018.*2023/);assert.equal(c.estado.datos.trabajos.length,2);
 await c.dice('Cambiar experiencia');await c.dice('Agregar otra');assert.equal(c.ultima.kind,'question');assert.equal(c.estado.datos.trabajos.length,2);
 assert.equal((await c.dice('cancelar')).via,'cancelado');
});
test('while it waits: writing is announced only when the last answer leads to it',async()=>{
 const cv=(await src('lib/asistente/flujos/documentos/cv.ts')).default,c=conversar(motor,cv,{locale:'en',user:null,today:{date:'2026-12-22',weekday:'martes'}});
 await c.abre('make my resume',{puesto:'Cashier'});assert.equal(c.ultima.flujo.trabajando,'Reading your answer...');
 for(let i=0;i<12&&c.ultima.kind==='question'&&c.estado.campo!=='plantilla';i++)await c.dice(c.estado.campo==='habilidades'?'Excel':'skip');
 assert.equal(c.estado.campo,'plantilla');assert.equal(c.ultima.flujo.trabajando,'Writing your resume...');
});
