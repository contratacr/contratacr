// node --test scripts/asistente/ronda_21.test.mjs — questions about the site itself, and documents that keep nothing nobody said. No model.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';
const {rutaSinModelo,charlaLocal,documentoLocal}=await import('./_charla-local.mjs');
const ruta=await rutaSinModelo(),charlas=JSON.parse(readFileSync(new URL('charlas/ronda21-2026-12-24.json',import.meta.url),'utf8'));
const lib=f=>import(new URL(`../../src/${f}`,import.meta.url).href);
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);

test('40 questions about the site, without the model',async t=>{
 assert.equal(charlas.length,40);assert.equal(charlas.filter(c=>c.l==='es').length,20);
 for(const [i,c] of charlas.entries())await t.test(`${i+1}. ${c.a} ${c.t.join(' / ')}`,async()=>{
  const r=await charlaLocal(ruta,c.t,c.l),mal=c.v.filter(([n,q,x])=>new RegExp(x,'i').test('\n'+r[n-1])!==(q==='si'));
  assert.deepEqual(mal,[],r.join('\n---\n'));
 });
 assert.equal(ruta.llamadas.length,0);
});
test('said another way it is the same question, and a need with the same words is not one',async()=>{
 const {delSitio}=await lib('lib/asistente/sobre-el-sitio.ts');
 for(const [t,x] of [['ustedes me envían un técnico a la casa o yo lo busco?','como_funciona'],['me cobran cada mes si me inscribo?','costo'],['el código de verificación nunca me llegó','codigo'],['ya no necesito la solicitud, cómo la elimino?','cerrar'],['cuántos días está activa mi solicitud?','duracion'],['mi número sale público?','mi_telefono'],
  ['le escribí a un plomero hace tres días y nada que responde','no_contesta'],['cómo vuelvo a ver los negocios que guardé?','favoritos'],['el electricista cobra por ir a ver?','cobro_visita'],['los que salen aquí tienen licencia?','licencias'],['me llegan demasiados correos de ustedes','menos_correos'],['how do I cancel my request?','cerrar'],['the plumber ghosted me','no_contesta'],
  ['can other people see my phone number?','mi_telefono'],['how do I know this guy is legit?','confianza'],['is there a monthly fee for contractors?','costo'],['how do I accept an offer?','elegir'],['delete my account please','eliminar_cuenta']])assert.deepEqual(delSitio(t).temas,[x],t);
 for(const t of ['necesito editar un video','quiero cerrar el patio con malla','me pueden mandar una persona a limpiar mañana?','no me responde el control del portón','mi carro no responde al acelerar','quiero pagar la luz por la página','dónde puedo calificar para un bono de vivienda','cómo trabaja un topógrafo?','looking for a certified electrician','how much does a plumber charge for a visit?','I need someone to fix my website','my dog never came back','necesito cancelar mi internet'])assert.deepEqual(delSitio(t).temas,[],t);
});
test('«necesito un plomero en Escazú» is a list, not one more question',async()=>{
 const {certezaDe}=await lib('lib/asistente/objetivo.ts');for(const t of ['necesito un plomero','necesito un jardinero','ocupo un pintor'])assert.equal(certezaDe(t),'segura',t);
 const [r]=await charlaLocal(ruta,['necesito un plomero en Escazú']);assert.match(r,/Fontanería en Escazú/);assert.doesNotMatch(r,/¿Busca/);
});
test('what they do is never the place where they work',async()=>{
 const {trabajoDicho}=await lib('lib/asistente/flujos/documentos/historia.ts');
 for(const [t,p,l,f] of [['Hago instalaciones, tableros y paneles desde hace 3 años','','','Hago instalaciones, tableros y paneles'],['Instalaciones, tableros y paneles desde hace 3 años','','','Instalaciones, tableros y paneles'],['Reparaciones, soldadura 4 años','','','Reparaciones, soldadura'],['I do floors, windows and carpets since 2021','','','I do floors, windows and carpets'],['Limpio casas en Escazú desde 2020','','','Limpio casas en Escazú'],
  ['Hago instalaciones en Hotel Sol desde 2019','','Hotel Sol','Hago instalaciones'],['cajera, palí 2019 a 2022','Cajera','Palí',''],['mesero, soda la esquina, 2020 a 2021','Mesero','Soda la esquina',''],['Ventas, Gollo 2015 a 2018','Ventas','Gollo','']]){const x=trabajoDicho(t);assert.deepEqual([x.puesto,x.lugar,x.funciones],[p,l,f],t);}
 // Studies said among other things are not a place of work.
 const c1=(await charlaLocal(ruta,['make my resume','Dana Reed, cashier',"I have a C1 certificate, and I'm studying tourism at the university, second year"],'en')).at(-1);assert.doesNotMatch(c1,/"lugar":"University/);
 const {guardado:g}=await documentoLocal(ruta,['hacer currículum','Marvin Solano, electricista','Hago instalaciones, tableros y paneles desde hace 3 años','listo']);
 assert.equal(g.cv.experiencia[0].organization,'');assert.doesNotMatch(g.cv.resumen,/tableros/i);
});
const lineas=g=>g.items.map(i=>[i.description,i.quantity,i.unit_price]);
test('who somebody is, or the client, is never a work with a price',async()=>{
 const {presentacionSola,personaSola}=await lib('lib/asistente/flujos/documentos/nombres.ts');
 for(const t of ['pintor','soy electricista','técnico en refrigeración','house painter','soy Natalia de SolTec'])assert.equal(presentacionSola(t),'oficio',t);
 for(const t of ['Cerrajería La Llave','Soda La Esquina','Taller El Roble'])assert.equal(presentacionSola(t),'negocio',t);
 for(const t of ['pintura','pintar sala 80 mil','Pintura General','cambio de tablero','puerta de madera','lavado de sillón','server installation','jardinería residencial'])assert.equal(presentacionSola(t),null,t);
 for(const [t,x] of [['doña Flor Arias','Doña Flor Arias'],['FLOR ARIAS SOTO','Flor Arias Soto'],['Mark Reed','Mark Reed'],['Pintura General',''],['pool cleaning','']])assert.equal(personaSola(t),x,t);
 for(const [l,t,cliente] of [['es',['hacer una cotización','pintor','pintar sala 80 mil','no','Marta Ruiz','no'],'Marta Ruiz'],['es',['hacer una cotización','doña Flor Arias','pintar sala 80 mil','no','no'],'Doña Flor Arias'],['es',['hacer una cotización','Cerrajería La Llave','pintar sala 80 mil','no','Marta Ruiz','no'],'Marta Ruiz']]){
  const {guardado:g,salida}=await documentoLocal(ruta,t,l);assert.ok(g,salida.join('\n--\n'));assert.deepEqual(lineas(g),[['Pintar sala',1,80000]],t.join(' / '));assert.equal(g.clientName,cliente);}
});
test('an amount, how many and another work in one line: all of it, and what is not clear is asked',async()=>{
 const {montoYCuantos}=await lib('lib/asistente/flujos/documentos/lineas.ts');
 assert.deepEqual(montoYCuantos('20 mil, 8 semanas, más un filtro en 60 mil','Limpieza'),[{descripcion:'Limpieza (semanas)',cantidad:8,precio:null,duda:20000},{descripcion:'Un filtro',cantidad:1,precio:60000}]);
 assert.deepEqual(montoYCuantos('20 mil, 8 semanas',''),[]);for(const t of ['3 tomas a 15 mil cada una y mano de obra 40 mil','pintar sala 80 mil','20 mil, 8 semanas, más un filtro'])assert.equal(montoYCuantos(t,'Limpieza'),null,t);
 for(const [cual,sale] of [['each',[['Pool cleaning (weeks)',8,40],['One filter',1,125]]],['all together',[['Pool cleaning (8 weeks)',1,40],['One filter',1,125]]]]){
  const {guardado:g,salida}=await documentoLocal(ruta,['make a quote','pool cleaning','$40, 8 weeks, plus one filter for $125',cual,'Mark Reed','no'],'en');
  assert.match(salida[2],/\$40 for each one or for all 8/);assert.ok(g,salida.join('\n--\n'));assert.deepEqual(lineas(g),sale);assert.ok(g.items.every(i=>i.currency==='USD'));}
});
test('a name in capitals is a name, in every document',async()=>{
 const {sinGritar}=await lib('lib/asistente/flujos/documentos/_comun.ts');
 for(const [a,b] of [['ERICK MORA VEGA','Erick Mora Vega'],['MARÍA DE LOS ÁNGELES RUIZ','María de los Ángeles Ruiz'],['GRUPO ICE','GRUPO ICE'],['VEGA S.A.','VEGA S.A.'],['Karen Blake','Karen Blake'],['CHEF','CHEF']])assert.equal(sinGritar(a),b);
 for(const [l,t] of [['es',['hacer currículum','ERICK MORA VEGA']],['es',['hacer currículum','SOY ERICK MORA VEGA']],['es',['hacer currículum','ERICK MORA VEGA, ELECTRICISTA, 8777-1234']],['es',['hacer currículum ERICK MORA VEGA']],['es',['hacer carta de presentación','ERICK MORA VEGA']]]){const r=(await charlaLocal(ruta,t,l)).at(-1);assert.match(r,/"nombre":"Erick Mora Vega"/,t.join(' / '));assert.doesNotMatch(r,/"puesto":"[^"]*MORA/i);}
});
test('two questions in one line get two answers, and applying is not a job called «postulo»',async()=>{
 const di=async(t,l='es')=>(await charlaLocal(ruta,[t],l))[0];
 for(const [t,l,a,b] of [['¿cuánto cuesta usar esto y cómo cierro mi solicitud?','es',/gratis/i,/Cerrar solicitud/],['how much does it cost to post here and how do I close my request?','en',/free/i,/close/i]]){const r=await di(t,l);assert.match(r,a);assert.match(r,b);}
 for(const t of ['¿cómo me postulo a un empleo?','cómo hago para postularme a un puesto','cómo me puedo postular a un trabajo','como hago para aplicar al primero'])assert.match(await di(t),/toque "Postularme"/,t);
 for(const t of ['cuánto cuesta usar una grúa','cuánto cobran por pintar aquí en Escazú','how much is it to post a fence']){const {delSitio}=await lib('lib/asistente/sobre-el-sitio.ts');assert.deepEqual(delSitio(t).temas,[],t);}
});
test('a letter that mentions an account is a letter',async()=>{
 for(const [l,t] of [['en','Can you draft a letter for the bank to close my account'],['es','hágame una carta para el banco para cerrar mi cuenta']]){const [r]=await charlaLocal(ruta,[t],l);assert.match(r,/"tipo":"otra"/,r);assert.doesNotMatch(r,/tab=cuenta/);}
});
test('the guided answers say what the screens do',async()=>{
 const f=readFileSync(new URL('../../src/app/api/ai-assistant/route.ts',import.meta.url),'utf8');
 for(const x of ['aparece \\"Dejar reseña\\"','contra el padrón','por ese mismo chat le envía su currículum'])assert.ok(!f.includes(x),x);
});
