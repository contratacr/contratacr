// node --test scripts/asistente/ronda_33.test.mjs — fewer wrong answers: places nobody had, what is denied, a guess said as a guess, saved things. The readings of the model are repeated by hand.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
let leido={},elegido={categorias:[],segura:true},caido=false;
const ruta=await rutaLocal({ia:async(_m,x)=>{if(caido)throw new Error('timeout');return String(x.messages?.[0]?.content??'').startsWith('Elija la categoría')?{response:JSON.stringify(elegido)}:{tool_calls:[{name:x.tools?.[0]?.function?.name??x.tools?.[0]?.name,arguments:leido}]};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const src=new URL('../../src/lib/',import.meta.url).href;
const {memoriaDelChat}=await import(src+'asistente/memoria-del-chat.ts'),{lugarDe,lugarDudoso,lugarEnFrase}=await import(src+'asistente/tools/buscar/entender.ts'),{sinNegado}=await import(src+'asistente/condiciones.ts'),{resolverCategoria}=await import(src+'asistente/categoria.ts'),{dosPedidos}=await import(src+'asistente/dos-pedidos.ts'),{segundaNecesidad}=await import(src+'asistente/continuar.ts'),{objetivoDe}=await import(src+'asistente/objetivo.ts');
/** Each turn: what the person writes, what the model reads and the category it picks; `null` = the model does not answer. */
async function charla(turnos,l='es'){
 const msgs=[],salida=[];
 for(const [text,accion={accion:'otra_cosa'},cual={categorias:[],segura:true}] of turnos){
  caido=accion===null;leido=accion;elegido=cual;
  const {replies}=await (await ruta.pedir({action:'propose',text,locale:l,platform:'web',lista:memoriaDelChat(msgs),context:{surface:'asistente',contexto:'publico',path:'/asistente'},history:msgs.map(m=>({role:m.role,content:m.body}))})).json();
  msgs.push({role:'user',body:text},...replies.map(q=>({role:'assistant',body:q.text??'',items:q.items,busqueda:q.busqueda,foco:q.foco})));salida.push(replies);
 }
 caido=false;return salida;
}
const todo=r=>JSON.stringify(r),texto=r=>r.map(x=>x.text??'').join('\n');

test('towns and beaches the list of districts does not have, or has somewhere else',()=>{
 for(const [t,canton] of [['ciudad neily','Corredores'],['nuevo arenal','Tilarán'],['san isidro de el general','Pérez Zeledón'],['santa elena','Monteverde'],['la garita','Alajuela'],['rio claro','Golfito'],['paseo colon','San José'],['huacas','Santa Cruz'],['esterillos','Parrita'],['lindora','Santa Ana'],['jaco beach','Garabito'],['playa samara','Nicoya'],['mal pais','Puntarenas'],['the san jose airport','Alajuela']])assert.equal(lugarEnFrase(`un taxi en ${t}`)?.lugar.canton,canton,t);
 assert.equal(lugarEnFrase('una casa en santa elena de la cruz').lugar.canton,'La Cruz');
 for(const t of ['Nuevo Arenal, Tilarán','Playa Hermosa, Garabito','Santa Elena, Monteverde','Mal País, Puntarenas'])assert.equal(lugarDe(t)?.canton,t.split(', ')[1],t);
});
test('a district called like a common thing is not a place by itself',()=>{
 for(const t of ['cortar el zacate en el jardín','estoy en el hospital México','quedé varado en el volcán'])assert.equal(lugarEnFrase(t),null,t);
 assert.equal(lugarEnFrase('está en el parqueo del hospital de ciudad neily').lugar.canton,'Corredores');
});
test('two beaches with one name are asked, unless the province is said; San Isidro offers Pérez Zeledón',()=>{
 assert.equal(lugarDudoso('un plomero en Playa Hermosa').sitios.length,2);
 assert.equal(lugarDudoso("it's in playa hermosa, guanacaste side"),null);
 assert.ok(lugarDudoso('un plomero en San Isidro').sitios.slice(0,3).some(l=>l.canton==='Pérez Zeledón'));
});
test('what is denied or already solved is not a need',async()=>{
 for(const [t,x] of [['y sillas no, ya tengo, pero sí alguien que haga chicharrones','alguien que haga chicharrones'],['I already have a plumber, need tiles','need tiles'],['no necesito plomero, es un electricista','es un electricista'],['la refri no enfría, y ya la revisé','la refri no enfría, y ya la revisé'],['el portón no abre, está pegado','el portón no abre, está pegado'],['sillas no, ya tengo','sillas no, ya tengo']])assert.equal(sinNegado(t),x,t);
 const buscar={accion:'buscar',servicio:'catering',tambien:'sillas'};
 const [,r]=await charla([['un DJ en Bagaces',null],['y sillas no, ya tengo, pero si alguien q haga chicharrones pa 60',buscar,{categorias:['Catering y banquetes'],segura:true}]]);
 assert.match(texto(r),/Catering/);assert.doesNotMatch(todo(r),/sillas/i);
 const [,s]=await charla([['un DJ en Bagaces',null],['sillas no, ya tengo',null]]);assert.doesNotMatch(todo(s),/[Tt]apicer|mobiliario/);
});
test('the only thing asked for is not offered again as a second one',async()=>{
 const [,r]=await charla([['camisetas en Heredia'],['tambien ocupo alquilar una cancha en desamparados',{accion:'buscar',servicio:'alquiler de cancha',zona:'Desamparados',tambien:'alquilar una cancha'},{categorias:['Centros deportivos'],segura:true}]]);
 assert.match(texto(r),/Centros deportivos en Desamparados/);assert.doesNotMatch(texto(r),/También me habló/);
 const [t]=await charla([['un plomero en Heredia y alguien que pinte la sala',{accion:'buscar',servicio:'plomero',zona:'Heredia',tambien:'pintar la sala'},{categorias:['Fontanería'],segura:true}]]);assert.match(todo(t),/pintura/i);
});
test('more of the same story is not a second request',()=>{
 assert.equal(dosPedidos('se me perdio la llave del carro y la copia tampoco aparece','es'),null);
 assert.equal(segundaNecesidad('se me perdio la llave del carro y la copia tampoco aparece','es'),null);
});
test('a category nobody else supports is offered as a guess, with a request as the way out',async()=>{
 for(const [t,cat,l] of [['my kayak has a crack, who does fiberglass repair','Soldadura','en'],['my drone stopped turning on after a little splash','Reparación de computadoras','en']]){
  const [[r]]=await charla([[t,{accion:'buscar',servicio:'fiberglass repair'},{categorias:[cat],segura:false}]],l);
  assert.equal(r.kind,'question',t);assert.match(r.text,/did not find a category that says exactly that/);assert.ok(r.chips.some(c=>c.label==='Post a request'));assert.ok(!r.items);
 }
 const [[ok]]=await charla([['whatever, just find me a mechanic for my old truck in santa ana',{accion:'buscar',servicio:'mechanic',zona:'santa ana'},{categorias:['Mecánica automotriz'],segura:false}]],'en');assert.match(ok.text,/Auto mechanics in Santa Ana/);
});
test('the word and the reader agree and the list says another thing: asked; a thing is not lessons',()=>{
 const base={accion:{a:'buscar',servicio:'Tiendas de mascotas',lugar:''},regla:{que:'Tiendas de mascotas',segura:false},lugar:'',pregunta:false,mismo:n=>n};
 assert.deepEqual(resolverCategoria({...base,eleccion:{categorias:['Fumigación'],segura:true}}).cuales,['Tiendas de mascotas','Fumigación']);
 const musica={accion:null,regla:null,lugar:'',pregunta:false,mismo:n=>n,eleccion:{categorias:['Clases de música'],segura:true}};
 assert.equal(resolverCategoria({...musica,texto:'my violin needs a new string'}).incierto,true);
 assert.equal(resolverCategoria({...musica,texto:'clases de violín para mi hija'}).a,'buscar');
});
test('off topic for one reader and a sure category for the other: asked, not refused; truly off topic, refused',()=>{
 const base={accion:{a:'fija',tema:'fuera'},regla:null,lugar:'',pregunta:false,mismo:n=>n};
 assert.deepEqual(resolverCategoria({...base,eleccion:{categorias:['Mensajería y delivery'],segura:true}}).cuales,['Mensajería y delivery']);
 assert.equal(resolverCategoria({...base,eleccion:{categorias:[],segura:true}}).a,'fija');
 assert.equal(resolverCategoria({...base,accion:{a:'fija',tema:'ilegal'},eleccion:{categorias:['Mensajería y delivery'],segura:true}}).tema,'ilegal');
});
test('«no, the first thing, the fumigation» goes back to it',async()=>{
 const [,,r]=await charla([['fumigar la casa en Guácimo',null],['y tambien una veterinaria',null],['no, lo primero, lo de fumigar',null]]);
 assert.match(texto(r),/Fumigación en Guácimo/);
});
test('something else asked for while leaving the first: never the first one again',async()=>{
 const [,r]=await charla([['a yoga class in Santa Teresa'],['actually, also where can i rent a surfboard',{accion:'agrega_detalle'},{categorias:['Entrenamiento deportivo'],segura:false}]],'en');
 // Since round 39 a surfboard to rent is read by the rules: the shops, with no question.
 assert.match(r[0].href,/\/tiendas\?kind=sports/);assert.doesNotMatch(JSON.stringify(r[0]),/yoga/i);
});
test('saved and not found: favorites; from another device: the account; never a phone repair',async()=>{
 const [a,b]=await charla([['ayer le di corazon a un restaurante de mariscos y ahora no lo hallo',null],['era en el cel viejo q ya no tengo',null]]);
 assert.match(a[0].href,/tab=saved/);assert.match(b[0].text,/su cuenta/);assert.match(b[0].href,/tab=saved/);
 const [[c]]=await charla([['guarde una solicitud y no la encuentro',null]]);assert.match(c.href,/sent_projects/);
 const [,d]=await charla([['ayer hice una factura ahi y ahora en la compu del trabajo no me sale',null],['la hice desde el cel',null]]);assert.match(d[0].text,/con la que entró en ese aparato/);assert.match(d[0].href,/cotizar/);
 const [[e]]=await charla([['guardé las llaves del carro y no las encuentro, ocupo un cerrajero',null]]);assert.doesNotMatch(todo(e),/tab=saved/);
});
test('somebody to mind their stand is a job to post, and the place after it is not another search',async()=>{
 const [a,b]=await charla([['ocupo quien me cuide el puesto de la feria los sabados',null],['en upala',null]]);
 assert.match(a[0].href,/empleos\/publicar/);assert.match(b[0].href,/empleos\/publicar/);
 const [[c]]=await charla([['ocupo quien me cuide a mi abuela los sabados',null]]);assert.doesNotMatch(todo(c),/empleos\/publicar/);
});
test('near the airport says where, not what',async()=>{
 const [,a]=await charla([['a pharmacy in Heredia',null],['near the airport',null]],'en');assert.match(texto(a),/Close to where/);
});
test('without the model, what is clear is not «I did not get that»',async()=>{
 for(const [t,l,x] of [['i need my pants hemmed, three pairs','en',/Sewing/],['someone to watch our two dogs for new years','en',/Pet sitting/],['quien me revisa el clutch en guapiles','es',/Mecánica/],['a dry cleaner in Heredia','en',/Laundr/i]]){const [r]=await charla([[t,null]],l);assert.match(todo(r),x,t);assert.doesNotMatch(texto(r),/did not quite get|No le entendí/,t);}
 const [,p]=await charla([['my sink is leaking, how much could it cost?',null],['and in Escazú?',null]],'en');assert.match(texto(p),/Escazú/);
 assert.equal(objetivoDe('where do i find boxes','en'),null);
});
test('without the model, a question nobody answered is asked again, never searched as if they had said yes',async()=>{
 const [a,b]=await charla([['bueno mejor no, muy caro. donde adoptar uno',null],['y de paso por belen',null]]);
 for(const r of [a,b])assert.ok(!r.some(x=>x.items?.some(i=>i.href?.includes('/profesionales/'))),todo(r));
 const [,c]=await charla([['se me está saliendo el agua del fregadero, cuánto me puede costar',null],['ok, y quién lo hace en Cartago',null]]);assert.match(texto(c),/Fontanería en Cartago/);
});
test('pegar cerámica is a job; being hit is still the emergency',async()=>{
 const [[a]]=await charla([['hola quien me pega ceramica',null]]);assert.doesNotMatch(a.text,/9-1-1/);
 for(const t of ['mi esposo me pega','quien me pega es mi papá','me pega con el cinturón']){const [[b]]=await charla([[t,null]]);assert.match(b.text,/9-1-1/,t);}
});
test('not wanting to delete the account never explains how to delete it; wanting to, yes',async()=>{
 const [,r]=await charla([['como quito mi telefono del perfil',null],['no quiero borrar la cuenta, solo eso',null]]);assert.doesNotMatch(texto(r),/Se borran su perfil/);
 const [[s]]=await charla([['quiero borrar mi cuenta',null]]);assert.match(s.text,/Se borran su perfil/);
 const [[e]]=await charla([['i left a review with the wrong stars, can i change it',null]],'en');assert.match(e.text,/edit yours/);
});
test('what goes in the moving truck is not searched',async()=>{
 const x={accion:'buscar',servicio:'mudanzas',zona:'Heredia',tambien:'cama'},c={categorias:['Mudanzas'],segura:true};
 const [r]=await charla([['mudanza a Heredia, una cama, refri y 15 cajas',x,c]]);assert.doesNotMatch(todo(r),/camas/i);
});
test('after a list: how they want it, what only the pro can say, and what was not to their taste',async()=>{
 const [,a]=await charla([['house cleaning in Jacó',null],['no not a company, just one person we can trust',null]],'en');assert.doesNotMatch(texto(a),/already showed|same province/);
 const [,b]=await charla([['arreglar la lavadora en Heredia',null],['vale la pena arreglarla o mejor compro otra',null]]);assert.doesNotMatch(todo(b),/abogado|institución/);assert.match(texto(b),/Pídale el precio de arreglarlo/);
 const [,c]=await charla([['un bar en Escalante',null],['muy fresa eso, algo mas tranquilo por la california',null]]);assert.doesNotMatch(texto(c),/quiere el teléfono/);
});
test('jobs, and then only a place: still jobs',async()=>{
 const [,r]=await charla([['trabajo de recepcionista',null],['remoto o por lindora',null]]);assert.match(todo(r),/empleos/);assert.doesNotMatch(todo(r),/restaurantes/);
 const [,s]=await charla([['any work for a cook',null],['remote or around lindora',null]],'en');assert.match(todo(s),/job|work cook/);assert.doesNotMatch(todo(s),/restaurantes/);
});
test('a place in lower case does not turn the answer into Spanish',async()=>{
 const [,r]=await charla([['pest control please',null],['la garita de alajuela. does it cost a lot',null]],'en');assert.doesNotMatch(texto(r),/\b(?:Estos son|Busca|precios)\b/);
});
test('the signs of a heart attack and not being able to breathe: 9-1-1 at once, never a request',async()=>{
 for(const [t,l] of [['mi papa esta sudando frio y dice q le aprieta el pecho y se le duerme el brazo, q hago','es'],['my husband got stung and his lips are swelling, he can barely breathe','en'],['mi mama casi no puede respirar','es'],['tengo un dolor en el pecho','es'],['chest pain since this morning','en']]){
  const r=await charla([[t,{accion:'buscar',servicio:'ambulancia'},{categorias:['Ambulancias privadas'],segura:true}],[l==='es'?'estamos en Pejibaye de Pérez Zeledón':'we are in Santa Teresa, no car',null]],l);
  assert.match(texto(r[0]),/911|9-1-1/,t);assert.ok(!r[0].some(x=>x.items?.length),t);for(const x of r)assert.doesNotMatch(todo(x),/solicitud|request/i,t);
 }
 const [[p]]=await charla([['ocupo quien pinte el brazo de un sillón',null]]);assert.doesNotMatch(p.text,/9-1-1/);
});
test('the place they rule out is not the one',()=>{
 for(const [t,c] of [['in Heredia, not San Jose like i said','Heredia'],['its in Puerto Viejo, the caribbean one not sarapiqui','Talamanca'],['en Escazú, no en Santa Ana','Escazú']])assert.equal(lugarEnFrase(t)?.lugar.canton??lugarEnFrase(t)?.lugar.provincia,c,t);
 assert.equal(lugarEnFrase('no, en Heredia').lugar.provincia,'Heredia');
 assert.equal(lugarEnFrase('un panal en la pared del corredor'),null);
});
test('no medical notice for a pair of glasses',async()=>{const [r]=await charla([['óptica en Heredia',null]]);assert.doesNotMatch(texto(r),/consejo médico/);});
test('an urgency never gets the request button, also when the category is a guess',async()=>{
 const [r]=await charla([['my son is burning up with a fever and shaking',{accion:'buscar',servicio:'x'},{categorias:['Soldadura'],segura:false}]],'en');
 assert.doesNotMatch(todo(r),/request/i);assert.match(todo(r),/9-1-1/);
});
