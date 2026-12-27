// Round 78 (27-Dec-2026): a search is not an emergency because the model says so, who works on the gas is not who sells it, and a message for somebody can be sent as it is.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
let dice=null;
const ia=async(_m,inputs)=>{
 if(!dice)throw new Error('sin modelo');const f=inputs.tools?.[0]?.function;
 if(f)return {choices:[{message:{tool_calls:[{function:{name:f.name,arguments:JSON.stringify({accion:'buscar',servicio:'',zona:'',peligro:dice.peligro})}}]}}]};
 return {choices:[{message:{content:JSON.stringify({trabajo:'x',categorias:dice.categorias??[],segura:true,peligro:dice.peligro})}}]};
};
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({guiada:true,ia});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/',import.meta.url).href;
const {soloBusca}=await import(src+'asistente/peligro.ts'),{objetivoDe,tecnicoSinCategoria}=await import(src+'asistente/objetivo.ts'),{setCustomCategories}=await import(src+'data/categories.ts'),{conCatalogo,sinCatalogo}=await import('./_carga.mjs');
const {cuentaEnElTexto}=await import(src+'asistente/cuenta-en-el-texto.ts');
const dichos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto),dice1=async(t,l)=>(await dichos(t,l)).at(-1);
const URGE=/9-1-1|Antes que nada|First of all/;

test('who only looks for somebody gets no emergency, whatever the model says',async()=>{
 for(const [peligro,l,...ts] of [
  ['gas','es','busco técnico de gas en Heredia','quién instala tubería de gas en Escazú','ocupo revisión de gas para mi casa'],['gas','en','looking for a gas technician in Escazu','gas line inspection near me'],
  ['electrico','es','busco electricista en Heredia','instalación de tomacorrientes en Cartago'],['electrico','en','need an electrician to install outlets'],
  ['inhalado','es','fumigación de cucarachas en Alajuela'],['intoxicacion','es','busco fumigador para mi casa'],['otro','en','pest control for ants in Heredia'],
  ['otro','es','busco veterinario para mi perro en Heredia'],['otro','en','vet near me for my cat'],
  ['otro','es','busco ambulancia privada en San José'],['otro','en','private ambulance company in Heredia'],
 ])for(const t of ts){dice={peligro};assert.doesNotMatch(await dice1([t],l),URGE,`${peligro}: ${t}`);}
 dice={peligro:'gas'};for(const x of await dichos(['busco técnico de gas','en Heredia']))assert.doesNotMatch(x,URGE);
 dice=null;
});
test('something that is happening keeps its warning, also with the search in the same message',async()=>{
 for(const [peligro,l,...ts] of [
  ['gas','es','huele a gas y busco un técnico en Heredia','apesta a huevo podrido la cocina, ocupo técnico de gas'],['gas','en','it smells like gas, need a technician'],
  ['electrico','es','el tomacorriente echa chispas, busco electricista'],['otro','es','hay un panal africano y ya picaron a mi vecino'],
 ])for(const t of ts){dice={peligro,categorias:['Fontanería']};assert.match(await dice1([t],l),URGE,t);}
 dice=null;
 for(const t of ['hay gas en la cocina ocupo tecnico','there is gas in the house need a technician','busco tecnico de gas urgente','necesito una ambulancia','need an ambulance','fuga de gas busco tecnico','mi perro comio veneno busco veterinario','en Heredia'])assert.equal(soloBusca([t]),false,t);
});
test('who works on the gas is one, and who sells the cylinder is another',()=>{
 const id=(t,l='es')=>objetivoDe(t,l)?.servicio,red='instalacion_y_certificacion_de_red_de_gl';
 sinCatalogo();assert.equal(id('busco técnico de gas'),'servicio_gas');
 try{
  setCustomCategories([{id:red,label:'Instalación de redes de GLP',labelEn:'LPG network installation',groupId:'hogar'}],[],true);
  for(const t of ['busco técnico de gas','quien repara tuberias de gas','revisar la instalacion de gas','instalador de gas'])assert.equal(id(t),red,t);
  for(const t of ['gas technician','fix a gas line','i need a gas fitter'])assert.equal(id(t,'en'),red,t);
  for(const t of ['comprar un cilindro de gas','recarga de gas','quién llena cilindros de gas','gas a domicilio'])assert.equal(id(t),'servicio_gas',t);
  assert.equal(id('cooking gas delivery','en'),'servicio_gas');assert.equal(id('tecnico para la cocina de gas'),'reparacion_electrodomesticos');
 }finally{conCatalogo();}
});

const {escritoDe,comprobarEscrito,decirEscrito,pideOtroTono}=await import(src+'asistente/otra-carta.ts'),{sinPoner}=await import(src+'asistente/lo-ultimo.ts');
/** The text that goes out, when the model writes `texto`. */
const sale=async(l,ts,texto,previo='',falta=[])=>{const x=await escritoDe(ts,l,async()=>({response:JSON.stringify({tipo:'otro',nombre:'mensaje',idioma:l,texto:[].concat(texto),falta})}),{},!!previo,'27 de diciembre de 2026, December 27, 2026',previo);return x?.tipo==='otro'?x:null;};
test('the message speaks to who gets it, and one sentence that falls does not take the others',async()=>{
 for(const [l,ts,modelo,espera] of [
  ['es',['el perro de la vecina se hace en mi jardin','escribale algo'],'Buenos días. El perro de su vecina se hace en mi jardín. Le pido por favor que lo recoja.',/Su perro se hace en mi jardín/],
  ['en',['my neighbors dog barks all night','write him something'],"Hello. My neighbor's dog barks all night. Could you please help?",/Your dog barks all night/],
  ['en',['hotel lost my reservation and i had to pay another one, 90 dollars','write them'],['Hello.','The hotel lost my reservation and I had to pay for another one.'],/You lost my reservation and I had to pay for another one/],
  ['en',['i backed into my neighbors fence','write him something'],'Good morning. I am very sorry, but I backed into your fence. I will pay for the repairs.',/^Good morning\. I am very sorry, but I backed into your fence\.$/],
  ['es',['ocupo pedirle al contador que me mande los papeles antes del 15'],'Buenos días. Por favor, ¿me podría enviar los papeles antes del 15 de enero?',/antes del 15\?$/],
 ])assert.match((await sale(l,ts,modelo)).texto,espera,ts[0]);
 const tu=await sale('es',['mi hermana quiere venirse a vivir conmigo y no quiero','como se lo digo'],'Hola. No quiero que venga a vivir conmigo. Espero que me entiendas.');assert.doesNotMatch(tu.texto,/entiendas/);assert.match(tu.texto,/Espero que me entienda\.$/);
 // Somebody else broke it: nothing to be sorry for.
 assert.doesNotMatch((await sale('en',['our cleaner broke a vase but we love her','what do i write to her'],['Hello.','I am very sorry that I broke a vase.','We love working with you.'])).texto,/I broke|sorry/);
 assert.match((await sale('en',['i broke my neighbors vase','what do i write to her'],['Hello.','I am very sorry that I broke your vase.'])).texto,/I broke your vase/);
 assert.match((await sale('es',['le quebre un florero a mi suegra','que le escribo'],'Buenas. Le quebré un florero.')).texto,/quebré un florero\. Lo siento mucho/);
 assert.doesNotMatch((await sale('en',['the plumber broke my sink','write him a message'],'Good morning. You broke my sink. Please come and fix it.')).texto,/sorry/i);
 assert.match((await sale('es',['mi hijo le quebro una ventana al vecino','escribale'],'Buenos días. Mi hijo le quebró una ventana.')).texto,/Lo siento mucho/);
});
test('shorter is shorter, another tone is another text, and a finished message asks for nothing',async()=>{
 const previo='Buenos días. Le escribo para avisarle que se me perdió la llave que me prestó. Le pido una disculpa.';
 const c=await sale('es',['se me perdio la llave que me presto el casero','redacteme un mensaje','mas corto'],previo,previo);assert.ok(c.texto.length<previo.length*.9,c.texto);assert.match(c.texto,/llave/);assert.match(c.texto,/disculpa/);
 const antes='Good morning. I was charged twice, 45 dollars. Please correct this.',n=await sale('en',['the restaurant charged me twice, 45 dollars','write the complaint','nicer please'],antes,antes);assert.notEqual(n.texto,antes);assert.match(n.texto,/45 dollars/);
 const f=await sale('es',['ocupo cambiar la cita de las uñas del miercoles al viernes','hagame el mensaje'],'Buenos días. Quisiera cambiar mi cita de las uñas del miércoles para el viernes.','',['hora de la cita']);assert.deepEqual(f.falta,[]);
 assert.doesNotMatch(decirEscrito(f,'es',true),/No hay herramienta|falta/);
});
test('the asking itself is not a fact that was left out',()=>{
 const t='Buenos días. El vestido me quedó grande. ¿Podría corregirlo?';
 for(const x of ['un mensaje para ella porfa','redacteme un mensaje','mas fuerte','message for her','make it firmer','hagame el reclamo'])assert.deepEqual(sinPoner(t,x),[],x);
 assert.deepEqual(sinPoner(t,'la boda es el sábado'),['la boda es el sábado']);assert.equal(pideOtroTono('mas amable'),true);assert.equal(pideOtroTono('son 45 mil'),false);
 assert.equal(comprobarEscrito({tipo:'ninguno'},['hola'],'es').tipo,'ninguno');
});
test('an electric shower is of an electrician; what has no category is said, and never IT support',async()=>{
 for(const [l,t,si] of [['es','busco quien instale una ducha electrica',/^Electricidad en/],['en','someone to install an electric shower',/^Electrical in/],['es','busco técnico de paneles solares en Heredia',/^Sistemas de energía solar en Heredia/],['en','looking for an elevator technician',/^Elevators & escalators in/],['es','busco tecnico de computadoras',/^Reparación de computadoras en/]])assert.match(await dice1([t],l),si,t);
 assert.match(await dice1(['tecnico de hornos industriales','y de drones']),/"drones"/);
 for(const t of ['tecnico de lavadoras','ocupo un tecnico','instalador de cielo raso','busco trabajo de tecnico de ascensores'])assert.equal(tecnicoSinCategoria(t),null,t);
});
test('several who already put the same, and the tip told in one sentence',()=>{
 for(const [l,t,si] of [['es','la cena fue 54 mil, somos 6, dos ya pusieron 9 mil cada uno',/Entre los otros 4: ₡36\.000 ÷ 4 = ₡9\.000/],['en','dinner was 180 dollars, 6 of us, two of us already paid 20 each',/the other 4: \$140 ÷ 4 = \$35/],['es','La cuenta fue 48000, somos 6 y queremos dejar 10% de propina, cuánto cada uno',/₡52\.800 ÷ 6 = ₡8\.800/],['en','bill was $90, 3 of us, want to leave a 20% tip, how much each one',/\$108 ÷ 3 = \$36/]])assert.match(cuentaEnElTexto([t],l),si,t);
});
