/**
 * ROUND 85 (27-Dec-2026), by the real route and with no model. The water of the whole neighbourhood is of who supplies it; chairs for rent are event
 * furniture, and another number of them stays there; a short first message with a paper and who it is for asks what to say; and twenty resumes told bit
 * by bit reach the text with no question asked twice and no word that nobody said.
 */
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {rutaLocal} from './_ruta-local.mjs';
import {charla} from './_varios-turnos.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model');}});
const texto=async(l,...t)=>(await charla(ruta,t,l)).at(-1).texto;

test('the water of the whole neighbourhood is of who supplies it, with no phone',async()=>{
 for(const [l,t] of [['es','se fue el agua en todo el barrio'],['es','no llega agua, los vecinos tampoco tienen'],['es','no hay agua en mi calle'],['en','no water in the whole neighborhood'],['en','the water is out on my street']]){const r=await texto(l,t);assert.match(r,/AyA.*ASADA.*(?:municipalidad|municipality).*(?:recibo|bill)/s,t);assert.doesNotMatch(r,/\d{3}/,t);}
 assert.match(await texto('es','se fue el agua en todo el barrio','a quien llamo'),/^A quien le da el agua/);
 assert.match(await texto('en','no water in the whole neighborhood','when will it be back'),/^Whoever supplies your water/);
 assert.match(await texto('es','se fue el agua en todo el barrio','Solo mi casa está sin agua','si'),/^Fontanería en/);
 assert.match(await texto('en','the water is out on my street','only my house','yes'),/^Plumbing in/);
 assert.match(await texto('es','no hay agua en mi casa'),/fontanería/);
 assert.doesNotMatch(await texto('es','no hay agua caliente en todo el barrio'),/ASADA/);
});
test('chairs and tables for rent are event furniture, and another number stays there',async()=>{
 for(const [l,si,...t] of [['es',/alquilar 60 sillas/,'ocupo alquilar 50 sillas','mejor 60 sillas'],['en',/rent 60 chairs/,'i need to rent 50 chairs','actually 60 chairs'],['es',/12 mesas/,'alquilar 10 mesas en Heredia','mejor 12 mesas']]){const r=await texto(l,...t);assert.match(r,si,t.join(' / '));assert.doesNotMatch(r,/apicer|pholster|50|10 mesas/,t.join(' / '));}
 assert.match(await texto('es','alquilo toldos y sillas, como me anuncio'),/\/registro\/profesional/);
 assert.match(await texto('es','necesito un plomero en Heredia','mejor 2 pintores'),/Pintura/);
});
test('a paper and who it is for, alone: what to say is asked first',async()=>{
 for(const [l,t] of [['es','una carta para la vecina'],['es','una nota para la maestra'],['es','un correo para un cliente'],['es','carta para mi casero'],['es','ocupo hacer una carta para mi suegra'],['en','letter for my neighbor'],['en','a note for the teacher'],['en','email to a client'],['en','letter to my landlord']])assert.match(await texto(l,t),/^(?:Claro\. ¿Qué le quiere decir\?|Sure\. What do you want to tell them\?)/,t);
 for(const [l,t] of [['es','carta para la escuela'],['es','carta para el banco'],['en','letter to the hoa']])assert.match(await texto(l,t),/^(?:¿Es para pedir trabajo ahí o para otra cosa\?|Is it to ask for a job there, or for something else\?)/,t);
 assert.match(await texto('es','carta para mi vecino','que baje la musica por las noches','y que es urgente'),/para pedirle que baje la musica por las noches\. Además, es urgente\. Gracias/);
 assert.match(await texto('en','note for my neighbor','his dog barks all night'),/tell you that your dog barks all night/);
 assert.match(await texto('es','carta para el banco','que me den mas tiempo para pagar'),/pedirle que me den mas tiempo/);
 assert.match(await texto('es','carta para la escuela','Es para pedir trabajo','para cocinera'),/El puesto: cocinera/);
 assert.match(await texto('es','carta para una panaderia'),/¿Para qué puesto es\?/);
});

/* The words that the text itself puts, apart from theirs. */
const PLANTILLA=/^(?:estimado|equipo|nombre|empresa|interesa|puesto|gustaria|conversar|ustedes|gracias|tiempo|telefono|busco|trabajo|sirva|para|algo|haya|hecho|dear|company|name|team|interested|position|would|like|talk|with|thank|your|time|phone|looking|work|have|done|that|helps|this)$/;
const plano=x=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’]/g,'').replace(/[^a-z0-9]+/g,' ').trim(),preguntas=x=>[...x.matchAll(/¿[^?]+\?|(?<=^|[.!] )[A-Z][^.?!]*\?/g)].map(m=>m[0]);
for(const l of ['es','en'])test(`ten resumes told bit by bit reach the text (${l})`,async()=>{
 for(const [,...t] of JSON.parse(readFileSync(new URL('./charlas/ronda85-curriculums.json',import.meta.url),'utf8')).filter(x=>x[0]===l)){
  const rs=(await charla(ruta,t,l)).map(x=>x.texto),caso=t.join(' / '),qs=rs.flatMap(preguntas).filter(q=>!/pregunta de otra forma|ask it another way/.test(q)),doc=/\n"([^"]*)"/.exec(rs.at(-1))?.[1]??'';
  assert.match(rs.at(-1),/^(?:Puede copiar esto|You can copy this)/,caso);assert.ok(doc.length>10,caso);
  assert.deepEqual(qs.filter((q,i)=>qs.indexOf(q)!==i),[],caso);
  const dicho=new Set(plano(t.join(' ')).split(' '));assert.deepEqual(plano(doc).split(' ').filter(w=>w.length>3&&!dicho.has(w)&&!PLANTILLA.test(w)),[],caso);
  assert.ok(rs.slice(1).every(r=>!/Ver todas las opciones|See all options|No le entend|I did not quite|Ver todos los empleos|See all jobs/.test(r)),caso);
 }
});
test('what goes with the job before, what goes out, and the name',async()=>{
 for(const [l,si,no,...t] of [
  ['es',/Cuidé a dos niños, de una vecina, como un año\. Antes en una soda/,/Marta/,'me ayuda con el curriculum','cuide a dos niños','de una vecina','como un año','y antes en una soda','ya'],
  ['es',/Trabajé en una bodega\./,/camiones/,'curriculum','trabaje en una bodega','cargaba camiones','eso no lo quiero poner','ya'],
  ['en',/worked at a surf shop\./,/summers/,'help me with my resume','worked at a surf shop','2 summers','skip that','done'],
  ['es',/Hablo un poco de inglés/,/Tampoco/,'curriculum','limpie casas','hablo un poco de ingles','escribalo'],
 ]){const r=await texto(l,...t);assert.match(r,si,t.join(' / '));assert.doesNotMatch(r,no,t.join(' / '));}
 assert.match(await texto('es','curriculum','trabaje en una bodega','Rosa'),/* Round 90: it is the name, and it is not asked back. *//^Ya tengo su nombre/);
 assert.match(await texto('es','curriculum','maneje bus','12 años'),/"Manejé bus, 12 años"/);
});
