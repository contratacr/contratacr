// Round 126: from one matter to another and back, short notes with no verb, and the resume whose model answer came cut or did not come. No model: it is simulated here.
import test from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:'',ASISTENTE_PRIMERO_POR_MINUTO:'60'});
delete process.env.ASISTENTE_ORDEN;
const {cargar}=await import('./_carga.mjs'),raiz=new URL('../../',import.meta.url),c=f=>cargar(raiz,{})(`lib/asistente/${f}`);
const {volverA,sumaSola,productoSolo,ponerFecha}=await c('volver-al-papel.ts'),{documentoEnCurso,completarCortado}=await c('documento-en-curso.ts');
const {rutaLocal}=await import('./_ruta-local.mjs'),{charlaLocal}=await import('./_charla-local.mjs');
const ruta=await rutaLocal({guiada:true}),con=async(orden,f)=>{if(orden)process.env.ASISTENTE_ORDEN=orden;else delete process.env.ASISTENTE_ORDEN;try{return await f();}finally{delete process.env.ASISTENTE_ORDEN;}};
const enLosDos=async f=>{for(const orden of ['','1'])await con(orden,()=>f(async(t,l='es')=>(await charlaLocal(ruta,t,l)).at(-1),orden?'on':'off'));};

test('a note with no verb is the note, and not a search',async()=>enLosDos(async(di,o)=>{
 for(const [t,re] of [['mensaje para el dueño, hay una gotera',/hay una gotera\. Gracias/],['nota para la maestra: mi hijo sale a las 11 porque tiene cita con el dentista',/sale a las 11 porque tiene cita con el dentista\. Gracias/]]){const r=await di([t]);assert.match(r,re,`${o}: ${t}`);assert.doesNotMatch(r,/\/profesionales/,t);}
 const r=await di(['hágame una nota para la escuela, mi hija no va mañana porque tiene fiebre']);assert.match(r,/no va mañana porque tiene fiebre\. Gracias\."[\s\S]*9-1-1/,o);assert.doesNotMatch(r,/kind=hospital/);
 assert.doesNotMatch(await di(['mensaje para el dueño de la casa, hay una gotera en el cuarto. educado pero firme']),/educado/);
}));
test('whoever has to give the certificate does not want to: how to ask for it',async()=>enLosDos(async(di,o)=>{
 assert.match(await di(['mi jefe no me quiere dar la constancia']),/^Pídala por escrito/,o);assert.match(await di(["my boss won't give me the employment letter"],'en'),/^Ask for it in writing/,o);
 assert.doesNotMatch(await di(['cómo hago una constancia de trabajo']),/^Pídala por escrito/,o);
}));
test('a quantity put right does the sum again, with no model',async()=>enLosDos(async(di,o)=>{
 const cuenta='6 horas a 8000 y 12 mil de transporte';assert.match(await di([cuenta,'fueron 7 horas, no 6']),PLATA,o);assert.match(await di([cuenta,'fueron 7 horas, no 6','y el total?']),PLATA,o);
}));
test('another matter in between, and back to the paper',async()=>enLosDos(async(di,o)=>{
 const carta='carta de renuncia, soy Pablo Prueba, mi último día es el 30 de enero';
 const r=await di([carta,'cuánto es 8 horas a 1850 la hora por 6 días','y la carta de antes, con fecha del 15']);assert.match(r,/\[Lugar\], 15 de \[mes\][\s\S]*30 de enero[\s\S]*Pablo Prueba/,o);
 assert.match(await di([carta,'cuánto es 25 mil por 6']),/= ₡150\.000/,o);
 assert.match(await di([carta,'busco un mecánico en Alajuela','vuelva a la carta y póngale que mi último día es el 31 de enero']),/31 de enero/,o);
 assert.match(await di(['mensaje para el dueño, hay una gotera','busco un plomero en Heredia']),/^(?:Fontanería|Plomería)[^\n]* en Heredia:/,o);
 assert.match(await di(["message for the landlord, there's a leak in the kitchen ceiling",'find me a plumber in Heredia'],'en'),/in Heredia/,o);
}));
test('a question about the app does not go inside the message',async()=>con('',async()=>{
 for(const [q,l,t] of [['y cómo borro la cuenta','es','nota para la maestra, mi hijo no va mañana'],['and can i edit the review later','en','message for my landlord, the sink is leaking']]){const r=(await charlaLocal(ruta,[t,q],l)).at(-1);assert.doesNotMatch(r,/borro la cuenta|edit the review later/,q);}
}));
test('only «back to the resume» stays as it was',()=>{
 const h=(...xs)=>xs.map((content,i)=>({role:i%2?'assistant':'user',content}));
 assert.equal(volverA('volvamos al currículum',h('hágame un currículum','Va.','busco un plomero en Heredia','Lista'),'es'),null);
 assert.equal(volverA('no, siga con el cv',h('cv para mesero','Va.','ahora necesito una cotización para un cliente','Va.'),'es'),null);
 assert.equal(volverA('otra carta, para el banco',h('carta de renuncia','Va.','cuánto es 2 por 3','6'),'es'),null);
 assert.equal(volverA('y la carta de antes, con fecha del 15',h('carta de renuncia','Va.','mi perro comió chocolate','Llame a la veterinaria ya'),'es'),null);
 assert.equal(sumaSola('cuánto es 25 mil por 6'),true);assert.equal(sumaSola('cuánto es lo del plomero por 6 horas'),false);
 assert.equal(productoSolo('how much is 4 times 35','en'),'4 × 35 = 140.');assert.equal(productoSolo('cuánto es 48 mil más 13%','es'),null);assert.equal(ponerFecha('[Lugar y fecha]\nA quien','con fecha del 45','es'),null);
});
const CV={es:['hágame un currículum, soy Nora Prueba, trabajé 4 años de cocinera en la soda La Prueba, terminé el colegio, hablo inglés intermedio y tengo licencia B1','NORA PRUEBA\n\nExperiencia\nCocinera, soda La Prueba, 4 años\n\nEstudios'],en:['make me a resume, i am Leo Sample, i worked 3 years as a driver at Sample Foods, i finished high school, i speak Spanish and have a B1 license','LEO SAMPLE\n\nExperience\nDriver, Sample Foods, 3 years\n\nEducation']};
test('a resume that came cut is finished with what they told',async()=>con('1',async()=>{
 for(const l of ['es','en']){
  const r=(await charlaLocal(await rutaLocal({guiada:true,ia:async()=>({choices:[{message:{content:CV[l][1]},finish_reason:'length'}]})}),[CV[l][0]],l)).at(-1);
  assert.match(r,l==='es'?/Cocinera, soda La Prueba[\s\S]*Terminé el colegio[\s\S]*licencia B1/:/Driver, Sample Foods[\s\S]*finished high school[\s\S]*B1 license/i);assert.match(r,l==='es'?/inglés intermedio/:/Spanish/);
  const k=documentoEnCurso([],CV[l][0],l),todo=completarCortado(CV[l][1],k,l);assert.equal(completarCortado(todo,k,l),todo);
 }
}));
test('a resume told in one message, and the model does not come: its text',async()=>con('1',async()=>{
 for(const l of ['es','en']){const r=(await charlaLocal(await rutaLocal({guiada:true,ia:async()=>{throw new Error('late');}}),[CV[l][0]],l)).at(-1);assert.match(r,l==='es'?/Nora Prueba[\s\S]*soda La Prueba[\s\S]*B1/:/Leo Sample[\s\S]*Sample Foods[\s\S]*B1/);}
}));
