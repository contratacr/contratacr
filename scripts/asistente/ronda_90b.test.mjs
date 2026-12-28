// node --test scripts/asistente/ronda_90b.test.mjs
// Round 90, second part: a resume or a letter keeps all that was told. A sentence goes out only when the person takes it out or changes it; the name and the
// phone go on top, are taken as they are written and asked for once; one missing thing at a time; the closings; one language. The readings here are invented:
// some lose facts on purpose, ask the name again or change the language.
import test from 'node:test';
import assert from 'node:assert/strict';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let lee=null,preguntas=0;
const ruta=await rutaLocal({guiada:true,ia:async(_,i)=>{if(lee&&/mientras prepara/.test(i.messages[0].content)){preguntas++;const r=lee(i.messages.at(-1).content);if(r)return {response:JSON.stringify(r)};}throw Error('sin modelo');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const C=await import('../../src/lib/asistente/conserva-lo-dicho.ts');
const corre=async(modelo,t,l='es')=>{lee=modelo;try{return (await charla(ruta,t,l)).map(x=>x.texto);}finally{lee=null;}};
const texto=x=>/:\n"([^"]*)"/.exec(x)?.[1]??'',fuera=x=>x.replace(/"[^"]*"/g,'');
/** A reading that only sees the last thing they told. */
const olvida=(dice,falta=[])=>pide=>{const d=Object.keys(dice).filter(k=>pide.includes(k)).sort((a,b)=>pide.lastIndexOf(a)-pide.lastIndexOf(b)).at(-1);return d?{quiere:'dato',texto:[].concat(dice[d]),falta}:null;};

test('what was in the text stays in it, though the reading drops it',async()=>{
 const r=await corre(olvida({'vender tamales':'Ayudo a mi abuela a vender tamales.','saque noveno':'Saqué noveno.','poco de ingles':'Hablo un poco de inglés.'},['su nombre','su teléfono']),['quiero hacer mi curriculum','ayudo a mi abuela a vender tamales','saque noveno','hablo un poco de ingles','Yendry','escribalo']);
 assert.equal(texto(r.at(-1)),'Yendry\nAyudo a mi abuela a vender tamales. Saqué noveno. Hablo un poco de inglés.');
 for(const x of r.slice(2))assert.match(texto(x),/tamales/);
});
test('it goes out only when they take it out or change it, and what was invented does not come in',async()=>{
 const m=olvida({'pedidos en moto':'Reparto pedidos en moto.','tecnico en informatica':['Reparto pedidos en moto.','Saqué el técnico en informática.'],'quite lo de informatica':'Reparto pedidos en moto.','se cocinar':['Sé cocinar.','Soy muy responsable y puntual.']});
 const r=await corre(m,['quiero un curriculum','reparto pedidos en moto','saque el tecnico en informatica','quite lo de informatica','se cocinar','listo']);
 assert.match(texto(r[2]),/informática/);for(const x of r.slice(3))assert.doesNotMatch(texto(x),/inform/);assert.match(texto(r.at(-1)),/moto[^]*cocinar/);assert.doesNotMatch(r.join(' '),/responsable/);
 // A corrected figure does not come back with the old text.
 assert.deepEqual(C.conLaCifraDeAhora(['Trabajé como recepcionista en una clínica por 3 años.'],['Recepcionista en una clínica, 2 años'],['recepcionista en una clinica','3 años','perdon, 2 años','hazel']),['Trabajé como recepcionista en una clínica por 2 años.']);
 const o={dichos:['trabaje 3 años en una soda','perdon, 2 años'],l:'es',vale:()=>true,nombre:null};assert.deepEqual(C.conLoQueTenia(['Trabajé 2 años en una soda.'],{antes:['Trabajé 3 años en una soda.'],reglas:[]},o),['Trabajé 2 años en una soda.']);
});
test('the name on top is not said again below it',()=>{
 const p={nombre:'Tessa Brandt',telefono:null,pedidos:{},sinTelefono:false,ultimo:false};
 assert.equal(C.quienEs([],'my name is Tessa Brandt I was a yoga instructor for three years',null,()=>false).nombre,'Tessa Brandt');
 assert.equal(C.conQuienEs(['My name is Tessa Brandt I was a yoga instructor for three years.','English.'],p,'cv'),'Tessa Brandt\nI was a yoga instructor for three years. English.');
 assert.equal(C.conQuienEs(['Soy Rodolfo Camacho soldador empecé a los 17 años.'],{...p,nombre:'Rodolfo Camacho'},'cv'),'Rodolfo Camacho\nSoldador empecé a los 17 años.');
});
test('no sentence twice: the same said another way is the same',()=>{
 const o={dichos:['x'],l:'es',vale:()=>true,nombre:null};
 assert.deepEqual(C.conLoQueTenia(['Lavé platos en una soda.'],{antes:['Lavando platos.'],reglas:['Antes en una soda','Lavaba platos']},o),['Lavé platos en una soda.']);
 assert.deepEqual(C.conLoQueTenia(['I volunteer at the shelter.'],{antes:[],reglas:['Volunteer at the shelter, saturdays']},{...o,l:'en'}),['I volunteer at the shelter, saturdays.']);
 assert.deepEqual(C.conLoQueTenia(['Estimado equipo:','Cociné.','Gracias por su tiempo.'],{antes:[],reglas:['Sé hornear']},o),['Estimado equipo:','Cociné.','Sé hornear.','Gracias por su tiempo.']);
});
test('the name and the phone, as they write them, and not what is another thing',()=>{
 const di=(x,{pidio='Todavía puede agregar: su nombre.',ajeno=()=>false}={})=>C.quienEs([{role:'assistant',content:pidio}],x,null,ajeno);
 for(const [x,n] of [['yendry','Yendry'],['rosa elena','Rosa Elena'],['yeslin mora','Yeslin Mora'],['Sheyla','Sheyla'],['me llamo ana y cuido niños','Ana'],['soy Marta Solis','Marta Solis'],['María de los Ángeles','María de los Ángeles']])assert.equal(di(x).nombre,n,x);
 for(const x of ['no','después','ninguno','listo','ya','skip','later','every summer','latte art','excel','noveno','sabados','lavando platos','nothing else','no tengo','ingles'])assert.equal(di(x).nombre,null,x);
 for(const x of ['Liberia','soldador'])assert.equal(di(x,{ajeno:()=>true}).nombre,null,x);
 assert.deepEqual((({nombre,telefono})=>({nombre,telefono}))(di('Rosa Elena, 6045 1178')),{nombre:'Rosa Elena',telefono:'6045 1178'});
 for(const [x,t] of [['87124490','87124490'],['el cel es 8390 2265','8390 2265'],['+506 8712 4490','+506 8712 4490'],['(305) 555-0134','(305) 555-0134'],['mi jefe era Luis, 8888 0000',null],['cobraba 25000 por dia',null],['sold clothes at a store, 2019-2021',null],['mi cedula es 2045 6078',null]])assert.equal(di(x,{pidio:'Todavía puede agregar: su teléfono.'}).telefono,t,x);
 assert.equal(di('no tengo telefono ahorita').sinTelefono,true);
 // What the rules took for a name is looked at too.
 for(const [x,n] of [['Receptionist',null],['Casa Luna',null],['Seguridad Delta',null],['Tessa Brandt I','Tessa Brandt'],['Yorleny Vargas','Yorleny Vargas']])assert.equal(C.quienEs([],'listo',x,()=>false).nombre,n,x);
 // A guess gives way to the real one.
 assert.equal(C.quienEs([{role:'assistant',content:'You can still add: your name.'},{role:'user',content:'zumba'},{role:'assistant',content:'You can still add: your phone number.'}],'Tyler Brooks',null,()=>false).nombre,'Tyler Brooks');
});
test('each thing is asked for once, one at a time, and again only with the final text',async()=>{
 const m=olvida({'surf shop':'I worked at a surf shop.','renting boards':'I worked at a surf shop renting boards.','speak spanish':'I speak Spanish.'},['your name','your phone','what you did there']);
 const r=await corre(m,['help me with my resume','worked at a surf shop','renting boards','i speak spanish','skip','mia','done'],'en');
 const pide=r.slice(1,-1).map(x=>[/your name/,/phone/].map(q=>q.test(fuera(x))));assert.equal(pide.filter(x=>x[0]).length,1);assert.ok(pide.filter(x=>x[1]).length<=1);assert.ok(pide.every(x=>!(x[0]&&x[1])));
 assert.match(texto(r.at(-1)),/^Mia\n/);assert.doesNotMatch(fuera(r.at(-1)),/your name/);assert.match(fuera(r.at(-1)),/your phone number/);
 assert.doesNotMatch(r.join(' '),/I did not put in/);
});
test('the closings, in the two languages, give the final text without asking the model',async()=>{
 const m=olvida({'limpio casas':'Limpio casas.','clean houses':'I clean houses.'});
 for(const [l,a,b,xs] of [['es','curriculum','limpio casas',['ya','eso es todo','nada más','listo','ya estuvo, paselo a limpio','escribalo','no hay mas']],['en','resume','i clean houses',['done','thats all','nothing else','ok thats it','write it','im finished']]])for(const x of xs){
  preguntas=0;const antes=await corre(m,[a,b],l),n=preguntas;preguntas=0;const r=(await corre(m,[a,b,x],l)).at(-1);assert.match(r,/^(?:Este es el texto, solo|This is the text, with only)/,x);assert.equal(preguntas,n,x);assert.ok(antes.length);
 }
 for(const x of ['trabaje en una soda','ya trabaje ahi','done with school in 2020','ya no fumo'])assert.equal(C.termino(x,false),false,x);
});
test('a text in English does not turn into Spanish halfway, unless they ask for it',async()=>{
 const r=(await corre(()=>({quiere:'dato',texto:['Ayudo a mi papá a arreglar carros.'],falta:[]}),['i want to make a resume','i help my dad fix cars','on weekends'],'en')).at(-1);
 assert.doesNotMatch(r,/Ayudo/);assert.match(r,/help my dad fix cars/i);
 assert.equal(C.idiomaDelTexto(['trabaje en un hotel de playa','hagalo en ingles'],'es'),null);assert.equal(C.idiomaDelTexto(['trabaje en un hotel de playa','hablo un poco en ingles'],'es'),'es');
});
test('times, programs and how many: of the job they go with',()=>{
 for(const [x,d,y] of [['I do payroll from 2018 to 2023.',['i do payroll'],'I did payroll from 2018 to 2023.'],['I groom horses for 5 years.',['i groom horses','did it 5 yrs on a ranch'],'I groomed horses for 5 years.'],['I clean pools for 7 years.',['i clean pools','7 years'],'I have cleaned pools for 7 years.'],['I worked for 5 years.',['x'],'I worked for 5 years.'],['I clean pools.',['x'],'I clean pools.']])assert.equal(C.tiempoCerrado(x,d,'en'),y);
 assert.equal(C.tiempoCerrado('Trabajo en un hotel de 2018 a 2023.',['x'],'es'),'Trabajé en un hotel de 2018 a 2023.');
 assert.deepEqual(C.programasDichos(['excel yes, sap no'],'en'),['I can use Excel.']);assert.deepEqual(C.programasDichos(['excel y word','excel no'],'es'),['Sé usar Word.']);
 assert.deepEqual(C.conCuanto(['I have helped on a fishing boat.','I speak Spanish.'],'ive helped on my uncles fishing boat','about 60 trips',()=>true),['I have helped on a fishing boat, about 60 trips.','I speak Spanish.']);
});
test('with no model, the rules keep it all too',async()=>{
 let r=await corre(null,['help me put together a resume, i groom horses','did it 5 yrs on a ranch in guanacaste','excel yes, sap no','Nina','write it'],'en');assert.match(texto(r.at(-1)),/^Nina\nI groom horses, 5 yrs on a ranch in Guanacaste\./);assert.doesNotMatch(texto(r.at(-1)),/SAP/i);
 r=await corre(null,['i need a cv, i do payroll','started in 2018, left in 2022','actually it was 2023','write it'],'en');assert.match(texto(r.at(-1)),/^I did payroll, from 2018 to 2023\./);
 r=await corre(null,['ocupo una carta, quiero entrar de ayudante en un taller de motos','les he armado motores a los vecinos, dos años','Josue Araya','8712 4490','escribala']);assert.match(texto(r.at(-1)),/puesto de ayudante en un taller de motos[^]*Les he armado motores a los vecinos, dos años[^]*Josue Araya, 8712 4490/);
 r=await corre(null,['curriculum','trabaje en una bodega','yendry','ya']);assert.match(r[2],/^Ya tengo su nombre/);assert.match(texto(r.at(-1)),/^Yendry\nTrabajé en una bodega/);
});
test('a letter says where it is for, though the reading left it out',async()=>{
 const r=await corre(olvida({'ruedos y zippers':['Estimados [nombre de la empresa], Mi nombre es [su nombre].','Hago ruedos y zippers en la casa.','Quedo a su disposición.']}),['una carta para un taller de costura','hago ruedos y zippers en la casa','Lidieth','escribala']);
 assert.equal(texto(r.at(-1)),'Estimados [nombre de la empresa], Mi nombre es Lidieth. Me interesa trabajar en un taller de costura. Hago ruedos y zippers en la casa. Quedo a su disposición.');
});
test('a line about «[My name]» does not end as a sentence with nobody in it',async()=>{
 const r=await corre(olvida({'for barista':['Dear [hiring manager], I am writing to express my interest in the barista position.','[My name] is applying for this role.','Sincerely, [My name]'],'register at my':['Dear [hiring manager], I am writing to express my interest in the barista position.','I worked the register at my aunts shop.','Sincerely, [My name]']}),['cover letter for a cafe','for barista','i worked the register at my aunts shop','write it'],'en');
 for(const x of r.slice(1))assert.doesNotMatch(x,/applying for this role/i);assert.match(r.at(-1),/I worked the register at my aunts shop/);
});
test('what they are not, and «ya estuvo, páselo a limpio», are not facts',async()=>{
 const r=await corre(olvida({'fishing boat':["I have helped on my uncle's fishing boat.",'I am not a captain.'],'about 60 trips':"I have helped on my uncle's fishing boat."}),['cover letter for a deckhand job on a catamaran in flamingo','ive helped on my uncles fishing boat, im not a captain','about 60 trips'],'en');
 for(const x of r.slice(1))assert.doesNotMatch(texto(x),/captain/);assert.match(texto(r.at(-1)),/fishing boat, about 60 trips/);assert.doesNotMatch(r.at(-1),/did not put/);
 const y=(await corre(null,['quiero armar mi curriculum, manejo montacargas','empecé en una bodega en Coyol en 2021','ya estuvo, paselo a limpio'])).at(-1);assert.match(texto(y),/Coyol/);assert.doesNotMatch(texto(y),/limpio/i);
});
test('«no puse» only names a fact that is missing',async()=>{
 const {sinPoner}=await import('../../src/lib/asistente/lo-ultimo.ts');
 for(const x of ['perdon, me equivoque','trabaje ahi como año y medio','a year and a half'])assert.deepEqual(sinPoner('Trabajé ahí como año y medio. A year and a half.',x),[],x);
 assert.deepEqual(sinPoner('Cuidé niños.','tengo licencia de moto'),['tengo licencia de moto']);
});
test('a house of two floors is not two houses',async()=>{
 const {comprobarLectura}=await import('../../src/lib/asistente/cuenta-leida.ts');
 const k=comprobarLectura({clase:'suma',renglones:[{que:'house',precio:140},{que:'driveway',precio:60}],pide:'total'},['quote for washing a 2 story house and the driveway','house 140 dollars, driveway 60'],false,'en');
 assert.ok(k&&!('falta' in k));assert.deepEqual(k.sueltos,[]);
});
