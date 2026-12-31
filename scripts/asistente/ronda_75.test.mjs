// Round 75 (27-Dec-2026): whoever tells their case is not searching, what is written talks to who gets it, the change and a fixed part, and a sign that cannot wait.
import test,{after} from 'node:test';
import assert from 'node:assert/strict';
import {PLATA} from './_plata.mjs';
Object.assign(process.env,{NEXT_PUBLIC_DIR_ENABLED:'true',DIR_ENABLED:'true',PRO_ENABLED:'true',ASISTENTE_COTIZACIONES:'on',ASISTENTE_FLUJOS:''});
const {rutaLocal}=await import('./_ruta-local.mjs');
let lee,cuenta,escribe;
const ruta=await rutaLocal({guiada:true,ia:async(_m,i)=>{
 const s=i.messages?.[0]?.content??'',va=o=>({response:JSON.stringify(o)});
 if(/"quiere"/.test(s)&&/"completo"/.test(s)&&lee)return va(lee);
 if(/datos de una cuenta/.test(s)&&cuenta)return va(cuenta);
 if(/qué ESCRITO o DOCUMENTO/.test(s)&&escribe)return va(escribe);
 throw new Error('sin modelo');
}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);
const {charla}=await import('./_varios-turnos.mjs');
const {noEspere}=await import('../../src/lib/asistente/no-espere.ts'),{cuentaSuCaso,casoPorReglas,yaLoTiene}=await import('../../src/lib/asistente/consulta.ts'),{comprobarEscrito,escritoDe}=await import('../../src/lib/asistente/otra-carta.ts');
after(()=>ruta.cerrar?.());
const dice=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto,LISTA=/Ver todas las opciones|See all options|¿Busca |Are you looking for/;

test('a case that is told is not a search',()=>{
 for(const x of ['cobro 5500 la hora de jardineria','me arreglaron la lavadora y volvio a fallar','the guy who fixed my roof never finished','la muchacha que me ayuda falta mucho los lunes','ya tengo electricista','my ac makes a weird noise since yesterday'])assert.ok(cuentaSuCaso(x),x);
 for(const x of ['busco un jardinero en Heredia','necesito que me arreglen la lavadora ya','¿mi vecino puede cortar mi árbol?','my neighbor needs a plumber, who do you recommend','pintor en Cartago','quiero otro electricista, el mio no vino'])assert.ok(!cuentaSuCaso(x),x);
 assert.equal(casoPorReglas('ya tengo electricista'),'listo');assert.equal(casoPorReglas('i charge 15 bucks per dog walk'),'ofrece');assert.equal(casoPorReglas('the painter left paint all over the floor, still dirty'),'hecho');
 assert.ok(!yaLoTiene('ya tengo cuenta en contratacr'));
});
test('each case gets what can be done now, and no list',async()=>{
 for(const [caso,t,l,si] of [['ofrece','cobro 5500 la hora de jardineria','es',PLATA],['hecho','the guy who fixed my roof never finished','en',/tell the person who did it/],['alguien','la muchacha que me ayuda en la casa falta mucho los lunes','es',/directo y con calma/],['listo','ya alquile la cabina para el fin de semana','es',/eso ya lo tiene/]]){
  lee={quiere:'contar',caso,completo:t,de:'practico'};const d=await dice([t],l);assert.match(d,si);assert.doesNotMatch(d,LISTA);
 }
 lee=null;assert.match(await dice(['mi inquilino pone musica muy duro de noche']),/hablarlo con calma/);
 assert.match(await dice(['busco jardinero en Heredia']),/Jardinería en Heredia/);
});

const ns=(...v)=>v.map(x=>({v:x,fuerte:x>=50}));

test('hours of several days are a sum, not a search',async()=>{
 cuenta={clase:'suma',renglones:[{veces:[3],precio:4000},{veces:[5],precio:4000},{veces:[2],precio:4000}],pide:'total'};
 assert.match(await dice(['babysitter is 4000 colones an hour. fri 3 hrs, sat 5 hrs, sun 2 hrs'],'en'),PLATA);cuenta=null;
});

const otro=(texto,falta=[])=>({tipo:'otro',nombre:'',idioma:'en',texto,falta});
test('it talks to who gets it, with the apology, also when it is shorter',async()=>{
 const t=['my tutor wants to raise her price and i cant afford it','help me tell her'];
 const x=comprobarEscrito(otro(['My tutor wants to raise her price.','I cannot afford the new price.'],['new price']),t,'en');
 assert.equal(x.texto,'I cannot afford the new price.');assert.deepEqual(x.falta,[]);
 const r=['my neighbor lent me his ladder and i broke it','help me tell him'],corre=y=>async()=>({response:JSON.stringify(y)});
 assert.match((await escritoDe(r,'en',corre(otro(['Hello.','I broke the ladder you lent me.'])),{})).texto,/sorry/i);
 const largo='Hello. I am sorry, but I broke the ladder you lent me.',c=await escritoDe([...r,'make it shorter'],'en',corre(otro(['Hello.','I am sorry, but I broke the ladder you lent me.'])),{},true,'',largo);
 assert.ok(c.texto.length<largo.length);assert.match(c.texto,/sorry/i);
});
test('nobody was doing a job when it was lent',async()=>{
 assert.doesNotMatch(await dice(['my neighbor lent me his ladder and i broke it','help me tell him'],'en'),/doing the job/);
});

test('a known sign that cannot wait has its fixed text',async()=>{
 const si=[['mi gato no puede orinar','es','gatoOrina'],['my cat keeps going to the litter box and nothing comes out','en','gatoOrina'],['my dog ate rat poison','en','toxico'],['mi perro tiene la panza hinchada y quiere vomitar y no puede','es','panza'],['no puedo orinar desde ayer','es','personaOrina'],['se me hincho la cara despues de comer camarones','es','alergia']];
 for(const [t,l,caso] of si)assert.equal(noEspere(t,[],'',l)?.caso,caso,t);
 for(const t of ['mi gato no puede entrar','mi perro comio pollo','mi gata orina mucho','my cat pees outside the litter box','se me hincho el tobillo','un peluche de gato que no puede orinar'])assert.equal(noEspere(t,[],'','es'),null,t);
 assert.match(await dice(['mi gato anda raro','va a la arena y no le sale nada']),/^No espere.*emergencia/);
 assert.match(await dice(['my dog got into the grapes','he looks fine now'],'en'),/Even if it looks fine now, do not wait/);
 assert.match(await dice(['mi gato no puede orinar','busque veterinaria en Heredia']),/Veterinarias en Heredia/);
});
