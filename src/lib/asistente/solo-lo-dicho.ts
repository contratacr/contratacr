/**
 * NOTHING THAT THEY DID NOT SAY (27-Dec-2026, round 81). A sentence of a document was let through with up to three words that the person never wrote,
 * so a short one could be invented whole: «Tengo licencia B1», «I was sick last week», «Si no viene, lo voy a denunciar». And the words of the
 * paperwork were compared by their first letters together with theirs («monto» let «Monday» in). Here each word with content has to be theirs, or the
 * same thing said another way, or language that claims nothing; and what matters most (warranties, titles, reasons, promises, money back, dates) has to
 * have been said, also when the text is in the other language. Read against 262 real answers of the model of the rounds 69 to 78. Pure.
 */
import {unaVezLeido} from '@/lib/asistente/una-vez';
export type Papel='cv'|'carta'|'escrito'|'cotizacion';
const enLlano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/(\d)[.,](?=\d{3}(?!\d))/g,'$1').replace(/\s+/g,' ').trim();
/** What they said is the same for each sentence of the paper: it is read once, not once per sentence. */
let LLANOS=new Map<string,string>();
const llano=(x:string):string=>{let v=LLANOS.get(x);if(v===undefined){if(LLANOS.size>300)LLANOS=new Map();LLANOS.set(x,v=enLlano(x));}return v;};
let DE_QUIEN='',VISTAS=new Map<RegExp,boolean>();
const loDice=(r:RegExp,f:string):boolean=>{if(f!==DE_QUIEN){DE_QUIEN=f;VISTAS=new Map();}let v=VISTAS.get(r);if(v===undefined)VISTAS.set(r,v=r.test(f));return v;};
const lista=(x:string)=>new Set(x.trim().split(/\s+/));
/** Language that claims nothing about anybody. */
const ENLACE=lista(`
 que con por para como del las los una uno unos unas ser soy eres son sea sean era eran fue fueron siendo sido estoy esta este esto estos estas ese esa eso esos esas estar estuvo estaba estaban esten sus mis mio mia nos les muy mas tan hay habia habra haya han has hace donde cuando cual cuales quien quienes desde hasta entre sobre durante tambien ademas asi ahi alli aca aqui todo toda todos todas otro otra otros otras cada mismo misma pero porque pues aunque mientras sin segun tal solo solamente unicamente ella ellos ellas usted ustedes nosotros nuestro nuestra nuestros nuestras dicho dicha dichos dichas algo alguna alguno algun siguiente siguientes parte forma manera vez luego despues antes mediante acerca respecto ante bajo tras aun todavia sino ambos ambas cual cuyo cuya mucho mucha poco bien
 pongo anteriormente cerca unos unas aproximadamente roughly around sera seran haber habido podra podran podido parecer cuento cuenta continuar seguir sigo siga tengo tiene tienen tuve tenia tener puedo puede pueden podria podrian podre pueda pude pudo poder quiero quisiera deseo gustaria hago hacer hice haga hacia voy vamos ir debe deben debo
 the and with for from that this these those was were been being have has had having did does done her his him she its our their them they you your who which where when while also both each other into onto about over any some more most very would like can could may might should will shall not but because since until however therefore though although there here then than just only what how why own am are is in on at of to as an it we us me my mine be do or if so by via during within regarding concerning too even still such let get got make made due while after before again
 cannot cant wont didnt dont doesnt isnt wasnt havent going doing despite also continue
 nombre nombres mister sr sra srta don dona senor senora senores senoras mr mrs ms sir madam name names called persona person
`);
/** What the paper itself does: to greet, to ask, to thank, to close. */
const TRAMITE=lista(`
 estimado estimada estimados estimadas senor senora hola buenos buenas buen dia dias tardes noches saludo saludos atentamente cordialmente presente medio carta mensaje escribo escribirle escribirles dirijo dirigirme contacto comunico comunicarle comunicado informo informa informamos informarle informarles notifico avisarle avisarles aviso contarle contarles decirle decirles comentarle comentarles solicito solicitar solicita solicitarle solicitud pido pedir pedirle pedirles pedimos consultarle consulta consultas pregunta preguntarle recordarle recordar indique indicarme indiquenme indicar proceder agradezco agradecemos agradeceria agradecer agradecerle agradecimiento agradecido agradecida gracias muchas antemano favor amable amables amablemente amabilidad comprension entienda entiendas entender paciencia atencion colaboracion ayudarme ayudar ayuda apoyo quedo quedamos espera espero esperando esperamos atento atenta respuesta responder responda pronta pronto posible posibles cualquier duda informacion adicional motivo motivos razon razones debido situacion asunto tema problema inconveniente inconvenientes molestia molestias disculpa disculpe disculpas perdon perdone siento lamento parece considere consideren tomen cuenta revisar resolver solucion solucione solucionar justifico justificar justificacion constar constancia hacer extiende extendida interesado fines convenientes estime constancia fecha lugar firma firmado hora horario mes ano numero telefono correo cedula direccion entrega ruido personas costa rica haberle disposicion corresponda contactarme disculpen cordiales dejen propongo presentaba
 dear hello good morning afternoon evening day sincerely regards kind thank thanks thankful grateful appreciate writing write inform informing request requesting ask asking know note notice letter message please help helping possible understanding understand understands patience time attention forward hearing hear response reply respond soon matter issue situation problem sorry apologize apologies apology inconvenience inconveniences question questions information contact reach consider consideration regard resolution resolve address addressed assistance need able formally formal current currently date place signed number phone email thats
`);
/** For each paper, what it is made of. */
const PROPIAS:Record<Papel,Set<string>>={
 cv:lista(`trabajo trabaje trabajado trabajando laborado laborando experiencia puesto area labores funciones actualmente actual encargado encargada cuento realizo realice realizado realizando incluyendo incluye idioma idiomas nivel ano anos mes meses curso work worked working job position experience tasks including currently present year years month months language languages speaker level lessons self employed own business`),
 carta:lista(`trabajo trabaje trabajar trabajado trabajando laborado experiencia puesto plaza vacante empleo area labores funciones actualmente encargado encargada ano anos mes meses interesa interes interesado interesada aplicar postularme postulo solicitar oportunidad presento presentarme presentar pongo expresar conversar ofrecer ofrecerle ofrecerles ofrezco entrevista equipo empresa considerarme considerar work worked working job position role opening experience apply applying application interest interested express opportunity team company hiring manager interview discuss speak year years month months present candidate considering joining join`),
 escrito:lista(`dia dias ultimo ultima fecha pasado pasada anterior anteriores ocasion ocasiones laboral laborales labores puesto trabajo desempeno cargo renuncia renuncio renunciar decision presento presentar oportunidad brindada brindado dada recibida brindarme empresa presenta pago pagos pagado pagados pagara cancelado cancelacion monto suma saldo pendiente concepto correspondiente corresponde recibi recibo recibido recibida colones dolares realizado realizo realizara realizaran realizar realice realizaremos servicio servicios cuota cuotas mensual mensuales prestamo genera comprometo comprometido plazo otorga limite requiere requiero nueva nuevo alquiler alquila propiedad vivienda casa ubicada ubicado apartamento reclamo queja formal formalmente producto defecto compra adjunto copia fotografias fotos evidencian comprueban prueba sucedido sucede ocurrida ocurrido ocurrieron ocurre sucedio causada causado encuentra encuentran encontraba queda pasa autorizo autorizacion autoriza retire retirar recoger validar identificacion tramite permiso ausencia ausente ausentarme ausentarse falta faltar asistir asistio asistira asistencia clases escuela estudiante alumno alumna cursa grado justifico salir evento actividad movimiento fuerte fuertes volumen baje escucha oye mantener libre acceso afecta evitar eviten evite actualmente solicitado vecino vecinos periodo realizando funciones incluian desempena respaldar correctamente total realizarla realizarlas estancia programada reprogramar reprogramarla entregado entregarle alto vehiculo permita permitir conversar hablar hablaramos conversaramos preocupa comoda comodo gusta mudara trabajos corte suspendera devolucion estado buen error extra tareas pendientes recomiendo recomendar recomendacion conozco poner pueda puedan percibe necesito ocupo presupuesto pagar entera cantidad cuadrado cuadrados primer primera segundo segunda limpiar limpie noto notado aproximadamente cambio cambios preste prestar prestarle venir venga vengan pase llegar enviar enviarme mande
  last day decision resign resignation resigning position role work working worked job opportunity given payment pay paid amount amounts sum balance owe owed owing receive received receipt fee charge charged charges account transaction service provided unit apartment property home house repair repaired attend attending attendance absent absence absences class classes excuse excused leave leaving vacation days complaint complain complaining error report reporting duplicate extra unauthorized investigate request correct package delivery delivered return returning back delay delayed coming come see saw notice noticed look noise speak talk discuss turn keep stop stopped happen happens happened feeling feel unwell illness everything want new need text sent send agree allow authorize pick pickup collect wanted remind reminder week weeks system tracking scheduled expect neighbor neighbors incorrect careful clean duties period first second started`),
 cotizacion:lista(`trabajo trabajos mano obra manos servicio servicios cotizacion cotizar presupuesto cliente precio monto total realizar realizacion hacer labor labores work works job labor labour service services quote estimate client price amount total perform customer`),
};
/** The same said another way (round 82). For each pair the question is: if they said one, is the other always true? If so, both ways. If only from the
 *  exact to the general («aguacero > lluvia»), after the «>» goes what may be said of what is before it, and never the other way round. */
type Regla={de:readonly string[];a:readonly string[];en?:readonly Papel[]};
const regla=(x:string,en?:readonly Papel[]):Regla=>{const [a,b='']=x.split('>').map(y=>y.trim().split(/\s+/).filter(Boolean)) as [string[],string[]?];return {de:a,a:[...a,...(b??[])],en};};
const IGUALES:readonly Regla[]=[...[
 'enferma enfermo enfermas enfermos enferme enfermedad* sick ill illness unwell > salud health','calentura* fiebre* fever* > enferma enfermo enfermas enfermos enferme enfermedad* sick ill illness unwell salud health','vomit* > enferma enfermo enfermas enfermos enferme enfermedad* sick ill illness unwell salud health','flu gripe* > enferma enfermo enfermas enfermos enferme enfermedad* sick ill illness unwell salud health','bug > enferma enfermo enferme sick ill illness unwell',
 'jef* boss','jefatura*','brete* chamba* trabaj* labor* emple* job* work* > desempen* puesto*',
 'plata dinero platica money funds','carro* auto* car cars > vehiculo* vehicle*','camion* truck* > vehiculo* vehicle*','moto motos motocicleta* motorcycle* > vehiculo* vehicle*','pickup* > vehiculo* vehicle* truck* carro*',
 'casa* casita* home* house* vivienda* hogar* > propiedad* property place','apartament* apt apto apartment* > vivienda* hogar* propiedad* property place unit home*',
 'cole colegio* secundaria highschool > school high','mama* madre* mami mom mother* moms','papa padre* papi dad father*',
 'nino* nina* chiquit* chiquill* guila* child* kid* > menor*','hij* son sons daughter* > nino* nina* menor* child* kid*','toddler* > nino* nina* menor* child* kid*','bebe* baby babies > nino* nina* menor* child* kid*',
 'lluvia* llov* rain*','aguacero* > lluvia* llov* rain*','dueno* duena* propietari* owner*','caser* landlord* landlady arrendador* > dueno* duena* propietari* owner*','host* anfitrion*','inquilin* arrendatari* tenant*',
 'bici bicicleta*','compu computadora* computer*','compu > computacion','laptop* > compu computadora* computer*','restaurante* restaurant*','soda sodas > restaurante* restaurant*','profe profesor* maestr* docente* teacher*',
 'llaves llave keys key','devolv* devuelv* devoluc* return* > back','reembols* reintegr* refund* reimburs* > devolv* devuelv* devoluc* return* back','renunci* resign* quit* > irme dejar dejo leaving leave salir',
 'arregl* repar* compon* fix* repair* > solucion* solve*','mudar* mudanz* muda mudo move* moving moved','chofer* conductor* driver* > conduc* manej* drive* driving','conduc* > manej* drive* driving','drive* drove driving > conduc*',
 'cliente* clienta* customer* client* > gente persona* publico people','publico > gente people persona*','huesped* guest* > persona* people gente',
 'curso* course*','tefl > curso* course*','certific* certificate*','titulo* degree* > estudi*','diploma* > estudi*','tecnico* technician* > estudi*','estudi* studied study*','licencia* license* licence* > conducir driving driver*',
 'ingles english > idioma* language*','espanol spanish > idioma* language*','aleman german > idioma* language*','frances french > idioma* language*','portugues portuguese > idioma* language*','italiano italian > idioma* language*','habl* speak* spoke*',
 'cancel*','pag* pay* paid','cobr* charge* bill*','telefono* phone*','celular* cel cell > telefono* phone*','mande mandar mandarl* mandam* envi* send* sent','empleada* maid','temprano early',
 'ruido* bulla noise*','loud* > fuerte* alto volumen','durisimo > fuerte* alto loud* volumen','limpi* aseo asear* clean*','lav* wash* > limpi* clean*','cocino cocinar* cocine cocinaba* cocinando cocinad* cocinamos cocinera* cocinero* cook*','cocina kitchen','chef* > cocino cocinar* cocine cocinaba* cocinera* cocinero* cook*','cuid* care* caring looked > atend* atiend*',
 'pared* wall*','muro* tapia* > pared* wall*','fuga* leak*','gotera* goteo* > fuga* leak*','agua water','nunca never jamas','factura* invoice* > comprobante*','recibo* receipt* > comprobante*',
 'solicit* pedi* pidi* pido pide* request* ask*','falt* ausen* absen* miss*','tardi* tardanz* tarde late','sale salir irse leave* leaving','recog* recoj* recolec* pick* collect*',
 'semana* week*','mes meses month*','mensual* monthly > mes meses month*','dia dias day days','diari* daily > dia dias day days','ano anos year* yr yrs anito*','anual* yearly > ano anos year*','hora* hour* hr hrs','minuto* min mins minute*',
 'manana tomorrow tmrw tmr tomoro* 2moro','manana mananas mornin*','ayer yesterday','antier anteayer','hoy today','noche* night*','tonight > hoy today noche* night*','tarde* afternoon*',
 'choqu* chocad* crash* > golp* hit damag* dano* dana*','golp* hit bump* > damag* dano* dana*','rasp* scratch* > damag* dano* dana*','dent* > golp* damag* dano* dana*','romp* rompi* quebr* roto* broke* break* > damag* dano* dana*',
 'transferencia* transfer*','sinpe > transferencia* transfer*','efectivo cash','fiesta* party > evento* actividad* event*','dos > par couple','par couple','jardin* yard garden*','zacate cesped lawn grass > jardin* yard garden*','flor* flower* > planta* plants plant',
 'reemplaz* sustitu* replac* swap* > cambi* chang*','instal* install* poner pone puso colocar coloca* colocacion','pint* paint*','fin* final terminar termin* finish* end* ending acab*','empec* empiez* empezando comenz* inici* start* began begin*',
 'viern* friday* fri','lunes monday* mon','martes tuesday* tue tues','miercoles wednesday* wed','jueves thursday* thu thurs','sabado* saturday* sat > finde weekend*','domingo* sunday* sun > finde weekend*','finde weekend*',
 'ene enero january jan','feb febrero february','mar marzo march','abr abril april apr','mayo may','jun junio june','jul julio july','ago agosto august aug','sep sept setiembre septiembre september','oct octubre october','nov noviembre november','dic diciembre december dec',
 'cuarto* 4to fourth 4th','primer* 1er 1ro first 1st','segund* 2do second 2nd','tercer* 3er 3ro third 3rd','quinto 5to fifth','sexto 6to sixth','setimo septimo 7mo seventh',
 'ayud* apoy* help*','orden* pedido* order*','nativ* native natal','gana* earn* percib*','salari* sueldo* salary wage* > gana* earn* percib*','super supermercado* supermarket*','saque obten* obtuve got','proxim* next','gym gimnasio*',
].map(x=>regla(x)),regla('jef* boss patron* supervisor* manager* encargad*',['escrito']),regla('cambi* chang* reemplaz* sustitu* replac*',['cotizacion'])];
/** True only with something else next to it. */
const JUNTO:readonly {si:RegExp;a:readonly string[]}[]=[
 {si:/\b(?:mi|mis|my|our) (?:chiquit\w*|chiquill\w*|guilas?|nen[ea]s?|bebes?|kids?|child\w*|bab(?:y|ies)|toddler\w*)\b/,a:['hij*','son','daughter*']},
 {si:/\b(?:duen[oa]|propietari[oa]|owner)\b.*\b(?:alquil\w*|rent\w*|apartament\w*|apto?|inquilin\w*)\b|\b(?:alquil\w*|rent\w*|apartament\w*|apto?|inquilin\w*)\b.*\b(?:duen[oa]|propietari[oa]|owner)\b/,a:['arrendador*','landlord*']},
 {si:/\b(?:devolv\w*|devuelv\w*|regres\w*|return|back)\b.{0,24}\b(?:plata|dinero|money|deposito|deposit|pago|payment)\b|\b(?:plata|dinero|money|deposito|deposit)\b.{0,16}\b(?:back|devuelt\w*)\b/,a:['reembols*','reintegr*','refund*','devolv*','devuelv*','devoluc*']},
 {si:/\b(?:me voy|irme|no sigo|no voy a seguir|dej(?:o|ar|e)|leav(?:e|ing)|salgo|salirme)\b.*\b(?:trabaj\w*|bretes?|puesto|jef[ea]|job|work|boss)\b|\b(?:trabaj\w*|bretes?|puesto|jef[ea]|job|work|boss)\b.*\b(?:me voy|irme|no sigo|no voy a seguir|dej(?:o|ar)|leav(?:e|ing)|salirme)\b/,a:['renunci*','resign*']},
 {si:/\bpas(?:o|ar|amos|arme|arnos|e)\b.{0,16}\b(?:casa|apartamento|apto)\b/,a:['mudar*','mudanz*','mudo','move*','moving']},
 {si:/\bmanej\w* (?:(?:un|una|el|la|de|en) )?(?:carros?|autos?|bus(?:es|eta)?|motos?|camion\w*|tractor|taxi|trailer|uber|pick ?up)\b/,a:['conduc*','drive*','driving']},
 {si:/\b(?:atend\w*|atiend\w*) (?:(?:a|la|al) )*(?:gente|publico)\b/,a:['cliente*']},
 {si:/\b(?:muchacha|senora)\b.{0,16}\b(?:limpi\w*|cuid\w*|me ayuda)\b/,a:['empleada*','cleaner*']},
 {si:/\bmusica\b.{0,30}\b(?:dur\w*|fuerte|alt[oa]|volumen|loud)\b|\bloud music\b/,a:['ruido*','noise*','loud*','volumen','alto','fuerte*']},
 {si:/\b(?:cancel\w*|charg\w*|cobr\w*|sign\w* up|inscri\w*)\b.*\b(?:gym|gimnasio)\b|\b(?:gym|gimnasio)\b.*\b(?:cancel\w*|charg\w*|cobr\w*|inscri\w*)\b/,a:['membership','membresia','mensualidad']},
 {si:/\bestuve\b.{0,24}\b(?:de|como) (?!visita|vacaciones|viaje|paso|acuerdo|baja)[a-z]{4,}/,a:['trabaj*','desempen*']},{si:/\b(?:la )?otra semana\b/,a:['proxim*']},{si:/\bhigh ?school\b/,a:['colegio','secundaria']},
 {si:/\b(?:english|spanish|german|french|ingles|espanol|aleman|frances)\b(?:,? (?:es|is|y|and|my|mi|[a-z]+ish|german|french))* (?:ok|okay|nativ\w*|fluent\w*|fluid\w*|basic\w*|good|bien|intermed\w*|avanz\w*|advanced|so so|mas o menos)\b/,a:['speak*','habl*']},
 // «Hago cielos de gypsum», «haciendo casas»: what is done with each thing.
 {si:/\b(?:hag[oa]\w*|hac(?:er|emos|ia|iendo)|hice|hecho) (?:\w+ )?(?:casas?|edificios?|muros?|tapias?|apartamentos?)\b/,a:['construccion*','construir','construi*']},{si:/\b(?:hag[oa]\w*|hac(?:er|emos|ia|iendo)|hice|hecho) (?:\w+ )?(?:cielos?|pisos?|ceramica|divisiones)\b/,a:['instal*']},
];
/** A fact given with its year: «estudié en el colegio, salí en 2023» is «me gradué en 2023», with that year and no other. */
const SALIO_EN=/\b(?:cole|colegio|liceo|high ?school|universidad|la u|college)\b.*?\b(?:sali|egrese|got out|finished|termine)\b(?: \w+){0,4}? (?:en|in)(?: el)? ((?:19|20)\d\d)\b/;
const seGraduo=(t:string,f:string)=>{const a=SALIO_EN.exec(f)?.[1];return !!a&&/\b(?:me gradue|graduated)\b/.test(t)&&(t.match(/\b(?:19|20)\d\d\b/g)??[]).join()===a;};
/** «El viernes 15 de enero», when they only said the 15th: the day of the week goes out, not the sentence (round 83). */
const DIAS_SEMANA=['lunes|monday|mon','martes|tuesday|tues?','miercoles|wednesday|wed','jueves|thursday|thu(?:rs)?','viernes|friday|fri','sabado|saturday|sat','domingo|sunday|sun'],SEMANA_ES='lunes|martes|mi[ée]rcoles|jueves|viernes|s[áa]bado|domingo',SEMANA_EN='monday|tuesday|wednesday|thursday|friday|saturday|sunday';
export function sinDiaDeMas(x:string,dichos:readonly string[]):string{
 const t=llano(dichos.join(' . ')),dijo=(w:string)=>{const g=DIAS_SEMANA.find(y=>new RegExp(`^(?:${y})$`).test(llano(w)));return !g||new RegExp(`\\b(?:${g})s?\\b`).test(t);};
 return x.replace(new RegExp(`(?<!\\p{L})(${SEMANA_ES}),? (?=(?:el )?(?:d[íi]a )?\\d{1,2}(?:\\b(?! ?(?::|a\\.? ?m|p\\.? ?m))))`,'giu'),(y,w:string)=>dijo(w)?y:'')
  .replace(new RegExp(`(?<!\\p{L})(${SEMANA_EN}),? (?=(?:the )?\\d{1,2}(?:st|nd|rd|th)\\b|(?:january|february|march|april|may|june|july|august|september|october|november|december) \\d)`,'giu'),(y,w:string)=>dijo(w)?y:'')
  .replace(/\b(el|del|al) el (?=\d)/giu,'$1 ').replace(/\bthe the (?=\d)/giu,'the ').replace(/^\p{Ll}/u,y=>/^\p{Lu}/u.test(x)?y.toUpperCase():y);
}
/** The day and its month, as they were said: [15, 1]. «15/2» is of February, and «3/4» in English can be of two months. */
const MES_N:Record<string,number>=Object.fromEntries(['ene enero january jan','feb febrero february','mar marzo march','abr abril april apr','mayo may','jun junio june','jul julio july','ago agosto august aug','sep sept setiembre septiembre september','oct octubre october','nov noviembre november','dic diciembre december dec'].flatMap((x,i)=>x.split(' ').map(y=>[y,i+1])));
const MES='(?:'+Object.keys(MES_N).sort((a,b)=>b.length-a.length).join('|')+')',DIA='(\\d{1,2}|primero|quince|veinte|treinta|diez|cinco)(?:st|nd|rd|th)?',DIA_N:Record<string,number>={primero:1,cinco:5,diez:10,quince:15,veinte:20,treinta:30};
export const diasConMes=unaVezLeido((x:string):[number,number][]=>{
 const t=llano(x),n=(d:string)=>DIA_N[d]??Number(d),xs:[number,number][]=[];
 for(const m of t.matchAll(new RegExp(`\\b${DIA} (?:de |of |del mes de )?(${MES})\\b`,'g')))xs.push([n(m[1]!),MES_N[m[2]!]!]);
 for(const m of t.matchAll(new RegExp(`\\b(${MES})\\.? (?:the )?${DIA}\\b(?! ?(?:years|anos))`,'g')))xs.push([n(m[2]!),MES_N[m[1]!]!]);
 for(const m of t.matchAll(new RegExp(`\\b(\\d{1,2}) (?:al?|to|y|and|hasta(?: el)?) (?:el )?\\d{1,2} (?:de |of )?(${MES})\\b`,'g')))xs.push([Number(m[1]),MES_N[m[2]!]!]);
 for(const m of t.matchAll(/(?<![\d/])(\d{1,2})[/](\d{1,2})(?:\/(?:20)?\d\d)?(?![\d/])/g)){const a=Number(m[1]),b=Number(m[2]);if(a>12&&a<=31&&b>=1&&b<=12)xs.push([a,b]);else if(b>12&&b<=31&&a>=1)xs.push([b,a]);else if(a>=1&&b>=1&&a<=12&&b<=12&&/\b(?:el|al|del|para|dia|fecha)\b/.test(t))xs.push([a,b]);}
 return xs.filter(([d])=>d>=1&&d<=31);
},200);
const DE_FECHA=/^(?:enero|febrero|marzo|abril|mayo|junio|julio|agosto|sep?tiembre|octubre|noviembre|diciembre|lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|january|february|march|april|june|july|august|september|october|november|december|(?:mon|tues|wednes|thurs|fri|satur|sun)days?)$/;
const casa=(p:string,w:string)=>p.endsWith('*')?w.startsWith(p.slice(0,-1)):w===p;
const VOCAL=/[aeiou]$/;
/** The same word in another form: «cuidé» and «cuidaba», «limpieza» and «limpio». A trade is not its shop: who works in a «panadería» is not a «panadero». */
function misma(a:string,b:string):boolean{
 if(a===b)return true;if(DE_FECHA.test(a)||DE_FECHA.test(b))return false;
 if(/er[oa]s?$/.test(a)&&/eria$/.test(b))return false;
 let p=0;while(p<a.length&&p<b.length&&a[p]===b[p])p++;
 const corta=Math.min(a.length,b.length),ra=a.length-p,rb=b.length-p;
 if(p>=4&&ra<=6&&rb<=6&&p>=corta-3)return true;
 if(p===3&&corta<=6&&ra<=3&&rb<=3&&!VOCAL.test(a.slice(0,3))&&/^(?:o|a|e|es|as|os|an|en|ar|er|ir|io|ia|ie|i|aba|ed|s|ing|is)?$/.test(a.slice(3))&&/^(?:o|a|e|es|as|os|an|en|ar|er|ir|io|ia|ie|i|aba|ed|s|ing|is)?$/.test(b.slice(3)))return true;
 // One letter wrong in a chat: «calentira».
 if(corta>=6&&Math.abs(a.length-b.length)<=1&&a[0]===b[0]){let i=0,j=0,f=0;while(i<a.length&&j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++f>1)return false;if(a.length>b.length)i++;else if(b.length>a.length)j++;else{i++;j++;}}return f+(a.length-i)+(b.length-j)<=1;}
 return false;
}
const EN_LETRA:Record<string,number>={un:1,una:1,uno:1,a:1,an:1,one:1,dos:2,two:2,tres:3,three:3,cuatro:4,four:4,cinco:5,five:5,seis:6,six:6,siete:7,seven:7,ocho:8,eight:8,nueve:9,nine:9,diez:10,ten:10,once:11,eleven:11,doce:12,twelve:12,quince:15,fifteen:15,veinte:20,twenty:20,treinta:30,thirty:30};
const NUMERO=new Set([...Object.keys(EN_LETRA),'medio','media','half','mil','thousand','millon','millones','million','cien','ciento','hundred','doscientos','trescientos','quinientos']);
/** «Dos años» is of the years, not of the «dos gemelos»: a time with its unit has to have been said with that unit. */
const TIEMPO=/\b(\d+|un|una|uno|an?|one|dos|two|tres|three|cuatro|four|cinco|five|seis|six|siete|seven|ocho|eight|nueve|nine|diez|ten|once|eleven|doce|twelve|quince|fifteen|veinte|twenty|treinta|thirty) ?(anos?|anitos|years?|yrs?|mes(?:es)?|months?|mos?|semanas?|weeks?|dias?|days?|horas?|hours?|hrs?|h)\b/g;
const unidad=(u:string)=>/^(?:a[n]|y)/.test(u)?'a':/^m/.test(u)?'m':/^(?:s|w)/.test(u)?'s':/^d/.test(u)?'d':'h';
const tiempos=unaVezLeido((t:string)=>new Set([...t.matchAll(TIEMPO)].map(m=>`${EN_LETRA[m[1]!]??Number(m[1])}${unidad(m[2]!)}`)),200);
/** Who had people under them, said of the person and not of «mi jefe» (round 82). */
const MANDA=/(?<!\b(?:mi|mis|su|sus|el|los|un|al|del|my|our|his|her|their|the|a|with|con|para) )\b(?:jef[ea]|encargad[oa]|supervisora?|gerente|manager|boss|team lead)\b|\b(?:soy|fui|era|como|estuve de|de|am|was|as|been|im) (?:el |la |un |una |the |an? )?(?:\w+ )?(?:jef[ea]|encargad[oa]|supervisora?|gerente|manager|boss|lead)\b|\b(?:supervis(?:o|e|aba|ando|ed|ing)|lider(?:e|aba|o|ando)|dirig(?:i|ia|iendo)|dirijo|managed|managing|i manage|led|leading|leadership|liderazgo|a cargo|in charge)\b/;
/** Helping somebody is not working there: the piece where they told it says which (round 82). */
const TRABAJO=/\b(?:trabaj(?:o|e|aba|ado|ando)|labor(?:e|aba|ado|ando)|work(?:ed|ing)?|employ\w*|empleo|job)\b/,AYUDA=/\b(?:ayud\w*|help\w*|voluntari\w*|volunteer\w*)\b/,EMPLEADO=/\b(?:trabaj\w*|brete\w*|chamb\w*|labor\w*|work\w*|contrat\w*|pagaban|paid)\b/;
const soloAyudo=(t:string,dichos:readonly string[]):boolean=>{if(!TRABAJO.test(t))return false;const ws=(t.match(/[a-z]{4,}/g)??[]).filter(w=>!ENLACE.has(w)&&!TRABAJO.test(w)&&!PROPIAS.cv.has(w)),con=dichos.flatMap(x=>llano(x).split(/[,;.\n]|\s(?:y|and|pero|but)\s/)).filter(x=>ws.some(w=>x.split(/[^a-z0-9]+/).some(y=>misma(w,y))));return con.some(x=>AYUDA.test(x))&&!con.some(x=>EMPLEADO.test(x.replace(/\b(?:para (?:el|un)|busco|quiero|primer|first|for a) (?:trabajo|job|work)\b/g,' ')));};
/** What matters most, in either language: `dice` in the text needs `dicho` in their words. */
const DELICADO:readonly {dice:RegExp;dicho:RegExp;en?:readonly Papel[]}[]=[
 {dice:/\b(?:garanti\w*|guarant\w*|warrant\w*)\b/,dicho:/\b(?:garanti\w*|guarant\w*|warrant\w*)\b/},
 {dice:/\b(?:gratis|gratuit\w*|sin costo|free of charge|for free|no charge)\b/,dicho:/\b(?:gratis|gratuit\w*|regal\w*|sin (?:costo|cobrar\w*)|no (?:le |les )?(?:cobr\w*|charge)|free)\b/},
 {dice:/\b(?:descuentos?|rebajas?|discounts?|\d+ ?% off)\b/,dicho:/\b(?:descuent\w*|rebaj\w*|discount\w*|off|menos|less|knock\w*)\b/},
 {dice:/\bbachiller\w*\b/,dicho:/\b(?:bachi\w*|high ?school diploma|ged)\b/},
 {dice:/\b(?:titulad\w*|titulos?|diplomas?)\b/,dicho:/\b(?:titul\w*|diplom\w*|gradu\w*|licenciad\w*|licenciatura|degree|bachi\w*)\b/},
 {dice:/\b(?:graduad\w*|graduat\w*|gradue|graduacion)\b/,dicho:/\b(?:gradu\w*|titulad\w*|licenciad\w*|(?:finished|termine|saque)(?: (?:el|la|mi|my))? (?:cole\w*|high ?school|school|college|universidad|u))\b/},
 {dice:/\b(?:licenciad\w*|licenciatura)\b/,dicho:/\b(?:licenciad\w*|licenciatura)\b/},
 {dice:/\b(?:degrees?|bachelor\w*)\b/,dicho:/\b(?:degree|bachelor\w*|master\w*|licenciad\w*|licenciatura|titulo (?:universitario|de la u))\b/},
 {dice:/\b(?:certificad[oa]s?|certified|certifications?|certificates?|certificacion\w*)\b/,dicho:/\b(?:certific\w*|certified|cert|tefl|isa)\b/},
 {dice:/\b(?:tecnic[oa]s?|technicians?)\b/,dicho:/\b(?:tecnic\w*|technician\w*|technical)\b/,en:['cv','carta']},
 {dice:/\b(?:licencia de conducir|driver ?s? licen[sc]e|licencia (?:tipo )?[a-e]\d?)\b/,dicho:/\b(?:licencias?|licen[sc]es?|[a-e][1-5])\b/},
 {dice:/\b(?:bilingu\w*|fluid[oa]|fluent\w*|avanzad\w*|advanced|intermedi\w*)\b/,dicho:/\b(?:bilingu\w*|fluid\w*|fluent\w*|avanzad\w*|advanced|intermedi\w*)\b/},
 {dice:/\b(?:enferm[oa]s?|enfermedad|enferme|sick|ill|illness|unwell)\b/,dicho:/\b(?:enferm[oaei]\w*|enfermedad|sick|ill|illness|unwell|flu|bug|fever|calentura|fiebre|vomit\w*|throwing up|threw up|gripe|covid|dengue|mal de salud|(?:siento|sentia|senti|siente) (?:muy )?mal|(?:not|dont|didnt) feel\w*|feel\w* (?:bad|awful|terrible))\b/},
 {dice:/\b(?:medical|medic[oa]|doctor)\b/,dicho:/\b(?:medic\w*|doctor\w*|hospital\w*|clinic\w*|ebais|internad\w*|operad\w*|operac\w*|surgery|dentist\w*|dental|oculista|pediatra)\b/},
 {dice:/\b(?:fiebre|fever|calentura)\b/,dicho:/\b(?:fiebre|fever|calent\w*)\b/},{dice:/\b(?:vomit\w*|throwing up|threw up)\b/,dicho:/\b(?:vomit\w*|throwing up|threw up|throw up|puk\w*)\b/},{dice:/\b(?:flu|gripe|influenza)\b/,dicho:/\b(?:flu|gripe|influenza)\b/},
 {dice:/\b(?:emergenc\w*|motivos? (?:personal\w*|familiar\w*|de salud)|razones (?:personal\w*|familiar\w*|de salud)|personal (?:reasons?|matters?)|family (?:emergency|reasons?|matters?))\b/,dicho:/\b(?:emergenc\w*|personal\w*|familiar\w*|family|salud|health)\b/},
 {dice:/\b(?:denunci\w*|demand(?:ar|a|are)\b|abogad\w*|legal\w*|lawyer|sue|court|authorities|autoridades|policia|police)\b/,dicho:/\b(?:denunci\w*|demand\w*|abogad\w*|legal\w*|lawyer|sue|court|authorit\w*|autoridad\w*|policia|police|oij)\b/},
 {dice:/\b(?:devol(?:ver|uc)\w*|devuel\w*|reembols\w*|reintegr\w*|refund\w*|money back)\b/,dicho:/\b(?:devol\w*|devuel\w*|reembols\w*|reintegr\w*|regres\w*|refund\w*|return\w*|back|plata|dinero|money|deposito|deposit|unauthorized|charged|cobr\w*|took)\b/},
 {dice:/\b(?:(?:le|les|lo|la|se lo) (?:pagare|voy a pagar|pago|devolvere|devuelvo|repongo|repondre|reembolso)|(?:me )?(?:hago|hare) cargo|i (?:will|can|could|would|should|am going to) (?:\w+ )?(?:pay|refund|reimburse|cover|replace)|ill (?:\w+ )?(?:pay|refund|replace|cover)|compensat\w*|compensar\w*)\b/,dicho:/\b(?:pag\w*|pay\w*|refund\w*|devolv\w*|devuelv\w*|repon\w*|repong\w*|replace\w*|reimburs\w*|cover\w*|compens\w*|hago cargo|dar(?:le)?|doy|give|100|offer)\b/},
 {dice:/\b(?:me comprometo|prometo|i promise|i commit|no volvera a pasar|no volvera a (?:suceder|ocurrir)|(?:wont|will not|not) happen again)\b/,dicho:/\b(?:compromet\w*|promet\w*|promise\w*|commit\w*|(?:no )?(?:vuelv\w*|volver\w*) a|again|papel|pagare|prestar?|loan\w*|lend\w*|prest\w*)\b/},
 {dice:/\b(?:ya (?:le|les|lo) (?:habia|he|escribi|dije|avise|mande|comente|comunique|solicite)|por (?:segunda|tercera) vez|already (?:told|asked|sent|wrote|contacted|texted|written|spoken)|have (?:asked|told|contacted) (?:you )?(?:before|several|many))\b/,dicho:/\b(?:ya|already|veces|vez|twice|once|before|antes|again)\b/},
 {dice:/\b(?:inmediat\w*|immediate\w*|right away|asap|urgen\w*)\b/,dicho:/\b(?:inmediat\w*|immediate\w*|right away|asap|urg\w*|ya mismo|hoy|ahora|now|soon|rapido|cuanto antes|firm\w*|fuerte|serio|strong\w*|tougher|days|dias)\b/},
 {dice:/\b(?:disponibilidad|disponible|available|availability)\b/,dicho:/\b(?:disponib\w*|availab\w*|puedo|can|horario\w*|schedule|noche\w*|nights?|fines? de semana|finde\w*|weekends?|full ?time|part ?time|tiempo completo|medio tiempo|feriados|turno\w*|shift\w*|cualquier dia|any ?(?:day|time))\b/,en:['cv','carta']},
 {dice:MANDA,dicho:MANDA,en:['cv','carta']},
 {dice:/\b(?:chofer|conductora?|(?:an?|as) (?:\w+ )?driver)\b/,dicho:/\b(?:chofer\w*|conductora?|driver|(?:manej\w*|conduc\w*|dr[io]v\w*) (?:(?:un|una|el|an?|the|de) )?(?:\w+ )?(?:bus\w*|taxi|camion\w*|trailer|uber|truck|van))\b/,en:['cv','carta']},
 // Who paid, and who called it off: «me cobraron» is neither.
 {dice:/\b(?:pague|he pagado|habia pagado|pagamos|(?:i|we)(?: (?:have|had))?(?: already)? paid|ive (?:already )?paid)\b/,dicho:/\b(?:pague|pagad[oa]\w*|pagamos|pagando|pagaba|pagu\w*|paid|paying|pay|pago|deposit\w*|transfer\w*|sinpe|abon\w*|adelant\w*|le (?:di|dimos)|gave|cancel\w* (?:el |la |los |las |the )?(?:pago|cuota|alquiler|recibo|factura|saldo|monto|deuda|plata|total)\w*)\b/,en:['escrito']},
 {dice:/\b(?:cancele|cancelamos|(?:i|we)(?: (?:have|had))?(?: already)? cancel+ed)\b/,dicho:/\bcancel\w*\b/,en:['escrito']},
 {dice:/\b(?:su|mi|una?|la|my|her|his|our) (?:hija|daughter)\b/,dicho:/\b(?:hijas?|daughters?|girl|nina|chiquita|nena|she|her|ella|kid|child)\b/},{dice:/\b(?:my|her|his|our|a) son\b|\bmi hijo\b/,dicho:/\b(?:hijos?|sons?|boy|ninos?|chiquit(?:o|os|ill\w*)|guilas?|nene|bebe|baby|he|him|el|kids?|child\w*|toddler)\b/},
 {dice:/\b(?:cocin(?:o|e|ar|aba|ando|amos|er[oa]s?)|cooked|cooking|i cook)\b/,dicho:/\b(?:cocin(?:o|e|ar\w*|aba\w*|ando|amos|er[oa]s?)|cook\w*|chefs?)\b/,en:['cv','carta']},
 {dice:/\b(?:tonight|esta noche)\b/,dicho:/\b(?:tonight|noche|night|evening)\b/},{dice:/\b(?:finde|fin de semana|weekend)\b/,dicho:/\b(?:finde\w*|fin(?:es)? de|weekends?|sabados?|domingos?|saturdays?|sundays?|sat|sun)\b/},
 ...['lunes|monday|mon','martes|tuesday|tues?','miercoles|wednesday|wed','jueves|thursday|thu(?:rs)?','viernes|friday|fri','sabado|saturday|sat','domingo|sunday|sun'].map(x=>{const [a,b]=x.split('|');return {dice:new RegExp(`\\b(?:${a}|${b})s?\\b`),dicho:new RegExp(`\\b(?:${x})s?\\b`)};}),
 ...['ingles|english','espanol|spanish','aleman|german','frances|french','portugues|portuguese','italiano|italian'].map(x=>{const re=new RegExp(`\\b(?:${x})\\b`);return {dice:re,dicho:re,en:['cv','carta'] as const};}),
 {dice:/\b(?:puntual\w*|responsab\w*|responsib\w*|honest\w*|honrad\w*|proactiv\w*|dedicad\w*|dedicat\w*|excelen\w*|excellent|apasion\w*|passion\w*|motivad\w*|motivated|hard ?working|trabajador[ae]|confiab\w*|reliable|friendly|quick learner|amplia experiencia|extensive|proven|solid|high quality|alta calidad|calidad|profesional\w*|professional\w*)\b/,dicho:/\b(?:puntual\w*|responsab\w*|responsib\w*|honest\w*|honrad\w*|proactiv\w*|dedicad\w*|dedicat\w*|excelen\w*|excellent|apasion\w*|passion\w*|motivad\w*|motivated|hard ?working|trabajador[ae]|confiab\w*|reliable|friendly|learn\w*|amplia|extensive|proven|solid|quality|calidad|profesional\w*|professional\w*|stay professional)\b/},
 {dice:/\b(?:paciencia|paciente|patient|patience with)\b/,dicho:/\b(?:pacien\w*|patien\w*)\b/,en:['cv','carta']},
 {dice:/\b(?:tarde(?! noche)|tardia\w*|late|running behind)\b/,dicho:/\b(?:tarde|tardi\w*|tardanz\w*|atras\w*|late|delay\w*|behind|min\w*|afternoon)\b/,en:['escrito']},
 {dice:/\b(?:experien\w*)\b/,dicho:/\b(?:experien\w*|trabaj\w*|hago|haciendo|hacia|hice|estuve|soy|fui|anos?|anitos|mes(?:es)?|verano\w*|temporada\w*|ayud\w*|\w{3,}aba|\w{3,}ando|\w{3,}iendo|work\w*|years?|yrs?|months?|summers?|seasons?|did|been|help\w*|\w{3,}ed|\w{3,}ing|im|i am)\b/},
 {dice:/\b(?:salario|sueldo|salary|wages?)\b/,dicho:/\b(?:salari\w*|sueldo\w*|salary|wages?|payroll|planilla)\b|\b(?:emplead[oa]|trabaja|employee|works)\b.*\b(?:gana|earns|makes) (?:como )?[₡$]?\d/},
 {dice:/\b(?:inclu(?:y|i|id|ye|de)\w*)\b/,dicho:/\b(?:inclu\w*|con (?:el |los |la )?materiales?|todo|everything|with (?:the )?materials?|yo pongo|pongo yo|i (?:supply|provide|bring))\b/,en:['cotizacion']},
 {dice:/\b(?:nuev[oa]s?|new|original(?:es)?|de primera|marca|brand)\b/,dicho:/\b(?:nuev[oa]s?|new|original\w*|marca\w*|brand\w*|cambi\w*|replac\w*)\b/,en:['cotizacion']},
];
/** A reason has something of theirs in it: «porque estoy trabajando», «due to personal reasons». */
const CAUSA=/\b(?:porque|debido a|ya que|a causa de|por motivos? de|because(?: of)?|due to|since i|as i)\b\s*(.{3,})$/;
/** An hour as it is written: «10:30 de la mañana», «2:00 p. m.». The minutes were said as «y media» or not at all. */
const sinHoras=(x:string)=>x.replace(/\bbest regards\b/g,'regards').replace(/\bbuenas tardes\b/g,'buenas').replace(/\b(\d{1,2}):00\b/g,'$1').replace(/\b(\d{1,2}):30\b/g,'$1').replace(/\b(\d{1,2}):(15|45)\b/g,'$1').replace(/(\d ?)(?:[ap]\.? ?m\b\.?|[ap]\.(?=\s|$))/g,'$1').replace(/(\d ?)de la (?:manana|tarde|noche|madrugada)\b/g,'$1');
/** Whether it has at least one word of theirs with content: a greeting and a thank you are not a message yet. */
const loSuyo=unaVezLeido((todo:string)=>{const f=[...new Set(llano(todo).match(/[a-z0-9]+/g)??[])].filter(w=>w.length>2&&!ENLACE.has(w));return {f,g:[...IGUALES.filter(y=>y.de.some(p=>f.some(w=>casa(p,w)))),...JUNTO.filter(y=>loDice(y.si,llano(todo)))].map(y=>y.a)};},20);
export function diceAlgo(x:string,dichos:readonly string[]):boolean{const {f,g}=loSuyo(dichos.join(' . '));return (llano(x).match(/[a-z0-9]{2,}/g)??[]).some(w=>!ENLACE.has(w)&&(/\d/.test(w)||f.some(y=>misma(w,y))||g.some(y=>y.some(p=>casa(p,w)))));}
/** The parts of a line of a quote that they said: «Cambiar la llave, incluye garantía de 6 meses» stays in «Cambiar la llave». null = not even the first. */
export function parteDicha(x:string,detalle:string):string|null{
 const vale=(y:string)=>!deMas(y,[detalle],'cotizacion').length;if(vale(x))return x;
 const ps=x.split(/(?=\s*[,;(])|(?=\s(?:con|incluye|incluyendo|including|includes|with|by|por un|marca)\s)/i),q:string[]=[];
 for(const p of ps){const y=p.replace(/^[\s,;(]+|[)\s]+$/g,'');if(vale(y))q.push(q.length?p.replace(/\)$/,p.includes('(')?')':''):p);else if(!q.length)return null;}
 return q.join('').trim()||null;
}
/** Whether a word is theirs, for one paper: every sentence of it asks the same of the same words. */
const suyasDe=unaVezLeido((clave:string)=>{
 const papel=clave.slice(0,clave.indexOf('|')) as Papel,f=clave.slice(clave.indexOf('|')+1),vistas=new Map<string,boolean>();
 const suyas=[...new Set(f.match(/[a-z0-9ñ]+/g)??[])],grupo=[...IGUALES.filter(g=>(!g.en||g.en.includes(papel))&&g.de.some(p=>suyas.some(w=>casa(p,w)))),...JUNTO.filter(g=>loDice(g.si,f))].map(g=>g.a);
 return {suya:(w:string):boolean=>{let v=vistas.get(w);if(v===undefined)vistas.set(w,v=suyas.some(y=>misma(w,y))||grupo.some(g=>g.some(p=>casa(p,w))));return v;}};
},20);
/** The words with content, the times and the claims of `x` that are not in what they said. Empty = it can stay. */
export function deMas(x:string,dichos:readonly string[],papel:Papel,/** In the other language only the claims can be compared. */traducido=false):string[]{
 const t=sinHoras(llano(x.replace(/\[[^\]]*\]/g,' '))),f=llano(dichos.join(' . ')),mal:string[]=[];
 for(const d of DELICADO)if((!d.en||(d.en as readonly Papel[]).includes(papel))&&d.dice.test(t)&&!loDice(d.dicho,f)&&!(seGraduo(t,f)&&/gradu/.test(d.dice.exec(t)![0])))mal.push(d.dice.exec(t)![0]);
 // The day they said, with another month: the date is another one.
 const suyosDias=diasConMes(f);for(const [d,m] of diasConMes(t))if(suyosDias.some(y=>y[0]===d)&&!suyosDias.some(y=>y[0]===d&&y[1]===m))mal.push(`${d}/${m}`);
 if((papel==='cv'||papel==='carta')&&soloAyudo(t,dichos))mal.push('trabajo');
 const suyos=tiempos(f),cada=dichos.map(llano);
 // «6 years, 2 in San José»: the unit was said once, in the same message.
 const elidido=(k:string)=>{const n=Number(k.slice(0,-1)),u=k.at(-1);return cada.some(m=>[...m.matchAll(/\b(?:\d+|[a-z]+)\b/g)].some(w=>(EN_LETRA[w[0]]??Number(w[0]))===n&&n>1)&&[...tiempos(m)].some(y=>y.at(-1)===u));};
 for(const k of tiempos(t))if(!suyos.has(k)&&!elidido(k)&&!/^1[dsh]$/.test(k)&&!(k==='1m'&&/\b(?:mes|month)\b/.test(f)))mal.push(k);
 if(traducido||mal.length)return mal;
 const {suya}=suyasDe(`${papel}|${f}`);
 /* A few lines for a salon are a letter for a job too. */const deEmpleo=papel==='escrito'&&/\b(?:brete|empleo|vacante|cajer[oa]|trabajo (?:haciendo|de|como|en)|(?:quiero|para|a) (?:entrar|trabajar)|job|hiring|apply\w*|puesto|anterior y|constructora)\b/.test(f);
 const neutra=(w:string)=>ENLACE.has(w)||NUMERO.has(w)||PROPIAS[papel].has(w)||deEmpleo&&PROPIAS.carta.has(w)||papel!=='cotizacion'&&papel!=='cv'&&TRAMITE.has(w);
 /* What matters most was already looked at, with its own words. */const vista=(w:string)=>DELICADO.some(d=>(!d.en||(d.en as readonly Papel[]).includes(papel))&&d.dice.test(w)&&loDice(d.dicho,f));
 for(const w of t.match(/[a-z][a-z0-9]{2,}/g)??[])if(!neutra(w)&&!suya(w)&&!vista(w)&&!(MES_N[w]&&suyosDias.some(y=>y[1]===MES_N[w]))&&!(/^gradu/.test(w)&&seGraduo(t,f)))mal.push(w);
 /* «I will make it up to her»: about themselves, and not one word of theirs in it. */
 if(!mal.length&&!/\[/.test(x)&&/\b(?:i will|i am going to|ill|i have (?!not)|i was|voy a|he (?:estado|tenido)|estare|estuve)\b/.test(t)&&!(t.match(/[a-z]{3,}/g)??[]).some(w=>!ENLACE.has(w)&&suya(w)))mal.push(t);
 const c=CAUSA.exec(t)?.[1];
 if(c&&!mal.length&&!(c.match(/[a-z]{3,}/g)??[]).some(w=>!ENLACE.has(w)&&suya(w)))mal.push(c);
 return mal;
}
