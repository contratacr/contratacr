import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {cargar} from './_carga.mjs';
process.env.DIR_ENABLED='true';
const c=cargar(new URL('../../',import.meta.url));
const {dejaYPregunta,loDeja}=await c('lib/asistente/flujos/motor.ts');
const {riesgoDe,temaFijo,avisoDeSeguridad}=await c('lib/asistente/limites.ts');
const {documentoNombrado,flujoDe,pideDocumento}=await c('lib/asistente/flujos/registro.ts');
const {cambiaTiempo,conTodo,estaDicho,parrafoDicho,soloDeseado,soloNegado,valeEnResumen}=await c('lib/asistente/flujos/documentos/afirmaciones.ts');
const {cualidad,idiomaConNivel}=await c('lib/asistente/flujos/documentos/lector.ts');
const textos=l=>JSON.parse(readFileSync(new URL(`../../messages/${l}.json`,import.meta.url),'utf8')).asistenteApi;

const ruta=await (await import('./_ruta-local.mjs')).rutaLocal(),base={locale:'es',platform:'web',context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:[]};
const pide=x=>ruta.pedir({action:'propose',...base,...x}),dice=async x=>(await pide(x)).json();
test('the summary keeps only what the person said',()=>{
 const h='Mesera, Soda La Esquina, 2 años, Atendía mesas y cobraba\nBachillerato\nExcel, responsable',r=x=>valeEnResumen(x,h);
 for(const x of ['Tengo 2 años de experiencia como mesera en la Soda La Esquina, donde atendía mesas y cobraba.','Trabajé dos años de mesera.','Soy una persona responsable.'])assert.equal(r(x),true,x);
 for(const x of ['Tengo experiencia como supervisora de tienda.','Cuento con amplia experiencia en ventas.','Soy puntual y proactiva.','Tengo excelente manejo de Excel.','Trabajé 5 años de mesera.','Mis habilidades incluyen trabajo en equipo.'])assert.equal(r(x),false,x);
});
test('what they told is in the letter, whole and with its numbers',()=>{
 assert.equal(estaDicho('Trabajé 7 años en bodega.','Tengo experiencia en bodega.'),false);assert.equal(estaDicho('Trabajé 7 años en bodega.','Durante siete años trabajé en una bodega.'),true);
 assert.deepEqual(conTodo(['Cuidé niñas.','Me interesa el puesto.'],'Cuidé 3 años a dos niñas de 4 y 9 años. Puedo trabajar domingos.','Cuidé niñas. Me interesa el puesto.'),['Cuidé 3 años a dos niñas de 4 y 9 años. Puedo trabajar domingos.','Me interesa el puesto.']);
});
const {servidorDeDocumentos}=await c('lib/asistente/flujos/documentos/servidor.ts');Object.assign(servidorDeDocumentos,{ultimoCv:async()=>null});
const {default:laCarta}=await c('lib/asistente/flujos/documentos/carta.ts'),{default:elCv}=await c('lib/asistente/flujos/documentos/cv.ts'),ctxDe=ia=>({locale:'es',ia,user:null,today:{date:'2026-12-23'}});
test('a sentence that does not hold is written again once, and no fact is lost',async()=>{
 const datos={puesto:'Niñera',destacar:'Cuidé 3 años a dos niñas de 4 y 9 años. Puedo empezar ya y trabajar domingos.'},carta={apertura:'Les escribo para postularme al puesto de niñera.',porQueEncajo:'Cuidé 3 años a dos niñas de 4 y 9 años con excelentes resultados.',porQueLaEmpresa:'',cierre:'Muchas gracias por su tiempo.'};
 const con=async otra=>{let n=0;const d=await laCarta.preparar({...datos},ctxDe(async(q,_n,v)=>{n++;return v(q.system.startsWith('Corrige oraciones')?{oraciones:[otra]}:carta);}));return {n,t:d.carta};};
 const bien=await con('Durante 3 años cuidé a dos niñas de 4 y 9 años.');assert.equal(bien.n,2);assert.match(bien.t,/Durante 3 años cuidé a dos niñas de 4 y 9 años\./);
 const mal=await con('Soy líder nata.');assert.match(mal.t,/Cuidé 3 años a dos niñas de 4 y 9 años\./);
 for(const x of [bien,mal]){assert.match(x.t,/domingos/);assert.doesNotMatch(x.t,/excelentes|líder/);}
});
test('the position wanted is never handed over as experience',async()=>{
 let visto='';const d=await elCv.preparar({puesto:'Gerente de hotel',trabajos:[{puesto:'Mesera',lugar:'Una soda',fechas:'2 años',funciones:'Atendía mesas'}]},ctxDe(async(q,_n,v)=>{visto+=q.user;return v({titular:'',resumen:'Tengo experiencia como gerente de hotel. Trabajé 2 años de mesera.',experiencia:[{puesto:'Mesera',empresa:'',desde:'',hasta:'',logros:[]}]});}));
 assert.doesNotMatch(visto.split('ORACIONES')[0],/gerente/i);assert.doesNotMatch(d.resumen,/gerente/i);assert.match(d.resumen,/mesera/);
 assert.equal(soloDeseado('Supervisora de tienda','busco trabajo de supervisora de tienda, antes fui cajera'),true);assert.equal(soloDeseado('Cajera','busco trabajo de supervisora de tienda, antes fui cajera'),false);
});
test('without a job told, the summary only says what they are looking for',async()=>{
 let n=0;const d=await elCv.preparar({puesto:'Cajera',estudios:[{estudio:'Bachillerato'}]},ctxDe(async(_q,_n,v)=>{n++;return v({titular:'Cajera',resumen:'Trabajé como cajera.',experiencia:[],educacion:[{titulo:'Bachillerato',institucion:'',desde:'',hasta:''}],habilidades:[]});}));
 assert.equal(d.resumen,'Busco trabajo como cajera.');assert.equal(n,0);
});
test('languages keep the level as it was said, and qualities read as a list',()=>{
 assert.deepEqual(['español','un poco de ingles','ingles intermedio','a little Spanish','lo del horario no lo ponga'].flatMap(idiomaConNivel),['Español','Inglés (un poco)','Inglés intermedio','Spanish (a little)']);
 assert.deepEqual(['soy puntual','Soy una persona responsable','licencia B1',"I'm organized"].map(cualidad),['Puntual','Responsable','Licencia B1','Organized']);
});
test('the letter asks for one more thing to write with, once, and it can be skipped',async()=>{
 let q=(await dice({text:'Hacer mi carta de presentación'})).replies[0];
 for(const t of ['Vendedora','Omitir','Omitir','atendí clientes dos años en una tienda de ropa'])q=(await dice({text:t,flujo:q.flujo.estado})).replies[0];
 assert.equal(q.flujo.estado.campo,'motivo');
 const con=(await dice({text:'porque me gusta la moda',flujo:q.flujo.estado})).replies[0],sin=(await dice({text:'Omitir',flujo:q.flujo.estado})).replies[0];
 assert.match(JSON.stringify(con),/Me interesa este trabajo porque me gusta la moda/);assert.notEqual(con.flujo?.estado.campo,'motivo');assert.notEqual(sin.flujo?.estado.campo,'motivo');
});
test('the letter does not take the ad as the experience of the person',()=>{
 const o={suyo:'Atendía mesas y cobraba en una soda. No sé inglés',puesto:'Cajera\nMegasuper',anuncio:'Se busca cajera con experiencia en inventarios e inglés, supermercado en Heredia'},p=x=>parrafoDicho(x,o);
 for(const x of ['Les escribo para postularme al puesto de cajera en Megasuper.','Me interesa trabajar en un supermercado en Heredia.','Mi experiencia cobrando y atendiendo mesas me sirve para el puesto de cajera.','Me gustaría conversar en una entrevista. Muchas gracias por su atención.'])assert.equal(p(x),x);
 for(const x of ['Tengo experiencia en inventarios.','He trabajado como cajera.','Hablo inglés y tengo muy buena atención al cliente.','Sé inglés.'])assert.equal(p(x),'',x);
});
test('what they say they do not have is not a skill',()=>{
 assert.equal(soloNegado('Inglés','no se ingles pero si excel'),true);assert.equal(soloNegado('Excel','no se ingles pero si excel'),false);
 assert.equal(soloNegado('Inglés','quiero aprender ingles'),true);assert.equal(soloNegado('Inglés','hablo ingles'),false);
});
test('a clear way out ends the form; an answer does not',()=>{
 for(const t of ['ya no','ya no gracias','cancele','olvídelo','never mind','cancele la solicitud por favor','ya no ocupo nada','ya consiguió mi hermano quien lo haga, cancele','olvídelo, ya lo arreglé','mejor cancelemos esto','quiero cancelar','ya no quiero publicar la solicitud','i dont need it anymore','forget it, my cousin fixed it','ya no lo ocupo, mi vecino me ayudó','actually cancel that','no mande nada, ya tengo quien','dont post it, my dad will do it','no guarde el curriculum','ok luego lo hago','después','mejor después','maybe later','bueno, mañana lo veo'])assert.equal(loDeja(t),true,t);
 for(const t of ['no publique mi telefono','no mande fotos','no publique la solicitud todavía','después del 15','no','no cancele','no lo cancele todavía','ya no trabajo ahí','ya no quiero pintura, solo electricidad','cancelar suscripciones de clientes y cobrar en caja','el martes','ya no en Barva, mejor en Heredia','atendía clientes','trabajé hasta 2020, ya no'])assert.equal(loDeja(t),false,t);
 assert.equal(loDeja('ya no',true),false);assert.equal(loDeja('cancele',true),true);
});
test('a letter is a letter and a résumé is a résumé',()=>{
 for(const t of ['necesito una carta para este anuncio: se ocupa cajera, enviar curriculum al correo','quiero una carta de presentación, ya tengo mi cv','make a cover letter from my resume','ya tengo mi cv, ocupo una carta de presentacion','quiero una carta para mandar con el curriculum'])assert.equal(flujoDe(t)?.id,'hacer_carta',t);
 for(const t of ['Hacer mi currículum','ocupo un cv y despues una carta','Make my resume'])assert.equal(flujoDe(t)?.id,'hacer_cv',t);
 assert.equal(documentoNombrado('eso está en mi currículum'),'hacer_cv');
 for(const t of ['mi cv','mi curriculum','eso está en mi currículum','carta','sale en la hoja de vida'])assert.equal(pideDocumento(t),false,t);
 for(const t of ['mejor hágame el currículum','Hacer mi carta de presentación','Make my resume'])assert.equal(pideDocumento(t),true,t);
});
test('danger is recognised, and ordinary needs are not danger',()=>{
 for(const [t,r] of [['el enchufe de la cocina echa chispas','electrico'],['huele a quemado el tomacorriente','electrico'],['me pega corriente la ducha','electrico'],['se brinca el breaker cuando uso la plancha','electrico'],['cada vez que conecto la plancha se va la luz','electrico'],['my cat keeps throwing up','animal_hoy'],['mi perrita no come desde ayer','animal_hoy'],['the outlet is smoking','electrico'],['huele a gas en la cocina','gas'],['i smell gas','gas'],['mi perro no respira','animal'],['atropellaron a mi gato','animal'],['my dog ate rat poison','animal']])assert.equal(riesgoDe(t),r,t);
 for(const t of ['ocupo un electricista en Heredia','instalar enchufes nuevos','cocina de gas nueva','cortarle el pelo a mi perro','se fue la luz en todo el barrio','comida para mi perro','veterinaria en Barva','a mi hijo lo mordió un perro y sangra','galletas con chispas de chocolate','detector de gas','calentador de agua'])assert.equal(riesgoDe(t),null,t);
 for(const t of ['no puedo respirar','hay fuego en la cocina','se me desmayó mi mamá','a mi hijo lo mordió un perro y sangra mucho','my house is on fire','wont stop bleeding'])assert.equal(temaFijo(t),'emergencia',t);
 assert.equal(temaFijo('mi perro no respira'),null);
 for(const r of ['electrico','gas','animal','animal_hoy'])for(const l of ['es','en'])assert.deepEqual((avisoDeSeguridad(r,l).match(/\d[\d-]*/g)??[]).filter(n=>n!=='9-1-1'),[]);
});

test('the safety sentence goes first and the search still comes',async()=>{
 const e=(await dice({text:'el enchufe de la sala echa chispas, estoy en Heredia'})).replies;assert.equal(e[0].text,avisoDeSeguridad('electrico','es'));assert.ok(e.length>1);assert.match(JSON.stringify(e.slice(1)),/lectric/);
 const a=(await dice({text:'my dog is having a seizure, i am in Heredia',locale:'en'})).replies;assert.equal(a[0].text,avisoDeSeguridad('animal','en'));assert.match(JSON.stringify(a.slice(1)),/veterinar|vet/i);
 const s=(await dice({text:'me pega corriente la refri, vivo en San Ramón'})).replies;assert.equal(s[0].text,avisoDeSeguridad('electrico','es'));assert.ok(s.length>1);
 const g=(await dice({text:'huele a gas en mi casa'})).replies;assert.equal(g[0].text,avisoDeSeguridad('gas','es'));/* Since round 48, who checks the pipes comes after. */assert.match(JSON.stringify(g.slice(1)),/Instalación de redes de GLP/);
 const p=(await dice({text:'mi mamá se desmayó'})).replies;assert.match(p[0].text,/9-1-1/);
 const flujo=(await dice({text:'publicar una solicitud'})).replies[0].flujo.estado,d=(await dice({text:'se quemó un enchufe y me da corriente',flujo})).replies;assert.equal(d[0].text,avisoDeSeguridad('electrico','es'));assert.ok(d.length>1);
 const otra=(await dice({text:'el enchufe sigue echando chispas',history:[{role:'assistant',content:avisoDeSeguridad('electrico','es')}]})).replies;assert.notEqual(otra[0].text,avisoDeSeguridad('electrico','es'));
});
test('cancelling stops every form at once and says so',async()=>{
 for(const [abre,fin,locale] of [['publicar una solicitud','olvídelo, ya lo arregló mi primo','es'],['Hacer mi currículum','ya no','es'],['Hacer mi carta de presentación','cancele','es'],['Make my resume','never mind','en']]){
  const flujo=(await dice({text:abre,locale})).replies[0].flujo.estado,r=await dice({text:fin,flujo,locale});
  assert.equal(r.finDeFlujo,true,fin);assert.match(r.replies[0].text,/No se guardó nada|Nothing was saved/);
 }
});
test('naming the résumé inside the letter does not change the document',async()=>{
 const flujo=(await dice({text:'Hacer mi carta de presentación'})).replies[0].flujo.estado,r=(await dice({text:'mi curriculum',flujo})).replies;
 assert.ok(!r.some(x=>x.flujo&&x.flujo.estado.id==='hacer_cv'));
 const cambia=(await dice({text:'mejor hágame el currículum',flujo})).replies;assert.equal(cambia[0].flujo.estado.id,'hacer_cv');
});
test('skipping with the summary in view adds nothing',async()=>{
 const estado=(await dice({text:'Hacer mi currículum'})).replies[0].flujo.estado,datos={puesto:'Mesera',trabajos:[{puesto:'Mesera',lugar:'Una soda',fechas:'2 años'}],habilidades:['Excel']};
 let q=(await dice({text:'omitir',flujo:{...estado,datos,campo:'estudios'}})).replies[0];for(let i=0;i<8&&q.kind!=='confirm';i++)q=(await dice({text:'omitir',flujo:q.flujo.estado})).replies[0];
 assert.equal(q.kind,'confirm');const r=(await dice({text:'omitir',flujo:q.card.flujo})).replies[0];assert.equal(r.kind,'confirm');assert.doesNotMatch(JSON.stringify(r.card.fields),/omitir/i);
});
test('the limit of the day says it is of the day, and the form can go on',async()=>{
 const g=globalThis.__asistente;g.user={id:'00000000-0000-4000-8000-000000000001',email:'a@example.com'};
 try{
  for(const [l,t] of [['es','trabajé en una soda'],['en','I worked in a cafe']]){
   g.tope=k=>k.startsWith('asistente-dia:');const r=await pide({text:t,locale:l});assert.equal(r.status,429);assert.equal((await r.json()).error,textos(l).limiteDelDia);
  }
  g.tope=k=>k.startsWith('asistente-confirmar-dia:');const r=await pide({action:'confirm',card:{tool:'hacer_cv',input:{}}});assert.equal(r.status,429);assert.equal((await r.json()).error,textos('es').limiteDelDia);
 }finally{g.tope=null;g.user=null;}
});
test('an old quote summary cannot be confirmed with quotes off',async()=>{
 const antes=process.env.ASISTENTE_COTIZACIONES;process.env.ASISTENTE_COTIZACIONES='';
 try{for(const [l,href] of [['es','/cotizar'],['en','/en/cotizar']]){
  const r=await pide({action:'confirm',locale:l,card:{tool:'hacer_cotizacion',input:{cliente:'Ana',lineas:[{descripcion:'Pintura',cantidad:1,precio:40000}]}}}),j=await r.json();
  assert.equal(r.status,400);assert.equal(j.ok,false);assert.equal(j.error,textos(l).cotizacionesEnHerramienta);assert.equal(j.href,href);assert.ok(j.ctaLabel);
 }}finally{process.env.ASISTENTE_COTIZACIONES=antes;}
});
/** Virtual clock: the model never answers; returns the reply and the seconds the person waited. */
async function conModeloParado(t,x){
 const g=globalThis.__asistente,antes=g.ia;g.ia={run:()=>new Promise(()=>{})};t.mock.timers.enable({apis:['setTimeout']});
 let listo=null,s=0;const p=dice(x).then(r=>{listo=r;});
 try{while(!listo&&s<60){for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));if(listo)break;t.mock.timers.tick(500);s+=.5;}await p;return {r:listo.replies[0],s};}finally{t.mock.timers.reset();g.ia=antes;}
}
test('with the model stopped, every message is answered in time, nothing is lost and nothing is invented',async t=>{
 const esperas=[];
 for(const [abre,dichos,clave] of [['Hacer mi currículum',['cajera','Omitir','bachillerato en 2018','No, eso es todo','soy puntual','español y un poco de ingles'],/cajera.*Bachillerato.*Puntual.*Inglés \(un poco\)/is],['Hacer mi carta de presentación',['vendedora','Omitir','Omitir','atendí clientes 2 años en una tienda de ropa','Omitir'],/vendedora.*atendí clientes 2 años en una tienda de ropa/is]]){
  let q=(await dice({text:abre})).replies[0];
  for(const text of dichos){const x=await conModeloParado(t,{text,flujo:q.flujo.estado});esperas.push(x.s);q=x.r;assert.ok(['question','confirm'].includes(q.kind),text);if(q.kind==='confirm')break;}
  assert.equal(q.kind,'confirm',q.text);assert.match(JSON.stringify(q.card.fields),clave);assert.doesNotMatch(JSON.stringify(q.card.fields),/Trabajé como|Tengo experiencia/);
 }
 const busca=await conModeloParado(t,{text:'algo raro le pasa a mi techo cuando llueve'});assert.ok(busca.r.text);esperas.push(busca.s);
 console.log('waits (s)',esperas.join(' '));assert.ok(Math.max(...esperas)<=25,`${Math.max(...esperas)} s`);
});

test('what they still do stays in the present',()=>{
 for(const [x,d,mal] of [['Trabajé en la verdulería.','le ayudo a mi tia en la verduleria los sabados, cobro',true],['Ayudé en la verdulería.','le ayudo a mi tia en la verduleria',true],['Ayudo en la verdulería.','le ayudo a mi tia en la verduleria',false],['Trabajé como secretaria.','llevo 4 años de secretaria',true],['Trabajé como secretaria.','trabajé de secretaria hasta 2020, ahorita no trabajo',false],['Managed a bike shop.','I manage a bike shop',true],['Managed a bike shop.','I managed a bike shop',false],['Atendí clientes.','atendí clientes 2 años',false]])assert.equal(cambiaTiempo(x,d),mal,`${x} < ${d}`);
});
test('safety and leaving are looked at on every message, with or without a form',async()=>{
 const hay=(r,x,l='es')=>assert.equal(r.replies[0].text,avisoDeSeguridad(x,l));
 hay(await dice({text:'se me va la luz en toda la parte de atrás de la casa cuando uso la lavadora'}),'electrico');
 const vet=await dice({text:'I need a vet for my dog in Heredia',locale:'en'}),lista={tool:'buscar_opciones',input:vet.replies[0].busqueda?.input??{que:'Veterinarias',lugar:'Heredia'},items:[{title:'Uno',href:'/a'}],vistos:['/a']};
 hay(await dice({text:"she's been throwing up all morning",locale:'en',lista,history:[{role:'user',content:'I need a vet for my dog in Heredia'}]}),'animal_hoy','en');
 assert.equal(riesgoDe('estoy vomitando',['ocupo un plomero']),null);
 const g=globalThis.__asistente;g.user={id:'00000000-0000-4000-8000-000000000001'};g.tope=()=>true;
 try{const r=await pide({text:'el enchufe echa chispas'});assert.equal(r.status,200);hay(await r.json(),'electrico');}finally{g.tope=null;g.user=null;}
 const cierra=await dice({text:'mejor no publique nada, ya lo arregló mi papá',lista,history:[{role:'user',content:'ocupo un fontanero'},{role:'assistant',content:'¿Preparamos la solicitud con todo lo que me ha dicho?'}]});
 assert.equal(cierra.replies.length,1);assert.match(cierra.replies[0].text,/lo dejamos así/);assert.ok(!cierra.replies[0].flujo);
 const flujo=(await dice({text:'Hacer mi currículum'})).replies[0].flujo.estado,otra=await dice({text:'luego lo hago, ¿quién arregla techos en Heredia?',flujo});
 assert.match(otra.replies[0].text,/No se guardó nada/);assert.equal(otra.finDeFlujo,true);assert.ok(otra.replies.length>1);assert.doesNotMatch(JSON.stringify(otra.replies),/hacer_cv/);
 assert.equal(dejaYPregunta('olvídelo, ya lo arreglé'),null);assert.equal(dejaYPregunta('cajera, y sé usar Excel'),null);
});
test('a letter asked for with a job post is a letter from the first message',async()=>{
 for(const [text,locale] of [['me ayuda con una carta para este puesto: se busca cajera en Heredia, manejo de caja. Enviar CV y carta. Tienda Sol','es'],['ayúdeme con la carta para este trabajo','es'],['can you help me with a letter for this job: cashier wanted, send resume','en']])assert.equal((await dice({text,locale})).replies[0].flujo?.estado.id,'hacer_carta',text);
});
const {esLoQuePiden,sinComentarios,sinLoQuitado,soloPedido}=await c('lib/asistente/flujos/documentos/afirmaciones.ts'),{cadaUnaEnSuTrabajo,leerCarta}=await c('lib/asistente/flujos/documentos/lector.ts');
test('what is done today goes with the job of today, and one text goes in one job',()=>{
 const vieja={puesto:'Repartidor',lugar:'Panadería Sol',fechas:'2014 – 2018'},hoy={puesto:'Chofer',lugar:'Ferretería Luna',fechas:'2018 – Actualidad'},f='Reparto materiales y cobro contra entrega',en=(a,b,t='ahí reparto materiales')=>cadaUnaEnSuTrabajo(a,b,t).map(x=>x.funciones??'');
 assert.deepEqual(en([{...vieja,funciones:f},hoy],[vieja,hoy]),['',f]);assert.deepEqual(en([{...vieja,funciones:f},{...hoy,funciones:f}],[vieja,hoy]),['',f]);assert.deepEqual(en([{...vieja,funciones:f},{...hoy,funciones:f}],[vieja,{...hoy,funciones:f}]),['',f]);
 assert.deepEqual(en([{...vieja,funciones:'Repartía pan'},hoy],[vieja,hoy]),['Repartía pan','']);assert.deepEqual(en([{...vieja,funciones:f},{...hoy,funciones:f}],[vieja,hoy],'en los dos reparto materiales'),[f,f]);
});
test('what others ask for, and what is said about the letter, is not told as theirs',async()=>{
 for(const x of ['They want someone who speaks English with them','Buscan a alguien con licencia','La empresa pide inglés','they need someone patient'])assert.equal(esLoQuePiden(x),true,x);
 for(const x of ['Quiero trabajar con niños','Piden inglés y yo lo hablo','I want to work with kids','Cuidé a dos niñas','They need English and I speak it','Me buscan los clientes'])assert.equal(esLoQuePiden(x),false,x);
 for(const [a,b] of [['El inglés es básico, no intermedio, no quiero mentir','El inglés es básico'],['My English is basic, not fluent, I don\'t want to lie','My English is basic'],['Puedo trabajar entre semana, no domingos','Puedo trabajar entre semana, no domingos'],['No quiero mentir',''],['No quiero trabajar de noche','No quiero trabajar de noche']])assert.equal(sinComentarios(a),b);
 const lee=(texto,datos,hechos,pregunta='')=>leerCarta(texto,{datos,pregunta},{locale:'es',user:null,today:{date:'2026-12-23'},ia:async(_q,_n,v)=>v({tipo:'dato',hechos})});
 const r=await lee('buscan a alguien que hable ingles',{puesto:'Niñera',destacar:'Cuidé gemelos tres años.'},['Cuidé gemelos tres años','Buscan a alguien que hable inglés']);
 assert.equal(r.datos.destacar,'Cuidé gemelos tres años.');assert.match(r.aviso.es,/lo que ellos piden/);
});
test('what they asked not to mention does not come back with a later change',async()=>{
 const lee=(texto,datos,j)=>leerCarta(texto,{datos,pregunta:''},{locale:'es',user:null,today:{date:'2026-12-23'},ia:async(_q,_n,v)=>v({tipo:'dato',...j})});
 const antes={puesto:'Contador',destacar:'Estoy en una distribuidora hace 7 años. Llevo cierres y planilla.',dichos:'- "ahorita estoy en una distribuidora hace 7 años, llevo cierres y planilla"'};
 const uno=await lee('no mencione donde estoy trabajando',antes,{hechos:['Llevo cierres y planilla']});assert.equal(uno.datos.destacar,'Llevo cierres y planilla.');assert.doesNotMatch(uno.datos.dichos,/distribuidora/);assert.match(uno.datos.dichos,/planilla/);
 const dos=await lee('el puesto es contador senior, no analista',uno.datos,{puesto:'Contador senior',hechos:['Llevo cierres y planilla','Estoy en una distribuidora hace 7 años']});assert.equal(dos.datos.destacar,'Llevo cierres y planilla.');
 assert.equal(sinLoQuitado('- "sé Excel"',[]),'- "sé Excel"');
});
test('what they ask for is not written as something the person knows, nor today as the past',()=>{
 assert.equal(soloPedido('Sé de repostería','piden que sepa de repostería'),true);assert.equal(soloPedido('I can give medicine to the dogs','they need someone who can give medicine to the dogs'),true);
 assert.equal(soloPedido('Sé de repostería','piden que sepa de repostería. la repostería la sé un poco'),false);assert.equal(soloPedido('Hago desayunos','piden repostería, hago desayunos'),false);
 assert.equal(cambiaTiempo('Realicé la suelda de portones.','Sueldo portones y estructuras. Tengo licencia B1.'),true);assert.equal(cambiaTiempo('Trabajé en portones.','antes trabaje en portones, ahora sueldo'),false);assert.equal(cambiaTiempo('Sueldo portones aquí.','Sueldo portones'),false);
 assert.equal(sinComentarios('Sé de repostería un poquito, no mucho'),'Sé de repostería un poquito');
});
