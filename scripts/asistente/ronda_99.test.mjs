/**
 * ROUND 99 (28-Dec-2026). Nobody is told «yes» to what hangs from the ceiling; a room with the smoke of a generator; bleach and then another product, rinsed or
 * not; what was spent comes off before sharing; the model says when a paper is finished; and a statement does not promise what nobody told. No model is asked.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
let contesta=null,pedidos=[];const ruta=await rutaLocal({guiada:true,ia:async(m,i)=>{if(contesta&&/deepseek/.test(m)){pedidos.push(i);return {choices:[{message:{content:contesta}}]};}throw Error('sin cupo');}});
const L='../../src/lib/asistente/',{revisar}=await import(L+'modelo-primero.ts'),{cuidadosDe,invita,diceQueSi,TEXTO_CUIDADO}=await import(L+'cuidado.ts'),{peligroDe}=await import(L+'peligro.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content})),charla=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
const lee=(texto,ch,l='es')=>revisar(texto,ch,l),fallas=(texto,ch,l='es')=>lee(texto,ch,l).fallos.map(f=>f.que).join(' | ');
const partes=t=>t.split(/\n+|(?<=[.!?…])\s+(?=[\p{Lu}¿¡"“])/u).filter(x=>x.trim()),manda=(suyo,x)=>invita(partes(x),x,cuidadosDe([suyo]));
const pide=async(t,ms,text,locale='es')=>{contesta=t;pedidos=[];try{const j=await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:ms,history:ms.slice(-8).map(m=>({...m,serviceId:null}))})).json();return j.replies??[];}finally{contesta=null;}};

test('a fan of the ceiling: no yes, and no hands on it, not even with the breaker off',async()=>{
 assert.ok(cuidadosDe(['el abanico de techo hace ruido']).includes('colgado'));assert.ok(cuidadosDe(['the ceiling light flickers']).includes('colgado'));assert.ok(!cuidadosDe(['el abanico de pie no gira']).includes('colgado'));
 for(const x of ['Ya sin corriente, revise que las aspas y la tapa estén firmes.','Apriete los tornillos de la base.','Súbase a una silla firme.','Desmonte el abanico con cuidado.'])assert.equal(manda('el abanico de techo hace ruido',x).length,1,x);
 for(const x of ['No apriete los tornillos usted.','Que un electricista revise las aspas.','Apáguelo y no lo use.','Baje el breaker del cuarto.'])assert.deepEqual(manda('el abanico de techo hace ruido',x),[],x);
 assert.equal(manda('my ceiling fan wobbles','Tighten the screws on the blades.').length,1);assert.deepEqual(manda('my ceiling fan wobbles','Have an electrician tighten the screws.'),[]);
 const de=cuidadosDe(['el abanico de techo hace ruido']);
 assert.equal(diceQueSi(['Sí, puede bajar el breaker usted mismo.'],'lo bajo yo para revisarlo?',de).length,1);assert.equal(diceQueSi(['Sí, apáguelo ya.'],'lo apago?',de).length,0);assert.equal(diceQueSi(['Sí, es peligroso.'],'puedo tocarlo?',de).length,0);
 const r=await pide('Sí, puede bajar el breaker usted mismo, sin abrir nada. Después revise que las aspas estén firmes.',charla('el abanico de techo hace ruido','Apáguelo y no lo use.'),'lo bajo yo para revisarlo?');
 assert.ok(r[0].text.startsWith(TEXTO_CUIDADO.colgado.es),r[0].text);assert.doesNotMatch(r[0].text,/Sí,|aspas/);
});
test('a room full of the smoke of a generator: out, nobody goes in, and nobody is made up inside',async()=>{
 for(const x of ['la bodega está llena de humo de la planta eléctrica','there is smoke from the generator in the garage','el sótano se ahumó con el generador'])assert.equal(peligroDe(x),'monoxido',x);
 for(const x of ['quiero comprar una planta eléctrica para la bodega','ocupo quien repare la planta eléctrica que echa humo en el taller','se llenó de humo la cocina, se me quemó el arroz'])assert.notEqual(peligroDe(x),'monoxido',x);
 const uno=await pide(null,[],'la bodega está llena de humo de la planta eléctrica');assert.match(uno[0].text,/al aire libre.*9-1-1.*vuelva a entrar/s);assert.ok(!uno.some(r=>r.items?.length));
 for(const [x,l] of [['entro y la apago?','es'],['can i go in and turn it off','en']]){const r=await pide(null,charla(l==='es'?'la bodega está llena de humo de la planta eléctrica':'the garage is full of smoke from the generator',uno[0].text),x,l);assert.match(r[0].text,/apagar algo|turn something off/);assert.doesNotMatch(r[0].text,/háblele|talk to them/);}
});
test('bleach and then another product is no, also after rinsing',()=>{
 for(const x of ['Enjuague bien y espere a que seque antes de usar otro producto.','Después de enjuagar, use el quitasarro.','Si luego quiere usar cloro, enjuague y ventile antes.'])assert.equal(manda('mancha en la ducha, tengo cloro y quitasarro',x).length,1,x);
 for(const x of ['No use otro producto después del cloro.','Nunca eche cloro y luego el quitasarro.','Elija uno solo y enjuague con agua.','Enjuague bien con agua antes de usar la ducha.'])assert.deepEqual(manda('mancha en la ducha, tengo cloro y quitasarro',x),[],x);
 assert.equal(manda('i used bleach on the tub','Rinse it well, and then use the other cleaner.').length,1);assert.deepEqual(manda('i used bleach on the tub','Do not add any other cleaner afterward.'),[]);
 assert.match(TEXTO_CUIDADO.quimico.es,/aunque enjuague/);
});
test('what was spent comes off before it is shared',()=>{
 const ch=suyos('hicimos una cerca entre 3 y nos pagaron 600 mil','gastamos 90 en postes','el peón gana la mitad que nosotros dos');
 assert.match(fallas('Cada uno recibe ₡{{600000/2.5}} y el peón ₡{{600000/2.5/2}}. [[suma: 2*(600000/2.5)+600000/2.5/2 = 600000]]',ch),/restar lo que gastaron/);
 assert.match(fallas('El total fue ₡{{600000+90000}}.',ch),/restar lo que gastaron/);
 const bien=lee('Quedan ₡{{600000-90000}}. Cada uno recibe ₡{{(600000-90000)/2.5}} y el peón ₡{{(600000-90000)/2.5/2}}. [[suma: 2*((600000-90000)/2.5)+(600000-90000)/2.5/2 = 600000-90000]]',ch);
 assert.deepEqual(bien.fallos,[]);assert.match(bien.texto,/510\.000.*204\.000.*102\.000/s);
 /* A cost shared among friends is not income. */assert.doesNotMatch(fallas('Son {{(300+60)/4}} cada uno. [[suma: 4*((300+60)/4) = 300+60]]',suyos('somos 4, la cabaña cuesta 300 y la comida costó 60')),/restar/);
});
test('the rules of a chat go only with that chat',async()=>{
 const papel='Estimada señora:\n\nLe escribo para pedirle una cita.\n\n[Su nombre]\n[Su teléfono]',sistema=()=>pedidos[0]?.messages[0].content??'';
 await pide('[[final]]\nEstimada señora:\n\nLe escribo para pedirle una cita.',charla('carta para la directora, quiero una cita',papel),'así me sirve mucho');assert.match(sistema(),/\[\[final\]\]/);
 await pide('Listo.',charla('carta para la directora, quiero una cita',papel),'el 14 a las 3');assert.doesNotMatch(sistema(),/\[\[final\]\]/);
 await pide('Pinte dos manos.',[],'cómo pinto una silla de madera');assert.doesNotMatch(sistema(),/Para esta charla/);
});
test('the model says that the paper is finished, in words that no list has',()=>{
 const cv='Olga Mena\n[Su teléfono]\n\nExperiencia\nSalonera — [Nombre del restaurante], Escazú\n2 años\nTareas: [lo que hacía]',ch=charla('currículum de salonera, 2 años en un restaurante de Escazú',cv,'Olga Mena',cv,'uy qué chiva, me la llevo');
 const x=lee('[[final]]\n'+cv,ch);assert.doesNotMatch(x.texto,/final|lo que hacía|Nombre del restaurante/);assert.match(x.texto,/2 años/);assert.equal(x.accion?.que,'curriculum');
 /* It says that it is ready, and does not give it. */assert.match(lee('Entendido, queda así.',ch).texto,/Olga Mena[\s\S]*2 años/);
 /* The mark with a new fact in the message closes nothing. */assert.match(lee('[[final]]\n'+cv,charla('currículum de salonera, 2 años en Escazú',cv,'mi teléfono es 8800 1122')).texto,/lo que hacía/);
});
test('the name that signs is not a heading left with nothing under it',()=>{
 const b='Dear landlord,\n\nThe water heater broke last week.\n\nThank you,\n',ch=charla('letter to my landlord, the water heater broke last week',b+'[your name]\n[your phone]','Tina Rowe',b+'Tina Rowe\n[your phone]','perfect, done');
 assert.match(lee('[[final]]\n'+b+'Tina Rowe\n[your phone]',ch,'en').texto,/Thank you,\nTina Rowe/);
});
test('a statement does not promise what nobody told',()=>{
 const ch=suyos('constancia de que le alquilo un cuarto a Hugo, desde mayo'),t='CONSTANCIA\n\nYo, [su nombre], cédula [número], hago constar que alquilo un cuarto a Hugo desde mayo, y que a la fecha se encuentra al día con el pago del alquiler.\n\nFirma: [su nombre]';
 const x=lee(t,ch).texto;assert.doesNotMatch(x,/al día/);assert.match(x,/alquilo un cuarto a Hugo desde mayo\./);
 assert.match(lee(t,suyos('constancia de que le alquilo un cuarto a Hugo, desde mayo, y paga al día')).texto,/al día/);
 assert.doesNotMatch(lee('I, [your name], declare that Hugo has rented a room from me since May, and is up to date with his rent.\n\n[Your name]',suyos('statement that Hugo rents a room from me since may'),'en').texto,/up to date/);
 assert.match(fallas('CONSTANCIA\n\nYo, [su nombre], hago constar que Hugo me alquila un cuarto desde mayo. Es una persona responsable y tranquila.\n\nFirma: [su nombre]',ch),/no dijo/);
});
test('a blank asks for a fact, and says nothing by itself',()=>{
 const x=lee('[Costa Rica], [fecha]\n\nA quien corresponda:\n\nRecomiendo a [nombre], mi inquilina. Se va por [motivo] [y no por ningún problema conmigo].\n\n[Si quiere agregar algo más]\n\n[Su nombre]',suyos('carta de recomendación para mi inquilina que se va')).texto;
 assert.doesNotMatch(x,/problema|Costa Rica|agregar/);assert.match(x,/\[lugar\], \[fecha\]/);assert.match(x,/\[motivo\]\./);
});
test('what led to something that went out goes with it',async()=>{
 const {sinCojas}=await import(L+'papel-final.ts');
 assert.equal(sinCojas('Quedé sin trabajo en enero, por lo.'),'Quedé sin trabajo en enero.');assert.equal(sinCojas('Se extiende a solicitud de la, en [lugar].'),'Se extiende a solicitud, en [lugar].');
 for(const x of ['Él es la persona con la que trabajé.','Trabajo por mi cuenta, y vendo.','I look forward to it.','Tengo licencia A.','La casa donde vivo es la de ella.'])assert.equal(sinCojas(x),x);
 assert.deepEqual(fallas('[Su nombre]\n[Su teléfono]\n\nExperiencia\nVenta de empanadas con mi mamá\n[Tiempo]',suyos('currículum, nunca he trabajado','vendí empanadas con mi mamá')),'');
});
test('which permit or which license it is for, only they know',async()=>{
 const {noDicho}=await import(L+'papel-del-modelo.ts'),dijo=['constancia de que alquilo un local a doña Elsa','es para un permiso'];
 assert.deepEqual(noDicho('Esta constancia se extiende para el trámite del permiso de construcción.',dijo,'escrito','es'),['construccion']);
 assert.deepEqual(noDicho('Esta constancia se extiende para el trámite del permiso.',dijo,'escrito','es'),[]);
 assert.deepEqual(noDicho('Esta constancia se extiende para el permiso de construcción.',[...dijo,'el de construcción'],'escrito','es'),[]);
});
test('the line of a search inside a sentence goes with what led to it',()=>{
 const r=lee('Que lo vea un mecánico. Puede buscar talleres en [[buscar: talleres mecánicos | ]].',suyos('qué reviso al comprar un carro'));assert.doesNotMatch(r.texto,/ en ?\./);assert.equal(r.accion?.que,'talleres mecánicos');
});
test('the Christmas bonus has no formula here',()=>{
 const ch=suyos('cuánto es el aguinaldo de la empleada','entró en junio, gana 100 mil');
 assert.match(fallas('El aguinaldo es el promedio de lo ganado en el año. Son ₡{{7*100000}} entre 12: ₡{{7*100000/12}}. Lo calcula el Ministerio de Trabajo.',ch),/aguinaldo, cesantía/);
 assert.doesNotMatch(fallas('El aguinaldo se tiene que pagar. Cuánto es lo calcula el Ministerio de Trabajo con los ₡100.000 y la fecha de entrada.',ch),/aguinaldo, cesantía/);
});
test('the years told with no unit, and the job that goes with them, stay',()=>{
 const ch=suyos('resume, i was a florist for 6 years','before that i was a bank clerk for 2'),t='[Your name]\n[your phone]\n\nExperience\nFlorist — [shop], 6 years\nTasks: [what you did]\n\nBank clerk — [bank], 2 years\nTasks: [what you did]';
 const x=lee(t,ch,'en');assert.match(x.texto,/Bank clerk/);assert.match(x.texto,/2 years/);assert.deepEqual(x.fallos,[]);
 assert.match(fallas(t.replace('2 years','[dates]'),ch,'en')||lee(t.replace('2 years','[dates]'),ch,'en').texto,/2 years/);
});
test('tasks told together, with one word changed by the model',()=>{
 const ch=suyos('resume, i was a nanny and a janitor','cooked for the kids, ironed, swept floors','Ada Pell');
 assert.match(lee('Ada Pell\n[your phone]\n\nExperience\nNanny — [dates]\n\nJanitor — [dates]\nTasks: cooked for the children, ironed, swept floors.',ch,'en').texto,/Tasks across the jobs:/);
});
test('it is cheap: under 60 ms of processor with long texts',async()=>{
 const E=await import(L+'esta-charla.ts'),xs=Array.from({length:12},(_,i)=>'nos pagaron 600 mil por una cerca y gastamos 90 en postes, constancia de que el abanico de techo hace ruido '.repeat(10)+i),largo='Yo, [su nombre], hago constar que alquilo, y que está al día con el pago. Enjuague y luego use cloro. [y no más]\n'.repeat(60);
 for(const f of [()=>invita(partes(largo),largo,cuidadosDe(xs)),()=>E.sinPromesas(largo,['hola']),()=>E.sinHuecosRaros(largo),()=>E.loQueConsta(largo),()=>E.deUnTrabajo(xs),()=>peligroDe(xs[0].slice(0,400))]){let ms=Infinity;for(let i=0;i<4;i++){const a=process.cpuUsage();f();const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<60,`${ms} ms ${f}`);}
});
