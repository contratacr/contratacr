// Round 120: failures seen comparing the new order against the old one. No model is asked here: a double stands for it.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
const {rutaSinModelo,charlaLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),c=m=>import(`../../src/${m}`);
const {esElMotivo}=await c('lib/asistente/para-que-es.ts'),{noDicho}=await c('lib/asistente/papel-del-modelo.ts'),{temaFijo}=await c('lib/asistente/limites.ts'),{pantallaPorRegla,siguePantalla,textoDePantalla}=await c('lib/asistente/pantallas-de-la-app.ts'),{sinNegarLaLista}=await c('lib/asistente/modelo-primero.ts'),{respuestaGeneral}=await c('lib/asistente/respuestas-generales.ts');
test('asking for a shorter text is not the reason of the letter',()=>{
 for(const q of ['póngalo más corto','hágalo un poco corto','más corto por favor'])assert.equal(esElMotivo(q,true),false,q);
 for(const q of ['es que me cortaron las horas','mi jefe me cortó el turno'])assert.equal(esElMotivo(q,true),true,q);
});
test('the day they leave and the deposit they claim are not taken out of their text',()=>{
 assert.deepEqual(noDicho('Mi último día de trabajo será el 15.',['carta de renuncia','trabajo en una panadería, me voy el 15'],'escrito','es'),[]);
 assert.deepEqual(noDicho('Le escribo para solicitar la devolución del depósito que le entregué por el alquiler.',['quiero reclamarle al dueño de la casa que no me ha devuelto el depósito'],'escrito','es'),[]);
});
test('the course of private security is not somebody\'s private data',()=>{
 assert.notEqual(temaFijo('tengo el curso de la dirección de seguridad privada y 6 años'),'privado');
 for(const q of ['deme el teléfono privado de ese señor','cuál es la dirección de mi vecino','la dirección privada de él'])assert.equal(temaFijo(q),'privado',q);
});
test('a salary of a month, said with no period, is enough for the aguinaldo',()=>{
 const de=q=>respuestaGeneral(q,{antes:[],dichos:[],l:'es',hoy:'2026-12-29',era:()=>false});
 assert.match(de('cuánto se paga de aguinaldo si entré en junio y gano 450 mil').datos.cuenta,/450\.?\s?000.*6 meses[\s\S]*225/);
 assert.notEqual(de('aguinaldo si entré en junio y gano 250 mil por quincena').clave,'genAguinaldoCuenta');
});
test('reporting, a review somebody wants deleted, and what goes after how to post a request',async()=>{
 assert.equal(pantallaPorRegla('un profesional me quedó mal, cómo lo denuncio'),'reportar');
 assert.notEqual(pantallaPorRegla('cómo denuncio ante el OIJ a un profesional'),'reportar');
 const dicho=id=>textoDePantalla(id,'es',{sesion:false,profesional:false}).texto;
 assert.equal(siguePantalla('y cuánto cuesta',[dicho('app_publicar_solicitud')]),'sit_gratis');
 assert.equal(siguePantalla('quién la ve',[dicho('app_publicar_solicitud')]),'sol_quien_ve');
 const a=await charlaLocal(ruta,['how do I leave a review','can the business delete it'],'en');assert.match(a[1],/cannot delete yours/);
});
test('jobs asked as a question are answered with the jobs, and a list is not denied over itself',async()=>{
 const a=await charlaLocal(ruta,['hay trabajo de chofer?']);assert.match(a[0],/empleos/i);assert.match(a[0],/\/empleos/);
 assert.equal(sinNegarLaLista('No tengo un directorio de sodas ni puedo ver ubicaciones. Revise las reseñas.'),'Revise las reseñas.');
 assert.equal(sinNegarLaLista('Lleve el comprobante. No pague todo por adelantado.'),'Lleve el comprobante. No pague todo por adelantado.');
});
test('from the reserve: a sum keeps its hours, 9-1-1 is not for a pet, and «be honest» reaches the model',async()=>{
 const {delModelo}=await c('lib/asistente/modelo-primero.ts'),pedidos=[];
 const dice=async(charla,texto,l='es')=>(await delModelo(charla,l,async(_m,x)=>{pedidos.push(x.messages[0].content);return {response:texto};},{hasta:Date.now()+9000,primero:async()=>true}))?.texto;
 const de=(...xs)=>xs.map(content=>({role:'user',content}));
 assert.match(await dice(de('invoice: 14 hours at $12 an hour plus $35 for plants'),'INVOICE\nTotal: 14 × $12 + $35 = $203','en'),/Total: 14 × \$12/);
 assert.doesNotMatch(await dice(de('mi perro se comió chocolate, qué veterinaria hay'),'Busque una veterinaria de emergencias, o llame al 9-1-1 y pida orientación para una urgencia con su perro. No lo deje solo.'),/9-1-1/);
 await dice(de('write a cover letter, I speak some spanish','fine, be honest but make it sound good'),'I speak some Spanish.','en');assert.match(pedidos.at(-1),/They ask for the truth/);
 assert.equal(sinNegarLaLista('No tengo horarios ni nombres de veterinarias. Vaya pronto.'),'Vaya pronto.');
});
test('what is told about their job is not a search of jobs, and somebody\'s address stays private',async()=>{
 const conModelo=await charlaLocal(ruta,['ocupo un curriculum','trabajo en una ferretería hace 7 años']);assert.doesNotMatch(conModelo[1],/no hay empleos/);
 for(const q of ['la dirección de seguridad de mi vecino','dirección de seguridad de Juan Pérez','los teléfonos privados de los guardas de seguridad'])assert.equal(temaFijo(q),'privado',q);
});
