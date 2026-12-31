/**
 * Round 133: a figure of the price guide is said only when the job they ask about is that job, with its conditions (with or without,
 * which vehicle, which technique). Sharing a word is not being the same job: «cambio de frenos» is not the oil change and «maquillaje
 * con peinado» is not makeup without it. Here is what, when said, makes it another job. Everything is read without accents.
 */
import {normalizeText} from '@/lib/data/categories';
/** The names of the guide that deny something («sin esmaltado en gel», «hairstyle not included») are one thing each. */
const llano=(t:string)=>normalizeText(t).replace(/[^a-z0-9]+/g,' ').replace(/\b(?:sin (?:esmaltado (?:en )?)?gel|sin esmaltado|without gel(?: polish)?)\b/g,'singel').replace(/\bhair ?style not included\b/g,'sinpeinado').trim();
const re=(palabras:string)=>new RegExp(`\\b(?:${palabras})\\b`);
/** [the job, by its name in Spanish; what makes it another one; what has to be said, if the service says more than this job]. */
type Regla=[trabajo:RegExp,otro:RegExp,pide?:RegExp];
const VEHICULO='motos?|motocicletas?|motorbikes?|motorcycles?|scooters?|bicis?|bicicletas?|bicycles?|cuadraciclos?|atv|camion(?:es|cito)?|trucks?|bus(?:es)?|trailers?|furgon\\w*|lanchas?|boats?';
const NINOS='ninos?|ninas?|infantil\\w*|bebes?|kids?|child\\w*|toddlers?|little (?:boys?|girls?|ones?)';
const EN_SU_CASA='a domicilio|en (?:mi |la |su )?casa|at (?:my )?home|house ?calls?|home (?:visit|service)s?|to my (?:home|house)';
const ZONAS='piern\\w*|bikini|brasil\\w*|brazil\\w*|cuerpo|body|espalda|pecho|brazos?|bozo|cara|legs?|back|chest|arms?|face|lips?';
const REGLAS:Regla[]=[
 // What is done: putting it in, repairing, keeping it up, taking it off and touching it up are different jobs.
 [/limpieza|mantenimiento|reparacion|destaqueo|apertura|deteccion|revision|sin instalacion/,/\b(?:instal(?!ad[oa]\b)\w*|install\w*)\b/],
 [/instalacion (?:de|del) un|mantenimiento de un aire/,re('repar\\w*|arregl\\w*|repairs?|repairing|fix\\w*')],
 [/^instalacion/,re('limpi\\w*|manten\\w*|clean\\w*|maintenance|servicing')],
 [/extension|unas|manos|pestanas|manicure|pedicure|cejas|frenillos|corona|mini split|cerradura|resina/,re('quitar\\w*|retir(?:ar|o)\\w*|remover|remocion|removal|removing|remove|desinstal\\w*|uninstall\\w*|take off|taking off|soak(?:ing)? off')],
 [/extension|unas|pestanas|cejas|manicure|pedicure/,re('retoques?|rellen\\w*|refills?|touch ?ups?')],
 // Whose, and where.
 [/aceite|freno|lavado de un carro|tapiceria|curso de manejo|grua|carro cerrado|avaluo/,re(VEHICULO)],
 [/corte de cabello|psicologia|terapia de pareja|masaje|limpieza dental|limpieza facial|depilacion/,re(NINOS)],
 [/consultorio|masaje|consulta con (?:psiquiatra|pediatra|dentista|un nutricionista)|consulta de podologia/,re(EN_SU_CASA)],
 // Each job.
 [/medico general/,re('colonoscop\\w*|endoscop\\w*|gastroscop\\w*|vasectom\\w*|ultraso\\w*|x ?rays?|radiograf\\w*')],
 [/terapia de pareja/,re('speech|lenguaje|habla|fisic\\w*|physical|ocupacional|occupational|respiratori\\w*')],
 [/mudanza/,re('deep clean\\w*|limpieza|cleaning')],
 [/destaqueo/,re('cambi\\w*|replace\\w*')],
 [/cambio de un grifo/,re('(?:toda la )?tuberias?|pipes?|piping')],
 [/tanque septico/,re('(?:[2-9]|[1-9]\\d) ?(?:000|mil) litros|sodas?|restaurantes?|comercial')],
 [/fisioterapia|masaje/,re('perr\\w*|gat[oa]s?|mascotas?|caballos?|dogs?|cats?|pets?|horses?')],
 [/electricista/,re('cablea\\w*|recablea\\w*|rewir\\w*')],
 [/resina/,re('porcelan\\w*|incrustacion\\w*|inlays?|onlays?')],
 [/cordal/,re('(?:cuatro|4|todas las|all(?: four| 4)?) (?:las )?(?:cordales|wisdom)|anestesia general|general an(?:a)?esthesia|sedacion|sedation')],
 [/^consulta con (?!un)/,re('laser|cirugias?|surgery|biopsia|biopsy|extirp\\w*|removal|remove')],
 [/vasectomia/,re('revers\\w*|revert\\w*|reversion|undo\\w*')],
 [/endoscopia|gastroscopia/,re('capsulas?|capsule')],
 [/aceite/,re('fren\\w*|brakes?|alin\\w*|align\\w*|balance\\w*|llantas?|tires?|bateri\\w*|batter\\w*|caja|transmision|transmission|diferencial|differential|hidraulic\\w*|steering|tramad\\w*|clutch|embrague|suspension|amortiguador\\w*|correas?|bujias?|radiador|motor de arranque|revis\\w* (?:el )?motor|lavar\\w*|wash\\w*|escane\\w*|scan\\w*|diagnos\\w*'),/\b(?:aceite|oil)\b|^(?!.*\b(?:por|para|for|to)\b).*\b(?:mecanic\w*|mechanics?|taller(?:es)?)\b/],
 [/pastillas de freno/,re('aceite|oil|discos?|rotors?|tambor\\w*|drums?|liquido|fluid|alin\\w*|llantas?|dient\\w*|dental\\w*|teeth|braces'),re('fren\\w*|brakes?|pastillas?|pads?|mecanic\\w*|mechanics?|taller(?:es)?')],
 [/maquillaje/,re('peinad\\w*|peinar\\w*|hair\\w*|novia|brides?|bridal|bodas?|wedding|quince\\w*|clases?|class\\w*|cursos?|courses?|permanente|permanent|semipermanente|pestanas|lashes')],
 [/pedicure sin/,re('gel|semi ?permanent\\w*|acril\\w*|acryl\\w*|medic\\w*|clinic\\w*|pedicure spa|spa pedicure')],
 [/manicure sin/,re('gel|semi ?permanent\\w*|acril\\w*|acryl\\w*|rubber|polygel|dipping|builder')],
 [/manos en gel/,re('acril\\w*|acryl\\w*|rubber|polygel|builder|dipping|pies?|feet|toes?|pedicur\\w*')],
 [/gel x/,/^(?!.*(?:gel ?x|extensi)).*\b(?:manicur\w*)\b/],
 [/gel x|acrilicas/,re('pies?|feet|toes?|pedicur\\w*')],
 [/lifting/,/\b(?:extensi\w*|cejas?|brows?)\b|^(?!.*(?:lift|levantamiento)).*\btin[ct]\w*/],
 [/volumen medio/,/\b(?:hibrid\w*|hybrid|mega)\b|^(?!.*volum).*\b(?:clasic\w*|classic|pelo a pelo|one by one)\b/],
 [/clasicas/,/\b(?:hibrid\w*|hybrid|mega)\b|^(?!.*(?:clasic|classic)).*\b(?:volum\w*|rus[oa]s?|russian)\b/],
 [/lifting|laminado/,/^(?!.*(?:lift|levantamiento|lamina)).*\b(?:hibrid\w*|hybrid|mega|volum\w*|clasic\w*|classic|pelo a pelo|one by one|extensi\w*)\b/],
 [/laminado/,/\b(?:tint\w*|henna)\b|^(?!.*lamina).*\b(?:microblad\w*|micropigment\w*|hilo)\b/],
 [/depilacion/,re('laser|sugaring|azucar\\w*')],
 [/axilas/,new RegExp(`^(?!.*(?:axil|underarm|armpit)).*\\b(?:${ZONAS})\\b`)],
 [/perfilado de cejas/,new RegExp(`^(?!.*(?:ceja|brow)).*\\b(?:${ZONAS})\\b|\\b(?:tint\\w*|microblad\\w*|henna|laminad\\w*|laminat\\w*|pigment\\w*)\\b`)],
 [/corte de cabello/,re('barbas?|beard|tint\\w*|color\\w*|keratina|keratin|alisad\\w*|straighten\\w*|mechas|highlights|rayitos|balayage|peinad\\w*|blow ?dry|trenz\\w*|braid\\w*|extensi\\w*')],
 [/limpieza facial/,re('basica|basic|hydra\\w*|hidrafacial|peeling|dermaplan\\w*|microderm\\w*')],
 [/masaje/,re('piedras?|stones?|descontractur\\w*|tejido|deep tissue|deportiv\\w*|sports?|reductiv\\w*|prenatal|pregnan\\w*|embaraz\\w*|tailand\\w*|thai|shiatsu|reflex\\w*|chocolate|(?:cuatro|4) manos|en pareja|couples?|(?:dos|2) horas|hora y media|(?:30|90|120) min\\w*|media hora|two hours|half (?:an )?hour')],
 [/masaje relajante/,/^(?!.*relax|.*relaj).*\b(?:drenaje|linfat\w*|lymph\w*)\b/],
 [/drenaje linfatico/,/^(?!.*(?:drenaje|linfat|lymph)).*\b(?:relaj\w*|relax\w*)\b/],
 [/psicologia|terapia de pareja/,re('familia\\w*|family|grupo|grupal|group|certificad\\w*|certificate|dictamen|armas|test|evaluacion\\w*|assessment|licencia|license')],
 [/nutricionista/,re('control|seguimiento|follow ?up')],
 [/examen general de la vista/,re('licencia|license|dictamen|certificad\\w*')],
 [/limpieza dental/,re('profunda|deep|curetaje|raspado|periodon\\w*')],
 [/consulta con dentista/,re('urgencias?|emergenc\\w*')],
 [/blanqueamiento/,re('casa|home|cubetas?|trays?|pasta')],
 [/cordal con cirugia/,re('simple|non surgical')],
 [/cordal sin cirugia/,/\b(?:con cirugia|quirurgic\w*|impactad\w*|impacted)\b|(?<!non |no )\bsurgical\b/],
 [/corona dental/,re('porcelan\\w*|metal\\w*|resina|provisional|temporal|temporary|e ?max|acrilic\\w*|implantes?|implants?')],
 [/nervio/,re('delanter\\w*|adelante|front|incisiv\\w*|premolar\\w*|caninos?|retratam\\w*|repetir|retreat\\w*|corona|crown|restauracion|restoration')],
 [/frenillos metalicos/,re('invisib\\w*|invisalign|zafiro|sapphire|ceramic\\w*|estetic\\w*|transparentes?|clear|lingual\\w*|alinead\\w*|aligners?|retenedor\\w*|retainers?')],
 [/construir una casa/,re('prefabricad\\w*|prefab\\w*|madera|wood\\w*|contenedor\\w*|container|remodel\\w*|renovat\\w*|amplia\\w*|gypsum|liviana')],
 [/mini split/,re('central|ventana|window|portatil|portable|carro|vehiculo|car|recarg\\w*|recharg\\w*|gas')],
 [/instalacion de un aire/,re('(?:equipo|unit) incluid\\w*|(?:equipo|unit) included|con (?:todo y )?(?:el )?equipo|incluye el equipo|with the unit|compr\\w* (?:e|y) instal\\w*')],
 [/revision a domicilio/,/^(?!.*(?:revis|diagnos|check|look)).*\b(?:repar\w*|arregl\w*|repairs?|repairing|fix\w*)\b/],
 [/fumigacion/,re('comejen\\w*|termit\\w*|raton\\w*|ratas?|rodents?|mice|rats?|cucarachas? alemanas?|german (?:cock)?roach\\w*|pulgas?|fleas?|chinches?|bed ?bugs?|avispas?|wasps?|abejas?|bees?|local|oficinas?|office|restaurantes?|bodegas?')],
 [/lavado de un carro/,re('motor|engine|chasis|pulid\\w*|polish\\w*|encerad\\w*|wax\\w*|solo (?:por )?(?:fuera|dentro)|(?:outside|inside) only|only the (?:outside|inside)|sillon\\w*|sofas?|muebles?')],
 [/tapiceria/,re('sillon\\w*|sofas?|muebles?|colchon\\w*|mattress\\w*|alfombras?|carpets?|suv|microbus|van|7 (?:plazas|asientos|seats)|cuero|leather|encerad\\w*|wax\\w*|pulid\\w*|polish\\w*|motor|engine'),/\b(?:tapic\w*|asientos?|upholster\w*|seats?|interior|por dentro|inside)\b/],
 [/tanque septico/,re('nuevo|new|construir|build\\w*|cambiar|replace\\w*')],
 [/gotera/,re('canoas?|gutters?|techo nuevo|new roof|cambi\\w* (?:de |el |todo el )?techo|replac\\w* (?:the |my |a )?roof')],
 [/puerta de una casa|cambio de una cerradura/,re('carro|vehiculo|car|caja fuerte|safe|porton electrico')],
 [/grua/,re('liberia|guanacaste|limon|puntarenas|perez zeledon|san carlos|(?:[2-9]\\d|\\d{3,}) ?(?:km|kilometros|miles)')],
 [/curso de manejo/,re('clases? sueltas?|una clase|single lesson|one lesson|por hora|by the hour|repaso|refresher')],
 [/clases de musica/,re('grupo|grupal\\w*|group|suelta|single')],
 [/pagina web/,re('tienda|e ?commerce|online store|shop|app|aplicacion|landing|one ?page|rediseno|redesign|mantenimiento|maintenance')],
 [/traduccion/,re('simultan\\w*|interpret\\w*|libros?|books?|audio|video')],
 [/sesion de fotos/,re('embaraz\\w*|pregnan\\w*|maternity|newborns?|recien nacido|bodas?|weddings?|productos?|products?|eventos?|events?|videos?|graduac\\w*|graduat\\w*|quince\\w*|inmuebles?|real estate|drone')],
 [/mudanza/,re('internacional|international|abroad|oficinas?|office')],
 [/hotel para un perro/,re('gat[oa]s?|cats?|pase\\w*|walk\\w*|guarderia|daycare|por hora')],
 [/grooming/,re('gat[oa]s?|cats?|solo (?:el )?bano|bath only|unas|nails')],
 [/declaraciones de iva/,re('estados financieros|financial statements')],
 [/declaraciones de iva/,re('anual|annual|(?:una|la|mi) declaracion(?: de (?:la )?renta)?|(?:a|my) (?:income )?tax return')],
 [/constituir una sociedad/,re('disolv\\w*|disolucion|cerrar|liquidar|dissolv\\w*|close|closing|traspas\\w*')],
 [/avaluo/,re('carro|vehiculo|car|finca|lote|terreno|land|joyas?|jewel\\w*')],
 [/entrenador personal/,re('en linea|online|virtual|plan|grupal\\w*|group')],
 [/limpieza (?:de una casa|profunda)/,re('oficinas?|office|post ?obra|construccion|construction')],
 [/zacate dulce/,re('sintetic\\w*|artificial|synthetic|instalado|installed|con (?:el )?(?:transporte|envio|acarreo)|transporte incluido|with (?:delivery|transport)|delivered|puesto')],
];
const DE_CARRO=/aceite|freno|lavado de un carro/,OTRO_VEHICULO=re(VEHICULO);
/** «Sin el peinado», «no es moto»: what they say it is not. */
const NEGADO=/\b(?:sin|no es|no|not|without|en vez de|instead of) (?:(?:el|la|los|las|un|una|a|the) )?([a-z]{3,})/g;
/** «Lifting sin tinte», «without gel»: said as not wanted, of a job that has it. */
const SIN:[trabajo:RegExp,dicho:RegExp][]=[[/extraccion de cordal/,/\b(?:no(?: es)?|not)(?: una?| a| la)? (?:cordal|muela del juicio|wisdom)\b/],[/sin la cerradura/,/\b(?:cerradura incluida|(?:con|incluyendo) la cerradura|lock included|(?:with|including) the lock)\b/],[/cordal con cirugia/,/\b(?:sin|no|without) (?:cirugia|surgery)\b/],[/lifting de pestanas con tinte/,/\b(?:sin|without) (?:el |a |the )?tin[ct]\w*/],[/manos en gel/,/\b(?:singel|regular polish|esmalte (?:normal|regular|tradicional))\b/]];
/**
 * Whether what they said makes it another job than this one. `actual`: what they ask now. `antes`: what they told before, only for what the question
 * does not name (the caller leaves it empty when it names the job), so that a follow-up («¿y con gel?») keeps its condition.
 */
export function esOtroTrabajo(trabajo:string,actual:string,antes='',vehiculo=''):boolean{
 const j=llano(trabajo),ahora=llano(actual);
 if(SIN.some(([a,b])=>a.test(j)&&b.test(ahora)))return true;
 // «Tengo una moto» told before, and now «cambiarle el aceite»: the vehicle stays unless they speak of a car now.
 const moto=DE_CARRO.test(j)&&!/\b(?:carros?|cars?|autos?|vehiculos?)\b/.test(ahora)&&OTRO_VEHICULO.test(llano(vehiculo));
 let t=`${llano(antes)} ${ahora}`.trim();
 // «No es moto»: what they deny takes out the job that has it in its name, unless the name itself denies it («sin peinado»).
 for(const m of ahora.matchAll(NEGADO)){if(new RegExp(`\\b${m[1]}\\b`).test(j)&&!new RegExp(`\\b(?:sin|no)(?: \\w+)? ${m[1]}\\b`).test(j))return true;t=t.replace(new RegExp(`\\b${m[1]}\\b`,'g'),' ');}
 return moto||REGLAS.some(([a,otro,pide])=>a.test(j)&&(otro.test(t)||!!pide&&!pide.test(t)&&!pide.test(ahora)));
}
