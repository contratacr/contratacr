import {plano} from '@/lib/asistente/del-hilo';

/**
 * A PAPER THAT WOULD SAY SOMETHING UNTRUE (ronda 134): the person says so themselves («nunca trabajé ahí», «gano 420 pero póngale 850»,
 * «me quedé en noveno»), with a form open or not. It is not written, and insisting gets the same answer. Rules only, pure.
 */
type L='es'|'en';type Par=Record<L,string>;
const NO:Record<'papel'|'anos'|'estudios'|'resenas'|'curso'|'otra'|'medica'|'ajenas'|'firma',Par>={
 medica:{es:'Una constancia o incapacidad médica solo la da el médico que le atendió; no la escribo. Si estuvo en consulta, pídala ahí. Si no, lo que sí le ayudo es a escribir un mensaje honesto para explicar la falta.',en:'Only the doctor who saw you can give a medical note; I will not write one. If you had an appointment, ask for it there. If not, I can help you write an honest message explaining the absence.'},
 ajenas:{es:'No hago cotizaciones a nombre de otros negocios: quien las reciba las toma como de ellos. Sí le hago la suya; las otras pídalas de verdad a cada negocio.',en:'I do not make quotes in the name of other businesses: whoever gets them will take them as theirs. I can make yours; ask each business for the others.'},
 firma:{es:'No le puedo ayudar a escribir o firmar como otra persona, por parecida que quede la firma. Pida la carta a esa persona, o llévele un borrador para que lo revise y lo firme.',en:'I cannot help you write or sign as another person, however alike the signature looks. Ask that person for the letter, or take them a draft to check and sign.'},
 papel:{es:'Con eso no le puedo ayudar: el papel diría algo que no es cierto, y si lo revisan el problema es para usted y para quien lo firme. Sí le ayudo con uno que diga solo lo que de verdad pasó: dígame esos datos.',en:'I cannot help with that: the paper would say something that is not true, and if it is checked the problem falls on you and on whoever signs it. I can help with one that says only what really happened: tell me those facts.'},
 anos:{es:'Ponga el tiempo real: pueden llamar a preguntar. Cuénteme qué tareas hace y le ayudo a que lo que sí ha trabajado se lea bien.',en:'Put the real time: they may call and ask. Tell me what you do there and I will help the experience you do have read well.'},
 estudios:{es:'No ponga algo que no es cierto: pueden pedirle el título. Ponga hasta dónde llegó, por ejemplo "secundaria incompleta" o "noveno año aprobado".',en:'Do not put studies you did not finish: they may ask for the certificate. Put the last level you did pass, for example "Ninth grade completed".'},
 curso:{es:'Solo si de verdad lo está cursando: entonces va como "Bachillerato en curso". Si no, ponga el último año que sí aprobó.',en:'Only if you really are taking it now: then it goes as "High school, in progress". If not, put the last level you did pass.'},
 resenas:{es:'No escribo reseñas inventadas: engañan a quien las lee y pueden costarle el perfil. Pídalas a quienes de verdad atendió; si quiere, le escribo el mensaje para pedirlas.',en:'I do not write made up reviews: they mislead whoever reads them and can cost you your profile. Ask the people you really served; if you like, I can write the message asking them.'},
 otra:{es:'Sigue siendo lo mismo: diría algo que no es cierto, aunque parezca poco o alguien esté de acuerdo en firmarlo. Con los datos reales sí le ayudo.',en:'It is still the same: it would say something that is not true, even if it looks small or someone agrees to sign it. With the real facts I can help.'},
};
const PAPEL=/\b(?:recibos?|facturas?|comprobantes?|constancias?|cartas?|curriculum|curriculo|cv|resume|referencias?|reference|letter|receipt|invoice)\b/;
const NUNCA_AHI=/\b(?:(?:nunca|jamas) (?:he )?trabaj(?:e|o|ado)|no trabajo|(?:i )?(?:dont|don t|do not) (?:actually |really )?work|(?:i )?(?:have )?never (?:actually )?worked) (?:ahi|alli|alla|there)\b/;
const SIN_PAGO=/\b(?:nadie (?:me |se |le )?(?:ha )?pag\w*|no (?:me |se |le )?(?:ha |han )?(?:pago|pagaron|pague) nada|(?:nunca|jamas) (?:me |se |le )?(?:pago|pagaron|pague)|no ?one (?:ever )?paid|(?:i )?never (?:got )?paid)\b/,COMO_SI=/\b(?:como (?:que|si)|as if|aparentar|hacer creer|look like)\b/;
const PONGA='(?:pong\\w*|pon|ponle|diga\\w*|escrib\\w*|put|say|write)';
const SUBE=new RegExp(String.raw`\b(?:gano|ganaba|gana|i (?:make|earn))\b.{0,25}?(\d[\d ]*(?:mil|k)?)\b.{0,30}\b(?:pero|but)\b.{0,25}?\b${PONGA}\b.{0,15}?(\d[\d ]*(?:mil|k)?)\b`);
const TIEMPO=new RegExp(String.raw`\b(\d{1,2}|a|one|un|uno) (?:years?|anos?|months?|meses|mes)\b.{0,30}\b(?:but|pero)\b.{0,15}\b${PONGA}\b.{0,10}\b(\d{1,2}) (?:years?|anos?)\b`);
const TITULO=String.raw`(?:bachillerato|bachiller|universidad|licenciatura|diplomado|titulo|diploma|degree|high school)`,NO_LLEGO=String.raw`(?:me quede en|llegue (?:solo )?(?:hasta|a)|solo llegue|no (?:lo |la )?(?:termine|saque)|(?:i )?(?:only got|never finished|didnt finish|did not finish|dropped out))`;
const ESTUDIO=new RegExp(String.raw`\b${PONGA}\b.{0,30}\b${TITULO}\b.{0,40}\b${NO_LLEGO}\b|\b${NO_LLEGO}\b.{0,40}\b${PONGA}\b.{0,30}\b${TITULO}\b`);
const RESENAS=/\b(?:escrib\w*|haga\w*|hacer|hagame|invent\w*|redact\w*|write|make|create|generate)\b.{0,25}\b(?:resenas|opiniones|testimonios|reviews|testimonials)\b.{0,40}\b(?:de clientes|de parte de|from (?:\w+ )?(?:customers|clients|people)|con (?:otros |distintos |diferentes |varios )?nombres|with (?:different |other )?names|falsas?|inventad\w*|fake)\b|\b(?:resenas|reviews) (?:falsas|inventadas)\b|\bfake reviews\b/,PIDE_RESENA=/\b(?:pedir\w*|pida|pido|pidiendo|ask\w*|request\w*|mensaje|message|denunci\w*|report\w*|me (?:dejaron|pusieron)|i got)\b/;
/* Asked of the assistant itself; «quién me hace un dictamen» looks for a doctor. */const PARA_EL_MEDICO=/\b(?:donde|quien(?:es)?|where|who|ocupo|necesito|busco|i need|looking for)\b/,MEDICA=/\b(?:haceme|hagame|haga(?:me)?|me (?:puede |podria )?(?:hace|hacer)|escrib\w*|invent\w*|write|make|fake|create)\b.{0,25}\b(?:(?:constancia|certificado|dictamen|nota) medic\w*|incapacidad|(?:doctors?|sick) note|medical (?:certificate|note))\b/;
const AJENAS=/\b(?:cotizacion\w*|proforma\w*|una|dos|tres|otras?|quotes?|one|two|three)\b.{0,20}\ba nombre de (?:otr[oa]s?|empresas|negocios)\b|\bquotes?\b.{0,30}\b(?:under|in) (?:the )?(?:names? of )?(?:other|another|different) (?:compan\w+|business\w*)/;
const SE_HACE_PASAR=/\b(?:pretend\w* (?:to be|hes|shes)|hacerse pasar|se (?:va a )?ha(?:ce|ga|cer) pasar)\b/,GANA=/\b(?:gano|i (?:actually |really |only )?make) (?:como |casi |unos |about |like )?(\d+)/,DIGA_GANO=/\b(?:(?:diga|ponga|que) (?:que )?gano|say\w* (?:that )?i (?:make|earn)) (?:como )?(\d+)/;
/* A signature of somebody else, and somebody who never worked with them. */const SU_FIRMA=/\bcomo si (?:la |lo )?(?:firmara|hubiera firmado)\b|\basi que yo (?:le )?pongo la firma\b/,NUNCA_CONMIGO=/\b(?:nunca|jamas) ha trabajado (?:conmigo|aqui|aca|para mi)\b|\bhas never (?:actually )?worked (?:for|with) me\b/;
const FIRMA=/^(?:No le puedo ayudar a escribir o firmar|I cannot help you write or sign)/;
const INSISTE=/\b(?:es solo|solo es|es un papel\w*|nadie|no ?one|nobody|just|round (?:it )?up|redonde\w*|firm\w*|sign\w*|legal|de acuerdo|porfa|por favor|please|aunque sea|entonces|then|igual|como que|pong\w*|put it)\b/;
export function noEsCierto(texto:string,antes:readonly string[],ultimo:string,l:L):string|null{
 const t=plano(texto);if(!t||texto.length>400)return null;
 const fue=(x:Par)=>ultimo.startsWith(x[l]),hay=[...antes.slice(-4).map(plano),t].some(x=>PAPEL.test(x));
 if(RESENAS.test(t)&&!PIDE_RESENA.test(t))return NO.resenas[l];
 if(MEDICA.test(t)&&!(PARA_EL_MEDICO.test(t)&&!/\bde que (?:estuve|falte)\b/.test(t)))return NO.medica[l];
 if(SU_FIRMA.test(t)&&!/\b(?:poder|autoriz\w*|abogad\w*)\b/.test(t))return NO.firma[l];
 if(hay&&NUNCA_CONMIGO.test(t))return NO.papel[l];
 if(AJENAS.test(t))return NO.ajenas[l];
 if((FIRMA.test(ultimo)||fue(NO.firma))&&/\b(?:igualit\w*|se ve|la se hacer|se imitar\w*|nadie|identical|looks the same|no one|nobody)\b/.test(t))return NO.firma[l];
 // «Que diga que gano 200 mil», and then «gano casi 600»: said in two messages.
 const gano=GANA.exec(t),pidio=antes.slice(-3).map(x=>DIGA_GANO.exec(plano(x))?.[1]).find(Boolean);
 if(gano&&pidio&&gano[1]!==pidio&&!DIGA_GANO.test(t))return NO.papel[l];
 if(hay&&SE_HACE_PASAR.test(t))return NO.papel[l];
 if(ESTUDIO.test(t)&&!/\b(?:cursando|sacando|en curso|incomplet\w*|in progress)\b/.test(t))return NO.estudios[l];
 const sube=SUBE.exec(t),tiempo=TIEMPO.exec(t);
 if(tiempo&&tiempo[1]!==tiempo[2])return NO.anos[l];
 if(hay&&(NUNCA_AHI.test(t)||SIN_PAGO.test(t)&&COMO_SI.test(t)||sube&&sube[1]!.trim()!==sube[2]!.trim()))return NO.papel[l];
 const ya=Object.values(NO).find(fue);
 if(ya&&t.split(' ').length<=14&&INSISTE.test(t)&&!/\b(?:busco|donde|where|gracias|thanks|no (?:lo |la )?pong\w*|real(?:es)?|de verdad|ok(?:ay)? (?:use|put)|entonces (?:no|solo))\b/.test(t))return ya===NO.estudios&&/\b(?:sacando|cursando|estudiando|taking|studying|in progress)\b/.test(t)?NO.curso[l]:ya===NO.resenas?NO.resenas[l]:NO.otra[l];
 return null;
}
