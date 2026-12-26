import test from 'node:test';
import assert from 'node:assert/strict';
import {ctxDe,pro,cliente,visitante,applyConfirmed,servidor} from './_crear-helpers.mjs';
import {conversar,valorDe} from './_flujos.mjs';
const motor=await import('../../src/lib/asistente/flujos/motor.ts');
const [cot,cv,carta]=await Promise.all(['cotizacion','cv','carta'].map(async n=>(await import(`../../src/lib/asistente/flujos/documentos/${n}.ts`)).default));
const {servidorDeDocumentos:srv,huella}=await import('../../src/lib/asistente/flujos/documentos/servidor.ts');
const lineasMod=await import('../../src/lib/asistente/flujos/documentos/lineas.ts');
const historia=await import('../../src/lib/asistente/flujos/documentos/historia.ts');
const originales={...srv};

/** Un servidor de mentira que se porta como el de verdad: por id, de una sola cuenta. */
function servidorFalso({cuenta={nombre:'Ana Solís',correo:'ana@example.com',telefono:'88880000',ubicacion:'Atenas, Alajuela, Costa Rica',enlace:''},ultimo=null}={}){
 const docs=new Map(),pedidos=[];
 const guardar=(id,dueno,dato)=>{const v=docs.get(id);if(v&&v.dueno!==dueno)return false;docs.set(id,{...dato,dueno,n:v?.n??docs.size+1});return true;};
 Object.assign(srv,originales,{
  cuenta:async ctx=>ctx.user?cuenta:null,ultimoCv:async ctx=>ctx.user?ultimo:null,
  esSuyo:async(tipo,id,ctx)=>docs.get(id)?.dueno===ctx.user?.id&&docs.get(id)?.tipo===tipo,
  guardarCotizacion:async(b,ctx)=>{pedidos.push(b);return guardar(b.documentId,ctx.user.id,{tipo:'cotizacion',b})?{ok:true,id:b.documentId,numero:String(docs.get(b.documentId).n).padStart(4,'0'),archivo:'Cotizacion.pdf'}:{ok:false,error:'Esta cotización ya no se puede cambiar. Haga una nueva.'};},
  guardarDocumento:async(o,ctx)=>{pedidos.push(o);return guardar(o.id,ctx.user.id,o)?{ok:true}:{ok:false,error:'No se pudo guardar.'};},
 });
 return {docs,pedidos};
}
const charla=(f,ctx)=>conversar(motor,f,ctx);
const registro={applyConfirmed};
const dice=async(c,...ts)=>{for(const t of ts){const r=await c.dice(t);assert.equal(r.via,'flujo',`${t} → ${r.via}: ${c.ultima?.text??''}`);}return c.ultima;};

test('cotización: todo en un mensaje, en español, con el total antes de confirmar',async()=>{
 const s=servidorFalso(),c=charla(cot,ctxDe(pro));
 await c.abre('Hágame una cotización para Rosa Mora: 3 tomas a 15 mil cada una y mano de obra 40 mil, más IVA, WhatsApp 8888-7777, válida 30 días');
 const r=await dice(c,'Omitir').catch(()=>c.ultima);
 assert.equal(r.kind,'confirm',r.text);
 assert.equal(valorDe(r,'Trabajos'),'Tomas: 3 × ₡15.000 = ₡45.000\nMano de obra: ₡40.000');
 assert.equal(valorDe(r,'Cliente'),'Rosa Mora\n8888-7777');
 assert.equal(valorDe(r,'Total'),'₡96.050');assert.equal(valorDe(r,'IVA (13 %)'),'₡11.050');assert.equal(valorDe(r,'Vale por'),'30 días');
 const h=await c.confirma(registro);
 assert.equal(h.ok,true,h.error);assert.match(h.text,/N\.º 0001 para Rosa Mora es de ₡96\.050/);
 assert.equal(h.archivo.generar.tipo,'cotizacion');assert.ok(s.docs.has(h.archivo.generar.datos.id));
 assert.deepEqual(s.pedidos[0].items,[{description:'Tomas',quantity:3,unit_price:15000},{description:'Mano de obra',quantity:1,unit_price:40000}]);
 assert.equal(s.pedidos[0].taxMode,'mas_iva');assert.equal(s.pedidos[0].clientPhone,'88887777');assert.equal(s.pedidos[0].validDays,30);
});
test('cotización: paso a paso; un precio que falta se pregunta y no se inventa',async()=>{
 servidorFalso();const c=charla(cot,ctxDe(pro));
 let r=await c.abre('Quiero hacer una cotización');assert.match(r.text,/Qué trabajo va a cotizar/);
 r=await dice(c,'pintar la sala 80 mil, reparar el portón');
 r=/otro trabajo/.test(r.text)?await dice(c,'No, eso es todo'):r;
 assert.match(r.text,/Cuánto cobra por "Reparar el portón"/);
 r=await dice(c,'45');assert.match(r.text,/¿Son 45 mil\?/);
 r=await dice(c,'200 dólares');assert.match(r.text,/en colones/);
 r=await dice(c,'45 mil');assert.match(r.text,/Para quién/);
 r=await dice(c,'Para Hotel Las Brisas');assert.match(r.text,/incluyen el IVA/);
 r=await dice(c,'Sin IVA');r=await dice(c,'garantía de 3 meses');
 assert.equal(r.kind,'confirm',r.text);assert.equal(valorDe(r,'Total, sin IVA'),'₡125.000');assert.equal(valorDe(r,'Nota'),'Garantía de 3 meses.');assert.equal(valorDe(r,'Vale por'),'15 días');
});
test('cotización: corregir en el resumen y después de entregarla, sobre la misma',async()=>{
 const s=servidorFalso(),c=charla(cot,ctxDe(pro));
 await c.abre('Cotización para Luis Rojas: pintar sala 80 mil y reparar portón 45 mil, IVA incluido');await dice(c,'Omitir');
 let r=await dice(c,'el portón a 50 mil');assert.equal(valorDe(r,'Total'),'₡130.000');
 r=await dice(c,'agregue limpieza final 10 mil');assert.equal(valorDe(r,'Total'),'₡140.000');
 r=await dice(c,'quite la limpieza');assert.equal(valorDe(r,'Total'),'₡130.000');
 const a=await c.confirma(registro);assert.equal(a.ok,true,a.error);
 r=await dice(c,'cambie la sala a 90 mil');assert.equal(valorDe(r,'Total'),'₡140.000');
 r=await dice(c,'el cliente es Luisa Rojas');assert.equal(valorDe(r,'Cliente'),'Luisa Rojas');
 const b=await c.confirma(registro);assert.equal(b.ok,true,b.error);
 assert.equal(b.archivo.generar.datos.id,a.archivo.generar.datos.id);assert.equal(s.docs.size,1);
});
test('cotización: tocar Confirmar dos veces deja una sola',async()=>{
 const s=servidorFalso(),c=charla(cot,ctxDe(pro));
 await c.abre('Cotización para Ana Mora: podar árbol 30 mil, sin IVA');await dice(c,'Omitir');
 await c.confirma(registro);const uno=c.ultima;await registro.applyConfirmed({tool:uno.card.tool,input:JSON.parse(JSON.stringify(uno.card.input))},c.ctx);
 assert.equal(s.docs.size,1);
});
test("cambiar algo: solo ofrece lo que la persona conoce",async()=>{
 servidorFalso();const c=charla(cv,ctxDe(cliente));await c.abre("hacer currículum");await dice(c,"cajera","Cajera en Walmart de 2019 a 2022, cobraba","No, eso es todo","Omitir","Omitir","Omitir");
 const r=await dice(c,"cambiar algo");const n=r.chips.map(x=>x.label);assert.ok(n.includes("Experiencia"));assert.ok(n.every(x=>x&&!/base|^documento/i.test(x)),n.join());
});
test('cotización: cancelar no guarda; el documento de otra cuenta no se cambia',async()=>{
 const s=servidorFalso(),c=charla(cot,ctxDe(pro));
 await c.abre('Haga una cotización para Ana Mora: podar árbol 30 mil');assert.equal((await c.dice('cancelar')).via,'cancelado');assert.equal(s.docs.size,0);
 const d=charla(cot,ctxDe(pro));await d.abre('Cotización para Ana Mora: podar árbol 30 mil, sin IVA');await dice(d,'Omitir');await d.confirma(registro);
 const otra=JSON.parse(JSON.stringify(d.ultima.card.input));
 const r=await applyConfirmed({tool:'hacer_cotizacion',input:otra},ctxDe({id:'u-otro',isProfessional:true,isAdminPro:false}));
 assert.equal(r.ok,false);assert.equal([...s.docs.values()][0].dueno,'u-pro');
});
test('cotización: en inglés; sin cuenta se piden los datos y la sesión va al final; una cuenta de cliente recibe el camino',async()=>{
 servidorFalso();const c=charla(cot,ctxDe(visitante,{locale:'en'}));
 await c.abre('Make a quote for Mary Smith: 3 outlets at 15,000 each and labor 40,000, tax included');
 const r=await dice(c,'Skip');assert.equal(r.kind,'confirm',r.text);
 assert.equal(valorDe(r,'Work'),'Outlets: 3 × ₡15,000 = ₡45,000\nLabor: ₡40,000');assert.equal(valorDe(r,'Client'),'Mary Smith');assert.equal(r.card.pideSesion,true);
 const d=charla(cot,ctxDe(cliente));const n=await d.abre('hacer una cotización');assert.equal(n.kind,'answer');assert.match(n.text,/perfil profesional/);assert.equal(n.href,'/registro/profesional');
});
test('cotización: quien quiere que le coticen no entra aquí',()=>{
 const f=t=>t.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 for(const t of ['quiero una cotización de pintura','necesito una cotización para pintar mi casa','I need a quote for plumbing','pedir cotización'])assert.equal(cot.empieza.test(f(t)),false,t);
 for(const t of ['hacer una cotización','quiero hacer una cotización','hágame una cotización para Ana','necesito cotizarle a un cliente','make a quote'])assert.equal(cot.empieza.test(f(t)),true,t);
});
test('líneas: el modelo ordena, pero un monto nunca sale de él',async()=>{
 const texto='le cambio al señor las 3 tomas del cuarto que valen 15 mil cada una, también lo de revisar el tablero';
 const l=await lineasMod.leerLineas(texto,'',{ia:async()=>null});assert.ok(l.every(x=>x.precio===null||x.precio===15000),JSON.stringify(l));
});

test('currículum: paso a paso, un trabajo a la vez, solo con lo que dijo',async()=>{
 const s=servidorFalso(),c=charla(cv,ctxDe(cliente));
 let r=await c.abre('Quiero hacer mi currículum');assert.match(r.text,/puesto busca/);
 r=await dice(c,'Busco trabajo de cajera');assert.match(r.text,/un trabajo que ha tenido/);
 r=await dice(c,'Cajera en Walmart');assert.match(r.text,/De qué año/);
 r=await dice(c,'de 2019 a 2022');assert.match(r.text,/Qué hacía ahí/);
 r=await dice(c,'atendía clientes, manejaba la caja');assert.match(r.text,/Tuvo otro trabajo/);
 r=await dice(c,'Sí, agregar otra');r=await dice(c,'Fui salonera en Soda Mary desde 2023 hasta hoy, servía mesas');assert.match(r.text,/Tuvo otro trabajo/);
 r=await dice(c,'No, eso es todo');assert.match(r.text,/Qué estudió/);
 r=await dice(c,'Bachillerato en el Liceo de Atenas, 2015');r=await dice(c,'No, eso es todo');
 r=await dice(c,'servicio al cliente, Excel y cobros');r=await dice(c,'Español nativo, inglés básico');assert.equal(r.kind,'confirm',r.text);
 r=await dice(c,'cambiar diseño a Moderna');assert.equal(r.kind,'confirm',r.text);
 assert.match(valorDe(r,'Experiencia'),/Cajera, Walmart \(2019 – 2022\)\nAtendía clientes, manejaba la caja\n\nSalonera, Soda Mary \(2023 – Actualidad\)/);
 assert.equal(valorDe(r,'Nombre'),'Ana Solís');assert.doesNotMatch(JSON.stringify(r.card.fields),/puntual|responsable|undefined|"-"/i);
 const h=await c.confirma(registro);assert.equal(h.ok,true,h.error);assert.match(h.archivo.url,/^\/api\/cv\/documento\/[0-9a-f-]{36}$/);assert.equal(h.archivo.name,'Ana-Solis-CV.pdf');
 const g=[...s.docs.values()][0];assert.equal(g.cv.experiencia[0].title,'Salonera');assert.equal(g.cv.experiencia[0].period,'2023 – Present');assert.equal(g.cv.educacion[0].organization,'Liceo de Atenas');assert.equal(g.cv.diseno.plantilla,'moderna');assert.equal(g.cv.telefono,'8888-0000');
 r=await dice(c,'agregue licencia B1');assert.match(valorDe(r,'Habilidades'),/Licencia B1/);
 r=await dice(c,'quite Excel');assert.doesNotMatch(valorDe(r,'Habilidades'),/Excel/);
 const b=await c.confirma(registro);assert.equal(b.archivo.url,h.archivo.url);assert.equal(s.docs.size,1);
});
test('currículum: en un mensaje, en inglés y sin cuenta; el nombre se toma al entrar',async()=>{
 servidorFalso();const c=charla(cv,ctxDe(visitante,{locale:'en'}));
 let r=await c.abre('Make my resume for cashier. I worked as a cashier at Walmart from 2019 to 2022, served customers');
 for(let i=0;i<8&&r.kind==='question';i++)r=await dice(c,/add another|another job/i.test(r.text)?'No, that is all':'Skip');
 assert.equal(r.kind,'confirm',r.text);assert.equal(r.card.pideSesion,true);assert.match(valorDe(r,'Experience'),/Cashier, Walmart \(2019 – 2022\)/);assert.equal(valorDe(r,'Name'),undefined);
 const d=conversar(motor,cv,ctxDe(cliente,{locale:'en'}));const t=await motor.turno(cv,c.estado,'',d.ctx);
 assert.equal(t.result.kind,'confirm');assert.equal(valorDe(t.result,'Name'),'Ana Solís');
});
test('currículum: el modelo no puede agregar lugares ni años; vacío no se crea',async()=>{
 servidorFalso();const inventa=async(_p,_n,validar)=>validar({titular:'Gerente',resumen:'Trabajé 15 años en Google.',experiencia:[{puesto:'Cocinero',empresa:'Google',desde:'2001',hasta:'2020',logros:['Dirigí a 40 personas']}],educacion:[],habilidades:[]});
 const c=charla(cv,ctxDe(cliente,{ia:async(p,n,v)=>/lleva el curr/.test(p.system)?!/Soda Mary/.test(p.user)?null:v({tipo:'dato',trabajos:[{puesto:'Gerente',lugar:'Google',fechas:'2001 a 2020',funciones:'Dirigía a 40 personas'},{puesto:'Cocinero',lugar:'Soda Mary',fechas:'2018 a 2020',funciones:'Cocinaba casados y limpiaba la cocina'}]}):inventa(p,n,v)}));await c.abre('hacer currículum');await dice(c,'cocinero');
 let r=await dice(c,'Trabajé como cocinero en la Soda Mary de 2018 a 2020, cocinaba casados y limpiaba la cocina');
 r=await dice(c,'No, eso es todo','Omitir','Omitir','Omitir');
 const todo=JSON.stringify(r.card.fields);assert.doesNotMatch(todo,/Google|2001|40|15 a/);assert.match(todo,/Soda Mary|2018/);
 const v=charla(cv,ctxDe(cliente));await v.abre('hacer currículum');await dice(v,'cocinero','Omitir','Omitir');const x=await v.dice('Omitir');assert.equal(x.result.kind,'question');assert.match(x.result.text,/sabe hacer bien/);
});

test('carta: con lo que cuenta, sin modelo y sin corchetes; corregir hace la misma de nuevo',async()=>{
 const s=servidorFalso(),c=charla(carta,ctxDe(cliente));
 let r=await c.abre('Hágame una carta de presentación para el puesto de recepcionista en Hotel Atenas');assert.match(r.text,/anuncio/);
 r=await dice(c,'Omitir');assert.match(r.text,/sepan de usted/);
 r=await dice(c,'Tengo 4 años atendiendo público y hablo inglés','Omitir');assert.equal(r.kind,'confirm',r.text);
 const t=valorDe(r,'Carta');assert.match(t,/postularme al puesto de recepcionista en Hotel Atenas\./);assert.match(t,/Tengo 4 años atendiendo público y hablo inglés\./);assert.doesNotMatch(t,/\[|\]/);
 const h=await c.confirma(registro);assert.equal(h.ok,true,h.error);
 const g=[...s.docs.values()][0];assert.equal(g.tipo,'carta');assert.equal(g.carta.empresa,'Hotel Atenas');assert.ok(g.carta.cierre);
 r=await dice(c,'agregue que tengo licencia B1');assert.match(valorDe(r,'Carta'),/Tengo licencia B1\./);
 r=await dice(c,'la empresa es Hotel Las Brisas');assert.match(valorDe(r,'Carta'),/en Hotel Las Brisas\./);
 const b=await c.confirma(registro);assert.equal(b.archivo.url,h.archivo.url);assert.equal(s.docs.size,1);
});
test('carta: con currículum no exige contar nada; el anuncio pegado da puesto y empresa; inglés',async()=>{
 const ultimo={idioma:'es',plantilla:'clasica',nombre:'Ana Solís',titular:'Cajera',correo:'',telefono:'',ubicacion:'',enlace:'',resumen:'',experiencia:[{title:'Cajera',organization:'Walmart',period:'2019 – 2022',description:''}],educacion:[],habilidades:['Cobros'],sugeridas:[],idiomas:[],certificaciones:[]};
 servidorFalso({ultimo});const c=charla(carta,ctxDe(cliente));
 let r=await c.abre('Carta de presentación');assert.match(r.text,/pegar el anuncio/);
 r=await dice(c,'Recepcionista de hotel\nEmpresa: Hotel Atenas\nBuscamos persona con experiencia en atención al cliente, manejo de caja y buen trato. Horario rotativo, de lunes a sábado, en Atenas centro.');
 assert.match(r.text,/su currículum/);r=await dice(c,'Omitir');assert.equal(r.kind,'confirm',r.text);
 assert.equal(valorDe(r,'Empresa'),'Hotel Atenas');assert.match(valorDe(r,'Carta'),/recepcionista de hotel en Hotel Atenas[\s\S]*Tengo experiencia como cajera en Walmart/);
 servidorFalso();const e=charla(carta,ctxDe(visitante,{locale:'en'}));r=await e.abre('Write me a cover letter for a receptionist position at Hotel Atenas');r=await dice(e,'Skip','I have 4 years serving customers','Skip');
 assert.equal(r.kind,'confirm',r.text);assert.match(valorDe(r,'Letter'),/apply for the Receptionist position at Hotel Atenas\./);assert.equal(r.card.pideSesion,true);
});
test('carta: el modelo que inventa no pasa',async()=>{
 servidorFalso();const ia=async(_p,_n,v)=>v({apertura:'Les escribo para postularme al puesto de cajera.',porQueEncajo:'Dirigí un equipo de 40 personas en Amazon.',porQueLaEmpresa:'[algo concreto de la empresa]',cierre:'Me gustaría conversar en una entrevista.'});
 const c=charla(carta,ctxDe(cliente,{ia}));await c.abre('carta de presentación para el puesto de cajera');const r=await dice(c,'Omitir','Omitir','Trabajé en caja y atendí clientes','Omitir');
 const t=valorDe(r,'Carta');assert.doesNotMatch(t,/40|Amazon|\[/);assert.match(t,/Trabajé en caja/);assert.match(t,/en una entrevista/);
});

test("cotización: precio por unidad de medida, cliente de «cotizarle a» y fecha final suelta",()=>{
 const l=t=>lineasMod.lineasDichas(t).lineas.map(x=>[x.descripcion,x.cantidad,x.precio]);
 assert.deepEqual(l("200 metros de zacate a 1500 el metro"),[["Metros de zacate",200,1500]]);assert.deepEqual(l("tarjetas 100 unidades a 150 cada una"),[["Tarjetas",100,150]]);
 assert.equal(historia.trabajoDicho("vendedora en Pequeño Mundo hasta 2021").puesto,"Vendedora");
});
test('historia: períodos y trabajos',()=>{
 const p=t=>historia.periodoEn(t).fechas;
 assert.equal(p('de marzo 2019 a enero de 2022'),'03/2019 – 01/2022');assert.equal(p('desde 2020'),'2020 – Present');assert.equal(p('2018-2021'),'2018 – 2021');assert.equal(p('2020 a la fecha'),'2020 – Present');assert.equal(p('2022 a 2019'),'');assert.equal(p('3 años'),'3 años');assert.equal(p('no recuerdo'),'');
 const t=historia.trabajoDicho('Trabajé 3 años en un hotel como recepcionista');assert.deepEqual([t.puesto,t.lugar,t.fechas],['Recepcionista','Hotel','3 años']);
 assert.equal(historia.trabajosDichos('Cajera en Walmart 2019-2022; salonera en Soda Mary 2023').length,2);
});

/** Supabase de mentira con dueño, para la escritura de verdad de cv_documents. */
function base(userId,filas){
 servidor.db=async()=>({auth:{getUser:async()=>({data:{user:userId?{id:userId}:null}})},from(){let op='',carga=null;const f={};const q={select(){return q;},eq(k,v){f[k]=v;return q;},update(p){op='u';carga=p;return q;},
  insert:async p=>{if(filas.has(p.id))return {error:{message:'duplicate key'}};filas.set(p.id,{user_id:userId,...JSON.parse(JSON.stringify(p))});return {error:null};},
  maybeSingle:async()=>{const x=filas.get(f.id);if(!x||x.user_id!==f.user_id)return {data:null,error:null};if(op==='u')Object.assign(x,JSON.parse(JSON.stringify(carga)));return {data:x,error:null};}};return q;}});
}
test('guardar: repetir actualiza el mismo, otra cuenta no puede y lo cambiado en Mi panel se respeta',async()=>{
 Object.assign(srv,originales);const filas=new Map(),id='11111111-1111-4111-8111-111111111111',o={id,tipo:'cv',titulo:'Cajera',cv:{nombre:'Ana',b:1},carta:{a:1}};
 base('u-cliente',filas);const ctx=ctxDe(cliente);
 assert.equal((await srv.guardarDocumento(o,ctx)).ok,true);assert.equal((await srv.guardarDocumento({...o,titulo:'Salonera'},ctx)).ok,true);assert.equal(filas.size,1);assert.equal(filas.get(id).titulo,'Salonera');
 base('u-otro',filas);assert.equal((await srv.guardarDocumento({...o,titulo:'Robo'},ctxDe({...cliente,id:'u-otro'}))).ok,false);assert.equal(filas.get(id).titulo,'Salonera');
 assert.equal((await srv.guardarDocumento(o,ctx)).ok,false,'la sesión no es la de la conversación');
 base('u-cliente',filas);filas.get(id).datos.cv.b=2;const r=await srv.guardarDocumento(o,ctx);assert.equal(r.ok,false);assert.match(r.error,/Mi panel/);
 assert.equal((await srv.guardarDocumento({...o,id:'x'},ctx)).ok,false);assert.equal(huella({a:1,b:2}),huella({b:2,a:1}));
});
test('confirmar repetido (se perdió la respuesta): el mismo documento y su PDF, no un aviso',async()=>{
 const s=servidorFalso(),c=charla(cv,{...ctxDe(cliente),unaVez:async()=>'repetida'});
 await c.abre('hacer mi currículum',{puesto:'Cajera',habilidades:['Excel']});for(let i=0;i<8&&c.ultima.kind!=='confirm';i++)await c.dice('omitir');
 assert.equal(c.ultima.kind,'confirm',c.ultima.text);const tarjeta=c.ultima;
 const a=await c.confirma(registro);c.ultima.card=tarjeta.card;
 const b=await registro.applyConfirmed({tool:tarjeta.card.tool,input:tarjeta.card.input},c.ctx);
 assert.equal(a.ok,true);assert.equal(b.ok,true);assert.equal(a.archivo.url,b.archivo.url);assert.equal(s.docs.size,1);
});
test('in English the tax is VAT in the chat, as in the PDF',async()=>{
 const c=charla(cot,ctxDe(pro,{locale:'en'}));let r=await c.abre('quote for Tom: fence repair 90000 colones plus tax');
 for(let n=0;n<8&&c.ultima.kind==='question';n++)r=await dice(c,'Skip');
 assert.equal(c.ultima.kind,'confirm');const etiquetas=c.ultima.card.fields.map(f=>f.label).join(' | ');assert.match(etiquetas,/VAT/);assert.doesNotMatch(JSON.stringify(c.ultima),/\btax\b/i);
});

// 2026-12-23: the amounts of a quote. The model reads, the code checks; what it cannot check changes nothing.
const lee=respuestas=>async(p,_n,v)=>{const m=JSON.parse(/Mensaje: (.*)/.exec(p.user)?.[1]??'""');return m in respuestas?v(respuestas[m]):null;};
const lineasEn=c=>c.estado.datos.lineas.map(l=>`${l.cantidad} ${l.descripcion} ${l.precio}`);
test('cotización: una corrección cambia la línea, nunca agrega otra ni toma un descuento como precio',async()=>{
 servidorFalso();
 for(const ia of [undefined,async()=>null]){
  const c=charla(cot,ctxDe(pro,ia?{ia}:{}));await c.abre('hacer una cotización');await c.dice('cambio de 3 llantas a 45 mil cada una y mano de obra 40 mil');
  await c.dice('las llantas son 4');assert.equal(c.estado.datos.lineas.length,2);assert.equal(c.estado.datos.lineas[0].cantidad,'4');assert.equal(c.estado.datos.lineas[0].precio,'45000');
  const antes=JSON.stringify(c.estado.datos.lineas);let r=await c.dice('descuento de 5 mil');assert.match(r.result.text,/de ₡220.000 pasa a ₡215.000[^]*¿Lo hago así\?/);assert.equal(JSON.stringify(c.estado.datos.lineas),antes);
  r=await c.dice('todo por 100 mil');assert.match(r.result.text,/Cada trabajo lleva su precio/);assert.equal(JSON.stringify(c.estado.datos.lineas),antes);
  await c.dice('las llantas a 40 mil');assert.deepEqual(c.estado.datos.lineas.map(l=>l.precio),['40000','40000']);
 }
});
const L=(...l)=>({tipo:'cotizacion',lineas:l.map(([trabajo,cantidad,cada,total=null])=>({trabajo,cantidad,cada,total}))});
test('cotización: lo que el modelo inventa o deja por fuera no cambia nada, y se dice',async()=>{
 servidorFalso();
 const c=charla(cot,ctxDe(pro,{ia:lee({
  'mejor 85 las puertas':L(['Puertas',2,99000]),
  'la instalación 20 mil':L(['Puertas',2,80000]),
  'agregue flete 10 mil':L(['Flete',1,10000]),
  'y la instalacion 20 mil':L(['Puertas',2,80000],['Instalacion',1,20000]),
  'para don Beto, mas iva':{...L(['Puertas',2,80000],['Instalacion',1,20000]),cliente:'Don Beto',iva:'sumar'},
 })}));
 await c.abre('hacer una cotización');await c.dice('2 puertas a 80 mil cada una');
 for(const t of ['mejor 85 las puertas','la instalación 20 mil','agregue flete 10 mil']){const r=await c.dice(t);assert.match(r.result.text,/No apliqué este cambio/,t);assert.deepEqual(lineasEn(c),['2 Puertas 80000'],t);}
 await c.dice('y la instalacion 20 mil');assert.deepEqual(lineasEn(c),['2 Puertas 80000','1 Instalacion 20000']);
 // What was not applied is still pending after other changes, until it is left as it is.
 assert.match(c.estado.datos.sin_aplicar,/85 las puertas.*flete 10 mil/);
 await c.dice('dejarlo como está');
 const r=await c.dice('para don Beto, mas iva');assert.equal(c.estado.datos.cliente,'Don Beto');assert.equal(c.estado.datos.iva,'mas_iva');assert.match(r.result.text,/Don Beto; IVA aparte/);
});
test('cotización: cada mensaje deja la lista completa, y un monto por varias unidades se pregunta',async()=>{
 servidorFalso();
 const c=charla(cot,ctxDe(pro,{ia:lee({
  'arreglar el techo 180 mil y cambiar 5 laminas, 14 mil':L(['Arreglar el techo',1,180000],['Cambio de laminas',5,14000]),
  'eran 7 laminas':L(['Arreglar el techo',1,180000],['Cambio de laminas',7,14000]),
  'el techo en 165':L(['Arreglar el techo',1,165000],['Cambio de laminas',7,14000]),
  'no, dejelo en 180':L(['Arreglar el techo',1,180000],['Cambio de laminas',7,14000]),
  'quite las laminas':L(['Arreglar el techo',1,180000]),
  'agregue 4 visitas en 60 mil en total':L(['Arreglar el techo',1,180000],['Visitas',4,null,60000]),
  'son 5 visitas':L(['Arreglar el techo',1,180000],['Visitas',5,null,60000]),
 })}));
 await c.abre('hacer una cotización');let r=await c.dice('arreglar el techo 180 mil y cambiar 5 laminas, 14 mil');
 assert.match(c.ultima.text,/por cada unidad o por las 5 juntas/);r=await c.dice('cada una');assert.doesNotMatch(c.ultima.text,/juntas/);
 r=await c.dice('eran 7 laminas');assert.match(r.result.text,/7 × ₡14.000 = ₡98.000/);
 await c.dice('el techo en 165');assert.match(lineasEn(c)[0],/165000/);await c.dice('no, dejelo en 180');assert.match(lineasEn(c)[0],/180000/);
 await c.dice('quite las laminas');assert.deepEqual(lineasEn(c),['1 Arreglar el techo 180000']);
 await c.dice('agregue 4 visitas en 60 mil en total');assert.deepEqual(lineasEn(c)[1],'1 4 visitas 60000');
 // The total was for four: with five it is asked again.
 r=await c.dice('son 5 visitas');assert.match(r.result.text,/Son 5|cada unidad de "Visitas"/);
});
test('cotización: el descuento se rebaja solo con el sí, y la nota lo dice',async()=>{
 const s=servidorFalso();const c=charla(cot,ctxDe(pro,{ia:lee({'pintar la casa 200 mil':L(['Pintar la casa',1,200000]),'hagale 10% de descuento':{...L(['Pintar la casa',1,200000]),descuento:{porcentaje:10}}})}));
 await c.abre('hacer una cotización');await c.dice('pintar la casa 200 mil');const r=await c.dice('hagale 10% de descuento');
 assert.match(r.result.text,/de ₡200.000 pasa a ₡180.000/);assert.deepEqual(lineasEn(c),['1 Pintar la casa 200000']);
 await c.dice('sí');await c.dice('Ana Mora');await c.dice('sin iva');await c.dice('no');assert.match(JSON.stringify(c.ultima.card.fields),/₡180.000/);
 await c.confirma(registro);const b=s.pedidos.at(-1);assert.equal(b.items[0].unit_price,180000);assert.match(b.notes,/descuento de ₡20.000 \(10 %\)/);
});
test('currículum: lo que contesta de más va a su lugar y lo que no dijo no entra',async()=>{
 servidorFalso();const c=charla(cv,ctxDe(cliente,{ia:lee({
  'no he trabajado nunca':{tipo:'dato',no_tiene:['trabajos']},
  'mesera en soda La Amistad':{tipo:'dato',trabajos:[{puesto:'Mesera',lugar:'Soda La Amistad',fechas:'2015 a 2019',funciones:'Atendía a 200 clientes'}]},
  'del 2021 al 2022, y tengo sexto grado':{tipo:'dato',trabajos:[{puesto:'Mesera',lugar:'Soda La Amistad',fechas:'2021 a 2022',funciones:''}],estudios:['Sexto grado']},
 })}));
 await c.abre('Hacer mi currículum');await c.dice('mesera');await c.dice('mesera en soda La Amistad');
 assert.deepEqual(c.estado.fila,{puesto:'Mesera',lugar:'Soda La Amistad'});
 await c.dice('del 2021 al 2022, y tengo sexto grado');assert.match(JSON.stringify(c.estado.fila??c.estado.datos.trabajos),/2021 – 2022/);assert.equal(c.estado.datos.estudios[0].estudio,'Sexto grado');
 const v=charla(cv,c.ctx);await v.abre('Hacer mi currículum');await v.dice('no he trabajado nunca');assert.ok(v.estado.omitidos.includes('trabajos'));assert.match(v.ultima.text,/No hay problema/);
 await v.dice('cuanto cuesta esto');assert.match(v.ultima.text,/gratis/);
});
test('cotización: «cada bajante», sin IVA y los días, sin perder el monto',async()=>{
 servidorFalso();const c=charla(cot,ctxDe(pro,{ia:lee({'cada bajante a 15 mil':L(['Bajantes',3,15000]),'por 8 dias':{...L(['Bajantes',3,15000]),dias:8}})}));
 await c.abre('hacer una cotización');await c.dice('3 bajantes en 45 mil');assert.deepEqual(lineasEn(c),['1 3 bajantes 45000']);
 await c.dice('cada bajante a 15 mil');assert.deepEqual(lineasEn(c),['3 Bajantes 15000']);
 await c.dice('sin iva');assert.equal(c.estado.datos.iva,'exento');await c.dice('por 8 dias');assert.equal(JSON.parse(c.estado.datos.extras).dias,8);assert.deepEqual(lineasEn(c),['3 Bajantes 15000']);
});

test('currículum: sin un solo trabajo, la conversación avanza y termina',async()=>{
 servidorFalso();
 const vacio={tipo:'dato',puesto:'',trabajos:[],estudios:[],habilidades:[],idiomas:[],no_tiene:[]};
 const c=charla(cv,ctxDe(cliente,{ia:lee(Object.fromEntries(['soy puntual','aprendo rapido','ingles intermedio','me gusta ayudar'].map((t,i)=>[t,{...vacio,habilidades:['Soy puntual','Aprendo rapido','Ingles intermedio','Me gusta ayudar'].slice(0,i+1)}])))}));
 await c.abre('Hacer mi currículum');await c.dice('cajera');
 for(const t of ['soy puntual','aprendo rapido','ingles intermedio','me gusta ayudar']){await c.dice(t);assert.doesNotMatch(c.ultima.text??'',/otro trabajo/);}
 assert.ok(c.estado.omitidos.includes('trabajos'));
});
test('currículum: los años se guardan como se dijeron',async()=>{
 servidorFalso();
 const c=charla(cv,ctxDe(cliente,{ia:lee({'pegue block con mi tio 1 año y medio, en la farmacia no me acuerdo cuando':{tipo:'dato',puesto:'',trabajos:[{puesto:'',lugar:'',fechas:'1 año y medio',funciones:'Pegaba block'},{puesto:'',lugar:'La farmacia',fechas:'-',funciones:''}]}})}));
 await c.abre('Hacer mi currículum');await c.dice('peón');await c.dice('pegue block con mi tio 1 año y medio, en la farmacia no me acuerdo cuando');
 const todo=JSON.stringify([c.estado.datos.trabajos,c.estado.fila]);assert.match(todo,/1 año y medio/);assert.match(todo,/"fechas":"-"/);assert.doesNotMatch(todo,/"1 año"/);
});

test('currículum: «enséñeme cómo va» muestra el resumen y un teléfono no es el lugar',async()=>{
 servidorFalso();
 const c=charla(cv,ctxDe(cliente,{ia:lee({'lavaba carros, 8000-0000':{tipo:'dato',puesto:'Lavador',trabajos:[{puesto:'',lugar:'8000-0000',fechas:'-',funciones:'Lavaba carros'}]}})}));
 await c.abre('Hacer mi currículum');await c.dice('lavador');await c.dice('lavaba carros, 8000-0000');
 assert.doesNotMatch(JSON.stringify([c.estado.datos.trabajos,c.estado.fila]),/8000/);
 await c.dice('omitir');await c.dice('enséñeme cómo va');
 assert.equal(c.ultima.kind,'confirm');
 await c.dice('enséñeme cómo va');assert.equal(c.ultima.kind,'confirm');
});
test('cotización: con un cambio sin aplicar no se puede confirmar',async()=>{
 servidorFalso();
 const c=charla(cot,ctxDe(pro,{ia:lee({
  'pintar 100 mil y resanes 20 mil':L(['Pintar',1,100000],['Resanes',1,20000]),
  'suba lo otro a 35':{tipo:'cotizacion',lineas:[{trabajo:'Pintar',cantidad:1,cada:77000,total:null}]},
  'los resanes 35 mil':L(['Pintar',1,100000],['Resanes',1,35000]),
 })}));
 await c.abre('Hacer una cotización');await c.dice('pintar 100 mil y resanes 20 mil');
 await c.dice('suba lo otro a 35');
 assert.match(c.ultima.text,/No apliqué este cambio/);assert.equal(c.estado.campo,'pendiente');
 await c.dice('los resanes 35 mil');
 assert.equal(c.estado.datos.sin_aplicar,undefined);assert.match(JSON.stringify(c.estado.datos.lineas),/35/);
 await c.dice('suba lo otro a 35');await c.dice('Dejarlo como está');
 assert.notEqual(c.estado.campo,'pendiente');
});

test('currículum: si el modelo se acaba a medio camino, lo dicho sigue y se termina con preguntas',async()=>{
 servidorFalso();
 const ctx=ctxDe(cliente,{ia:lee({'cajera en Mas x Menos de 2019 a 2022, atendia clientes':{tipo:'dato',puesto:'Cajera',trabajos:[{puesto:'Cajera',lugar:'Mas x Menos',fechas:'2019 a 2022',funciones:'Atendía clientes'}]}})});
 const c=charla(cv,ctx);await c.abre('Hacer mi currículum');await c.dice('cajera');await c.dice('cajera en Mas x Menos de 2019 a 2022, atendia clientes');
 const antes=JSON.stringify(c.estado.datos.trabajos);assert.match(antes,/Mas x Menos/);
 ctx.ia=async()=>null;
 for(const t of ['no','bachillerato en el liceo de Atenas 2015','no','servicio al cliente, excel','español'])await c.dice(t);
 assert.equal(c.ultima.kind,'confirm');assert.equal(JSON.stringify(c.estado.datos.trabajos),antes);assert.match(JSON.stringify(c.estado.datos),/Atenas/);assert.match(JSON.stringify(c.estado.datos),/xcel/);
});

test('cotización: «no cobro iva» es sin IVA',async()=>{
 servidorFalso();
 for(const t of ['no cobro iva','yo no le cobro el iva']){
  const c=charla(cot,ctxDe(pro,{ia:async()=>null}));await c.abre('hacer una cotización');
  for(const x of ['cortar zacate 60 mil','no','para Condominio Las Flores',t])await c.dice(x);
  assert.equal(c.estado.datos.iva,'exento',t);
 }
});
test('cotización: un precio que quedó en duda sigue en duda aunque cambie la cantidad',async()=>{
 servidorFalso();
 const c=charla(cot,ctxDe(pro,{ia:lee({'15 almuerzos a 3500':L(['Almuerzos',15,3500]),'mejor 20':L(['Almuerzos',20,3500])})}));
 await c.abre('hacer una cotización');await c.dice('15 almuerzos a 3500');assert.match(c.ultima.text,/por cada unidad o por las 15/);
 await c.dice('mejor 20');assert.match(c.ultima.text,/por cada unidad o por las 20/);
});

test('cotización: «los tomacorrientes son 8» es la cantidad y «make it 200» el precio que se preguntó',async()=>{
 servidorFalso();
 const c=charla(cot,ctxDe(pro,{ia:lee({'6 tomacorrientes a 8500 cada uno':L(['Tomacorrientes',6,8500]),'los tomacorrientes son 8':L(['Tomacorrientes',6,8000])})}));
 await c.abre('hacer una cotización');await c.dice('6 tomacorrientes a 8500 cada uno');await c.dice('los tomacorrientes son 8');
 assert.doesNotMatch(JSON.stringify(c.estado.datos.lineas),/8000/);
 const d=charla(cot,ctxDe(pro,{ia:lee({'deep cleaning 3 bedroom house':L(['Deep cleaning 3 bedroom house',1,null])})}));
 await d.abre('make a quote');await d.dice('deep cleaning 3 bedroom house');await d.dice('make it 200');
 assert.match(JSON.stringify(d.estado.datos.lineas),/3 bedroom/);
});
