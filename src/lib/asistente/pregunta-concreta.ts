import type {Memoria} from '@/lib/asistente/memoria';

/**
 * A CONCRETE QUESTION ABOUT SOMEBODY OF THE LIST (26-Dec-2026, round 53): do they deliver, take cards, have parking, speak English, use WhatsApp. It was
 * answered with their address, or with English classes. Nothing here knows it for sure, so it says «I do not know» first and then how to find out. Pure.
 */
type L='es'|'en';type Par=Record<L,string>;
export type Concreta={/** Which one of the list; 0 = none said. */n:number;/** «whatsapp» has its own answer. */tema:'whatsapp'|'otro';/** What is not known, after «if». */que:Par;/** The question to send them. */pregunta:Par};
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
const NUMERO:[RegExp,number][]=[[/\b(?:primer\w*|first)\b/,1],[/\b(?:segund\w*|second)\b/,2],[/\b(?:tercer\w*|third)\b/,3],[/\b(?:cuart[oa]|fourth)\b/,4],[/\b(?:quint[oa]|fifth)\b/,5]];
export function preguntaConcreta(text:string,m:Memoria|null):Concreta|null{
 if(m?.tool!=='buscar_opciones'||!m.items.length)return null;
 const t=fold(text);if(!t||t.split(' ').length>10||!PREGUNTA.test(t)||/\b(?:quien|alguien|busco|ocupo|necesito|who|someone|anyone|another|otr[oa]s?|clases|classes|lessons|mi (?:telefono|numero|whatsapp)|my (?:phone|number))\b/.test(t))return null;
 const dicho=NUMERO.find(([r])=>r.test(t))?.[1]??0,n=dicho||/\b(?:algun[oa]?s?|any|all|todos|todas|ellos|ellas|cual(?:es)?|which)\b/.test(t)?dicho:m.items.findIndex(x=>x.href===m.foco)+1;if(dicho>m.items.length)return null;
 if(WHATSAPP.test(t))return {n,tema:'whatsapp',que:{es:'tiene WhatsApp',en:'they have WhatsApp'},pregunta:{es:'',en:''}};
 const x=TEMAS.find(([r])=>r.test(t));return x?{n,tema:'otro',que:x[1],pregunta:x[2]}:null;
}
/** What is said. `tel`: the phone of that place, when it is published. */
export function respuestaConcreta(c:Concreta,o:{nombre:string;/** A professional, who is written to from the profile. */profesional:boolean;tel:string;l:L}):string{
 const en=o.l==='en',{nombre}=o;
 if(c.tema==='whatsapp'){
  if(!nombre)return en?'Open the page of the one you like: if they have WhatsApp, the button is there. I cannot see the number from here.':'Abra la página de quien le interese: si tiene WhatsApp, ahí sale el botón. Desde aquí no puedo ver el número.';
  return o.profesional?en?`Open the profile of ${nombre} and tap the contact button: it opens WhatsApp or a message. If there is no WhatsApp number available, it tells you right there.`:`Abra el perfil de ${nombre} y toque el botón de contacto: le abre WhatsApp o un mensaje. Si no tiene un número de WhatsApp disponible, ahí mismo se lo dice.`
   :en?`I do not know from here. If ${nombre} published a WhatsApp, the button is on their page.${o.tel?` The phone they do publish is ${o.tel}.`:''}`:`No lo sé desde aquí. Si ${nombre} publicó un WhatsApp, el botón sale en su página.${o.tel?` El teléfono que sí publica es ${o.tel}.`:''}`;
 }
 if(!nombre)return en?`I do not know if ${c.que.en}: I cannot see that from here. Ask two or three on the list before you decide: "${c.pregunta.en}"`:`No sé quién de la lista ${c.que.es}: eso no lo veo desde aquí. Pregúnteselo a dos o tres antes de decidir: "${c.pregunta.es}"`;
 return en?`I do not know if ${c.que.en}. If ${nombre} published it, it is on their page; if not, ask ${o.tel?`at ${o.tel}`:'with the contact button'}: "${c.pregunta.en}"`:`No sé si ${nombre} ${c.que.es}. Si lo publicó, sale en su página; si no, pregúnteselo ${o.tel?`al ${o.tel}`:'con el botón de contacto'}: "${c.pregunta.es}"`;
}
