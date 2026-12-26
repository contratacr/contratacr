import type {Memoria} from '@/lib/asistente/memoria';

/**
 * A CONCRETE QUESTION ABOUT SOMEBODY OF THE LIST (26-Dec-2026, round 53): do they deliver, take cards, have parking, speak English, use WhatsApp. It was
 * answered with their address, or with English classes. Nothing here knows it for sure, so it says «I do not know» first and then how to find out. Pure.
 */
type L='es'|'en';type Par=Record<L,string>;
export type Concreta={/** Which one of the list; 0 = none said. */n:number;/** «That one», with nobody named before: the first is taken, and said. */supuesto?:true|undefined;/** «whatsapp» has its own answer; the phone and the hours are read from the page. */tema:'whatsapp'|'otro'|'telefono'|'horario';/** What is not known, after «if». */que:Par;/** The question to send them. */pregunta:Par};
const fold=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const TEMAS:[RegExp,Par,Par][]=[
 [/\b(?:express|envios?|delivery|deliver|delivers|a domicilio|entregan? (?:en|a) (?:la |mi )?casa)\b/,{es:'hace express o envíos',en:'they deliver'},{es:'¿Hacen express?',en:'Do you deliver?'}],
 [/\b(?:tarjetas?|sinpe|efectivo|dolares|(?:credit |debit )?cards?|cash|dollars)\b/,{es:'recibe esa forma de pago',en:'they take that payment'},{es:'¿Cómo se puede pagar?',en:'How can I pay?'}],
 [/\b(?:parqueo|estacionamiento|parking)\b/,{es:'tiene parqueo',en:'they have parking'},{es:'¿Tienen parqueo?',en:'Do you have parking?'}],
 [/\b(?:habl\w*|speaks?|atiend\w* en) (?:\w+ )?(?:ingles|espanol|frances|aleman|english|spanish|french|german)\b/,{es:'habla ese idioma',en:'they speak that language'},{es:'¿Habla inglés?',en:'Do you speak English?'}],
 [/\b(?:atiend\w*|reciben?|aceptan?|see|sees|treats?|takes?|accepts?) (?:\w+ )?(?:gat[oa]s?|perr[oa]s?|mascotas?|conejos?|ninos?|bebes?|adultos mayores|cats?|dogs?|pets?|rabbits?|kids|children|babies)\b/,{es:'atiende eso',en:'they take that'},{es:'¿Atienden mi caso?',en:'Can you take my case?'}],
 [/\b(?:wifi|wi fi|aire acondicionado|air conditioning|area de ninos|play area|rampa|ramp)\b/,{es:'tiene eso',en:'they have that'},{es:'¿Tienen eso?',en:'Do you have that?'}],
];
const WHATSAPP=/\b(?:whats ?app|whatsap|guasap|wasap|watsap|wpp)\b/;
/** It is a question about them, not the condition of a search («una pizzería que haga express»). */
const PREGUNTA=/^(?:(?:y|and|pero|but|ok) )*(?:(?:el|la|los|las|ese|esa|este|esta|the|that) (?:\w+ ){0,3}?|(?:ellos|ellas|they|he|she|it) )?(?:hace[ns]?|tienen?|hay|dan?|acepta\w*|recibe\w*|cobran con|habla\w*|atiend\w*|entregan?|se puede|puedo pagar|usan?|contesta\w*|do|does|is|are|can|has|have|takes?|speaks?|delivers?|accepts?)\b/;
/** «Ese», «that one», «he»: the one they were talking about. Not «ese día» nor «ese precio». */
const ESE=/\b(?:es[ea]|est[ea](?= (?:mism|senor|muchach|profesional|negocio|lugar|local|taller)))(?: (?:mismo|misma|senor|senora|muchach[oa]|negocio|lugar|local|profesional|taller|de (?:arriba|primero)))?(?! (?:dia|precio|fecha|trabajo|hora|caso|momento|tipo|zona|semana|mes|noche|manana|tarde|solicitud|es|son|otr\w+)\b)\b|\b(?:that|this) (?:one|guy|person|place|shop|lady|man|woman)\b|\b(?:he|she|him|her|hes|shes)\b/;
const DIA_DE='(?:lunes|martes|miercoles|jueves|viernes|sabados?|domingos?|feriados?|fin(?:es)? de semana|(?:mon|tues|wednes|thurs|fri|satur|sun)days?|weekends?|holidays?)';
/** Only of one of the list: what is asked of all of them has its own answers. */
const DE_UNO:[RegExp,Par,Par][]=[
 [new RegExp(`\\b${DIA_DE}\\b`),{es:'trabaja ese día',en:'they work that day'},{es:'¿Trabaja ese día?',en:'Do you work that day?'}],
 [/\b(?:facturas?|invoices?|receipts?|recibos?)\b/,{es:'da factura',en:'they give an invoice'},{es:'¿Me da factura?',en:'Do you give an invoice?'}],
 [/\b(?:garantia|warranty|guarantee\w*)\b/,{es:'da garantía',en:'they give a warranty'},{es:'¿Da garantía por el trabajo?',en:'Do you give a warranty on the work?'}],
 [/\b(?:anos? de experiencia|experiencia|experienced?)\b/,{es:'tiene experiencia en su caso',en:'they have experience with your case'},{es:'¿Ha hecho trabajos como este?',en:'Have you done jobs like this one?'}],
 [/\b(?:ahora|ahorita|right now|now)\b/,{es:'está disponible en este momento',en:'they are available right now'},{es:'¿Está disponible ahora?',en:'Are you available now?'}],
 [/\b(?:disponible\w*|hoy|manana|ahora|ahorita|esta (?:semana|tarde|noche)|campo|available|availability|free|today|tomorrow|tonight|right now|this week|(?:viene|llega|puede venir|come) (?:ya|now))\b/,{es:'puede para esa fecha',en:'they can make that date'},{es:'¿Cuándo podría?',en:'When could you do it?'}],
 [/\b(?:atiend\w*|trabaj\w*|lleg\w*|va|viene|cubr\w*|works?|goes|comes?|covers?|serves?) (?:\w+ )?(?:en|hasta|a|in|to|as far as) (?!(?:mi|la|domicilio|week|month|year|semana|mes|morning|afternoon|evening|night|weekends?|weekdays?|feriados?|my|the|ingles|espanol|english|spanish|que|cat|per)\b)\w{4,}/,{es:'llega hasta ese lugar',en:'they go to that place'},{es:'¿Llega hasta ese lugar?',en:'Do you come to that place?'}],
 [/\b(?:a domicilio|a mi casa|to my (?:house|home|place))\b/,{es:'va a domicilio',en:'they come to your home'},{es:'¿Va hasta mi casa?',en:'Do you come to my home?'}],
];
const NO_ES_DE_UNO=/\b(?:busco|ocupo|necesito|quiero|looking for|i need|another|otr[oa]s?|no me (?:gusta|convence|sirve)|solicitud|request|mi (?:telefono|numero)|my (?:phone|number)|hij[oa]|son|daughter|husband|wife|espos[oa]|mama|papa)\b/,QUEJA=/\b(?:no (?:me )?(?:contest\w*|respond\w*|vino|llego)|didnt|wont|never|estaf\w*|robo|scam\w*|cancel\w*|dejo)\b/;
/** «Ese trabaja domingos?», «is the second one open now»: about one of the list. */
function deUno(t:string,m:Memoria):Concreta|null{
 if(t.split(' ').length>12||NO_ES_DE_UNO.test(t)||QUEJA.test(t))return null;
 const lugarEnLista=/\b(?:el|la|al|del|es[ea]) (?:primer[oa]?|segund[oa]|tercer[oa]?|cuarta|quint[oa])\b(?! (?:piso|planta|nivel|dia|lunes|domingo|mes|semana|vez|visita|clase|cita|consulta))|\bthe (?:first|second|third|fourth|fifth)\b(?= (?:one|guy|lady|person|place|option|is|does|do|can|has|will|speaks?|works?|opens?|whats?|when|how|he|she|they|on|in|please)\b|$)/.test(t),dicho=lugarEnLista?NUMERO.find(([r])=>r.test(t))?.[1]??0:0,nombrado=m.items.findIndex(x=>{const y=fold(x.title);return y.length>=5&&` ${t} `.includes(` ${y} `);})+1;
 if(!dicho&&!nombrado&&!ESE.test(t)||dicho&&/\b(?:primer[ao]? vez|first time|primero (?:que|quiero)|first (?:i|of all))\b/.test(t)||dicho>m.items.length)return null;
 const foco=m.items.findIndex(x=>x.href===m.foco)+1,n=dicho||nombrado||foco||1,s=!dicho&&!nombrado&&!foco?{supuesto:true as const}:{},vacio={es:'',en:''};
 if(WHATSAPP.test(t))return {n,...s,tema:'whatsapp',que:vacio,pregunta:vacio};
 const negocio=!/\/profesionales\//.test(m.items[n-1]!.href);
 if(/\b(?:telefono|numero|celular|phone|number)\b/.test(t)&&!/\bcon (?:el )?numero\b/.test(t))return {n,...s,tema:'telefono',que:vacio,pregunta:vacio};
 if(negocio&&(/\b(?:abiert[oa]|abre[n]?|cierra[n]?|horario|open|opens|closes?|closed|hours)\b/.test(t)||new RegExp(`\\b${DIA_DE}\\b`).test(t)))return {n,...s,tema:'horario',que:vacio,pregunta:vacio};
 const x=[...DE_UNO,...TEMAS].find(([r])=>r.test(t))??(!negocio&&/\b(?:abiert[oa]|open)\b/.test(t)?DE_UNO[4]:undefined);return x?{n,...s,tema:'otro',que:x[1],pregunta:x[2]}:null;
}
const NUMERO:[RegExp,number][]=[[/\b(?:primer\w*|first)\b/,1],[/\b(?:segund\w*|second)\b/,2],[/\b(?:tercer\w*|third)\b/,3],[/\b(?:cuart[oa]|fourth)\b/,4],[/\b(?:quint[oa]|fifth)\b/,5]];
export function preguntaConcreta(text:string,m:Memoria|null):Concreta|null{
 if(m?.tool!=='buscar_opciones'||!m.items.length)return null;
 const t=fold(text),uno=t?deUno(t,m):null;if(uno)return uno;
 if(!t||t.split(' ').length>10||!PREGUNTA.test(t)||/\b(?:quien|alguien|busco|ocupo|necesito|who|someone|anyone|another|otr[oa]s?|clases|classes|lessons|mi (?:telefono|numero|whatsapp)|my (?:phone|number))\b/.test(t))return null;
 const dicho=NUMERO.find(([r])=>r.test(t))?.[1]??0,n=dicho||/\b(?:algun[oa]?s?|any|all|todos|todas|ellos|ellas|cual(?:es)?|which)\b/.test(t)?dicho:m.items.findIndex(x=>x.href===m.foco)+1;if(dicho>m.items.length)return null;
 if(WHATSAPP.test(t))return {n,tema:'whatsapp',que:{es:'tiene WhatsApp',en:'they have WhatsApp'},pregunta:{es:'',en:''}};
 const x=TEMAS.find(([r])=>r.test(t));return x?{n,tema:'otro',que:x[1],pregunta:x[2]}:null;
}
/** What is said. `tel`: the phone of that place, when it is published. */
export function respuestaConcreta(c:Concreta,o:{nombre:string;/** A professional, who is written to from the profile. */profesional:boolean;tel:string;/** The hours of that place, as published. */horario?:string;l:L}):string{
 const en=o.l==='en',{nombre}=o;
 if(c.supuesto&&nombre)return `${en?`If you mean ${nombre}, the first one on the list: `:`Si habla de ${nombre}, que sale de primero en la lista: `}${(x=>/^(?:I |I'm )/.test(x)?x:x.charAt(0).toLowerCase()+x.slice(1))(respuestaConcreta({...c,supuesto:undefined},o).replace(`${nombre}: ${nombre}: `,'').replace(`${nombre}: `,'').replace(`No sé si ${nombre} `,'No sé si '))}`;
 if(c.tema==='telefono')return o.tel?en?`The phone of ${nombre} is ${o.tel}.`:`El teléfono de ${nombre} es ${o.tel}.`:o.profesional?en?`I cannot give you the number from here. Open the profile of ${nombre} and tap the contact button to write or call.`:`Desde aquí no le puedo dar el número. Abra el perfil de ${nombre} y toque el botón de contacto para escribirle o llamarle.`:en?`${nombre} has no phone published here. Open their page to see other ways to reach them.`:`${nombre} no tiene un teléfono publicado aquí. Abra su página para ver otras formas de contacto.`;
 if(c.tema==='horario')return o.horario?o.horario.startsWith(nombre)?o.horario:`${nombre}: ${o.horario}`:en?`${nombre} has no hours published here.${o.tel?` Ask at ${o.tel}.`:' Check with them before you go.'}`:`${nombre} no tiene el horario publicado aquí.${o.tel?` Pregúntelo al ${o.tel}.`:' Confírmelo antes de ir.'}`;
 if(c.tema==='whatsapp'){
  if(!nombre)return en?'Open the page of the one you like: if they have WhatsApp, the button is there. I cannot see the number from here.':'Abra la página de quien le interese: si tiene WhatsApp, ahí sale el botón. Desde aquí no puedo ver el número.';
  return o.profesional?en?`Open the profile of ${nombre} and tap the contact button: it opens WhatsApp or a message. If there is no WhatsApp number available, it tells you right there.`:`Abra el perfil de ${nombre} y toque el botón de contacto: le abre WhatsApp o un mensaje. Si no tiene un número de WhatsApp disponible, ahí mismo se lo dice.`
   :en?`I do not know from here. If ${nombre} published a WhatsApp, the button is on their page.${o.tel?` The phone they do publish is ${o.tel}.`:''}`:`No lo sé desde aquí. Si ${nombre} publicó un WhatsApp, el botón sale en su página.${o.tel?` El teléfono que sí publica es ${o.tel}.`:''}`;
 }
 if(!nombre)return en?`I do not know if ${c.que.en}: I cannot see that from here. Ask two or three on the list before you decide: "${c.pregunta.en}"`:`No sé quién de la lista ${c.que.es}: eso no lo veo desde aquí. Pregúnteselo a dos o tres antes de decidir: "${c.pregunta.es}"`;
 return en?`I do not know if ${c.que.en}. If ${nombre} published it, it is on their page; if not, ask ${o.tel?`at ${o.tel}`:'with the contact button'}: "${c.pregunta.en}"`:`No sé si ${nombre} ${c.que.es}. Si lo publicó, sale en su página; si no, pregúnteselo ${o.tel?`al ${o.tel}`:'con el botón de contacto'}: "${c.pregunta.es}"`;
}
