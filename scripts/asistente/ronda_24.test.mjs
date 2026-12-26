// node --test scripts/asistente/ronda_24.test.mjs — long dictations, «tengo X» and «hago X», free units, money paid ahead and cost questions.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {ctxDe,pro}=await import('./_crear-helpers.mjs');
import {conversar} from './_flujos.mjs';
const src='../../src/lib/asistente/',doc=src+'flujos/documentos/';
const {temaFijo}=await import(src+'limites.ts'),{delSitio}=await import(src+'sobre-el-sitio.ts');
const {unidadesRegaladas}=await import(doc+'de-quien.ts'),{repartir}=await import(doc+'cv-reglas.ts');
const motor=await import(src+'flujos/motor.ts'),cv=(await import(doc+'cv.ts')).default;
const {servidorDeDocumentos}=await import(doc+'servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'',correo:'',telefono:'',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
const de=(t,locale='es')=>repartir(t,{},{today:{date:'2026-12-24'},locale},'puesto').datos;

test('a dismissal that is only told is not a legal question',()=>{
 const historia='trabajé en una fábrica de Alajuela desde 2015 y me despidieron en 2020 y después estuve en una bodega hasta ahora';
 assert.equal(temaFijo(historia),null);
 assert.equal(temaFijo('me despidieron sin pagarme nada, qué hago'),'limite-legal');
 assert.equal(temaFijo('me despidieron'),'limite-legal');
});

test('a unit goes free only when the work cannot be another one',()=>{
 const l=[{descripcion:'Lavado de sillones',cantidad:4,precio:8000},{descripcion:'Traslado',cantidad:1,precio:5000}];
 assert.deepEqual(unidadesRegaladas('uno va de cortesía',l,-1),{i:0,n:1});
 assert.deepEqual(unidadesRegaladas('no le cobro dos',l,-1),{i:0,n:2});
 assert.equal(unidadesRegaladas('waive one',[...l,{descripcion:'Alfombras',cantidad:2,precio:9000}],-1),null);
 for(const t of ['si paga de contado le regalo uno','uno cuesta 5000','¿me regala uno?','le cobro uno'])assert.equal(unidadesRegaladas(t,l,-1),null,t);
});

test('a gift said with the works, and a client that is two people',async()=>{
 const cotizacion=(await import(doc+'cotizacion.ts')).default,c=conversar(motor,cotizacion,ctxDe(pro));
 await c.abre('hacer una cotización');await c.dice('el video cien mil y son cinco copias a tres mil pero le doy una de regalo');await c.dice('para Lucía y Mateo');
 assert.deepEqual(c.estado.datos.lineas.map(x=>[x.cantidad,x.precio]),[['1','100000'],['4','3000'],['1','0']]);assert.equal(c.estado.datos.cliente,'Lucía y Mateo');
});

test('each thing of a dictation in its own place',()=>{
 const d=de('buenas yo soy Ignacio Vargas pintor empecé en un taller de Naranjo en el 2012 ahí pintaba muebles hasta el 2016 de ahí me fui a Muebles Sarchí como lijador y me echaron en el 2021');
 assert.equal(d.nombre,'Ignacio Vargas');
 assert.deepEqual(d.trabajos.map(x=>[x.lugar,x.fechas]),[['Taller de Naranjo','2012 – 2016'],['Muebles Sarchí','hasta 2021']]);
 const en=de('so I started out waiting tables at Casa Luna back in 2018 then they let me go in 2020','en');
 assert.deepEqual([en.trabajos[0].lugar,en.trabajos[0].fechas,en.trabajos[0].funciones],['Casa Luna','2018 – 2020','Waiting tables']);
});

test('the start of the current job is not the year the other one ended (dictation read by the model)',async()=>{
 const t=(puesto,lugar,fechas)=>({puesto,lugar,fechas,funciones:''});
 const leida={accion:'seguir',puesto:'Panadero',da_igual_el_puesto:false,trabajos:[t('Panadero','Por cuenta propia','desde 2021'),t('Panadero','Pan Real','2017 a 2021'),t('Jefe de planta','Harinas del Sur','2008 a 2013')],estudios:['Técnico en panadería, INA, 2012'],habilidades:['Certificado internacional'],idiomas:[],nombre:'',ubicacion:'',telefono:'',correo:'',resumen:''};
 let i=0;const c=conversar(motor,cv,{...ctxDe(pro),ia:async(_p,_n,validar)=>[null,leida][Math.min(i++,1)]&&validar(leida)});
 await c.abre('hacer un currículum');await c.dice('soy panadero estuve en Pan Real del 2017 hasta que me despidieron en el 2021 ahora trabajo por mi cuenta');
 const d=c.estado.datos;
 assert.deepEqual(d.trabajos.map(x=>[x.lugar,x.fechas]),[['Por cuenta propia','2021 – Present'],['Pan Real','2017 – 2021']]);
 assert.equal(d.estudios,undefined);assert.deepEqual(d.habilidades??[],[]);
});

test('money paid ahead and the cost of using the site',()=>{
 assert.deepEqual(delSitio('le di un anticipo al carpintero y se desapareció').temas,['no_llego_y_cobro']);
 assert.deepEqual(delSitio('y la plata','pagué el adelanto y no me contesta').temas,['no_llego_y_cobro']);
 assert.deepEqual(delSitio('how can I get my deposit back').temas,['no_llego_y_cobro']);
 assert.deepEqual(delSitio('¿y eso tiene algún costo?').temas,['costo']);
 assert.deepEqual(delSitio('¿cuánto cuesta un adelanto de cabello?').temas,[]);
});
