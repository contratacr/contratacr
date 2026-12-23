// node --test scripts/asistente/conversaciones_reales.test.mjs — what people wrote to the assistant with the real model, word for word.
import test from 'node:test';
import assert from 'node:assert/strict';
import {conversar,valorDe,hoy} from './_flujos.mjs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {ctxDe,pro,cliente,visitante,conServidor,dbFalsa}=await import('./_crear-helpers.mjs');
const src=new URL('../../src/lib/asistente/',import.meta.url).href;
const motor=await import(src+'flujos/motor.ts'),{getFlujo}=await import(src+'flujos/registro.ts'),{decidir}=await import(src+'decidir.ts');
const {servidorDeDocumentos:srv}=await import(src+'flujos/documentos/servidor.ts'),{notaDicha}=await import(src+'flujos/documentos/lineas.ts');
Object.assign(srv,{cuenta:async()=>({nombre:'Ana Solís',correo:'ana@example.com',telefono:'',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
const ctx=(u,x={})=>({...ctxDe(u,x),today:hoy});
/** A model that gives the whole message back for every field: the worst case seen. */
const repite=async(texto,campos)=>Object.fromEntries(campos.map(c=>[c.clave,texto]));

test('1. quote: the instruction is never the note the client reads',async()=>{
 const frase='Hágame una cotización para doña Marta: 3 tomas nuevas a quince mil cada una, cambiar el breaker principal en 40 mil y revisar la instalación, sin IVA';
 const c=conversar(motor,getFlujo('hacer_cotizacion'),ctx(pro),{extraer:repite});await c.abre(frase);
 assert.match(c.ultima.text,/revisar la instalación/i);assert.equal(c.estado.datos.extras,undefined);await c.dice('25 mil');
 assert.match(c.ultima.text,/Agrego algo más/);await c.dice('Omitir');
 assert.equal(valorDe(c.ultima,'Nota'),undefined);assert.match(valorDe(c.ultima,'Total, sin IVA'),/110.000/);assert.match(valorDe(c.ultima,'Cliente'),/Marta/);
});
test('1. quote: a note or a condition said in the message is the note, and not a line',async()=>{
 const c=conversar(motor,getFlujo('hacer_cotizacion'),ctx(pro),{extraer:repite});
 await c.abre('Hágame una cotización para Rosa Mora: 3 tomas a 15 mil cada una y mano de obra 40 mil, más IVA, con garantía de 3 meses. Nota: el cliente pone los materiales');
 assert.equal(valorDe(c.ultima,'Nota'),'Garantía de 3 meses.\nEl cliente pone los materiales.');assert.equal(valorDe(c.ultima,'Trabajos').split('\n').length,2);
 assert.deepEqual(notaDicha('Pintar la sala 80 mil'),{nota:'',resto:'Pintar la sala 80 mil'});
 assert.equal(notaDicha('Quote for Ann: paint 80,000 with a 6 month warranty').nota,'A 6 month warranty.');
});
test('1. the other flows: a description, note or message is not the request itself',async()=>{
 conServidor({db:dbFalsa({userId:pro.id,tablas:{professionals:{id:'pro-1'}}})});
 for(const [id,frase,campo] of [['publicar_empleo','I want to post a job: a cook for my restaurant in Jacó, full time, 450 thousand a month','descripcion'],['publicar_promocion','Publicar una promoción de limpieza de tanques a 15 mil, antes 20 mil, hasta el 15 de enero, en Alajuela','descripcion'],['crear_solicitud','Quiero publicar una solicitud de plomería en Heredia lo antes posible por favor','detalle'],['agregar_servicio','Quiero agregar un servicio de electricidad a 25 mil la hora con 5 años de experiencia','descripcion'],['caso_soporte','Quiero abrir un caso de soporte con ustedes por favor ahora mismo','mensaje']]){
  const c=conversar(motor,getFlujo(id),ctx(id==='crear_solicitud'||id==='caso_soporte'?cliente:pro),{extraer:repite});await c.abre(frase);
  assert.ok(!/publicar|post a job|agregar|abrir un caso/i.test(String(c.estado?.datos[campo]??'')),`${id}: ${c.estado?.datos[campo]}`);
 }
});
test('2. letter: what one tells about oneself at the job post question is the experience',async()=>{
 const dijo='Trabajé 4 años en la recepción de una clínica, hablo inglés intermedio y sé usar Excel';
 const c=conversar(motor,getFlujo('hacer_carta'),ctx(cliente));await c.abre('Hágame una carta de presentación para recepcionista en Hotel Lila');
 assert.match(c.ultima.text,/péguelo aquí/);await c.dice(dijo);assert.match(c.ultima.text,/Una más/);await c.dice('Omitir');
 assert.equal(c.ultima.kind,'confirm');assert.equal(c.estado.datos.destacar,dijo);assert.equal(c.estado.datos.anuncio,undefined);assert.match(valorDe(c.ultima,'Carta'),/Trabajé 4 años en la recepción de una clínica/);
 // More on the summary is added, it does not replace.
 await c.dice('También hablo francés');assert.match(c.estado.datos.destacar,/clínica.*francés/);
 const en=conversar(motor,getFlujo('hacer_carta'),ctx(cliente,{locale:'en'}));await en.abre('Make a cover letter for the receptionist position');await en.dice('I worked four years at the front desk of a clinic and I speak French');
 assert.match(en.ultima.text,/^Noted: I worked four years[\s\S]*At which company/);await en.dice('Hotel Lila');assert.match(en.ultima.text,/job post/);await en.dice('Skip');await en.dice('Skip');assert.equal(en.ultima.kind,'confirm');
});
test('2. letter: a real job post is still a job post, also a long story is not',async()=>{
 const anuncio='Buscamos recepcionista para clínica en Escazú. Requisitos: inglés intermedio, manejo de Excel y buena presentación. Horario de lunes a viernes. Ofrecemos estabilidad.';
 const c=conversar(motor,getFlujo('hacer_carta'),ctx(cliente));await c.abre('Hágame una carta de presentación para recepcionista en Hotel Lila');await c.dice(anuncio);
 assert.equal(c.estado.datos.anuncio,anuncio);assert.match(c.ultima.text,/sepan de usted/);
 const largo='Trabajé diez años en hoteles de Guanacaste atendiendo huéspedes, manejando reservas y resolviendo problemas todos los días. Después estuve en una clínica privada como recepcionista, con agenda médica y cobros en caja.';
 await c.dice(largo);await c.dice('Omitir');assert.equal(c.ultima.kind,'confirm');assert.equal(c.estado.datos.destacar,largo);assert.equal(c.estado.datos.anuncio,anuncio);
});
const N1='necesito que alguien me arregle una fuga de agua en la cocina en Atenas',N2='es una fuga debajo del fregadero, desde ayer';
const en=(t,anteriores,pagina='es')=>decidir(t,{pagina,user:null,anterior:anteriores.at(-1)??null,anteriores});
test('3. details after a list keep its service and zone',()=>{
 const a=en(N1,[]);assert.equal(a.plan.categoria.id,'plomeria');assert.match(a.input.lugar,/Atenas/);
 const b=en(N2,[N1]);assert.equal(b.tool,'buscar_opciones');assert.equal(b.plan.categoria.id,'plomeria');assert.match(b.input.lugar,/Atenas/);
 const c=en('mañana',[N1,N2]);assert.equal(c.via,'herramienta');assert.equal(c.plan.categoria.id,'plomeria');assert.match(c.input.lugar,/Atenas/);assert.equal(c.input.cuando,'mañana');
 assert.match(en('mejor en Heredia',[N1,N2]).input.lugar,/Heredia/);
 const e=en('it is under the sink, since yesterday',['I need a plumber in Atenas'],'en');assert.equal(e.plan.categoria.id,'plomeria');assert.match(e.input.lugar,/Atenas/);
 // Another need starts again.
 const o=en('busco un electricista',[N1]);assert.equal(o.plan.categoria.id,'electricidad');assert.equal(o.input.lugar,'');
 assert.equal(en('plomeros en todo Costa Rica',[N1]).input.lugar,'');
});
test('3. «Publicar una solicitud con esto»: opens filled with service, zone, detail and date',async()=>{
 conServidor({db:dbFalsa({userId:cliente.id})});
 const d=en('Publicar una solicitud con esto',[N1,N2,'mañana']);assert.equal(d.flujo,'crear_solicitud');
 assert.equal(d.datos.servicio,'plomeria');assert.equal(d.datos.detalle,'Necesito que alguien me arregle una fuga de agua en la cocina. Es una fuga debajo del fregadero, desde ayer. Para mañana.');
 assert.equal(en('Publicar una solicitud con esto',['busco clases de inglés en Escazú','para mi hija de 8 años','¿cuánto cobran?','y en Santa Ana']).datos.detalle,'Busco clases de inglés. Para mi hija de 8 años.');
 assert.match(en('para mi hija de 8 años',['busco clases de inglés en Escazú']).input.lugar,/Escazú/);
 const c=conversar(motor,getFlujo('crear_solicitud'),ctx(visitante));await c.abre(d.texto,d.datos);
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(valorDe(c.ultima,'Lugar'),/Atenas/);assert.equal(valorDe(c.ultima,'Qué necesita'),'Una fuga o goteo');assert.equal(valorDe(c.ultima,'En qué parte'),'Cocina');assert.equal(valorDe(c.ultima,'Para cuándo lo necesita'),'Esta semana');
 const e=en('Post a request with this',['I need a plumber to fix a leaking pipe in Atenas'],'en');assert.equal(e.datos.servicio,'plomeria');assert.match(e.datos.zona,/^canton:al-/);assert.match(e.datos.detalle,/leaking pipe/);
 assert.equal(en('Publicar una solicitud con esto',[]).flujo,'crear_solicitud');
});
test('4. job: a cook for a restaurant is on site; the rest of an answer is kept and acknowledged',async()=>{
 conServidor({db:dbFalsa({userId:pro.id,tablas:{professionals:{id:'pro-1'}}}),ruta:()=>({ok:true,status:200,data:{id:'j',status:'published'}})});
 const c=conversar(motor,getFlujo('publicar_empleo'),ctx(pro,{locale:'en'}),{extraer:repite});
 await c.abre('I want to post a job: a cook for my restaurant in Jacó, full time, 450 thousand a month');
 assert.equal(c.estado.datos.puesto,'Cook');assert.equal(c.estado.datos.modalidad,'onsite');assert.equal(c.estado.datos.salario,'450000');assert.equal(c.estado.datos.periodo,'monthly');assert.match(c.ultima.text,/require experience/);
 await c.dice('Two years of experience, evenings and weekends');assert.equal(c.estado.datos.experiencia,'two_plus');assert.equal(c.estado.datos.horario,'Evenings and weekends');assert.match(c.ultima.text,/what the person will do and what you require/);
 await c.dice('Prepare typical dishes and keep the kitchen clean.');assert.equal(valorDe(c.ultima,'Workplace'),'On site');assert.equal(valorDe(c.ultima,'Schedule'),'Evenings and weekends');
});
test('4. job: the same answer at another question is noted, and the text is not repeated as it was',async()=>{
 const c=conversar(motor,getFlujo('publicar_empleo'),ctx(pro,{locale:'en'}));await c.abre('Post a job: assistant in Jacó, full time');
 const antes=c.ultima.text;assert.match(antes,/on site, hybrid or remote/);const t=await c.dice('Two years of experience, evenings and weekends');
 assert.equal(t.via,'flujo');assert.notEqual(c.ultima.text,antes);assert.match(c.ultima.text,/^Noted: 2 years or more, Evenings and weekends\./);
 const r=conversar(motor,getFlujo('publicar_empleo'),ctx(pro));await r.abre('Publicar un empleo de asistente de marketing en San José, tiempo completo');assert.match(r.ultima.text,/presencial, híbrido o remoto/,'not evident: it is asked');
});
