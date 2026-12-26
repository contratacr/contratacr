// node --test scripts/asistente/ronda_53.test.mjs
// Round 53: emergencies that had no answer, details that change something, prices with their amounts, concrete questions and the nearest thing there is.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
const ruta=await rutaLocal({guiada:true,ia:async()=>{throw new Error('no model in this test');}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const ultimo=async(t,l='es')=>(await charla(ruta,t,l)).at(-1).texto;
const van=async casos=>{for(const [l,t,re,no] of casos){const x=await ultimo(t,l);assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('stuck to the current: how to part them, and rescue breathing',()=>van([
 ['es',['mi esposo se electrocuto y sigue pegado a la lavadora'],/9-1-1/],
 ['es',['mi esposo se electrocuto y sigue pegado a la lavadora','lo separo con un palo de escoba?'],/escoba|madera/i,/No le entendí/],
 ['es',['mi papa no responde ni respira','como le doy respiracion boca a boca'],/30.*2/s,/No le entendí/],
]));
test('who breathes and does not answer goes on the side, not on the back',()=>van([
 ['es',['mi mama se desmayo y no responde','si respira','la acuesto boca arriba?'],/de lado|costado/i],
 ['en',['my mom fainted and is not responding','she is breathing','can i lay her on her back'],/on (?:her|his|their|the) side/i],
]));
test('stroke, a crash and drowning have their own first answer',()=>van([
 ['es',['a mi abuela se le torcio la cara y no puede hablar bien'],/9-1-1/],['es',['atropellaron a un señor en la calle'],/9-1-1/],['en',['a kid is drowning in the river'],/9-1-1/],
 ['es',['mi jardin se ahoga en maleza, quien lo limpia'],/^(?!.*9-1-1)/s],['es',['choque el carro y nadie se lastimo, busco enderezado'],/^(?!.*9-1-1)/s],
]));
test('a detail says what it changes, keeps the ones before and claims nothing about the list',()=>van([
 ['es',['ocupo pintor en escazu','yo compro la pintura'],/La lista queda igual.*mano de obra.*Hola\. Necesito esto: pintura en Escazú/s],
 ['es',['ocupo pintor en escazu','yo compro la pintura','el porton mide 4 metros'],/Eso sí cambia el precio.*yo compro la pintura; el porton mide 4 metros/s],
 ['en',['i need someone to paint my house in atenas','i have the paint already'],/list stays the same.*price of the labor only/s],
 ['es',['ocupo pintor en escazu','yo compro la pintura','cada cuanto hay que hacerlo'],/^Eso no lo sé.*Detalles: yo compro la pintura\. También quiero saber: cada cuanto hay que hacerlo\./s],
 ['es',['ocupo pintor en escazu','yo compro la pintura','ok paseme alguien'],/^Usted les escribe directamente/],['es',['ocupo pintor en escazu','yo compro la pintura','si'],/publicar-solicitud|publicar una solicitud|solicitud/i,/No le entendí/],
 ['en',['massage therapist in samara','no i am a massage therapist, i want to list my services'],/registro\/profesional/],
]));
test('few prices: each published amount, and of the work they asked for',()=>van([
 ['es',['busco quien corte el zacate en alajuela','cuanto cobran'],/₡/,/zacate dulce|zacate en rollo/i],
 ['en',['find a plumber in heredia','how much to fix a leak'],/₡/],
 // A word that names no job is not «a job without a price».
 ['es',['necesito un cerrajero en alajuelita','cuanto cobran por abrir'],/Apertura.*₡/s,/No tengo un precio/],['es',['clases de manejo para mi hija en perez zeledon','cuanto sale el paquete'],/₡/,/No tengo un precio/],
]));
test('a concrete question: that it is not known, and how to find out',()=>van([
 ['es',['una pizzeria en escazu','la segunda hace express?'],/^No sé si .*hace express/],['es',['busco plomero en cartago','habla ingles?'],/^No sé quién de la lista/],
 ['es',['busco plomero en cartago','el primero tiene whatsapp?'],/botón de contacto.*WhatsApp/],['en',['find a plumber in heredia','do any of them take cards'],/^I do not know/],
 ['es',['los profesionales pagan por estar en la pagina?'],/^Los profesionales tampoco le pagan a ContrataCR/],['en',['do professionals pay to be listed','what about me'],/^You pay ContrataCR nothing/],
 ['es',['busco pintor en heredia','los profesionales pagan?','y yo?'],/^Usted no le paga nada a ContrataCR/],
 ['es',['si borro la solicitud me siguen escribiendo?'],/todavía puede escribirle/],['es',['si oculto mi perfil pierdo las reseñas?'],/sus reseñas se conservan/],
 ['es',['ya contrate al pintor, que hago con la solicitud','y los que me escribieron'],/a los demás les avisamos/],
 ['es',['quien habla ingles y cuida niños en heredia'],/^(?!No sé quién)/],
]));
test('the nearest there is, said as such',()=>van([
 ['es',['clases de surf en jaco'],/No tengo una categoría solo de surf/],['en',['surf instructor in tamarindo'],/do not have a category just for surf/],
 ['es',['quien vacuna gatos en curridabat'],/Son veterinarias: llame antes/,/pediatr/i],['es',['busco veterinaria en tres rios','cuanto cuesta la vacuna'],/No tengo publicado el precio de esa vacuna/,/pediatr/i],
 ['es',['quien vacuna niños en heredia'],/^(?!.*veterinari)/is],
 ['es',['mi abuelo ocupa agarraderas en el baño'],/No tengo una categoría solo para agarraderas/],
 ['es',['mi papa se cayo de las gradas y le duele la cadera','en puriscal','quien le pone agarraderas a ese baño'],/Puriscal/,/todo Costa Rica/],
]));

test('what the reserve still got wrong, in other words',()=>van([
 ['es',['mi tio toco un cable de la secadora y quedo pegado'],/^Llame ya al 9-1-1/,/→/],['es',['mi tio toco un cable de la secadora y quedo pegado','ya se solto pero no respira'],/30 compresiones/],
 ['en',['my dad grabbed a wire from the dryer and hes stuck'],/^Call 9-1-1 now/],['es',['toque una pared y quede pegado de pintura, quien la limpia'],/^(?!.*9-1-1)/s],['es',['el cable del tv quedo pegado en la pared, quien lo quita'],/^(?!Llame ya)/s],
 ['en',['my wife got shocked by the dryer','she is breathing but she wont wake up'],/no longer in contact.*on their side/s],['en',['my wife got shocked by the dryer','should i lay her on her back'],/no longer in contact/],
 ['en',['a girl is drowning in the lake','in tamarindo'],/Do not go into the water.*that place/s,/Check whether they are breathing/],
 ['es',['si cierro mi solicitud los que ya me escribieron pueden seguir escribiendome?'],/todavía puede escribirle/],
 ['es',['si borro la solicitud me siguen escribiendo?','y mi numero les queda?'],/^Su teléfono solo lo recibe la persona que usted elija/],
 ['es',['quiero aprender a surfear'],/No tengo una categoría solo de surf:/],
 ['es',['puse mi numero mal en el perfil','si lo cambio la gente que ya me tenia me puede contactar?','y los mensajes viejos se pierden?'],/siguen en Mensajes/],
]));
