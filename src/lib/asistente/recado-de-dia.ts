import {YO_NO_ENVIO} from '@/lib/asistente/texto-para-copiar';
import {plano} from '@/lib/asistente/del-hilo';

/**
 * A MESSAGE TO CHANGE THE DAY (26-Dec-2026, round 65). «Need to tell my gardener I can't do Tuesday, in Spanish», «Thursday morning instead», «actually
 * Friday, and ask if the price stays the same»: it was read as a search for a gardener. Without a model nothing can be translated, but a day, a part
 * of the day and the price are few things, and each one has its sentence in the two languages. What it does not know how to say, it does not write.
 */
type L='es'|'en';
const DIAS=[['lunes','monday'],['martes','tuesday'],['miércoles','wednesday'],['jueves','thursday'],['viernes','friday'],['sábado','saturday'],['domingo','sunday']] as const;
const RATOS=[['en la mañana','in the morning','manana','morning'],['en la tarde','in the afternoon','tarde','afternoon'],['al mediodía','at noon','mediodia','noon']] as const;
const QUIEN=/\b(?:my|the|al?|mi|la|el) (?:mi |la |el )?(?:gardener|cleaner|cleaning lady|housekeeper|maid|nanny|babysitter|plumber|electrician|painter|handyman|contractor|worker|technician|pool guy|driver|teacher|tutor|jardinero|jardinera|muchacha|senora|empleada|ninera|plomero|fontanero|electricista|pintor|maestro|contratista|tecnico|chofer|profe\w*|piscinero|carpintero|albanil|soldador|mecanico)\b/;
const DECIR=/\b(?:tell|text|message|write(?: to)?|let|say to|ask|digale|digo|decirle|avis\w*|escrib\w*|mandar\w*|mensaje|pregunt\w*)\b/;
/** Every word it knows how to say, or that only wraps the note. With any other («don't come», «because my mother is ill») it would say something else, or less: it writes nothing. */
const SE_DECIR=new RegExp(`^(?:${DIAS.flatMap(([e,i])=>[plano(e),i]).join('|')}|need|want|have|to|can|you|u|help|me|please|pls|how|do|does|i|im|ill|my|the|a|an|tell|text|message|write|let|say|ask|know|him|her|them|he|she|they|it|that|this|if|whether|and|but|or|in|on|for|at|cant|cannot|make|made|move|change|come|instead|of|rather|actually|ok|okay|no|better|morning|afternoon|noon|spanish|english|price|cost|same|stay|stays|is|be|will|would|still|hola|hi|hello|quiero|ocupo|necesito|puede|puedo|podria|como|le|lo|la|el|al|a|mi|que|digale|digo|decirle|avisele|avisar|avisarle|escriba|escribame|escribirle|mandar|mandarle|un|una|mensaje|para|pregunte|preguntele|preguntar|si|y|o|pero|en|de|del|por|no|mejor|venga|vez|lugar|manana|tarde|mediodia|espanol|ingles|precio|sigue|igual|mismo|cambia|se|mantiene|entonces|bueno|gracias|thanks|favor|porfa|este|esta|next|proximo|ya|sirve|better)$`);
type Recado={no:number;si:number;rato:number;precio:boolean};
const diaDe=(t:string)=>DIAS.findIndex(([e,i])=>new RegExp(`\\b(?:${plano(e)}|${i}s?)\\b`).test(t));
/** One message on the note; null = it says something this one does not know how to write. */
function lee(r:Recado|null,texto:string):Recado|null{
 const t=plano(texto),n=t.split(' ').length;if(n>26||/\b(?:pag\w*|pay|paid|owe|deb\w*|fire|despid\w*|broke\w*|dan\w*)\b/.test(t))return null;
 const primero=!r,quien=QUIEN.exec(t)?.[0]??'';if(primero&&!(quien&&DECIR.test(t)))return null;
 if(t.replace(quien,' ').split(' ').some(w=>w&&!SE_DECIR.test(w))||/\b(?:no|not) (?:venga|come)\b/.test(t))return null;
 const x:Recado=r?{...r}:{no:-1,si:-1,rato:-1,precio:false};let movio=false;
 const no=/\b(?:cant|cannot|not|wont|no (?:voy a |se )?(?:pued\w*|estoy|estare|voy)|no me sirve)\b/.test(t),partes=t.split(/\b(?:instead of|en vez de|en lugar de|but|pero|mejor|instead|rather|que venga|can (?:he|she|you|they) (?:come|do))\b/);
 for(const [i,p] of partes.entries()){
  const d=diaDe(p);if(d<0)continue;const dias=DIAS.filter(([e,g])=>new RegExp(`\\b(?:${plano(e)}|${g})\\b`).test(p)).length;if(dias>1)return null;
  const niega=/\b(?:cant|cannot|wont|not|no)\b/.test(p)||/\b(?:instead of|en vez de|en lugar de) *$/.test(t.slice(0,t.indexOf(p)))&&i>0||(primero&&no&&partes.length===1);
  if(niega)x.no=d;else x.si=d;movio=true;
 }
 const rato=RATOS.findIndex(([,,e,g])=>new RegExp(`\\b(?:(?:en|por|a|de) la ${e}|${e==='mediodia'?e:`el \\w+ ${e}`}|${g})\\b`).test(t));if(rato>=0){x.rato=rato;movio=true;}
 if(/\b(?:price|precio|cost|cuesta|cobr\w*|charge)\b/.test(t)){if(!/\b(?:same|igual|mismo|cambia|change|stay\w*|sigue|mantien\w*)\b/.test(t))return null;x.precio=true;movio=true;}
 // An hour, a date or an amount has no sentence here.
 if(/\d/.test(t))return null;
 return movio?x:null;
}
export function recadoDeDia(textos:readonly string[],l:L):string|null{
 let r:Recado|null=null,desde=-1;const xs=textos.slice(-5);
 for(const [i,x] of xs.entries()){const y=lee(r,x);if(y){if(!r)desde=i;r=y;}else if(r&&i===xs.length-1)return null;else if(r&&lee(null,x)===null&&plano(x).split(' ').length>6)r=null;}
 if(!r||desde<0||r.no<0&&r.si<0)return null;if(r.no===r.si)r.no=-1;
 const dia=(d:number,k:0|1)=>k?DIAS[d]![1].replace(/^./,c=>c.toUpperCase()):DIAS[d]![0],rato=(k:0|1)=>r!.rato<0?'':` ${RATOS[r!.rato]![k]}`;
 const es=['Hola.',r.no>=0?`El ${dia(r.no,0)} no puedo.`:'',r.si>=0?`¿Puede venir el ${dia(r.si,0)}${rato(0)}?`:`¿Qué otro día puede venir${r.rato>=0?`, ${RATOS[r.rato]![0]}`:''}?`,r.precio?'¿El precio sigue igual?':'','Gracias.'].filter(Boolean).join(' ');
 const en=['Hello.',r.no>=0?`I cannot do ${dia(r.no,1)}.`:'',r.si>=0?`Can you come on ${dia(r.si,1)}${rato(1)}?`:`What other day can you come${rato(1)}?`,r.precio?'Does the price stay the same?':'','Thank you.'].filter(Boolean).join(' ');
 if(l==='es'&&!/\b(?:en ingles|in english)\b/.test(plano(xs.join(' '))))return `${YO_NO_ENVIO.es}\n"${es}"`;
 return l==='en'?`${YO_NO_ENVIO.en}\n"${es}"\nIn English it says: "${en}"`:`${YO_NO_ENVIO.es}\n"${en}"\nEn español dice: "${es}"`;
}
