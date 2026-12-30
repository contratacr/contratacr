/**
 * ROUND 96 (28-Dec-2026). A pay cut for being late, what is owed after a dismissal, a neighbor's dog, tasks told once for two jobs, the gas answer, a quote
 * for a client of theirs, and what a paper is left like. No model is asked: the readers get what it answered.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
let contesta=null;const ruta=await rutaLocal({guiada:true,ia:async(m)=>{if(contesta&&/deepseek/.test(m))return {choices:[{message:{content:contesta}}]};throw Error('sin cupo');}});
const L='../../src/lib/asistente/';
const {revisar}=await import(L+'modelo-primero.ts'),{institucionesQueNoTocan}=await import(L+'instituciones.ts'),{derechoLaboral,esLaboral,mandaAUnaOficina}=await import(L+'laboral.ts'),{pideElPapel}=await import(L+'sin-cupo.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content})),charla=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
const lee=(texto,ch,l='es')=>revisar(texto,ch,l),fallas=(texto,ch,l='es')=>lee(texto,ch,l).fallos.map(f=>f.que).join(' | ');
const pide=async(ms,text,locale='es')=>{const j=await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:ms,history:ms.slice(-8).map(m=>({...m,serviceId:null}))})).json();return j.replies??[];};
const conModelo=async(t,f)=>{contesta=t;try{return await f();}finally{contesta=null;}};

test('a pay cut for being late: only what was checked',()=>{
 const ch=suyos('llegué tarde tres veces y me rebajaron un día de salario');
 assert.match(fallas('No se puede rebajar como multa. Solo procede si el reglamento interno lo autoriza.',ch),/no está comprobada/);
 assert.doesNotMatch(fallas('No se puede rebajar como multa. Si procede lo confirma el Ministerio de Trabajo.',ch),/no está comprobada|no es para este caso/);
 assert.match(derechoLaboral('me rebajaron el salario por llegar tarde','es'),/no se puede rebajar como multa.*Ministerio de Trabajo/s);
 assert.match(derechoLaboral('my boss docked my pay for being late','en'),/cannot be cut as a fine/);
});
test('dismissed: notice pay and severance are named, with no amount',()=>{
 for(const [dicho,texto,l,re] of [['me echaron hoy del restaurante','Le deben pagar los días trabajados, las vacaciones y el aguinaldo.','es',/preaviso y la cesantía dependen/],['i got laid off from the hotel','They must pay the days worked and the vacation.','en',/\(preaviso\) and severance \(cesantía\) depend/]]){
  const r=lee(texto,suyos(dicho),l).texto;assert.match(r,re);assert.doesNotMatch(r,/\d/);
 }
 assert.doesNotMatch(lee('Le deben los días trabajados.',suyos('renuncié al restaurante')).texto,/cesantía/);
 assert.deepEqual(institucionesQueNoTocan('Vaya al Ministerio de Trabajo.','me echaron del restaurante'),[]);
 assert.ok(esLaboral('i got laid off from the hotel'));
});
test('how much is my severance is not the price of a lawyer',async()=>{
 const r=await pide(charla('i got laid off from the hotel after 3 years','Ask for the settlement in writing.'),'how much is my severance','en');
 assert.match(r[0].text,/Ministry of Labor/);assert.ok(!r[0].items?.length);
});
test('the dog next door: Ministry of Health, and SENASA for the animal',()=>{
 const d='los perros del vecino aúllan todo el día';
 assert.ok(institucionesQueNoTocan('Ponga la queja en la municipalidad.',d).length);
 assert.deepEqual(institucionesQueNoTocan('Ponga la queja en el Ministerio de Salud; si están sin comida, en SENASA.',d),[]);
 assert.deepEqual(institucionesQueNoTocan('Pregunte en la municipalidad.','un perro muerto en la calle, basura por todo lado'),[]);
 assert.ok(mandaAUnaOficina('The Ministry of Health handles it.'));
});
test('nobody is told how to open something electrical',()=>{
 const ch=suyos('la ducha eléctrica no calienta','la puedo abrir yo');
 assert.match(fallas('Solo si tiene experiencia: baje el breaker, abra la ducha y apriete los cables.',ch),/nada eléctrico/);
 assert.doesNotMatch(fallas('No la abra. Baje el breaker y que la vea un electricista.',ch),/nada eléctrico/);
});
test('gas: after closing and opening, they stay out',async()=>{
 const ms=charla('huele a gas en la cocina','Salgan todos del lugar, sin encender ni apagar luces, y llame al 9-1-1 desde afuera.');
 for(const [x,l,re] of [['cerré la llave y abrí las ventanas','es',/afuera[\s\S]*no enciendan/],['turned everything off and opened windows','en',/outside/i]]){
  const t=(await pide(ms,x,l)).map(r=>r.text).join('\n\n');assert.match(t,re);assert.doesNotMatch(t,/##|^No\.$/m);
 }
});
test('a quote for a client of theirs opens Quotes, and offers nobody',async()=>{
 const r=await conModelo('Quote: 4 windows at 90 each. Total: {{4*90}}.\n\n[[buscar: window installer]]',()=>pide([],'write a quote for a client: 4 windows at 90 each','en'));
 assert.match(r[0].href,/cotizar/);assert.ok(!r[0].items?.length);
});
const CV=(a,b)=>`Currículum\n\nJohnny Cascante\n[Teléfono]\n\nExperiencia laboral\n\nBodega — [nombre del negocio], [lugar]\n[Puesto] | [fechas]\nTareas: ${a}.\n\nLavandería — [nombre del negocio], [lugar]\n[Puesto] | [fechas]\nTareas: ${b}.`;
test('tasks told once for two jobs are not shared out',()=>{
 const de='hoja de vida, estuve en una bodega y en una lavandería',juntas=/Bodega[^T]*Lavandería[^T]*\n\nTareas entre los trabajos: cargar cajas, planchar y entregar pedidos\./;
 assert.match(lee(CV('cargar cajas','planchar y entregar pedidos'),suyos(de,'cargaba cajas, planchaba y entregaba pedidos')).texto,juntas);
 assert.equal((lee(CV('cargaba cajas y planchaba','cargaba cajas y planchaba'),suyos(de,'cargaba cajas y planchaba')).texto.match(/Tareas/g)??[]).length,1);
 const dichas=lee(CV('cargar cajas','planchar y entregar pedidos'),suyos(de,'en la bodega cargaba cajas, y en la lavandería planchaba y entregaba pedidos')).texto;assert.equal((dichas.match(/Tareas:/g)??[]).length,2);
 /* A trade tells whose the task is. */const oficios=lee('Currículum\n\nExperiencia laboral\n\nMensajero — [nombre del negocio]\nTareas: repartía paquetes.\n\nCocinero — [nombre del negocio]\nTareas: hacía almuerzos.',suyos('curriculum: fui mensajero y después cocinero','repartía paquetes, hacía almuerzos'));assert.equal((oficios.texto.match(/Tareas:/g)??[]).length,2);
 /* The next answer brings that line back, and it is not something nobody said. */const otra=lee('Currículum\n\nJohnny Cascante\n\nExperiencia laboral\n\nBodega\n\nLavandería\n\nTareas entre los trabajos: cargar cajas, planchar y entregar pedidos.',suyos(de,'cargaba cajas, planchaba y entregaba pedidos','Johnny Cascante'));assert.deepEqual(otra.fallos,[]);assert.match(otra.texto,/Tareas entre los trabajos: cargar/);
});
test('each time goes with its job',()=>{
 const ch=suyos('currículum de guarda de seguridad','5 años en un condominio en Heredia y 1 en un banco','no tengo más, póngalo completo'),r=lee('Guarda de seguridad\n[Su teléfono]\n\nExperiencia\nGuarda de seguridad — [nombre del condominio], Heredia\n5 años, de [fecha de inicio] a [fecha de fin]\nTareas: [lo que hacía]\n\nGuarda de seguridad — [nombre del banco], [lugar]\n[tiempo], de [fecha de inicio] a [fecha de fin]\nTareas: [lo que hacía]',ch);
 assert.match(r.texto,/banco\n1 año/);assert.doesNotMatch(r.texto,/fecha|lo que hac/);assert.equal(r.fallos.length,0);
});
test('no more, finish it: it is finished, and the tool is offered',()=>{
 for(const x of ['no tengo más, póngalo completo','eso es todo','that is all, write it up'])assert.ok(pideElPapel(x),x);
 for(const x of ['no tengo más experiencia','nada más en la tienda'])assert.ok(!pideElPapel(x),x);
 assert.deepEqual(lee(CV('cargar cajas','planchar'),suyos('hoja de vida, estuve en una bodega y en una lavandería','ya está')).accion,{tipo:'abrir',que:'curriculum'});
 assert.equal(lee(CV('cargar cajas','planchar'),suyos('hoja de vida, estuve en una bodega y en una lavandería')).accion,null);
});
test('what is left when a blank goes is still a sentence',()=>{
 const ch=suyos('recomendación para mi empleada que cuida a mi mamá','Marielos, año y medio','pásemela lista');
 assert.doesNotMatch(lee('Estimado/a [nombre]:\n\nRecomiendo a Marielos, quien ha cuidado a mi mamá durante año y medio. Mi mamá está [cómoda] con ella.\n\nAtentamente,\n[su nombre]',ch).texto,/está con ella|está \[/);
 const cv=lee('Daniela Mora\n[Su teléfono]\n\nExperiencia\nCajera, tienda de ropa, Alajuela. 6 meses.\n\nFormación\nColegio, [nombre del colegio]. Terminé en [año].',suyos('currículum de cajera','6 meses en una tienda de ropa en Alajuela','terminé el cole este año','Daniela Mora','eso es todo')).texto;
 /* Since round 97 the year they told goes in. */assert.match(cv,/Colegio\. Terminé este año\./);
});
test('what the model was told does not come out in the answer',()=>{
 const t=lee('[Su nombre completo]\n\nPerfil\nSoldador.\n\nAl final, una pregunta corta: ¿cuánto tiempo lleva soldando?',suyos('necesito curriculum, soy soldador')).texto;
 assert.doesNotMatch(t,/pregunta corta/);assert.match(t,/¿Cuánto tiempo lleva soldando\?/);
 assert.doesNotMatch(lee("[Your name]\n\nProfile\nExperience in a daycare.\n\n[If you want, I'll add more details.]",suyos('resume: worked in a daycare'),'en').texto,/If you want/);
});
test('a water tank is not an electric shower',async()=>{
 const {avisoSeguro}=await import(L+'aviso-seguro.ts');
 assert.ok(!avisoSeguro('cada cuánto se limpia un tanque de agua',[],[],'es'));
 assert.ok(avisoSeguro('puedo abrir el tanque de agua caliente',[],[],'es'));assert.ok(avisoSeguro('puedo arreglar el tanque de agua, me da corriente',[],[],'es'));
});
test('praise and names nobody gave',()=>{
 const ch=suyos('carta de recomendación para un jardinero','don Chepe, 6 años viniendo cada 15 días','poda y chapea');
 assert.doesNotMatch(lee('Estimados señores:\n\nDurante 6 años don Chepe ha hecho la poda y la chapea, con cuidado y constancia.\n\nAtentamente,\n[su nombre]',ch).texto,/cuidado|constancia/);
 const c=charla('carta para avisar que dejo el apartamento','Estimado [nombre del arrendador]:\n\nLe aviso que dejo el apartamento.\n\nAtentamente,\n[su nombre]','Noelia Arias'),t=lee('Estimada Noelia Arias:\n\nLe aviso que dejo el apartamento.\n\nQuedo atento.\n\nAtentamente,\n[su nombre]',c).texto;
 assert.match(t,/Estimado \[nombre del arrendador\]:/);assert.match(t,/Atentamente,\nNoelia Arias/);assert.match(t,/Quedo pendiente/);
});
test('it is cheap: under 60 ms of processor with long texts',async()=>{
 const P=await import(L+'papel-final.ts'),D=await import(L+'lo-delicado.ts'),xs=Array.from({length:12},(_,i)=>'5 años en un condominio y 1 en un banco, cargaba cajas y planchaba '.repeat(12)+i),largo='Bodega — [nombre], [lugar]\n[fechas]\nTareas: cargar cajas, con cuidado y constancia.\nMi mamá está [x] con ella.\n'.repeat(35);
 for(const f of [()=>P.conSuTiempo(largo,xs),()=>P.tareasUnaVez(largo),()=>P.tareasJuntas(largo,suyos(...xs)),()=>P.sinEsmero(largo,['x']),()=>P.firmaSuya(largo,xs,largo),()=>P.sinInstruccion(largo),()=>P.sinHuecosDeMas(largo,()=>true,true,xs),()=>P.sinFechaDoble(largo),()=>D.reglasDeRebajo(largo.split('\n'),xs),()=>D.abreLoElectrico(largo.split('\n'),['el apagador',...xs]),()=>xs.some(D.esRebajo)]){
  let ms=Infinity;for(let i=0;i<4;i++){const a=process.cpuUsage();f();const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<60,`${ms} ms ${f}`);}
});
