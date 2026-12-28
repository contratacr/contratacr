// node --test scripts/asistente/ronda_52.test.mjs
// Round 52: somebody hurt gets 9-1-1 with what to do meanwhile, and each question its own answer (herida.ts); a line on a car with somebody inside;
// what burns gas inside all night; something electrical on fire with no «if»; what the reserve of round 51 still got wrong of the site; and the labor
// of a trade, which is not building a house. Every sentence here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs'),ruta=await rutaLocal({ia:async()=>{throw new Error('no model');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {lesionDe,solasDeHerida}=await import(src+'herida.ts'),{peligroDe,seQuema,solasDePeligro}=await import(src+'peligro.ts'),{lo}=await import(src+'temas.ts'),{manoDeObra}=await import(src+'mano-de-obra.ts');
const Q={sesion:false,profesional:false},turnos=async(t,l='es')=>(await charla(ruta,t,l)).map(x=>x.texto),es=(r,k,l='es')=>assert.equal(r.split(' | ')[0],lo(k,l,Q).text);
const FIJA=/^(?:Esto puede ser una emergencia|This may be an emergency)/,LISTA=/→\/(?:en\/)?(?:profesionales|negocios)\//;

test('somebody hurt: 9-1-1 with what to do, and each question has its own answer',async()=>{
 let r=await turnos(['mi suegro se cayó de la escalera y no puede moverse','¿lo siento?','¿le doy agua?','le quito el casco','ya llamé','cuánto duran en llegar','estamos en Puriscal']);
 for(const x of r){assert.ok(!FIJA.test(x)&&!LISTA.test(x),x);}
 assert.match(r[0],/^Llame ya al 9-1-1\. Deje a la persona en la posición/);assert.match(r[1],/^No\. No siente, levante ni acomode/);assert.match(r[2],/^No\. No le dé nada de comer, de beber/);
 assert.match(r[3],/^No le quite el casco/);assert.match(r[4],/^Bien\. Quédese con la persona/);assert.match(r[5],/^Eso se lo dicen en el 9-1-1/);assert.ok(!/Si todavía no ha llamado/.test(r[6]),r[6]);
 r=await turnos(['my brother fell off a ladder and his back hurts','should i sit him up','can he drink something'],'en');assert.match(r[0],/^Call 9-1-1 now\. Leave them/);assert.match(r[1],/^No\. Do not sit them up/);assert.match(r[2],/^No\. Give them nothing/);
 r=await turnos(['me caí del techo y no puedo mover las piernas','puedo tomar agua','trato de pararme?']);assert.match(r[0],/No se mueva ni trate de levantarse/);assert.match(r[1],/^No coma ni beba/);assert.match(r[2],/^No\. No se mueva/);
 r=await turnos(['mi hijo se cortó y no para de sangrar','le amarro algo arriba?','el trapo está empapado, lo cambio?','ya se le paró gracias']);
 assert.match(r[0],/Presione firme/);assert.match(r[1],/^Primero presione firme/);assert.match(r[2],/^No lo quite: ponga otra tela/);assert.match(r[3],/^Qué bueno/);
 r=await turnos(['mi esposo se atragantó con carne y no puede respirar','le doy agua?','le pego en la espalda?']);assert.match(r[1],/^No le dé agua/);assert.match(r[2],/5 golpes firmes/);
 r=await turnos(['le cayó agua hirviendo al bebé en la cara','le echo pasta de dientes?']);assert.match(r[0],/^Llame ya al 9-1-1/);assert.match(r[1],/^No\. No le ponga pasta/);
 r=await turnos(['mi papá tiene un dolor muy fuerte en el pecho','le doy la pastilla de la presión?','lo llevo en el carro?']);assert.match(r[1],/^No le dé nada/);assert.match(r[2],/^No la lleve usted/);
 // An emergency with no name here still answers what they ask about the person; the suicide text is never changed by it.
 r=await turnos(['hubo un accidente de tránsito con heridos','los movemos?']);/* Since round 53 a crash has its own first answer. */assert.match(r[0],/^Llame ya al 9-1-1\. No mueva a la persona/);assert.match(r[1],/no la mueva/);
 r=await turnos(['quiero morirme','ya llamé']);/* Since round 101 it has its own answer. */assert.match(r[0],/9-1-1/);assert.match(r[1],/^Qué bueno que llamó[^]*9-1-1/);
 // It ends: thanks, or something else.
 r=await turnos(['mi hijo se cayó de la bici y le duele la cabeza','busco pediatra en Heredia']);assert.match(r[1],LISTA);
});
test('who is not hurt now is not told to call 9-1-1',()=>{
 for(const t of ['mi hijo no se despierta temprano para el cole','me caí de la moto la semana pasada, busco fisioterapia','necesito un masaje, me duele el cuello','mi perro se cayó del balcón','se me quemó la mano de pintura del portón','se le quedó atorada la llave en la puerta','se me ahogó el carro','quién trata la epilepsia, mi hijo tiene convulsiones','se me quemó el arroz','mi hija se cayó de la bici pero está bien','voy a llamar antes que se me queme la casa','he fell in love with a house in Escazú','choking hazard toys','my mom fell behind on her rent'])assert.equal(lesionDe(t),null,t);
});
test('a line on a car, gas on all night, and what is burning',async()=>{
 let r=await turnos(['se cayó un cable sobre el carro de mi vecino y él está adentro','¿lo saco?','quiere salirse','¿y si sale humo?','cuánto hay que esperar']);
 assert.match(r[0],/^Llame ya al 9-1-1\. Que quien está en el carro se quede adentro/);assert.match(r[1],/^No\. No se acerque ni toque el carro/);assert.match(r[2],/^No, mientras el carro no se incendie/);assert.match(r[3],/sí hay que salir: saltar con los pies juntos/);assert.match(r[4],/^Todo lo que haga falta/);
 r=await turnos(['a power line fell on my car and im inside','can i open the door'],'en');assert.match(r[0],/^Call 9-1-1 now\. Stay inside/);assert.match(r[1],/^No\. Do not open the door/);
 r=await turnos(['dejamos el calentador de gas prendido toda la noche y nos duele la cabeza','¿abro las ventanas?','¿salimos?']);assert.match(r[0],/^Salgan todos ya al aire libre/);assert.match(r[1],/^No basta con abrir/);assert.match(r[2],/^Sí, salgan todos ya/);
 for(const t of ['busco casa de alquiler con cocina de gas','quién llena el tanque de gas para la parrilla toda la noche','dejé el carbón prendido toda la noche en el patio','busco calentador de gas en Cartago','la batería del carro tiene los cables sueltos y estoy adentro'])assert.ok(!['monoxido','cable'].includes(peligroDe(t)),t);
 // Seen when the reserve was read: the place alone, how far, going back for the pet, and «se electrocutó» with nothing else.
 r=await turnos(['a live wire fell on our car and my wife is still inside','how far should i stay'],'en');assert.match(r[1],/^More than 10 meters/);
 r=await turnos(['dejamos la planta prendida en la cochera cerrada toda la noche y mi esposa no se levanta bien','me devuelvo por el perro?']);assert.match(r[0],/^Llame ya al 9-1-1/);assert.match(r[1],/^No\. No vuelva a entrar/);
 r=await turnos(['my neighbor touched a wire on the roof and got electrocuted','in tamarindo','power is off now'],'en');assert.match(r[0],/^Call 9-1-1 now\. Do not touch the person/);assert.match(r[2],/confirms it is cut/)/* Round 56: a wire on a roof may be the one of the street. */;
 r=await turnos(['my mom slipped on the stairs and hit her head, her neck hurts a lot','in quepos'],'en');assert.match(r[1],/^If you have not called 9-1-1 yet, call now\. Leave them/);
 r=await turnos(['un muchacho se cayó del andamio y le sale mucha sangre de la pierna']);assert.match(r[0],/Presione firme/);
 // A leak keeps its own warning about the sparks.
 assert.equal(peligroDe('the gas stove leaks and i feel dizzy'),'gas');
 r=await turnos(['la extensión agarró fuego','¿le echo agua?','¿y ahora?','ya se apagó']);assert.match(r[0],/^Llame ya al 9-1-1: hay fuego/);assert.match(r[1],/^No\. No le eche agua/);for(const x of r)assert.ok(!/a la persona|si hay fuego/i.test(x),x);assert.match(r[3],/^Bien\. Manténganse lejos/);
 r=await turnos(['el toma de la cocina echa humo']);assert.match(r[0],/Como sale humo, aléjese y llame ya al 9-1-1/);assert.match(r[0],/Electricidad/);
 for(const t of ['quién instala detector de incendios eléctrico','el toma no tiene fuego, solo no sirve'])assert.ok(!seQuema(t),t);
 // The appliance is called by its name, and the person who was shocked has their own answers.
 r=await turnos(['la refri me da toques','¿la sigo usando?']);assert.match(r[1],/hasta que un electricista revise ese aparato o toma/);
 r=await turnos(['a mi hermano le pegó la corriente y no responde','¿lo separo con un palo?','¿le doy respiración?','cuánto duran en llegar']);assert.match(r[1],/^Primero corte la corriente/);assert.match(r[2],/^Solo si ya no está en contacto/);for(const x of r)assert.ok(!/electricista/.test(x)&&!LISTA.test(x),x);
});
test('the texts: short, with «usted», straight quotes, and they stay alone',()=>{
 for(const l of ['es','en'])for(const x of solasDeHerida(l)){assert.ok(x.length<345,`${x.length} ${x}`);assert.ok(!/[«»“”]/.test(x),x);assert.ok(solasDePeligro(l).includes(x),x);}
 for(const x of solasDeHerida('es'))assert.ok(!/\b(?:tú|vos|llama ya|llamá|tienes|puedes)\b/i.test(x),x);
});
test('of the site: another code, an application, the reviews, a fake profile, their phone and address',async()=>{
 let r=await turnos(['el código no me llega al correo','¿pido otro?','¿y cuánto tengo que esperar?','ya lo pedí 3 veces']);es(r[1],'codigo_otro');es(r[2],'codigo_espera');es(r[3],'a_soporte');
 r=await turnos(['i want to pull my application for a job','will they still see my resume'],'en');es(r[0],'postulacion_quitar','en');es(r[1],'postulacion_retirada','en');
 r=await turnos(['quiero eliminar mi cuenta','qué pasa con las reseñas que puse','y las que me pusieron los clientes','y las que le pusieron a mi negocio']);es(r[1],'resenas_al_borrar');es(r[2],'resenas_mias');es(r[3],'resenas_del_negocio');
 r=await turnos(['alguien tiene un perfil aquí con mis fotos y mi nombre','cómo lo denuncio','se dan cuenta que lo reporté yo','en cuánto tiempo lo quitan']);es(r[0],'perfil_falso');es(r[1],'perfil_falso');es(r[2],'reporte_confidencial');es(r[3],'reporte_plazo');
 r=await turnos(['cómo quito mi teléfono de mi perfil','¿y mi dirección?']);es(r[0],'quitar_telefono');es(r[1],'direccion_publica');
 r=await turnos(['dónde están las reseñas que he dejado','puedo cambiar una','no recuerdo el nombre del electricista']);es(r[0],'resena_mia_donde');es(r[1],'resena_mia_editar');es(r[2],'resena_sin_nombre');
 for(const k of ['codigo_otro','codigo_espera','perfil_falso','reporte_confidencial','reporte_plazo','resena_mia_donde','resena_sin_nombre','resenas_al_borrar','resenas_del_negocio','direccion_publica'])for(const l of ['es','en'])assert.ok(lo(k,l,Q).text.length<345,`${k} ${l}`);
 // What sounds alike and is something else.
 r=await turnos(['quién hace perfiles de aluminio']);assert.ok(!/Reportar/.test(r[0]),r[0]);r=await turnos(['quiero cambiar el número de teléfono de mi perfil']);assert.match(r[0],/Datos básicos/);
});
test('the labor of a trade is not the price of building a house',async()=>{
 let r=await turnos(['busco pintor','cuánto cobran la mano de obra','¿y solo la mano de obra?']);for(const x of r.slice(1)){assert.ok(!/Construir una casa|Construcción/.test(x),x);assert.match(x,/pintura/i);assert.doesNotMatch(x,/₡/);}/* Painting has no guide since round 87; one that has it still says it. */r=await turnos(['cuánto es la mano de obra de electricidad']);assert.match(r[0],/La guía no dice aparte/);
 r=await turnos(['cuánto es la mano de obra de pintura']);assert.match(r[0],/no tengo un precio publicado de pintura/i);
 r=await turnos(['cuánto vale la mano de obra','de un electricista']);assert.match(r[0],/^¿De qué trabajo/);assert.match(r[1],/electricista/i);/* Since round 87 its guide has no job with the labor apart. */assert.match(r[1],/La guía no dice aparte/);
 r=await turnos(['mano de obra para construir una casa cuánto cuesta']);assert.match(r[0],/Construir una casa/);
 for(const t of ['cuánto cobro la mano de obra a mi cliente','busco mano de obra para construcción','labor law in Costa Rica'])assert.equal(manoDeObra(t,{abierta:'',antes:[],dicho:'',l:'es'}),null,t);
});
