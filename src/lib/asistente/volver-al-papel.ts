import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {pantallaPorRegla} from '@/lib/asistente/pantallas-de-la-app';
import {enCifras} from '@/lib/asistente/documento-y-montos';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {pedidoAparte} from '@/lib/asistente/pedido-aparte';
/**
 * ANOTHER MATTER IN BETWEEN, AND BACK (round 126). «Y la carta de antes, con fecha del 15», after a sum or a list, was read next to the sum or the list.
 * What came in between goes out of what is read, and the rest of the message is told to the paper. And a sum that is whole, or a question about their
 * account, with a paper open, is read alone. Pure: only what the browser sent, and nothing is guessed. null = the way of before.
 */
type L='es'|'en';
type Turno={role:string;content:string};
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[¿?¡!.,;:]+/g,' ').replace(/\s+/g,' ').trim();
const CLASES:Record<string,string>={cv:'curriculum|cv|resume|hoja de vida',carta:'carta|cartica|letter',cobro:'cotizacion|proforma|quote|estimate',recibo:'recibo|receipt',mensaje:'mensajito|mensaje|message|msg|text|recado|nota|note',contrato:'contrato|contract'};
const clasesDe=(t:string)=>Object.keys(CLASES).filter(k=>new RegExp(`\\b(?:${CLASES[k]})\\b`).test(t));
const INICIO='(?:(?:y|and|ok|okay|k|bueno|listo|ya|gracias|thanks|thx|ahora|now|right|pero|but|oh|ah|perfecto|then|entonces|vet sorted) )*';
const REGRESA='(?:(?:volvamos|volviendo|vuelva|vuelvo|volver|regresemos|regrese|sigamos|siga|sigo|seguimos|continuemos|continue|back|go back|going back|lets go back|return) (?:a|al|con|to|with|on)|(?:deme|muestreme|paseme|show me|give me))';
const DE_ANTES='(?: (?:de antes|de hace (?:un )?rato|anterior|from before|again|otra vez|de nuevo|you wrote|que (?:me )?(?:hizo|escribio)))';
const OTRO_PAPEL=/\b(?:otr[oa]|another|new|nuev[oa])\b/;
/** A sum that is whole by itself. */
const UNA_SUMA=/^(?:(?:y|and|ah|ok|oiga|mae|mientras tanto|antes de eso|before that|quick|wait) )*(?:cuant[oa]s? (?:es|son|da|seria|serian)|how much (?:is|are)|whats|what is) (?=.*\d.*(?:\b(?:mas|menos|por|entre|a|plus|minus|times|divided by|at|x)\b|[+*%\/]).*\d)[\d\s+*%\/$₡x-]*(?:(?:mil|k|colones|dolares|dollars|mas|menos|por|entre|a|la|el|de|plus|minus|times|divided|by|at|an|per|x|horas?|hours?|dias?|days?|iva|vat|ciento) ?[\d\s+*%\/$₡x-]*)+$/;
export const sumaSola=(x:string):boolean=>UNA_SUMA.test(x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’¿?¡!:;]/g,'').replace(/(?<=\d)[.,](?=\d)/g,'').replace(/[.,]/g,' ').replace(/\s+/g,' ').trim());
/** Of their account or of a screen, and not of what goes in the paper. */
const DE_LA_APP=/^(?:(?:y|and|ok|gracias|thanks|thx|actually|ah|oh) )*(?:(?:como|donde|en donde|how|where|wheres|can i|puedo)\b)(?=.*\b(?:mi (?:cuenta|clave|contrasena|foto|perfil|numero|telefono|correo)|(?:la|mi) (?:cuenta|foto de perfil|resena)|mis (?:solicitudes|favoritos|guardados|resenas)|my (?:account|password|profile|photo|picture|phone(?: number)?|email|requests|reviews|saved \w+)|(?:a|the) review|saved \w+ in the app|publico|post a (?:job|request))\b)/;
export const preguntaDeLaApp=(x:string):boolean=>DE_LA_APP.test(llano(x))&&!!pantallaPorRegla(x);
const PREGUNTA=/^(?:(?:y|and|ok|ah|mejor|actually|mientras tanto|wait) )*(?:que (?:ocupo|necesito|significa|hago|es)|como|donde|quien|cuando|how|where|who|when|what (?:do|does|is|are)|can (?:i|you find)|puedo|hay)\b/;
/** Asked of us, with a message on screen: «find me a plumber», «y dónde era lo de la foto» (round 126). */
export const pideOtraCosa=(x:string,l:L):boolean=>pedidoAparte(x,l,true)||preguntaDeLaApp(x)||/^(?:(?:y|and|ok|ah|gracias|thanks|actually) )*(?:find me|show me|busqueme|donde (?:era|es|esta|queda|veo|cambio|hago)|where (?:is|was|do|can)|wheres|how (?:do|can) i|can i|how much (?:is|are)|cuanto es|como (?:puedo|\w{3,}o) (?:la|el|mi|mis|una?)\b(?=.*(?:cuenta|clave|contrasena|foto|perfil|solicitud|resena|correo|telefono)))\b/.test(llano(x));
/** Whether something said after a paper is of another matter. */
function ajeno(x:string,clase:string,l:L):boolean{
 const t=llano(x),suyas=clasesDe(t);if(suyas.includes(clase))return false;
 return suyas.some(k=>new RegExp(`^${INICIO}(?:\\w+ ){0,3}(?:una?|an?|el|the)? ?(?:${CLASES[k]})\\b`).test(t))||sumaSola(x)||preguntaDeLaApp(x)||pedidoAparte(x,l,true)||PREGUNTA.test(t)||/^(?:\w+ ){0,2}(?:busco|buscando|busqueme|looking for|find me)\b/.test(t)&&!!lugarEnFrase(x);
}
/** Back to a paper: the message without «volvamos a la carta», and the chat without what came in between. */
export function volverA(texto:string,turnos:readonly Turno[],l:L):{texto:string;turnos:Turno[]}|null{
 const t=llano(texto);if(texto.length>240||OTRO_PAPEL.test(t)||turnos.length<3)return null;
 const suyos=turnos.flatMap((h,i)=>h.role==='user'?[i]:[]);
 for(const k of clasesDe(t)){
  const P=`(?:(?:el|la|al|esa|ese|that|the|my|mi) )?(?:${CLASES[k]})`;
  const pide=new RegExp(`^${INICIO}(?:${REGRESA} ${P}\\b|(?:el|la|esa|ese|that|the) (?:${CLASES[k]})(?:${DE_ANTES}|(?= (?:que|pero|con|but|with|ponga|agregue|add)\\b)))|\\b(?:el|la|al|esa|ese|that|the|my) (?:${CLASES[k]})\\b`);if(!pide.test(t))continue;
  /* The last one they asked for whole; or the first that names it. */
  const nombran=suyos.filter(i=>clasesDe(llano(turnos[i]!.content)).includes(k)),abre=(i:number)=>new RegExp(`^${INICIO}(?:(?:\\w+ ){0,4}(?:una?|an?|mi|my) )?(?:\\w+ )?(?:${CLASES[k]})\\b`).test(llano(turnos[i]!.content))&&!new RegExp(REGRESA).test(llano(turnos[i]!.content)),de=nombran.findLast(abre)??nombran[0];
  if(de===undefined||de===suyos.at(-1))continue;
  const queda:Turno[]=[];let fuera=false,hubo=false;
  for(let i=de;i<turnos.length;i++){const h=turnos[i]!;if(h.role==='user'&&i>de){fuera=ajeno(h.content,k,l)||fuera&&!clasesDe(llano(h.content)).includes(k);hubo||=fuera;}
   /* Something that could not wait was told in between: nothing is taken out. */if(fuera&&/9-1-1|veterinari[oa] (?:ya|ahora)|Call a vet/.test(h.content))return null;if(!fuera)queda.push(h);}
  if(!hubo||!fuera)continue;
  /* It was never written: there is nothing to go back to. */if(k==='mensaje'&&!queda.some(h=>h.role==='assistant'&&/"[^"]{12,}"|\[[^\]]{3,}\]|\n/.test(h.content)))continue;
  const quita=new RegExp(`^\\W*(?:(?:no|y|and|ok|okay|k|bueno|listo|ya|gracias|thanks|ahora|now|right|perfecto|then|entonces)[\\s,]+)*(?:(?:volvamos|volviendo|vuelva|volver|regresemos|regrese|sigamos|siga|seguimos|continuemos|continue|(?:let['’]?s )?(?:go(?:ing)? )?back|return)\\s+(?:a|al|con|to|with|on)\\s+(?:(?:el|la|the|my|mi)\\s+)?|(?:el|la|esa|ese|that|the)\\s+)(?:${CLASES[k]!.replace('curriculum','curr[ií]culum').replace('cotizacion','cotizaci[oó]n')})(?!\\p{L})(?:\\s+(?:de antes|de hace (?:un )?rato|anterior|from before|again|otra vez|de nuevo))?[\\s,.:;]*(?:(?:y|and|pero|but)\\s+(?!con\\b|with\\b))?`,'iu');
  const resto=texto.replace(quita,'').trim();/* Only «volvamos al currículum»: what was told and what is missing is already answered. */if(resto.length<=2)return null;
  return {texto:comoCantidad(resto,l),turnos:queda};
 }
 return null;
}
/** «Que sean 4 visitas», «6 hours»: said as the correction that the sums already read. */
export const comoCantidad=(x:string,l:L):string=>x.replace(/^\s*(?:(?:que|pero|mejor|but|make it|with|con)\s+)*(?:sean\s+|son\s+|it is\s+|it['’]?s\s+)?(?=\d{1,3}\s+\p{L}{3,}[.!]*\s*$)/iu,l==='es'?'son ':'it is ');
/** A whole sum, or a question about their account, with a paper open: read alone. */
export function sinElPapel(texto:string,turnos:readonly Turno[]):boolean{
 if(!turnos.some(h=>h.role==='user'&&clasesDe(llano(h.content)).length>0))return false;
 return preguntaDeLaApp(texto)||sumaSola(texto)&&!turnos.some(h=>h.role==='user'&&clasesDe(llano(h.content)).some(k=>k==='cobro'||k==='recibo'));
}
/** «Cuánto es 25 mil por 6», «8 horas a 1850 la hora por 6 días»: only one thing times another, and nothing else in it. */
export function productoSolo(texto:string,l:L):string|null{
 if(!sumaSola(texto)||/%|\b(?:mas|menos|entre|plus|minus|divided|iva|vat|ciento)\b|[+*\/-]|\b(?:cada|each)\b/.test(llano(texto).replace(/\$/g,''))||/[+%\/]/.test(texto))return null;
 const ns=numerosDichos(texto);/* «6 horas a 3500» has its answer, with the button to the quotes. */if(ns.length<2||ns.length>3||ns.length===2&&/\b(?:horas?|hours?|dias?|days?)\b/.test(llano(texto))||ns.some(n=>n.valores.length!==1))return null;
 const v=ns.map(n=>n.valores[0]!),dol=/\$|dolares|dollars/.test(llano(texto)+texto),plata=ns.findIndex(n=>n.monto||n.valores[0]!>=500),di=(x:number,i:number)=>i===plata||plata<0&&dol&&/\$\s*$/.test(texto.slice(0,ns[i]!.index))?enCifras(x,dol,l):x.toLocaleString('en-US').replace(/,/g,l==='es'?'.':',');
 const r=Math.round(v.reduce((a,b)=>a*b,1)*100)/100;return `${v.map(di).join(' × ')} = ${plata>=0||dol?enCifras(r,dol,l):r.toLocaleString('en-US').replace(/[.,]/g,c=>l==='en'?c:c===','?'.':',')}.`;
}
const MES='enero|febrero|marzo|abril|mayo|junio|julio|agosto|se(?:p)?tiembre|octubre|noviembre|diciembre',MONTH='january|february|march|april|may|june|july|august|september|october|november|december';
const FECHA=new RegExp(`^\\W*(?:(?:y|and|pero|but|que|p[oó]ng(?:a|ale|ala|alo)|ponele|ponela|ponelo|put|make it|que sea|date it|dated?)\\s+)*(?:(?:con|with|a)\\s+)?(?:(?:la|the|a)\\s+)?(?:fecha|date|dated?)?\\s*(?:de|del|el|of|for|is|es|it)?\\s*(?:(\\d{1,2})(?:\\s+de\\s+(${MES}))?|(${MONTH})\\s+(\\d{1,2})(?:st|nd|rd|th)?)[.!]*$`,'iu');
/** «Con fecha del 15», for the paper on screen that has the blank of its date. */
export function ponerFecha(ultimo:string,texto:string,l:L):string|null{
 if(!/fecha|\bdate/i.test(texto))return null;const m=FECHA.exec(texto.trim());if(!m||Number(m[1]??m[4])>31||!Number(m[1]??m[4]))return null;
 const dia=l==='es'?`${m[1]??m[4]} de ${m[2]?.toLowerCase()??'[mes]'}`:`${m[3]?m[3][0]!.toUpperCase()+m[3].slice(1).toLowerCase():'[month]'} ${m[4]??m[1]}`;if(m[3]&&l==='es')return null;
 const y=ultimo.replace('[Lugar y fecha]',`[Lugar], ${dia}`).replace('[Place and date]',`[Place], ${dia}`).replace(/^(Fecha|Date): \[(?:fecha|date)\]/m,`$1: ${dia}`).replace(/\n"(?=Hello\. I am writing|Hola\. Le escribo)/,()=>`\n"${dia[0]!.toUpperCase()}${dia.slice(1)}. `);
 return y===ultimo?null:y;
}
const LA_PIDE=/\b(?:constancia|carta de (?:trabajo|recomendacion|referencia)|recommendation letter|reference letter|letter of (?:recommendation|employment)|employment (?:letter|certificate)|proof of employment)\b/,SE_NIEGA=/\bno (?:me |nos )?(?:la |l[oa]s? )?(?:quiere\w*|da|dan|ha dado|han dado|entrega\w*)\b|\bse nieg\w*\b|\b(?:wont|will not|refus\w+|doesnt want|does not want|didnt)\b/;
/** Whoever has to give it does not want to: it is not a question of how one is written. */
export function noMeLaDan(texto:string,l:L):string|null{
 const t=llano(texto);if(t.length>160||!LA_PIDE.test(t)||!SE_NIEGA.test(t)||!/\b(?:jef[ea]|patron\w*|empresa|trabajo|recursos humanos|encargad[oa]|boss|employer|manager|company|hr|work|me)\b/.test(t))return null;
 const rec=/recomendacion|referencia|recommendation|reference/.test(t);
 return l==='es'?`Pídala por escrito, por correo o mensaje, y guarde la respuesta. Puede copiar este:\n"Buenos días. Le solicito ${rec?'la carta de recomendación':'la constancia de trabajo'}, con mi puesto y las fechas en que trabajé. ¿Qué día me la puede entregar? Gracias."\n${rec?'La recomendación depende de lo que esa persona quiera decir. Si no se la da, pida al menos una constancia con el puesto y las fechas, o pregúntele a otra persona con quien haya trabajado.':'Si no se la dan, pregunte en el Ministerio de Trabajo qué puede hacer en su caso. Mientras tanto, guarde lo que muestre que trabaja ahí: comprobantes de pago, contrato o mensajes.'}`
 :`Ask for it in writing, by e-mail or message, and keep the answer. You can copy this one:\n"Good morning. I would like to ask you for ${rec?'the letter of recommendation':'the letter that shows I work here'}, with my position and the dates I worked. What day can you give it to me? Thank you."\n${rec?'A recommendation depends on what that person wants to say. If they do not give it to you, ask at least for a letter with your position and dates, or ask somebody else you worked with.':'If they do not give it to you, ask the Ministry of Labor what you can do in your case. Meanwhile, keep whatever shows that you work there: pay slips, contract or messages.'}`;
}
