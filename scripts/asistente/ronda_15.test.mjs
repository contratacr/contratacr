// node --test scripts/asistente/ronda_15.test.mjs — causes left open by round 14, fixed by code (no model).
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';
const {ctxDe,pro}=await import('./_crear-helpers.mjs');
import {conversar} from './_flujos.mjs';
const src='../../src/lib/asistente/',doc=src+'flujos/documentos/';
const motor=await import(src+'flujos/motor.ts');
const cv=(await import(doc+'cv.ts')).default;
const {conFechas,juntarFechas,noRecuerdaFecha}=await import(doc+'fechas.ts'),{periodoEn}=await import(doc+'historia.ts');
const {servidorDeDocumentos}=await import(doc+'servidor.ts');
Object.assign(servidorDeDocumentos,{cuenta:async()=>({nombre:'Karla Jiménez',correo:'karla@example.com',telefono:'88887777',ubicacion:'',enlace:''}),ultimoCv:async()=>null});
const con=(respuestas,o={})=>{let i=0;return {...ctxDe(pro),...o,ia:async(_p,_n,validar)=>validar(respuestas[Math.min(i++,respuestas.length-1)])};};
const campo=(c,l)=>c.ultima.card?.fields.find(f=>f.label===l)?.value??'';
const V=(o={})=>({accion:'seguir',puesto:'Cajera',da_igual_el_puesto:false,trabajos:[],estudios:[],habilidades:['Excel'],idiomas:['Español'],nombre:'',ubicacion:'',telefono:'',correo:'',resumen:'',...o});
const HOY='2026-12-22',fechas=t=>periodoEn(conFechas(t,HOY)).fechas;

test('dates said from today get their month and year',()=>{
 for(const [t,f] of [['since last october','10/2026 – Present'],['desde setiembre','09/2026 – Present'],['desde el 3 de febrero','02/2026 – Present'],['since May 12th','05/2026 – Present'],['desde agosto pasado','08/2026 – Present'],['since march last year','03/2025 – Present'],['desde el año pasado en junio','06/2025 – Present'],['de julio a octubre del año pasado','07/2025 – 10/2025'],['from november to february 2024','11/2023 – 02/2024'],['desde hace 5 meses','07/2026 – Present'],['desde el mes pasado','11/2026 – Present'],['since the year before last','2024 – Present'],['del 3 de abril de 2021 al 9 de mayo de 2023','04/2021 – 05/2023']])assert.equal(fechas(t),f,t);
 // What has another reading, or has its year, stays as it was.
 for(const t of ['disponible desde enero','available since january','from june to august','de junio a agosto','puedo empezar desde marzo','since march 2020','desde abril de 2019','cuido a mi tía hace 4 años'])assert.equal(conFechas(t,HOY),t);
});
test('the year of leaving is not the year of starting',()=>{
 for(const [t,f] of [['me fui en 2021','hasta 2021'],['renuncié en marzo de 2020','hasta 03/2020'],['I quit in 2019','until 2019'],['they fired me, i left there in June 2023','until 06/2023'],['hasta 2018','hasta 2018'],['salí hace 3 años','hasta 2023'],['i left 2 years ago','until 2024'],['empecé en 2016 y me fui en 2020','2016 – 2020'],['started in 2017, got laid off in 2021','2017 – 2021'],['de 2019 hasta 2022','2019 – 2022'],['desde 2020','2020 – Present'],['salí del cole en 2014','2014']])assert.equal(fechas(t),f,t);
 assert.equal(juntarFechas('hasta 2021','2018'),'2018 – 2021');assert.equal(juntarFechas('2018 – Present','until 03/2021'),'2018 – 03/2021');assert.equal(juntarFechas('2023','hasta 2021'),'hasta 2021');
});
test('a date not remembered is understood however it is said',()=>{
 for(const t of ['la verdad ni sé en qué año fue','las fechas no las tengo claras','no me acuerdo cuándo entré','I honestly can’t recall what year that was','the dates, i forgot','se me olvidó el año'])assert.ok(noRecuerdaFecha(t),t);
 for(const t of ['no sé usar Excel','no recuerdo el nombre del jefe','i dont know French','trabajé dos años'])assert.equal(noRecuerdaFecha(t),false,t);
});
test('résumé with the model: relative dates, end only, and what is not remembered is not asked',async()=>{
 const en=conversar(motor,cv,con([V({puesto:'Barista',trabajos:[{puesto:'Barista',lugar:'Café Tucán',fechas:'since October 2026',funciones:'making coffee'}]})],{locale:'en'}));
 await en.abre('make my resume, barista at Café Tucán since last october, making coffee');await en.dice('that is all');
 assert.equal(en.ultima.kind,'confirm',en.ultima.text);assert.match(campo(en,'Experience'),/Café Tucán \(10\/2026 – Present\)/);
 for(const leida of ['2021','desde 2021','hasta 2021']){
  const c=conversar(motor,cv,con([V({puesto:'Bodeguero',trabajos:[{puesto:'Bodeguero',lugar:'Almacén Ujarrás',fechas:leida,funciones:'acomodaba mercadería'}]})]));
  await c.abre('hacer cv de bodeguero, estuve en Almacén Ujarrás, me fui en 2021, acomodaba mercadería');await c.dice('eso es todo');
  assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Experiencia'),/Ujarrás \(hasta 2021\)/,leida);
 }
 const uno={puesto:'Cocinero',lugar:'Hotel Tenorio',fechas:'',funciones:'preparaba desayunos'},dos={puesto:'Mesero',lugar:'Soda Yolanda',fechas:'2019 a 2021',funciones:'atendía mesas'};
 const o=conversar(motor,cv,con([V({puesto:'Cocinero',trabajos:[uno,dos],estudios:['Técnico en cocina, INA']})]));
 await o.abre('currículum de cocinero: fui cocinero en Hotel Tenorio, preparaba desayunos, ni sé en qué año fue; mesero en Soda Yolanda de 2019 a 2021, atendía mesas; técnico en cocina en el INA, tampoco me acuerdo del año');
 for(let i=0;i<4&&o.ultima.kind!=='confirm';i++){assert.doesNotMatch(o.ultima.text,/qué año/i);await o.dice('omitir');}
 assert.match(campo(o,'Experiencia'),/Hotel Tenorio\n/);assert.match(campo(o,'Experiencia'),/2019 – 2021/);
});
test('résumé without the model: «ni sé en qué año» closes the question, for a job and for a study',async()=>{
 const c=conversar(motor,cv,ctxDe(pro));await c.abre('hacer cv');await c.dice('mesero');await c.dice('mesero');await c.dice('Soda Yolanda');
 assert.match(c.ultima.text,/qué año a qué año/);await c.dice('uy, ni sé en qué año fue');assert.doesNotMatch(c.ultima.text,/qué año/i,c.ultima.text);
 const s=conversar(motor,cv,ctxDe(pro));await s.abre('hacer cv');await s.dice('mesero');await s.dice('mesero');await s.dice('Soda Yolanda');await s.dice('me fui en 2021');assert.doesNotMatch(s.ultima.text,/qué año/i);assert.match(JSON.stringify(s.estado),/hasta 2021/);
});

const cotizacion=(await import(doc+'cotizacion.ts')).default,{regaladas,telefonosDe}=await import(doc+'de-quien.ts'),{lineasDichas,precioDicho}=await import(doc+'lineas.ts');
const Q=(o={})=>({accion:'seguir',lineas:[],cliente:'',quien_cotiza:'',negocio:'',telefono_propio:'',iva:'',dias:0,notas:[],descuento:{porcentaje:0,monto:0,solo_en:'',solo_nota:false},pregunta:'',...o});
const linea=(trabajo,precio=null,cantidad=1)=>({trabajo,cantidad,precio,es_por_unidad:true});

test('which work goes free, and which does not',()=>{
 const l=['Pulido de piso','Traslado','Limpieza final'];
 for(const [t,s] of [['pulido de piso 90 mil, el traslado va por mi cuenta',[0,1,0]],['pulido 90 mil; el traslado y la limpieza final van de cortesía',[0,1,1]],['pulido 90 mil. La limpieza final, esa se la regalo',[0,0,1]],['pulido 90 mil, por el traslado no le cobro nada',[0,1,0]],['pulido 90 mil, no le cobro el IVA',[0,0,0]],['el traslado va gratis, no, mejor sí se lo cobro, el traslado ya no va gratis',[0,0,0]],['pulido 90 mil, traslado, limpieza final',[0,0,0]]])assert.deepEqual(regaladas(l,[t]).map(Number),s,t);
 const e=['Deck staining','Hauling','Cleanup'];
 for(const [t,s] of [["deck staining $400, I'll throw in the cleanup",[0,0,1]],['deck staining $400 and hauling is on the house',[0,1,0]],["deck $400, I won't charge for hauling",[0,1,0]],['deck $400 tax free, hauling',[0,0,0]],['deck $400, free estimate',[0,0,0]]])assert.deepEqual(regaladas(e,[t]).map(Number),s,t);
 for(const t of ['eso va de regalo','de cortesía','that one is on me','I won’t charge for that'])assert.equal(precioDicho(t,{descripcion:'Traslado',cantidad:1,precio:null}),'0',t);
 assert.deepEqual(lineasDichas('pulir el piso 90 mil, traslado gratis').lineas.map(x=>[x.descripcion,x.precio]),[['Pulir el piso',90000],['Traslado',0]]);
});
test('a quote with something free does not ask its price, and says it costs nothing; without saying it, it asks',async()=>{
 const l=[linea('Pulido de piso',90000),linea('Traslado de muebles')];
 const c=conversar(motor,cotizacion,con([Q({lineas:l,cliente:'Marcela Ugalde'})]));await c.abre('cotización para Marcela Ugalde: pulido de piso 90 mil, el traslado de muebles va por mi cuenta');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.match(campo(c,'Trabajos'),/Traslado de muebles: sin costo/);assert.match(campo(c,'Total'),/90.000/);
 const en=conversar(motor,cotizacion,con([Q({lineas:[linea('Cleanup'),linea('Deck staining',400)],cliente:'Grace Whitfield'})],{locale:'en'}));await en.abre("quote for Grace Whitfield: I'll throw in the cleanup, deck staining $400");
 assert.equal(en.ultima.kind,'confirm',en.ultima.text);assert.match(campo(en,'Work'),/Cleanup: no charge/);assert.match(campo(en,'Total'),/\$400/);
 const p=conversar(motor,cotizacion,con([Q({lineas:l,cliente:'Marcela Ugalde'})]));await p.abre('cotización para Marcela Ugalde: pulido de piso 90 mil y traslado de muebles');assert.match(p.ultima.text,/Cuánto cobra por "Traslado de muebles"/);
 await p.dice('ese se lo regalo');assert.equal(p.ultima.kind,'confirm',p.ultima.text);assert.match(campo(p,'Trabajos'),/sin costo/);
});
test('each phone goes with who was named right before it',()=>{
 const f=(t,c='Marcela Ugalde',p=['Pisos Barva'])=>{const r=telefonosDe(t,c,p);return [r.cliente,r.propio];};
 for(const [t,s] of [['para Marcela Ugalde, 8888 1201. Pisos Barva, 8888 1202',['88881201','88881202']],['soy de Pisos Barva, 8888 1202, la clienta es Marcela, 8888 1201',['88881201','88881202']],['my number is 8888 1202 and hers is 8888 1201',['88881201','88881202']],['8888 1202 es el mío',['','88881202']],['me pueden llamar al 8888 1202',['','88881202']],['el cel es 8888 1202',['','']],['8888 1201 Marcela',['88881201','']]])assert.deepEqual(f(t),s,t);
});
test('the phone of who charges is not put as the client\'s, in any order',async()=>{
 const l=[linea('Pulido de piso',90000)],q=Q({lineas:l,cliente:'Marcela Ugalde',negocio:'Pisos Barva'});
 for(const t of ['cotización de pulido de piso 90 mil para Marcela Ugalde, la hace Pisos Barva, teléfono 8888 1202','cotización de pulido de piso 90 mil para Marcela Ugalde. Me pueden llamar al número 8888 1202, Pisos Barva']){
  const c=conversar(motor,cotizacion,con([q]));await c.abre(t);assert.equal(c.ultima.kind,'confirm',c.ultima.text);assert.equal(campo(c,'Cliente'),'Marcela Ugalde',t);assert.match(campo(c,'Quien cotiza'),/Pisos Barva.*8888-1202/,t);
 }
 const d=conversar(motor,cotizacion,con([q]));await d.abre('soy de Pisos Barva, 8888 1202, hágame una cotización de pulido de piso 90 mil, la clienta es Marcela Ugalde, 8888 1201');
 assert.match(campo(d,'Cliente'),/Marcela Ugalde\n8888[ -]1201/);assert.match(campo(d,'Quien cotiza'),/8888-1202/);
});

const {decidir}=await import(src+'decidir.ts'),{temaDeContratacr,respuestaFija}=await import(src+'limites.ts'),{objetivoDe,certezaDe}=await import(src+'objetivo.ts'),{sinCondiciones,conCondiciones}=await import(src+'condiciones.ts');
const o={pagina:'es',user:null,anterior:null},en={...o,pagina:'en'};
test('general: an account here, and not one of something else',()=>{
 for(const t of ['cómo hago para sacar una cuenta','quiero crearme un usuario','me inscribo con google?','quiero unirme a contratacr','me gustaria registrar mi correo, cómo me registro'])assert.equal(decidir(t,o).tool,'ayuda_registro',t);
 for(const t of ['how can i join this','can i set up an account','how do i get an account'])assert.equal(decidir(t,en).tool,'ayuda_registro',t);
 for(const t of ['quiero abrir una cuenta en el banco','crear una cuenta de Instagram para mi soda','quiero inscribirme en un gimnasio en Heredia','i want to join a yoga class in Escazú'])assert.notEqual(decidir(t,t.startsWith('i ')?en:o).tool,'ayuda_registro',t);
});
test('general: leaving a review and the invoice have their answer; the searches stay searches',()=>{
 for(const t of ['cómo le doy estrellas a la muchacha que limpió','dónde escribo una reseña del cerrajero','quiero calificar al jardinero','where do i post a review of the electrician','how can i rate my cleaner'])assert.equal(temaDeContratacr(t),'ccr_dejar_resena',t);
 for(const t of ['los profesionales dan factura?','puedo pedirle factura al cerrajero','ustedes facturan el trabajo?','will i get a receipt from them','do you guys send invoices'])assert.equal(temaDeContratacr(t),'ccr_factura',t);
 for(const t of ['busco dentista con buenas reseñas','quién es el mejor calificado','ocupo un contador para las facturas','se me perdió la factura del agua','rate for a plumber per hour','quiero poner cerámica en el baño','busco pintor, quiero pintar la sala'])assert.equal(temaDeContratacr(t),null,t);
 assert.equal(temaDeContratacr('mis clientes pueden dejarme reseñas?'),'ccr_resenas');assert.equal(temaDeContratacr('puedo quitar una reseña mala'),'ccr_resenas');
 assert.equal(decidir('busco dentista con buenas reseñas en Cartago',o).tool,'buscar_opciones');
 // Only what is true: no invoice is promised, and no price is said.
 for(const l of ['es','en']){const r=respuestaFija('ccr_factura',l).text;assert.match(r,/ni emite facturas|or issue invoices/);assert.doesNotMatch(r,/[₡$]|\d/);}
});
test('general: the wheelchair of a person is a condition, not the thing looked for; and it is said',()=>{
 for(const [t,s] of [['busco un café en Grecia, mi papá usa silla de ruedas','busco un café en Grecia, mi papá'],['ocupo un salón de belleza accesible para silla de ruedas','ocupo un salón de belleza'],['i need a vet, i get around in a wheelchair','i need a vet, i'],['pool that is wheelchair accessible','pool that is'],['electricista que dé factura electrónica','electricista']])assert.equal(sinCondiciones(t),s);
 for(const t of ['quién vende sillas de ruedas','reparación de sillas de ruedas','where can i buy crutches','ocupo una andadera','repuestos para silla de ruedas']){assert.equal(sinCondiciones(t),t);assert.equal(objetivoDe(t)?.servicio,'venta_equipo_medico_dental',t);}
 assert.equal(objetivoDe('un veterinario, ando en muletas')?.servicio===objetivoDe('un veterinario')?.servicio,true);assert.equal(certezaDe('busco electricista, uso silla de ruedas'),'segura');
 const r={kind:'answer',text:'Cafeterías en Grecia:',items:[{title:'Uno'}]};
 assert.match(conCondiciones(r,'busco un café, mi papá usa silla de ruedas','es').text,/^No puedo filtrar.*silla de ruedas.*Cafeterías en Grecia:$/);assert.match(conCondiciones(r,'a plumber who gives an invoice','en').text,/invoice/);
 for(const t of ['quién vende sillas de ruedas','busco un café','necesito construir una rampa para silla de ruedas','un contador que me haga las facturas'])assert.equal(conCondiciones(r,t,'es').text,r.text,t);
 assert.equal(conCondiciones({kind:'answer',text:'Nada',items:[]},'café con silla de ruedas','es').text,'Nada');
});
