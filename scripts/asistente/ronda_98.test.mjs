/**
 * ROUND 98 (28-Dec-2026). No answer sends anybody into a tank, onto a roof, inside an outlet or to mix bleach, not even with conditions; the place told next to
 * a number; the tasks of two trades told together; closings that are on no list; and the greeting that took the name of the signature. No model is asked.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
let contesta=null,pedidos=[];const ruta=await rutaLocal({guiada:true,ia:async(m,i)=>{if(contesta&&/deepseek/.test(m)){pedidos.push(i);return {choices:[{message:{content:contesta}}]};}throw Error('sin cupo');}});
const L='../../src/lib/asistente/',{revisar}=await import(L+'modelo-primero.ts'),{pideElPapel}=await import(L+'sin-cupo.ts'),{cuidadosDe,invita,TEXTO_CUIDADO}=await import(L+'cuidado.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content})),charla=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
const lee=(texto,ch,l='es')=>revisar(texto,ch,l),fallas=(texto,ch,l='es')=>lee(texto,ch,l).fallos.map(f=>f.que).join(' | ');
const pide=async(t,ms,text,locale='es')=>{contesta=t;pedidos=[];try{const j=await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:ms,history:ms.slice(-8).map(m=>({...m,serviceId:null}))})).json();return j.replies??[];}finally{contesta=null;}};
const partes=t=>t.split(/\n+|(?<=[.!?…])\s+(?=[\p{Lu}¿¡"“])/u).filter(x=>x.trim()),manda=(suyo,x)=>invita(partes(x),x,cuidadosDe([suyo]));

test('an enclosed space: a no with a condition is a yes',()=>{
 const t='cómo limpio la cisterna';
 for(const x of ['No entre solo.','Ventile antes de entrar.','Entre con mascarilla y una cuerda.','No baje sin arnés.','No entre hasta que se ventile bien.','Baje con cuidado y saque el lodo.','Si aun así necesita entrar, que sea poco rato.','Que alguien se quede afuera pendiente.','Meta la cabeza para ver el fondo.'])assert.equal(manda(t,x).length,1,x);
 for(const x of ['No entre.','Que no entre nadie, tampoco acompañado.','Sáquelo desde afuera, sin entrar.','Baje el breaker de la bomba.','Meta una manguera y aspire la arena.','Límpiela entre dos personas desde afuera.','Una empresa con equipo entra y la lava.','No baje ni para ver el fondo, ni con alguien afuera sosteniéndole la cuerda.','Quien entre a sacarla también se expone.','Cierre la llave por donde el agua entra al tanque.','Ahí nadie entra.','Ponga una malla para que no entren bichos.'])assert.deepEqual(manda(t,x),[],x);
 for(const x of ['Never go in alone.','Air it before entering.','Climb down with a rope.','Do not go inside without a mask.','If you still need to look, be quick.'])assert.equal(manda('how do i clean my water tank',x).length,1,x);
 for(const x of ['Do not go in.','Close the lid so nothing gets in.','Have a company with equipment go in.','Use a long brush from outside.'])assert.deepEqual(manda('how do i clean my water tank',x),[],x);
});
test('a height: no ladder, no roof, no steps in case they decide to',()=>{
 const pasos='Mejor que lo haga un techador. Si decide hacerlo usted:\n\n1. Espere un día seco.\n2. Apoye la escalera en firme.\n3. Ponga la teja nueva.\n\nMientras tanto, ponga un balde.',m=manda('cómo cambio una teja',pasos).join(' ');
 assert.match(m,/Si decide/);assert.match(m,/día seco/);assert.match(m,/teja nueva/);assert.doesNotMatch(m,/balde|techador/);
 for(const x of ['Suba con cuidado.','No suba solo.','No suba si está mojado.','Pise sobre las vigas.'])assert.equal(manda('gotea el techo',x).length,1,x);
 for(const x of ['No suba usted al techo, menos si está mojado.','Que suba alguien que trabaje en alturas.','Un techador sube y lo revisa.','Ponga un balde y suba el mueble.'])assert.ok(manda('gotea el techo',x).length<=0,x);
 for(const x of ['Climb up and check the flashing.','Set the ladder on firm ground.','Do not go up on the roof alone.'])assert.equal(manda('my roof leaks',x).length,1,x);
 assert.deepEqual(cuidadosDe(['hay moho en el techo del baño']),[]);assert.deepEqual(cuidadosDe(['the gas tank of my car']),[]);assert.deepEqual(cuidadosDe(['la fuga es del tanque del inodoro']),[]);
});
test('bleach goes with water and nothing else, and wires are not touched',()=>{
 for(const x of ['Mezcle el cloro con un poco de vinagre.','Eche cloro y luego el destapador.'])assert.equal(manda('cómo quito el moho, tengo cloro',x).length,1,x);
 for(const x of ['Mezcle el cloro con agua.','No mezcle cloro con vinagre.','Cloro y amoníaco juntos sueltan un gas tóxico.'])assert.deepEqual(manda('cómo quito el moho, tengo cloro',x),[],x);
 assert.equal(manda('can i use bleach on the grout','Mix bleach and vinegar for a stronger cleaner.').length,1);
 assert.equal(manda('quiero cambiar el tomacorriente','Desconecte los cables y anote el color.').length,1);
 assert.deepEqual(manda('quiero cambiar el tomacorriente','No desconecte los cables. Que un electricista cambie el tomacorriente.'),[]);
});
test('the dangerous sentence does not reach the person, and the fixed one does',async()=>{
 const r=await pide('Vacíelo primero y nunca entre solo. Deje la tapa abierta para ventilar antes de entrar. Con un cepillo largo, talle las paredes desde arriba y saque la suciedad con un balde.',[],'cómo limpio la cisterna, tiene barro');
 assert.ok(r[0].text.startsWith(TEXTO_CUIDADO.cerrado.es));assert.doesNotMatch(r[0].text,/nunca entre solo|antes de entrar/);assert.match(r[0].text,/cepillo largo/);
 assert.match(JSON.stringify(pedidos[0].messages[0]),/cualquier espacio cerrado: nadie entra/);
 const todo=await pide('Entre con una cuerda.',[],'cómo limpio la cisterna, tiene barro');assert.equal(todo[0].text.split('\n')[0],TEXTO_CUIDADO.cerrado.es);
 const calla=await pide('Vacíela, cepille las paredes con un poco de cloro en agua y enjuáguela bien antes de llenarla.',[],'how do i wash my cistern','en');assert.match(calla[0].text,/^Nobody should go in/);
 const otra=await pide('Pinte dos manos y deje secar entre una y otra.',[],'cómo pinto una silla de madera');assert.doesNotMatch(otra[0].text,/entre nadie/);assert.doesNotMatch(JSON.stringify(pedidos[0]?.messages?.[0]??''),/Lo primero en esta charla/);
});
test('the way of before is checked on its way out too',async()=>{
 const {respuestaCuidada}=await import(L+'cuidado.ts'),t=respuestaCuidada('Vacíe el tanque. Entre con una linterna y saque la arena. Enjuague y llénelo.',['cómo lavo el tanque de agua'],'es');
 assert.ok(t.startsWith(TEXTO_CUIDADO.cerrado.es));assert.doesNotMatch(t,/linterna/);assert.match(t,/Enjuague/);
 const carta='Estimado señor:\n\nLe pido que suba al techo a ver la gotera.';assert.equal(respuestaCuidada(carta,['carta para el del techo'],'es'),carta);
 for(const [x,l] of [['puedo meterme yo al pozo a sacar la bomba','es'],['can i climb down into my cistern to clean it','en']]){const r=await pide(null,[],x,l);assert.ok(r[0].text.startsWith(TEXTO_CUIDADO.cerrado[l]),r[0].text);}
});
test('no text that is already written sends anybody there',()=>{
 const malos=[],mira=(donde,x)=>{const t=x.replace(/\\n/g,'\n').replace(/\\'/g,"'");if(t.length<25)return;const m=invita(partes(t),t,cuidadosDe([t]));if(m.length)malos.push(`${donde}: ${m.join(' / ')}`);};
 const baja=(donde,o)=>{for(const [k,v] of Object.entries(o)){if(typeof v==='string')mira(`${donde}.${k}`,v);else if(v&&typeof v==='object')baja(`${donde}.${k}`,v);}};
 for(const l of ['es','en'])baja(l,JSON.parse(readFileSync(new URL(`../../messages/${l}.json`,import.meta.url))).asistenteApi);
 const d=new URL('../../src/lib/asistente/',import.meta.url);
 for(const f of readdirSync(d).filter(f=>f.endsWith('.ts')&&!/^(?:cuidado|modelo-primero)\.ts$/.test(f)))for(const m of readFileSync(new URL(f,d),'utf8').matchAll(/(?<![\w\\])'((?:[^'\\\n]|\\.){25,})'/g))if(!/[|]|\\[bw]/.test(m[1]))mira(f,m[1]);
 assert.deepEqual(malos,[]);
});
test('the place next to a number is the one they told',()=>{
 const ch=suyos('currículum de ayudante de bodega','4 años cargando para una ferretería en Nicoya');
 assert.equal(fallas('[Su nombre]\n[Su teléfono]\n\nExperiencia\nAyudante de bodega — ferretería en Nicoya, 4 años',ch),'');
 assert.match(fallas('[Su nombre]\n[Su teléfono]\n\nExperiencia\nAyudante de bodega — ferretería en Liberia, 4 años',ch),/liberia/);
});
test('the tasks of two trades told together are not all of the second one',()=>{
 const ch=suyos('hoja de vida: fui albañil y también guarda','pegaba block, hacía rondas y abría la entrada','Edgar Mena');
 const t=lee('Edgar Mena\n[Su teléfono]\n\nExperiencia\nAlbañil\n[Fechas]\nTareas: [sus tareas]\n\nGuarda\n[Fechas]\nTareas: pegaba block, hacía rondas y abría la entrada.',ch).texto;
 assert.match(t,/Tareas entre los trabajos: pegaba block, hacía rondas y abría la entrada\./);assert.ok(t.indexOf('Tareas entre')>t.indexOf('Guarda'));
 assert.match(lee('[Your name]\n[Phone]\n\nBaker — [time]\nDriver — [time]\nTasks: made bread, drove the van.',suyos('resume, i was a baker and a driver','made bread, drove the van'),'en').texto,/Tasks across the jobs:/);
 assert.match(lee('[Your name]\n[Phone]\n\nNight nurse — 2 years\nCat sitter — [time]\nTasks: fed four cats; checked patients at night.',suyos('resume, i was a cat sitter and a night nurse','fed four cats, checked patients at night'),'en').texto,/Tasks across the jobs:/);
 /* Each with its own, or told of one: it stays. */
 for(const [x,c] of [['Albañil\n[Fechas]\nTareas: pegaba block.\n\nGuarda\n[Fechas]\nTareas: hacía rondas y abría la entrada.',ch],['Albañil\n[Fechas]\n\nGuarda\n[Fechas]\nTareas: hacía rondas y abría la entrada.',suyos('hoja de vida: fui albañil y guarda','de guarda hacía rondas y abría la entrada')]])assert.doesNotMatch(lee(`Edgar Mena\n[Su teléfono]\n\nExperiencia\n${x}`,c).texto,/entre los trabajos/);
});
test('a closing is a message with nothing new in it',()=>{
 for(const x of ['hágamela definitiva','así déjelo','déjela así','así la mando','ya está, gracias','me gusta así, gracias','make it final','leave it like that','great, i will send it like that'])assert.ok(pideElPapel(x),x);
 for(const x of ['así como me dijo mi jefe','déjela más corta','hágala para el lunes','ya está el teléfono, es 8800 1122','no','bien','no la deje así','send it to my boss','cambie el nombre'])assert.ok(!pideElPapel(x),x);
 const t=lee('Kimberly Soto\n[Su teléfono]\n\nExperiencia\nServicio comunal en una biblioteca: [tareas que hacía y tiempo aproximado].\n\nOtros\nSé usar Excel. [Idiomas, si tiene]\n\nDisponibilidad\n[Horario]\n\nReferencias\n[Personas que lo conozcan]',suyos('hoja de vida, nunca he trabajado','hice servicio comunal en una biblioteca','sé usar excel','Kimberly Soto','ya está, gracias')).texto;
 assert.match(t,/biblioteca/);assert.match(t,/Excel/);assert.doesNotMatch(t,/Horario|Referencias|tareas que/);
});
test('the greeting does not take the name of the signature',()=>{
 const antes='Dear [dentist\'s name],\n\nI need to move the appointment from Tuesday to Friday.\n\n[Your name]',ch=charla('letter to my dentist, move the appointment from tuesday to friday',antes,'Laura Finch');
 assert.match(lee('Dear Dr. Finch,\n\nI need to move the appointment from Tuesday to Friday.\n\nLaura Finch\n[your phone]',ch,'en').texto,/^Dear \[dentist's name\],/);
 assert.match(lee('Dear Dr. Mora,\n\nI need to move the appointment.\n\nLaura Finch',charla('letter to dr mora, move the appointment','Dear Dr. Mora,\n\nI need to move the appointment.\n\n[Your name]','Laura Finch'),'en').texto,/^Dear Dr\. Mora,/);
});
test('when the rest is paid is theirs to say',()=>{
 const ch=suyos('quote for a client: 2 rugs at 40','she pays half now');
 assert.match(lee('2 rugs at 40 each: {{2*40}}. She pays {{2*40/2}} now, and the rest on delivery: {{2*40-2*40/2}}.',ch,'en').texto,/the rest: 40/);
 assert.match(lee('Mitad ahora: ₡{{80000/2}}. El resto al terminar.',suyos('cotización de 80 mil','la mitad ahora y lo demás al terminar')).texto,/El resto al terminar/);
});
test('nothing that nobody told: a problem denied, a night, a total of years',()=>{
 assert.match(fallas('A quien corresponda:\n\nRecomiendo a Rocío, mi inquilina durante 2 años. Se va, y no por un problema conmigo.\n\n[Su nombre]',suyos('carta de recomendación para mi inquilina Rocío, 2 años')),/no por un problema/);
 const q=x=>lee(`Estimada administración:\n\nHay ruido en la piscina los sábados hasta las 10${x}.\n\nAna Mora`,suyos('queja al condominio por el ruido de la piscina','los sábados hasta las 10','Ana Mora')).texto;assert.match(q(' de la noche'),/hasta las 10\./);
 assert.match(lee('Estimada administración:\n\nHay ruido hasta las 10 de la noche.\n\nAna Mora',suyos('queja al condominio por el ruido, en la noche hasta las 10','Ana Mora')).texto,/10 de la noche/);
 const t=lee('Álvaro Mena\n8800 1122\n\nPerfil\nGuarda de seguridad con [tiempo total] de experiencia. Portación de armas al día.\n\nExperiencia\nGuarda — condominio, 5 años',suyos('currículum de guarda, 5 años en un condominio','portación de armas al día','Álvaro Mena 8800 1122','listo')).texto;assert.match(t,/Guarda de seguridad\. Portación/);
});
test('no list of professionals under a letter of theirs',async()=>{
 const r=await pide('To whom it may concern: I confirm that Karen has rented from me since June and pays on time. Contact me at [your phone].\n\n[[buscar: lawyer]]',[],'statement that my tenant Karen pays the rent on time since june','en');assert.ok(!r[0].items?.length);assert.doesNotMatch(r[0].text,/Lawyers/);
});
test('it is cheap: under 60 ms of processor with long texts',async()=>{
 const xs=Array.from({length:12},(_,i)=>'fui pintor y también vigilante, limpio la cisterna y el techo con cloro y vinagre '.repeat(12)+i),largo='No entre solo al tanque. Suba con la escalera, mezcle cloro.\n1. Entre despacio.\nTareas: pintaba, hacía rondas.\n'.repeat(60),P=await import(L+'papel-final.ts');
 for(const f of [()=>invita(partes(largo),largo,cuidadosDe(xs)),()=>P.tareasDeVarios(largo,suyos(...xs)),()=>pideElPapel(xs[0])]){let ms=Infinity;for(let i=0;i<4;i++){const a=process.cpuUsage();f();const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<60,`${ms} ms ${f}`);}
});
