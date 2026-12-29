/**
 * WHO GIVES A PERMIT (round 121). The model named who authorizes a stall or a sale, with nothing verified behind it. Here it is said where to start
 * asking and what to ask; cost and time are not verified, and it is said. A leave from work, a driver's license or who does the paperwork is not this. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const PERMISO=/\b(?:permisos?|patente|permits?|business licen[sc]e)\b/,PREGUNTA=/\b(?:quien|donde|necesit\w*|ocup[oa]|hay que|debo|tengo que|requiere|piden|como|que|cual|who|where|need|how|what|do i|which)\b/;
const OTRA=/\b(?:jefe|patron|faltar|vacaciones|boss|day off|conducir|manejo|manejar|driving|armas?|portacion|carta|letter|escrib\w*|redact\w*|haga\w*|curriculum|gestor\w*|tramitador\w*|abogad\w*|lawyer|publicar|app|perfil|profile|trabajo|work permit|licor\w*|liquor|renov\w*|renuev\w*|renew\w*|me (?:saquen|hagan|ayud\w*|tramit\w*)|i have|i got|tengo (?:el |un |mi |ya )*(?:permiso|patente)|store|sells|supplies|tienda|venden|arquitect\w*|ingenier\w*|contratista|maestro de obras|architect|engineer|contractor)\b/,BUSCA=/\b(?:ocupo|necesito|busco|need|looking for) (?:a |an |un |una )(?!permiso|patente|permit|business)/;
const VENTA=/\b(?:vend\w*|venta\w*|puesto|comida|ferias?|ambulante|sell\w*|food|stall|stand|soda|negocio|business)\b/,OBRA=/\b(?:ampli\w*|construi\w*|construccion|remodel\w*|tapia|segunda planta|obra|build\w*|addition|renovat\w*|extend\w*)\b/,EVENTO=/\b(?:eventos?|events?|fiesta publica|concierto|concert)\b/;
const TEXTOS={
 venta:{es:'No puedo asegurarle qué permiso le toca en su caso. Empiece en la municipalidad de su cantón: diga qué va a hacer y dónde, y pregunte qué permiso o patente necesita y si además piden algo del Ministerio de Salud, por ejemplo para alimentos.',en:'I cannot tell you for certain which permit applies to you. Start at the municipality of your cantón: say what you will do and where, and ask which permit or business license you need and whether the Ministry of Health also requires something, for food for example.'},
 obra:{es:'Confírmelo en la municipalidad de su cantón, que es la que ve los permisos de construcción: diga qué quiere hacer y pregunte si su obra lo necesita y qué piden.',en:'Check with the municipality of your cantón, which handles construction permits: say what you want to do and ask whether your work needs one and what they require.'},
 evento:{es:'Empiece en la municipalidad del lugar: diga qué evento es, dónde y para cuántas personas, y pregunte qué permisos piden y si hace falta el de otra institución.',en:'Start at the municipality of the place: say what the event is, where and for how many people, and ask which permits they require and whether another institution has to give one.'},
 costo:{es:'El costo y el plazo no los tengo verificados. Pregúntelos en la municipalidad del cantón donde será, junto con la lista de requisitos.',en:'I do not have the cost or the time verified. Ask for both at the municipality of the cantón where it will be, along with the list of requirements.'},
 extranjero:{es:'Eso no lo tengo verificado. Antes de vender, pregunte en la Dirección General de Migración y Extranjería si su condición migratoria se lo permite, y en la municipalidad qué le piden.',en:'I do not have that verified. Before you sell, ask the Dirección General de Migración y Extranjería whether your immigration status allows it, and ask the municipality what they require.'},
 donde:{es:'A la municipalidad del cantón donde será. Lleve anotado qué va a hacer y dónde, y pida la lista de requisitos.',en:'To the municipality of the cantón where it will be. Take a note of what you will do and where, and ask for the list of requirements.'},
};
const FERIA={es:' Si es en una feria, pregunte también a quien la organiza.',en:' If it is at a fair, ask whoever organizes it too.'};
const YA=Object.values(TEXTOS).flatMap(x=>[x.es.slice(0,40),x.en.slice(0,40)]);
/** `ultimo`: the answer above, to follow «y cuánto se tarda» or «¿a dónde voy a sacarlo?». */
export function permiso(text:string,ultimo:string,l:L):string|null{
 const t=llano(text);if(!t||t.length>160)return null;
 if(YA.some(x=>ultimo.startsWith(x))){
  if(/^(?:(?:y|and|pero|but|ok) )*(?:(?:cuanto|how much|how long) (?:(?:se )?(?:tarda\w*|dura\w*|demora\w*|cuesta|vale|sale|cobran)|does it (?:take|cost)|is it|will it (?:take|cost))|(?:que )?(?:precio|costo|plazo) tiene)(?: (?:eso|esto|el permiso|la patente|el tramite|sacarlo|sacar eso|it|that|the permit))?$/.test(t))return TEXTOS.costo[l];
  if(/^(?:(?:y|and|pero|but|ok) )*(?:(?:a |en )?donde (?:voy|lo saco|se saca|se pide|queda|tengo que ir|hay que ir|lo tramito|es)|where (?:do i|can i|should i)? ?(?:go|get)|a quien (?:se lo )?(?:pido|pregunto)|who do i ask)(?: (?:a )?(?:sacarlo|sacar eso|pedirlo|preguntar|eso|el permiso|la patente|it|that|the permit|for it))*$/.test(t))return TEXTOS.donde[l];
  if(/\b(?:tourist|turista|not a resident|no soy residente|sin residencia|visa|extranjer[oa]|foreigner)\b/.test(t))return TEXTOS.extranjero[l];
  /* «Solo por encargo»: one more detail of what they will do. */if(/^(?:solo|solamente|seria|only|just) (?!gracias|thanks)/.test(t)&&t.split(' ').length<=6)return l==='es'?`Dígalo así en la municipalidad, "${text.trim().slice(0,80)}", y pregunte si cambia el permiso que necesita.`:`Tell the municipality exactly that, "${text.trim().slice(0,80)}", and ask whether it changes which permit you need.`;
 }
 if(!PERMISO.test(t)||!PREGUNTA.test(t)||OTRA.test(t)||BUSCA.test(t))return null;
 const k=EVENTO.test(t)?'evento':OBRA.test(t)?'obra':VENTA.test(t)?'venta':null;if(!k)return null;
 return TEXTOS[k][l]+(k==='venta'&&/\bferias?\b|\bfair\b/.test(t)?FERIA[l]:'');
}
