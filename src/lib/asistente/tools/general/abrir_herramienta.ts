import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {categoriaDe,lugarDe,publicarHref} from '@/lib/asistente/tools/buscar/entender';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';

/**
 * Takes the person to the screen where something is done. Saves nothing and sends nothing: each screen asks for its own
 * confirmation, and the person's words are not put in the address (only the category and the zone, which are public ids).
 */
export const PANTALLAS=['solicitud','empleo','promocion','cotizacion','cv','carta','registro','reclamar','favoritos','mis_solicitudes','mensajes','cuenta','perfil','servicios','soporte','categorias','precios'] as const;
export type Pantalla=typeof PANTALLAS[number];
type Copia={es:string;en:string;cta:{es:string;en:string};ruta:string};
const COPIA:Record<Pantalla,Copia>={
 solicitud:{es:'Cuente qué necesita y en qué zona, y le llegan propuestas para comparar. Es gratis. Nada se publica hasta que usted lo confirme.',en:'Say what you need and where, and you get proposals to compare. It is free. Nothing is posted until you confirm it.',cta:{es:'Publicar solicitud',en:'Post a request'},ruta:'/publicar-solicitud'},
 empleo:{es:'Publicar un empleo es gratis. Complete el puesto, la zona y la jornada; usted lo revisa antes de enviarlo.',en:'Posting a job is free. Fill in the position, the area and the hours; you review it before sending it.',cta:{es:'Publicar empleo',en:'Post a job'},ruta:'/empleos/publicar'},
 promocion:{es:'Ponga el título, el precio con descuento, la foto y hasta cuándo dura. Usted la revisa antes de publicarla.',en:'Add the title, the discounted price, the photo and the end date. You review it before it is published.',cta:{es:'Publicar promoción',en:'Post a promotion'},ruta:'/promociones/publicar'},
 cotizacion:{es:'Ponga el trabajo y sus precios. Con su cuenta también puede hacerla con el asistente. Usted la revisa antes de enviarla.',en:'Add the work and your prices. With your account you can also make it with the assistant. You review it before sending it.',cta:{es:'Ir a Cotizaciones',en:'Open Quotes'},ruta:'/cotizar?ia=1'},
 cv:{es:'En Currículum cuente dónde ha trabajado y qué estudió. El asistente de esa sección le ayuda a redactarlo, y luego lo descarga en PDF.',en:'In Resume, say where you have worked and what you studied. The assistant in that section helps you write it, and then you download it as a PDF.',cta:{es:'Hacer mi currículum',en:'Make my resume'},ruta:'/dashboard/profesional?tab=cv&ia=1'},
 carta:{es:'En Carta de presentación diga a qué puesto aplica. El asistente de esa sección le ayuda a redactarla, y luego la descarga en PDF.',en:'In Cover letter, say which position you are applying for. The assistant in that section helps you write it, and then you download it as a PDF.',cta:{es:'Hacer mi carta',en:'Write my letter'},ruta:'/dashboard/profesional?tab=carta&ia=1'},
 registro:{es:'Cree su cuenta y agregue lo que ofrece, sus zonas y su contacto. Es gratis.',en:'Create your account and add what you offer, your areas and your contact details. It is free.',cta:{es:'Ofrecer mis servicios',en:'Offer my services'},ruta:'/registro/profesional'},
 reclamar:{es:'Escriba el nombre de su negocio al registrarse. Si ya aparece en ContrataCR, elíjalo y al terminar puede reclamarlo.',en:'Type the name of your business when you sign up. If it is already on ContrataCR, pick it and you can claim it at the end.',cta:{es:'Buscar mi negocio',en:'Find my business'},ruta:'/registro/profesional?negocio=1'},
 favoritos:{es:'Aquí están los perfiles, empleos, promociones y solicitudes que guardó.',en:'Here are the profiles, jobs, promotions and requests you saved.',cta:{es:'Ver mis favoritos',en:'See my favorites'},ruta:'/dashboard/profesional?tab=saved'},
 mis_solicitudes:{es:'Aquí están las solicitudes que publicó y las propuestas que le llegaron.',en:'Here are the requests you posted and the proposals you received.',cta:{es:'Ver mis solicitudes',en:'See my requests'},ruta:'/dashboard/profesional?tab=sent_projects'},
 mensajes:{es:'Sus conversaciones están en Mensajes.',en:'Your conversations are in Messages.',cta:{es:'Abrir mensajes',en:'Open messages'},ruta:'/mensajes'},
 cuenta:{es:'En Cuenta y seguridad cambia sus datos, su contraseña y sus avisos.',en:'In Account & security you change your details, your password and your alerts.',cta:{es:'Ir a mi cuenta',en:'Open my account'},ruta:'/dashboard/profesional?tab=cuenta'},
 perfil:{es:'En Mi perfil edita su descripción, su horario y sus zonas.',en:'In My profile you edit your description, your hours and your areas.',cta:{es:'Ir a mi perfil',en:'Open my profile'},ruta:'/dashboard/profesional?tab=profile'},
 servicios:{es:'En "Categorías y servicios" elige sus categorías y agrega lo que hace en cada una, con su precio.',en:'In "Categories and services" you choose your categories and add what you do in each one, with its price.',cta:{es:'Ir a categorías y servicios',en:'Open categories and services'},ruta:'/dashboard/profesional?tab=services'},
 soporte:{es:'Cuéntele al equipo qué pasó y le responden en su caso de soporte.',en:'Tell the team what happened and they will answer in your support case.',cta:{es:'Ir a soporte',en:'Go to support'},ruta:'/soporte'},
 precios:{es:'En la guía de precios hay precios publicados de varios servicios, cada uno con su fuente.',en:'The price guide has published prices for several services, each with its source.',cta:{es:'Ver la guía de precios',en:'See the price guide'},ruta:'/guias-de-precios'},
 categorias:{es:'Aquí están todas las categorías.',en:'Here are all the categories.',cta:{es:'Ver categorías',en:'See categories'},ruta:'/servicios'},
};
/** Public screens need no account; the rest send the person to sign in first, on their own. */
const CON_CUENTA=new Set<Pantalla>(['cv','carta','favoritos','mis_solicitudes','mensajes','cuenta','perfil','servicios']);

const fold=(t:string)=>` ${t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim()} `;
/** «Hágame un currículum», «publish a promotion» → the screen. Rules only (0 neurons); null = it is something else. */
const PEDIDOS:[Pantalla,RegExp][]=[
 // Whoever asks for «hacer un CV» may also be looking for a person who writes them: that reads «busco quien haga…».
 ['carta',/ (carta de presentacion|cover letter) /],
 ['cv',/ (curriculum|curriculo|cv|hoja de vida|resume) /],
 ['reclamar',/ (reclam(o|ar|e)|claim) (mi|un|el|my|a) (negocio|empresa|local|business|company|listing) | (mi negocio|mi empresa) (ya )?(aparece|sale) | (my business|my company|mi negocio|mi empresa) .{0,40}(claim|reclam)\w* | (registrar|agregar|inscribir|add|register|list) (mi|my) (negocio|empresa|local|business|company) /],
 ['promocion',/ (public\w*|crear|cree|subir|poner|hacer|post|publish|create|add) (una |mi |a |my )?(promo|promocion|oferta|descuento|promotion|deal|offer|discount)(?! (de|of) (empleo|trabajo)) /],
 ['empleo',/ (public\w*|crear|cree|subir|poner|post|publish|create) (una |un |mi |a |my )?(oferta de )?(empleo|vacante|puesto|trabajo|job|vacancy|position)( offer| opening)? | (contratar|hire|necesito|busco|ocupo) (personal|un empleado|una empleada|empleados|staff|an employee|employees) /],
 ['cotizacion',/ (hacer|haga|hagame|crear|cree|armar|enviar|mandar|preparar|make|create|send|prepare|write) (una |la |a |an |my )?(cotizacion|factura proforma|proforma|presupuesto|quote|estimate)( (para|a|for|to) (un|mi|el|una|a|my|the) (cliente|clienta|client|customer))? /],
 ['favoritos',/ (favoritos?|guardados|favou?rites|saved) | donde \w+ (lo|los|las) que guard\w+ /],
 ['registro',/ (registrar(me)?|registro|inscribir(me)?|unirme|sign up|join|register) .{0,24}(ofrecer|mis servicios|como profesional|trabajar|offer|my services|as a professional) | (quiero|want to) (ofrecer|vender|offer|sell) (mis|my) (servicios|services) | (anunciar|publicar|advertise) (mis|my) (servicios|services) |^ (ofrecer|offer) (mis|my) (servicios|services) $/],
 ['mis_solicitudes',/^ (mis|my) (solicitudes|propuestas|requests|proposals) $/],
 ['soporte',/ (hablar|chatear|comunicarme|talk|speak|chat) (con|to|with) (una |a |un )?(persona|humano|human|person|agente|agent|asesor|alguien de contratacr|someone from contratacr) (?!(que|quien|who|that) )/],
 ['servicios',/^ (quiero |deseo |i want to |i would like to )?(agregar|anadir|cambiar|editar|actualizar|add|edit|change|update) (un |una |mis |mi |a |my )?(nuevo |new )?(servicios?|precios?|services?|prices?)( a mi perfil| de mi perfil| to my profile)? $/],
 ['mis_solicitudes',/ (ver|donde estan|see|show|where are) (mis|my) (solicitudes|propuestas|requests|proposals) /],
 ['mensajes',/ (ver|abrir|donde estan|see|open|show) (mis|my) (mensajes|chats|conversaciones|messages) /],
 ['precios',/ guias? de precios? | price guides? /],
 ['categorias',/ (que|cuales|todas las|ver las|what|all the|see the) (categorias|servicios hay|categories) /],
];
/** Asking how something works about an account is answered with its own text (guided answers), not with a button alone. */
const BUSCA_PERSONA=/ (busco|buscar|necesito|ocupo|looking for|find|need) (a |an |un |una |al |some)?(quien|alguien|persona|someone|somebody|person|especialista|professional|profesional) /;
export function pantallaDe(text:string):Pantalla|null{
 const t=fold(text);if(BUSCA_PERSONA.test(t))return null;
 return PEDIDOS.find(([,r])=>r.test(t))?.[0]??null;
}

export default defineTool({
 name:'abrir_herramienta',
 group:'general',
 description:'Llevar a la persona a la pantalla donde se hace algo: publicar una solicitud, un empleo o una promoción, hacer una cotización, un currículum o una carta de presentación, registrarse, reclamar su negocio, ver sus favoritos, sus solicitudes o sus mensajes, o escribir a soporte.',
 parameters:params({
  pantalla:{description:'A dónde llevarla.',enum:PANTALLAS},
  servicio:'Solo para «solicitud»: el servicio que necesita, si lo dijo; texto vacío si no.',
  lugar:'Solo para «solicitud»: la zona, si la dijo; texto vacío si no.',
 },['servicio','lugar']),
 input:z.object({pantalla:textoObligatorio(40).pipe(z.enum(PANTALLAS)),servicio:texto(200).optional().default(''),lugar:texto(200).optional().default('')}),
 auth:'public',
 write:false,
 status:'live',
 backedBy:'rutas existentes de /empleos/publicar, /promociones/publicar, /publicar-solicitud, /registro y Mi panel',
 async propose(i,ctx){
  const c=COPIA[i.pantalla],l=ctx.locale,p=prefijoDeIdioma(l);
  let href=`${p}${c.ruta}`;
  if(i.pantalla==='solicitud'&&i.servicio){
   const categoria=categoriaDe(i.servicio,l),lugar=i.lugar?lugarDe(i.lugar):null;
   const {acceptsRequests}=await import('@/lib/data/accepts-requests');
   if(categoria&&acceptsRequests(categoria.id))href=publicarHref(l,categoria,lugar);
  }
  const cuenta=CON_CUENTA.has(i.pantalla)&&!ctx.user?(l==='en'?' You need an account; it is free.':' Necesita una cuenta; es gratis.'):'';
  return {kind:'answer',text:c[l]+cuenta,href,ctaLabel:c.cta[l]};
 },
});
