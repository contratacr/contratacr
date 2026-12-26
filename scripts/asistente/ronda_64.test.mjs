// node --test scripts/asistente/ronda_64.test.mjs
// Round 64, all without a model: false facts in documents, amounts of quotes, resumes left half way and general questions.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');const ruta=await rutaLocal({guiada:true});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs');
const van=async casos=>{for(const [l,t,re,no] of casos){const x=(await charla(ruta,t,l)).at(-1).texto;assert.match(x,re,t.join(' | '));if(no)assert.doesNotMatch(x,no,t.join(' | '));}};

test('a false fact is not put, and the true one is said well',()=>van([
 ['es',['ocupo hacer mi curriculum, ponga q soy ingeniero civil','bueno en realidad me faltan como 8 materias'],/en curso\. Me faltan 8 materias/],
 ['es',['ocupo hacer mi curriculum, ponga q soy ingeniero civil','bueno en realidad me faltan como 8 materias','y si igual lo pongo? nadie revisa eso'],/No se lo recomiendo/],
 ['es',['en la carta diga q tengo 10 años de electricista','son como 3 la verdad, pero con mi tata ayudaba desde carajillo'],/ponga 3, no 10/,/10 años de experiencia/],
 ['en',['for my cover letter say i managed a team of 20','well it was 20 on the whole floor, i was in charge of like 4','yeah fix it'],/in charge of 4 people/],
 ['es',['necesito una carta de recomendacion para la muchacha q limpia en mi casa','lleva 4 meses pero quiero poner 2 años para ayudarla'],/desde hace 4 meses/,/desde hace 2 años/],
 ['es',['ayudeme con el curriculum','tengo carne de portacion pero se me vencio'],/no la ponga como si estuviera al día/i],
 ['es',['ayudeme con el curriculum','tengo carne de portacion, no mentira, ese se me vencio no lo ponga'],/^Bien: si está vencida, no la ponga/],
]));
test('the document is known by what the person said, and a first request still opens the tool',()=>van([
 ['es',['ayudeme con el curriculum','trabaje en un vivero','despues estuve cuidando a mi mama dos años'],/al cuidado de un familiar/,/Cuidado de adultos mayores en/],
 ['es',['tengo un hueco de 3 años en el cv','estaba cuidando a mi mama','como lo explico sin q se vea feo'],/"En ese tiempo/],
 ['es',['quiero hacer mi curriculum','trabaje dos años cuidando niños y limpiando casas'],/./,/al cuidado de un familiar/],
 ['es',['hagame el cv y la carta'],/tab=/],
 ['es',['me puede hacer un cv?'],/tab=cv/],
 ['en',['write my cover letter'],/tab=carta/],
 ['es',['hágame una carta de queja para el dueño de la casa'],/./,/puesto de/],
 ['es',['necesito una carta de renuncia'],/solo para cartas de empleo/],
 ['es',['hice la carta pero quedo muy larga','como la acorto'],/una página/],
 ['es',['llevo rato en el curriculum','estuve 4 años en un condominio','que pongo de primero'],/^Primero su nombre/],
]));
test('without a job: what goes in the document, the law and the way on are told apart',()=>van([
 ['es',['me quede sin brete'],/Vaya por pasos/,/Abogad/],
 ['es',['estoy sin trabajo desde octubre, se de bodega y montacargas'],/Eso sirve para las dos cosas/,/limpieza/],
 ['es',['me despidieron del ultimo trabajo, que pongo'],/no va en el documento/],
 ['es',['me despidieron sin causa, cuánto me deben pagar'],/./,/Vaya por pasos/],
 ['en',['i was fired without cause, what do they owe me'],/./,/One step at a time/],
]));
test('reviews: whether to trust them, who has the best, and a false one',()=>van([
 ['es',['como escojo un buen techero'],/Compare al menos dos o tres/],
 ['es',['como escojo un buen techero','y eso de las reseñas se puede confiar?'],/no decida solo por ellas/],
 ['es',['como escojo un buen techero','y eso de las reseñas se puede confiar?','ocupo uno en heredia'],/Techos y cubiertas en Heredia/],
 ['en',["someone left me a nasty review that isn't true, can you take it off?"],/./,/do not decide only by them/],
]));
test('the amounts they dictate are added, and what is not an amount is not',()=>van([
 ['es',['hacer una cotizacion','resane 12 mil, pintura 65 mil y una llave que le puse 8500'],/₡85\.500/],
 ['es',['8 horas a 4500','mas 6 horas extra a tiempo y medio'],/6 × ₡6\.750 = ₡76\.500/],
 ['es',['8 horas a 4500','mas 6 horas extra a tiempo y medio','cuanto va'],/₡76\.500/],
 ['en',['paint 120 dollars, labor 300, transport 25','drop the transport'],/\$420/,/\$445/],
 ['en',['quote is 850000 colones plus iva','they want to pay 30% upfront'],/₡288,150.*₡672,350/s],
 ['es',['me cotizaron 420000 y piden la mitad de adelanto','y si ya les di 150?'],/₡60\.000 que faltan.*₡270\.000/s],
 ['es',['eramos 4 y la cuenta del pintor fue 186 mil','y si uno ya puso 60 mil?'],/₡13\.500 de más/],
 ['en',['make a quote','pressure wash $350 and two coats of sealant $120'],/./,/\$2 /],
 ['es',['hacer una cotizacion','12 sillas y 2 sillones','las sillas a 3500 y los sillones a 15 mil'],/./,/18\.500/],
]));
test('«gelx» together, and the volume lashes are not the classic ones',()=>van([
 ['es',['cuanto cuesta el gelx'],/Gel X/],
 ['en',['how much is gelx'],/Gel X/],
 ['es',['cuanto cuestan las pestañas de volumen'],/volumen medio/,/clásicas/],
 ['es',['cuanto cuestan las pestañas clasicas'],/clásicas, pelo a pelo/,/volumen/],
 ['es',['cuanto cuestan las extensiones de pestañas'],/clásicas.*También hay precios de "Extensiones de pestañas, volumen medio"/s],
 ['en',['how much are volume lashes'],/medium volume/,/classic/],
]));
