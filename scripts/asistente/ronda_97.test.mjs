/**
 * ROUND 97 (28-Dec-2026). What they told and the resume lost, blanks left in a finished letter, bare thousands in a sum, damaged furniture, how often something
 * is done, and a short message ready to send. No model is asked: the readers get what it answered.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {rutaLocal} from './_ruta-local.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_ORDEN:'1',ASISTENTE_PRIMERO_POR_MINUTO:'20'});
let contesta=null;const ruta=await rutaLocal({guiada:true,ia:async(m)=>{if(contesta&&/deepseek/.test(m))return {choices:[{message:{content:contesta}}]};throw Error('sin cupo');}});
const L='../../src/lib/asistente/',{revisar}=await import(L+'modelo-primero.ts'),{pideElPapel}=await import(L+'sin-cupo.ts');
const suyos=(...xs)=>xs.map(content=>({role:'user',content})),charla=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
const lee=(texto,ch,l='es')=>revisar(texto,ch,l),fallas=(texto,ch,l='es')=>lee(texto,ch,l).fallos.map(f=>f.que).join(' | ');
const pide=async(t,ms,text,locale='es')=>{contesta=t;try{const j=await(await ruta.pedir({action:'propose',text,locale,platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},charla:ms,history:ms.slice(-8).map(m=>({...m,serviceId:null}))})).json();return j.replies??[];}finally{contesta=null;}};

test('the time of the second job is not lost',()=>{
 const ch=suyos('cv: fui niñera y cajera','2 años de niñera y 1 de cajera'),cv='[Su nombre]\n[Su teléfono]\n\nExperiencia\nNiñera — [lugar], 2 años\nTareas: [sus tareas]\n\nCajera — [negocio], 1 año\nTareas: [sus tareas]';
 assert.equal(fallas(cv,ch),'');assert.match(lee(cv,ch).texto,/Cajera — \[negocio\], 1 año/);
});
test('the time told goes in the line of its job',()=>{
 const t=lee('Nadia Holt\n[Phone]\n\nProfile\nBarista, taking night classes.\n\nExperience\nBarista — [business]\nTasks: [what you did]\n\nEducation\nAccounting, night classes.',suyos('resume for a front desk job','i was a barista for 2 years','taking night classes in accounting','Nadia Holt'),'en').texto;
 assert.match(t,/Barista — \[business\], 2 years/);
});
test('a bit of French is not French',()=>{
 const ch=suyos('resume, barista for 2 years','i speak spanish and a bit of french');
 assert.match(lee('[Your name]\n[Phone]\n\nExperience\nBarista, 2 years\n\nLanguages\nSpanish; French.',ch,'en').texto,/Spanish; French \(a bit\)\./);
 assert.doesNotMatch(lee('[Your name]\n[Phone]\n\nExperience\nBarista, 2 years\n\nLanguages\nSpanish, a bit of French.',ch,'en').texto,/\(a bit\)/);
});
test('the year they finished school is the one they told',()=>assert.match(lee('[Su nombre]\n[Su teléfono]\n\nExperiencia\nCajera, 6 meses\n\nFormación\nColegio. Terminé en [año].',suyos('currículum de cajera, 6 meses','terminé el cole este año')).texto,/Terminé este año\./));
test('their name goes on top, and no name is made up',()=>{
 const t=lee('[Su nombre]\n[Su teléfono]\n\nExperiencia\nCuidé a un señor mayor, 3 años\n\nReferencias\nXinia Alpízar, [teléfono].',suyos('cv, cuidé a un señor mayor 3 años','Xinia Alpízar')).texto;
 assert.match(t,/^Xinia Alpízar\n/);assert.doesNotMatch(t,/Referencias/);
 assert.match(lee('María [apellidos]\n[su teléfono]\n\nBusco trabajo de cajera.\n\nExperiencia\n[lugar]: [tiempo]',suyos('currículum de cajera')).texto,/^\[Su nombre\]/);
});
test('finished: no blanks that were never asked for',()=>{
 for(const x of ['la carta final','terminado','eso sería todo','cerrado, démelo'])assert.ok(pideElPapel(x),x);
 for(const x of ['a final de mes','no tengo más experiencia'])assert.ok(!pideElPapel(x),x);
 const t=lee('[fecha]\n\nSeñores\n[Banco]\nEstimados señores:\n\nLes pido cambiar la fecha de pago de mi préstamo del día 25 al 30, que es cuando me pagan, a partir de [mes de inicio].\n\nAtentamente,\nHellen Solano\n[cédula]\n[teléfono]\n[correo]',suyos('carta para el banco, que me cambien la fecha de pago del préstamo','me pagan el 30 y la cuota es el 25','Hellen Solano','pásemela ya')).texto;
 assert.doesNotMatch(t,/\[|a partir/);assert.match(t,/^Estimados señores:/);assert.match(t,/25 al 30, que es cuando me pagan\./);assert.match(t,/Hellen Solano$/);
 assert.doesNotMatch(lee('Estimados señores:\n\nLes pido cambiar la cuota del 25 al 30, porque en esa fecha [motivo].\n\nAtentamente,\nHellen Solano',suyos('carta para el banco, cambiar la cuota del 25 al 30','Hellen Solano','pásemela ya')).texto,/porque|\[/);
 assert.match(lee('Estimada [nombre de su jefa]:\n\nLe pido cambiar mi día libre del martes al domingo.\n\nAtentamente,\n[su nombre]\n[teléfono]',suyos('carta para mi jefa, cambiar mi día libre del martes al domingo','la carta final')).texto,/^Estimada jefa:[\s\S]*\[su nombre\]$/);
 assert.doesNotMatch(lee('Nadia Holt\n[Phone]\n\nExperience\nBarista, 2 years\n\nReferences: [names and phone numbers]',suyos('resume, barista for 2 years','Nadia Holt',"that's it"),'en').texto,/References/);
});
test('under a letter, who they are is for the letter',async()=>{
 const carta='Estimada jefa:\n\nLe pido cambiar mi día libre del martes al domingo.\n\nAtentamente,\n[nombre]\n[teléfono]',r=await pide(carta.replace('[nombre]','Greivin, de la cocina'),charla('carta para mi jefa, quiero cambiar mi día libre del martes al domingo',carta),'soy Greivin de la cocina');
 assert.match(r[0].text,/Greivin, de la cocina/);
});
test('45 en pintura, of 180 mil, is 45 mil',()=>{
 const ch=suyos('hice un trabajo de 180 mil','se me fueron 45 en pintura','y le doy 25 al muchacho');
 assert.equal(fallas('Le quedan ₡{{180000-45000-25000}}.',ch),'');assert.match(lee('Le quedan ₡{{180000-45000-25000}}.',ch).texto,/₡110\.000/);
 assert.match(lee('Le quedaron: 180000 - 45000 - 25000 = ₡{{180000-45000-25000}}.',ch).texto,/180\.000 - 45\.000 - 25\.000 = ₡110\.000/);
 assert.match(fallas('Le quedan ₡{{180000-45-25}}.',ch),/45 son 45000/);
 assert.match(fallas('Le quedan ₡{{180000-60000}}.',ch),/60000 no lo dijo/);
 assert.equal(fallas('That leaves {{600-140-90}}.',suyos('i charged 600','spent 140 on wood, paid my helper 90'),'en'),'');
 assert.equal(fallas('Total: ₡{{3*12000+5000}}.',suyos('3 sillas a 12 mil','más 5 mil de flete')),'');
});
test('nobody is asked for the numbers of a sum that there is not',()=>{
 const ch=suyos('se quedó pegado un tornillo, no sale');
 assert.equal(fallas('Aplique aceite penetrante (o WD-40) y espere un rato antes de girarlo.',ch),'');
 assert.ok(lee('Aplique aceite. Use una broca de 40 para sacarlo.',ch).fallos.every(f=>f.monto===undefined&&f.trozos?.length));
});
test('damaged furniture: the claim or the repair, and no shops',async()=>{
 const reclamo=await pide('Pídale por escrito a quien se la vendió que la cambie. Si no responde, reclame en el MEIC.\n\n[[buscar: muebles]]',[],'me trajeron la mesa con una pata quebrada');
 assert.ok(!reclamo[0].items?.length);assert.doesNotMatch(JSON.stringify(reclamo[0].followUps),/[Mm]uebler/);
 const suyo=await pide('Un tapicero le dice si se puede disimular.\n\n[[buscar: muebles]]',[],'mi gato rayó el sillón de cuero');
 assert.ok(!suyo[0].items?.length);assert.match(JSON.stringify(suyo[0].followUps),/[Tt]apicer/);
});
test('how often: no interval from memory, in figures or in words',()=>{
 const ch=suyos('cada cuánto hay que limpiar el filtro del aire');
 for(const x of ['Se hace una vez al año.','Revíselo cada mes.','Límpielo cada dos o tres semanas.','Hágalo cada pocas semanas.'])assert.match(fallas(`${x} Mire si tiene polvo.`,ch),/ningún plazo/,x);
 assert.match(fallas('Pump it every three to five years.',suyos('how often should i pump my septic tank'),'en'),/ningún plazo/);
 assert.equal(fallas('Mire si tiene polvo. El plazo lo da el manual o quien lo instaló.',ch),'');
 assert.equal(fallas('Si llueve cada semana, revíselo.',suyos('cada cuánto se limpia la canoa','llueve cada semana')),'');
});
test('a short message goes ready to send',async()=>{
 const t=lee('Buenas tardes, [nombre del dueño]. Le escribo para avisarle que el viernes le pago. [hora aproximada] Gracias. [Su nombre]',suyos('un mensajito para el dueño del local, que le pago el viernes')).texto;
 assert.doesNotMatch(t,/\[/);assert.match(t,/el viernes le pago/);
 assert.match(lee('Buenas tardes. [nombre de su hijo] no lleva la tarea hoy.',suyos('un mensaje para la profesora, que mi hijo no lleva la tarea hoy')).texto,/\[nombre de su hijo\]/);
 const r=await pide('Buenas, mañana paso por la moto.\n\n[[buscar: mecánica de motos]]',[],'dígale al del taller que paso por la moto mañana');assert.ok(!r[0].items?.length);
});
test('a complaint with its greeting is a paper: nothing that nobody said',()=>assert.match(fallas('Estimada administración:\n\nMe quejo del ruido de la piscina los domingos. El ruido me impide descansar y afecta la tranquilidad de mi casa.\n\nMarcela Vega',suyos('queja al condominio por el ruido de la piscina','es los domingos','Marcela Vega')),/descansar/));
test('it is cheap: under 60 ms of processor with long texts',async()=>{
 const P=await import(L+'nada-se-pierde.ts'),xs=Array.from({length:12},(_,i)=>'5 años de guarda en un condominio y 1 de cajero, un poco de francés, 180 mil y 45 '.repeat(12)+i),largo='Experiencia\nGuarda — [nombre], [lugar]\n[fechas]\nTareas: francés, a partir de [fecha].\n\nEstimada [nombre de su jefa]:\nRevíselo cada dos o tres semanas.\n'.repeat(35);
 for(const f of [()=>xs.map(P.conSuUnidad),()=>P.sueltosEnMiles(xs,180000),()=>P.conSuNivel(largo,xs),()=>P.conSuAno(largo,xs),()=>P.tiempoDeSuTrabajo(largo,xs),()=>P.saludoSinHueco(largo,'es'),()=>P.sinSuEntrada(largo,()=>true),()=>P.frecuenciasDeMemoria(largo.split('\n'),['cada cuánto',...xs]),()=>P.danoDeMueble(xs),()=>P.conSuNombre(largo,['Ana Mora',...xs],largo),()=>P.sinNombreAjeno(largo,xs,()=>true,'es'),()=>P.esMensaje(xs)]){
  let ms=Infinity;for(let i=0;i<4;i++){const a=process.cpuUsage();f();const d=process.cpuUsage(a);ms=Math.min(ms,(d.user+d.system)/1000);}assert.ok(ms<60,`${ms} ms ${f}`);}
});
