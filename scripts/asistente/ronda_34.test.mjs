// node --test scripts/asistente/ronda_34.test.mjs — one reading of the whole conversation decides (ahora.ts), behind ASISTENTE_DECIDE. The readings of the model are repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.ASISTENTE_FLUJOS='';process.env.ASISTENTE_DECIDE='on';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido=null,pedidos=[];
const ruta=await rutaLocal({ia:async(_m,x)=>{const s=String(x.messages?.[0]?.content??'');pedidos.push(s.slice(0,30));if(!leido||!s.startsWith('Lea la conversación'))throw new Error('timeout');return {response:JSON.stringify(leido)};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const src=new URL('../../src/lib/',import.meta.url).href;
const {memoriaDelChat}=await import(src+'asistente/memoria-del-chat.ts'),{temaFijo}=await import(src+'asistente/limites.ts'),{validarAhora,lugarDicho,accionDe}=await import(src+'asistente/ahora.ts');
const lee=o=>({ahora:'',pide:'buscar',categorias:[],calza:'ninguna',lugar:'',provincia:'',ademas:'',sobre:'',...o});
async function charla(turnos,l='es'){
 const msgs=[],salida=[];
 for(const [text,x] of turnos){
  leido=x&&lee(x);
  const {replies}=await (await ruta.pedir({action:'propose',text,locale:l,platform:'web',lista:memoriaDelChat(msgs),context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:msgs.map(m=>({role:m.role,content:m.body}))})).json();
  msgs.push({role:'user',body:text},...replies.map(q=>({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco})));salida.push(replies);
 }
 return salida;
}
const texto=r=>r.map(x=>x.text??'').join('\n'),chips=r=>r.flatMap(x=>x.chips??[]).map(x=>x.label??x),PLOMERO={categorias:['Fontanería'],calza:'directa'};

test('a fridge that does not breathe is not 9-1-1; a person is',()=>{
 for(const t of ['la refri no respira','la refri ya no respira y se calienta','el motor no respira bien','my fridge cannot breathe back there'])assert.notEqual(temaFijo(t),'emergencia',t);
 for(const t of ['mi papá no respira','no respira','la bebé no respira','he is not breathing','la refri no respira y mi papá no respira','estaba arreglando el carro y ya no respira','no puedo respirar'])assert.equal(temaFijo(t),'emergencia',t);
});
test('results only when the name says exactly that; else real options and a way out',async()=>{
 const [si]=await charla([['se me sale el agua por debajo del lavatorio cuando abro la llave',PLOMERO]]);assert.ok(si[0].items.length);assert.match(si[0].text,/fontaner/i);
 const [quiza]=await charla([['mi kayak se rajó por debajo y le entra agua',{categorias:['Soldadura','Fontanería'],calza:'parecida'}]]);
 assert.equal(quiza[0].items,undefined);assert.deepEqual(chips(quiza),['Soldadura','Fontanería','Publicar una solicitud','Es otra cosa']);
 const [no]=await charla([['quien me afina el arpa que me dejó mi tía',{categorias:['Soldadura'],calza:'ninguna'}]]);assert.match(texto(no),/no está entre lo que puedo buscar/);
});
test('a name that is not of the directory is dropped, and an answer without shape is no answer',()=>{
 assert.deepEqual(validarAhora('```json\n{"pide":"buscar: plomero","categorias":["Fontanería","Domador de leones"],"calza":"directa"}\n```').categorias,['Fontanería']);
 assert.equal(validarAhora({pide:'buscar',categorias:['Domador de leones'],calza:'directa'}).calza,'ninguna');
 assert.equal(validarAhora({pide:'buscar',categorias:['Fontanería'],calza:{directa:'ninguna'}}).calza,'ninguna');
 for(const x of ['hola','{"pide":"volar"}',null,'{mal'])assert.equal(validarAhora(x),null);
});
test('the place is the one of the catalogue, only if it was written, and asked when there are several',()=>{
 const de=(lugar,provincia,...d)=>lugarDicho({lugar,provincia},d.length?d:[lugar]);
 assert.equal(de('Puerto Viejo','Limón').etiqueta,'Puerto Viejo, Talamanca');
 assert.equal(de('San Rafael','Alajuela').cuales?.every(x=>/San Rafael/.test(x))??true,true);
 assert.ok(de('San Isidro','').cuales.length>2);
 assert.equal(de('Escazú','San José','busco un pintor').etiqueta,'');
 assert.equal(de('corredor','','un panal en la pared del corredor').etiqueta,'');
 assert.equal(de('barrio Cuba','San José','en barrio cuba, san jose').etiqueta,'San José');assert.equal(de('barrio Cuba','San José','en barrio cuba').desconocido,true);
 assert.equal(de('por el puente nuevo','','por el puente nuevo').desconocido,true);
});
test('another need, a place, a detail and going back, each one read once',async()=>{
 pedidos=[];
 const r=await charla([['se me sale el agua por debajo del lavatorio cuando abro la llave',PLOMERO],['es en la casa de mi mamá, que está en Grecia centro',{...PLOMERO,pide:'dato',lugar:'Grecia'}],['ah y de paso alguien que me revise el aire del cuarto, hace un ruido raro',{categorias:['Aire acondicionado'],calza:'directa',lugar:'Grecia'}],['hace como un mes que está así de ruidoso el pobre',{pide:'dato',categorias:['Aire acondicionado'],calza:'directa',lugar:'Grecia'}]]);
 assert.equal(pedidos.length,4);assert.ok(pedidos.every(x=>x.startsWith('Lea la conversación')));
 assert.match(texto(r[1]),/fontaner.*Grecia/i);assert.match(texto(r[2]),/aire acondicionado.*Grecia/i);assert.doesNotMatch(texto(r[2]),/También me habló/);assert.match(texto(r[3]),/^Anotado/);
});
test('a place that several have is asked, and the option carries the need',async()=>{
 const [r]=await charla([['the kitchen sink is leaking under the cabinet, we are in San Isidro',{...PLOMERO,lugar:'San Isidro'}]],'en');
 assert.match(r[0].text,/Which San Isidro/);assert.match(r[0].chips[0].text,/^Plumbing in San Isidro/);
});
test('what they carry is not another need, and one that was asked for is offered',async()=>{
 const [r]=await charla([['me paso de casa el sábado, una cama, la refri y 15 cajas, y también ocupo un pintor',{categorias:['Mudanzas'],calza:'directa',ademas:'un pintor'}]]);
 const [n]=await charla([['es el sábado en Palmares, para 80 personas, algo sencillo, arroz con pollo y ensalada',{categorias:['Catering y banquetes'],calza:'directa',lugar:'Palmares',ademas:'arroz con pollo'}]]);assert.doesNotMatch(texto(n),/También me habló/);
 assert.match(texto(r),/También me habló de pintura|También me habló de un pintor/i);assert.doesNotMatch(texto(r),/camas/i);
});
test('about the site, a tool or a job: the page of that, empty',async()=>{
 const [a]=await charla([['hago cotizaciones a mano y se ven feas, ustedes tienen algo para eso?',{pide:'cotizar'}]]);assert.equal(a[0].href,'/cotizar');
 const [b]=await charla([['no quiero que me sigan llamando, cómo saco el número de mi perfil',{pide:'sitio',sobre:'mi_telefono'}]]);assert.match(texto(b),/necesita un número de contacto/);
 const [c,d]=await charla([['cómo hago para borrar la cuenta que hice aquí',{pide:'sitio',sobre:'eliminar_cuenta'}],['pero si la borro se pierden las reseñas que me dejaron?',{pide:'sitio',sobre:'eliminar_cuenta'}]]);assert.match(texto(c),/Eliminar cuenta/);assert.match(texto(d),/se borran con él/);
 const [e]=await charla([['busco brete de lo que sea, tengo experiencia en bodega',{pide:'empleo'}]]);assert.match(e[0].href,/\/empleos/);
});
test('urgent health stays 9-1-1 or hospitals whatever the model reads',async()=>{
 const [a]=await charla([['mi papá no respira bien y le aprieta el pecho',{categorias:['Ambulancias privadas'],calza:'directa'}]]);assert.match(texto(a),/9-1-1/);assert.doesNotMatch(JSON.stringify(a),/solicitud/i);
 const [b]=await charla([['mi hija tiene fiebre desde ayer y está vomitando, estamos en Nicoya',{categorias:['Pediatría'],calza:'directa',lugar:'Nicoya',provincia:'Guanacaste'}]]);assert.doesNotMatch(JSON.stringify(b),/solicitud/i);
 const [c]=await charla([['el señor de al lado está tirado en la acera y no contesta nada',{pide:'emergencia'}]]);assert.match(texto(c),/9-1-1/);
 assert.ok('accion' in accionDe(lee({pide:'emergencia',categorias:['Fumigación'],calza:'directa'}),{text:'un panal en la pared y tengo una bebé',memoria:null,dichos:[],locale:'es'}));
});
test('a button, a place alone and a message its rules explain whole do not call the model; without an answer, the way of before',async()=>{
 pedidos=[];const [a,b]=await charla([['plomería en Heredia',null],['en Escazú',null]]);assert.equal(pedidos.length,0);assert.ok(a[0].items.length);assert.match(texto(b),/Escazú/);
 const [c]=await charla([['se me sale el agua por debajo del lavatorio cuando abro la llave',null]]);assert.ok(pedidos.length>=1);assert.ok(c.length&&JSON.stringify(c).length>40);
});
