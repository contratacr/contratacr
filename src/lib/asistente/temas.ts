import {respuestaDelSitio,type TemaDelSitio} from '@/lib/asistente/sobre-el-sitio';
import {respuestaDeLoQuePide} from '@/lib/asistente/lo-que-pide';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import type {AsistenteReply} from '@/lib/asistente/respuesta';

/**
 * THE TOPICS OF WHAT IS THEIRS, AS DATA (25-Dec-2026, round 44): their request, account, documents, business, reservation, a complaint. One closed
 * list with the verified answer of each one, used by two readers:
 *   - the rules of lo-suyo.ts, when the message can only mean that;
 *   - the model, when they are not sure (ASISTENTE_TEMAS=on). It only CHOOSES an id, inside the question it is already asked (interpretar.ts); the
 *     answer is put here, by code. It writes nothing the person reads and it opens nothing.
 * No topic reads data of anybody: what changes with the account is only where the button goes. Every fact is on the screen it links to, in the
 * help center or in the terms. Pure.
 */
export type Respuesta=Extract<AsistenteReply,{kind:'answer'}>;
export type Quien={sesion:boolean;profesional:boolean};
type L='es'|'en';
type Destino={ruta:string;es:string;en:string};
type Texto={es:string;en:string;a?:Destino};
/** `sesion`, `profesional`: the same answer for who is signed in, or offers services, when it is another screen. */
type Ficha=Texto&{sesion?:Texto;profesional?:Texto};
const d=(ruta:string,es:string,en:string):Destino=>({ruta,es,en});
const CUENTA=d('/dashboard/profesional?tab=cuenta','Ir a mi cuenta','Open my account'),MIAS=d('/dashboard/profesional?tab=sent_projects','Ver mis solicitudes','See my requests'),SOPORTE=d('/soporte','Ir a soporte','Go to support'),PERFIL=d('/dashboard/profesional?tab=profile','Ir a mi perfil','Open my profile');

const RESPUESTAS={
 sin_avance:{es:'En Mis solicitudes, revise si le llegó alguna propuesta. Si no, toque "Editar" para dar más detalles o poner toda la provincia en vez de un cantón. También puede escribirles usted: dígame el servicio y la zona y le muestro opciones. Si ya no la necesita, la cierra en los tres puntos, con "Cerrar solicitud".',en:'In My requests, check whether a proposal arrived. If not, tap "Edit" to add details or choose the whole province instead of one canton. You can also write to them yourself: tell me the service and the area and I will show you options. If you no longer need it, close it from the three dots, with "Close request".',a:MIAS},
 escribales:{es:'Lo más rápido es que usted les escriba. Dígame qué servicio necesita y en qué zona, y le muestro a quién contactar. Su solicitud sigue en Mis solicitudes mientras tanto.',en:'The fastest way is to write to them yourself. Tell me the service you need and the area, and I will show you who to contact. Your request stays in My requests meanwhile.',a:MIAS},
 ver_solicitud:{es:'Está en Mis solicitudes: ahí ve las propuestas que le lleguen y puede editarla o cerrarla.',en:'It is in My requests: there you see the proposals you get, and you can edit it or close it.',a:MIAS},
 ya_consegui:{es:'Qué bueno. En Mis solicitudes, abra la suya: si fue con una de las propuestas, toque "Elegir a este profesional"; si fue por otro lado, toque los tres puntos y elija "Cerrar solicitud".',en:'Good to hear. In My requests, open yours: if it was one of the proposals, tap "Choose this professional"; if it was somewhere else, tap the three dots and choose "Close request".',a:MIAS},
 clave:{es:'Escriba su correo en esta página y le enviamos un enlace para poner una contraseña nueva. Si entró con Google o con Apple, use ese mismo botón: no necesita contraseña. No la escriba aquí.',en:'Enter your email on this page and we send you a link to set a new password. If you signed in with Google or Apple, use that same button: you do not need a password. Do not write it here.',a:{ruta:'/olvide-contrasena',es:'Recuperar contraseña',en:'Reset password'},
  sesion:{es:'Su contraseña se cambia en Cuenta y seguridad, en "Cambiar contraseña". Si no recuerda la actual, ahí mismo pide un enlace por correo. No la escriba aquí.',en:'You change your password in Account & security, under "Change password". If you do not remember the current one, you can ask for a link by email right there. Do not write it here.',a:CUENTA}},
 no_llega:{es:'Revise la carpeta de correo no deseado y que haya escrito el mismo correo con el que se registró. Si creó la cuenta con Google o con Apple, entre con ese botón: no usa contraseña. Si sigue sin llegarle, escriba a soporte.',en:'Check your spam folder and that you entered the same email you signed up with. If you created the account with Google or Apple, sign in with that button: it uses no password. If it still does not arrive, write to support.',a:SOPORTE},
 a_soporte:{es:'Si tampoco está en el correo no deseado, escriba a soporte con el correo que usa para entrar: ahí revisan su cuenta. No escriba su contraseña.',en:'If it is not in your spam folder either, write to support with the email you use to sign in: they look into your account there. Do not write your password.',a:SOPORTE},
 con_google:{es:'Entonces entre con el botón de Google o de Apple, el mismo que usó la primera vez: así no necesita contraseña.',en:'Then sign in with the Google or Apple button, the same one you used the first time: that way you need no password.',a:{ruta:'/login',es:'Iniciar sesión',en:'Sign in'},
  sesion:{es:'Si entra con Google o con Apple, no usa contraseña en ContrataCR: se administra en su cuenta de Google o de Apple.',en:'If you sign in with Google or Apple, you use no password on ContrataCR: it is managed in your Google or Apple account.',a:CUENTA}},
 no_recuerda:{es:'Escriba su correo en esta página y le enviamos un enlace para poner una contraseña nueva. Si entró con Google o con Apple, use ese mismo botón: no necesita contraseña. No la escriba aquí.',en:'Enter your email on this page and we send you a link to set a new password. If you signed in with Google or Apple, use that same button: you do not need a password. Do not write it here.',a:{ruta:'/olvide-contrasena',es:'Recuperar contraseña',en:'Reset password'},
  sesion:{es:'En "Cambiar contraseña", toque "No recuerdo mi contraseña actual" y le enviamos un enlace a su correo para poner una nueva.',en:'Under "Change password", tap "I don\'t remember my current password" and we send a link to your email to set a new one.',a:CUENTA}},
 que_se_borra:{es:'Sí: se borran su perfil, sus solicitudes, sus mensajes y sus fotos, y la cuenta no se puede recuperar. Las reseñas que dejó en páginas de negocios pueden seguir publicadas; si quiere que las quitemos, pídalo en soporte.',en:'Yes: your profile, your requests, your messages and your photos are removed, and the account cannot be recovered. Reviews you left on business pages may stay published; if you want them taken down, ask support.',a:CUENTA},
 resenas_al_borrar:{es:'Las reseñas que dejó en páginas de negocios pueden seguir publicadas, con el nombre que mostraban, después de eliminar la cuenta. Si quiere que las quitemos, pídalo en soporte.',en:'Reviews you left on business pages may stay published, with the name they showed, after you delete the account. If you want them taken down, ask support.',a:SOPORTE},
 resenas_mias:{es:'Sí: las reseñas de su perfil profesional se borran con él, y la cuenta no se puede recuperar. Si solo quiere una pausa, "Deshabilitar cuenta" oculta el perfil y lo conserva.',en:'Yes: the reviews on your professional profile are deleted with it, and the account cannot be recovered. If you only want a break, "Disable account" hides the profile and keeps it.',a:CUENTA},
 sin_vuelta:{es:'Una vez eliminada, la cuenta no se puede recuperar. Si tiene dudas, elija "Deshabilitar cuenta": su perfil queda oculto y se reactiva cuando vuelva a iniciar sesión.',en:'Once deleted, the account cannot be recovered. If you are not sure, choose "Disable account": your profile is hidden and comes back when you sign in again.',a:CUENTA},
 sin_entrar:{es:'Si no puede entrar, primero recupere la contraseña con "¿Olvidó su contraseña?" al iniciar sesión. Si tampoco puede, escriba a soporte y le ayudan con la cuenta.',en:'If you cannot sign in, first reset it with "Forgot your password?" when signing in. If that does not work either, write to support and they help you with the account.',a:SOPORTE},
 reclamo_quien:{es:'Abra el perfil de esa persona, toque los tres puntos y elija "Reportar": es confidencial y el equipo lo revisa. Si no encuentra el perfil, cuente en soporte quién fue, cuándo y qué pasó. Guarde los mensajes y el comprobante; si fue una estafa, puede denunciarla ante el OIJ.',en:'Open that person\'s profile, tap the three dots and choose "Report": it is confidential and the team reviews it. If you cannot find the profile, tell support who it was, when and what happened. Keep the messages and the proof of payment; if it was a scam, you can file a complaint with the OIJ (the judicial police).',a:SOPORTE},
 adelantado:{es:'Eso lo acuerda directamente con quien hace el trabajo. No pague todo por adelantado, y deje por escrito cuánto da, para qué y cuándo paga el resto. ContrataCR no recibe ni guarda el dinero.',en:'You agree that directly with whoever does the work. Do not pay everything up front, and put in writing how much you give, what for and when you pay the rest. ContrataCR does not take or hold the money.'},
 garantia:{es:'La garantía la da quien hace el trabajo y se acuerda directamente: pídala por escrito, con el plazo y lo que cubre. ContrataCR no garantiza el resultado.',en:'The warranty comes from whoever does the work and you agree it directly: ask for it in writing, with how long it lasts and what it covers. ContrataCR does not guarantee the result.'},
 seguro:{es:'ContrataCR no incluye un seguro ni comprueba si cada quien tiene. Antes de contratar, pregúntele si tiene seguro, pídale el comprobante y acuerden por escrito quién responde si pasa algo.',en:'ContrataCR does not include insurance or check whether each one has it. Before hiring, ask if they are insured, ask to see the proof, and agree in writing who is responsible if something happens.'},
 contrato:{es:'El acuerdo es directamente entre usted y quien hace el trabajo; ContrataCR no hace el contrato. Déjelo por escrito: qué incluye, el precio, los plazos y cómo se paga.',en:'The agreement is directly between you and whoever does the work; ContrataCR does not make the contract. Put it in writing: what it includes, the price, the dates and how it is paid.'},
 de_cual:{es:'¿De cuál quiere saber más? Toque un nombre de la lista o dígame "el primero".',en:'Which one would you like to know more about? Tap a name on the list or tell me "the first one".'},
 // Round 44.
 solo_uno:{es:'Pueden llegar más: le avisamos con cada propuesta y no tiene que aceptar la primera. Para recibir más, en Mis solicitudes toque "Editar" y agregue detalles o ponga toda la provincia. También puede escribirles usted: dígame el servicio y la zona.',en:'More may arrive: we notify you of each proposal and you do not have to accept the first one. To get more, in My requests tap "Edit" and add details or choose the whole province. You can also write to them yourself: tell me the service and the area.',a:MIAS},
 aparato_nuevo:{es:'Su cuenta no depende del teléfono: entre con el mismo correo, o con el mismo botón de Google o de Apple. Si no recuerda la contraseña, toque "¿Olvidó su contraseña?" en esa pantalla. Si no recuerda el correo o ya no lo tiene, escriba a soporte.',en:'Your account does not depend on the phone: sign in with the same email, or with the same Google or Apple button. If you do not remember the password, tap "Forgot your password?" on that screen. If you do not remember the email or no longer have it, write to support.',a:d('/login','Iniciar sesión','Sign in'),
  sesion:{es:'Aquí ya entró en su cuenta. En el otro aparato, entre con el mismo correo, o con el mismo botón de Google o de Apple. Si cambió de número, corríjalo en Mi perfil, en "Contacto".',en:'You are already signed in here. On the other device, use the same email, or the same Google or Apple button. If your number changed, correct it in My profile, under "Contact".',a:PERFIL}},
 cambiar_datos:{es:'Su nombre, su foto y su teléfono se cambian en Mi perfil, en "Datos básicos" o "Contacto". El correo y la contraseña, en Cuenta y seguridad. Si entra con Google o con Apple, el correo se cambia en esa cuenta.',en:'You change your name, photo and phone in My profile, in your basic info or "Contact". The email and the password, in Account & security. If you sign in with Google or Apple, the email is changed in that account.',a:PERFIL},
 mal_trabajo:{es:'Escríbale qué quedó mal o sin terminar, con fotos, y pídale una fecha para corregirlo. ContrataCR no hace el trabajo ni garantiza el resultado. Puede dejar una reseña en su perfil y, si no responde, reportarlo en los tres puntos. Si busca a otra persona, dígame el servicio y la zona.',en:'Write to them saying what is wrong or unfinished, with photos, and ask for a date to fix it. ContrataCR does not do the work or guarantee the result. You can leave a review on their profile and, if they do not answer, report it from the three dots. If you want somebody else, tell me the service and the area.',a:SOPORTE},
 resena_en_mi_perfil:{es:'Si es falsa u ofensiva, toque "Reportar reseña" debajo de ella y el equipo la revisa. Usted no puede borrarla, pero sí responderla. No quitamos una reseña solo porque sea negativa.',en:'If it is fake or offensive, tap "Report review" under it and the team reviews it. You cannot delete it, but you can reply. We never remove a review just because it is negative.',a:d('/pautas-de-resenas','Ver las pautas de reseñas','See the review guidelines')},
 negocio_mio:{es:'Si ya administra el negocio, corrija el horario, las fotos y los datos de contacto en Mi negocio. Si todavía no, en la página del negocio elija la opción para reclamarlo: es gratis. El nombre y la ubicación se corrigen con "Sugerir un cambio" en esa página.',en:'If you already manage the business, correct the hours, photos and contact details in My business. If not yet, choose the option to claim it on the page of the business: it is free. The name and the location are corrected with "Suggest an edit" on that page.',a:d('/dashboard/negocio','Abrir Mi negocio','Open My business')},
 negocio_ajeno:{es:'Gracias por avisar. En la página de ese negocio, abra los tres puntos, toque "Sugerir un cambio" y díganos qué está mal o si ya cerró. Lo revisamos antes de actualizarlo.',en:'Thank you for telling us. On the page of that business, open the three dots, tap "Suggest an edit" and tell us what is wrong or if it closed. We review it before updating it.',a:d('/buscar','Buscar el negocio','Find the business')},
 moneda:{es:'En Cotizaciones los precios se escriben en colones. Si su cliente paga en dólares, puede poner el equivalente en "Nota".',en:'In Quotes the prices are entered in colones. If your client pays in dollars, you can put the equivalent under "Note".',a:d('/cotizar','Ir a Cotizaciones','Open Quotes')},
 revisamos:{es:'No comprobamos antecedentes, licencias ni la calidad del trabajo. El sello Verificado indica que cotejamos los datos de identificación de la cuenta. Antes de contratar, lea las reseñas, acuerde el precio por escrito y no pague todo por adelantado.',en:'We do not check criminal records, licenses or the quality of the work. The Verified badge means we checked the ID details of the account. Before hiring, read the reviews, agree the price in writing and do not pay everything up front.',a:d('/ayuda','Ver la ayuda','See the help center')},
 no_se_vende:{es:'En ContrataCR no se publican carros ni casas en venta: aquí se encuentran servicios, negocios y empleos. Para vender una propiedad, puede buscar a alguien de bienes raíces.',en:'Cars and houses for sale are not listed on ContrataCR: here you find services, businesses and jobs. To sell a property, you can look for a real estate agent.',a:d('/servicios','Ver los servicios','See the services')},
 empleo_sin_postulantes:{es:'Si su cuenta no ofrece servicios, revisamos el empleo antes de mostrarlo. Si ya está publicado, edítelo y aclare el puesto, los requisitos, el horario y la zona. Las postulaciones le llegan a su panel. Si algo no calza, escriba a soporte.',en:'If your account does not offer services, we review the job before showing it. If it is already published, edit it and make the position, requirements, hours and area clear. Applications arrive in your panel. If something is not right, write to support.',a:SOPORTE,
  profesional:{es:'En Mis empleos vea si sigue publicado. Toque "Editar" y aclare el puesto, los requisitos, el horario y la zona. Las postulaciones le llegan ahí mismo.',en:'In My jobs, check that it is still published. Tap "Edit" and make the position, requirements, hours and area clear. Applications arrive right there.',a:d('/dashboard/profesional?tab=jobs','Ver mis empleos','See my jobs')}},
} satisfies Record<string,Ficha>;
export type Clave=keyof typeof RESPUESTAS;
/** The answer of one key, for that account. */
export function lo(clave:Clave,l:L,q:Quien):Respuesta{
 const f:Ficha=RESPUESTAS[clave],x=q.profesional&&f.profesional||q.sesion&&f.sesion||f;
 return {kind:'answer',text:x[l],...(x.a?{href:`${prefijoDeIdioma(l)}${x.a.ruta}`,ctaLabel:x.a[l]}:{})};
}

export type Documento='cotizacion'|'cv'|'carta';
export type DelDocumento='mandar'|'descargar'|'guardada'|'cambiar'|'gratis'|'cuenta'|'abrir';
export function delDocumento(d:Documento,que:DelDocumento,l:'es'|'en',q:Quien):Respuesta{
 const en=l==='en',p=prefijoDeIdioma(l),nuevo=que==='gratis'||que==='cuenta'||que==='descargar'||que==='mandar'||que==='abrir';
 const ruta=d==='cotizacion'?que==='guardada'&&q.profesional?'/dashboard/profesional?tab=quotes':'/cotizar':d==='cv'?nuevo?'/dashboard/profesional?tab=cv&nuevo=1':'/dashboard/profesional?tab=cv':nuevo?'/dashboard/profesional?tab=carta&nuevo=1':'/dashboard/profesional?tab=carta';
 const cta=d==='cotizacion'?en?'Open Quotes':'Ir a Cotizaciones':d==='cv'?en?'Open my resume':'Ir a mi currículum':en?'Open my letter':'Ir a mi carta';
 const perfil=q.profesional?'':en?' Saving it needs a professional profile, which is free.':' Para guardarla necesita un perfil profesional, que es gratis.',cuenta=q.sesion?'':en?' You need an account; it is free.':' Necesita una cuenta; es gratis.';
 const t:Record<Documento,Record<DelDocumento,[string,string]>>={
  cotizacion:{
   mandar:[`La envía usted: al terminarla en Cotizaciones, descárguela en PDF y mándela por WhatsApp o por correo; en el teléfono también sale "Compartir". Al cliente no le llega sola.${perfil}`,`You send it: when you finish it in Quotes, download the PDF and send it by WhatsApp or email; on a phone there is also a "Share" button. It does not reach the client by itself.${perfil}`],
   descargar:[`Sí: al terminarla en Cotizaciones, toque "Descargar PDF".${perfil}`,`Yes: when you finish it in Quotes, tap "Download PDF".${perfil}`],
   guardada:[`Queda en Cotizaciones, en su panel.${perfil}`,`It stays in Quotes, in your panel.${perfil}`],
   cambiar:['Antes de crearla en Cotizaciones puede corregir lo que quiera. Si ya la creó, ábrala y use "Duplicar y editar".','Before you create it in Quotes you can correct anything. If you already created it, open it and use "Duplicate and edit".'],
   gratis:[`Sí, hacer cotizaciones en Cotizaciones es gratis.${perfil}`,`Yes, making quotes in Quotes is free.${perfil}`],
   cuenta:['Puede llenarla sin cuenta en Cotizaciones. Para guardarla y enviarla necesita un perfil profesional, que es gratis.','You can fill it in without an account in Quotes. To save it and send it you need a professional profile, which is free.'],
   abrir:['En Cotizaciones escribe el cliente, los trabajos y los precios, y la revisa antes de crearla.','In Quotes you enter the client, the work and the prices, and review it before creating it.'],
  },
  cv:{
   mandar:[`Al terminarlo en Currículum, descárguelo en PDF y adjúntelo al correo o al WhatsApp. Si el empleo está en ContrataCR, lo elige al tocar "Postularme".${cuenta}`,`When you finish it in Resume, download the PDF and attach it to an email or a WhatsApp message. If the job is on ContrataCR, you choose it when you tap "Apply".${cuenta}`],
   descargar:[`Al terminarlo en Currículum, toque "Descargar PDF".${cuenta}`,`When you finish it in Resume, tap "Download PDF".${cuenta}`],
   guardada:[`Queda en su cuenta, en Currículum.${cuenta}`,`It stays in your account, in Resume.${cuenta}`],
   cambiar:[`Sí. Queda en su cuenta, en Currículum: ábralo y cámbielo cuando quiera.${cuenta}`,`Yes. It stays in your account, in Resume: open it and change it whenever you want.${cuenta}`],
   gratis:[`Sí, hacer su Currículum aquí es gratis.${cuenta}`,`Yes, making your resume here is free.${cuenta}`],
   cuenta:['Sí, para guardar su Currículum necesita una cuenta. Es gratis.','Yes, to save your resume you need an account. It is free.'],
   abrir:[`En Currículum lo llena paso a paso o sube uno que ya tenga.${cuenta}`,`In Resume you fill it in step by step or upload one you have.${cuenta}`],
  },
  carta:{
   mandar:[`Al terminar su carta, descárguela en PDF y adjúntela al correo o al WhatsApp. Si el empleo está en ContrataCR, la agrega al tocar "Postularme".${cuenta}`,`When you finish your letter, download the PDF and attach it to an email or a WhatsApp message. If the job is on ContrataCR, you add it when you tap "Apply".${cuenta}`],
   descargar:[`Al terminar su carta, toque "Descargar PDF".${cuenta}`,`When you finish your letter, tap "Download PDF".${cuenta}`],
   guardada:[`Queda en su cuenta, en Carta de presentación.${cuenta}`,`It stays in your account, in Cover letter.${cuenta}`],
   cambiar:[`Sí. Su carta queda en su cuenta: ábrala y cámbiela cuando quiera.${cuenta}`,`Yes. Your letter stays in your account: open it and change it whenever you want.${cuenta}`],
   gratis:[`Sí, hacer su carta aquí es gratis.${cuenta}`,`Yes, making your letter here is free.${cuenta}`],
   cuenta:['Sí, para guardar su carta necesita una cuenta. Es gratis.','Yes, to save your letter you need an account. It is free.'],
   abrir:[`En Carta de presentación la llena paso a paso.${cuenta}`,`In Cover letter you fill it in step by step.${cuenta}`],
  },
 };
 return {kind:'answer',text:t[d][que][en?1:0],href:`${p}${ruta}`,ctaLabel:cta};
}

/** Where the answer of a topic is: here, in sobre-el-sitio.ts, in a document or in the reservations. */
type De={lo:Clave}|{sitio:Exclude<TemaDelSitio,'negocio'>}|{doc:Documento;que:DelDocumento}|{reserva:true};
export type Tema={id:string;/** Topics that go together: after the answer of one, the others are near. */grupo:string;/** When it is that, one line. */cuando:string;/** What it is not, one line. */no?:string;de:De;/** Beginnings of words that bring it near: one of each side. */pistas:[string,string]};
const PUBLICO='solicitud solisitud request publik publico publicado puse pedi$ pedido subi$ subido hice anuncio propuesta posted posting post$ put$ up$ job$ trabajo listing',MI_CUENTA='cuenta account perfil profile sesion login log$ sign entrar entro entraba entra$ ingres meter app pagina',HECHO='trabajo contrat hired worker contractor senor senora muchach maestro guy he$ she$ dejo dejaron dejar hizo hicieron pinto instal arregl repar quedo left did$',NEGOCIO='negocio local$ soda restaurant tienda pulperia farmacia ferreteria salon taller hotel cafe bar$ clinica super business shop store clinic pharmacy place panaderia barberia gimnasio',COTIZA='cotiza cotisa proforma presupuesto quote estimate',RESENA='resena review estrell star$ stars$ califica comentario comment opinion rating',MAL='mal$ mala$ malo$ peor horrible feo descontent manch torcid inconclus terminar termino bad$ worse awful terrible poor';
/** The order is also the one they fill the question with: what is asked the most goes first. */
export const TEMAS:readonly Tema[]=[
 {id:'sol_nadie',grupo:'solicitud',cuando:'publicó una solicitud aquí y nadie responde',no:'lo pidió en otro sitio',de:{lo:'sin_avance'},pistas:[PUBLICO,'nadie ningun nada nobody no$ not$ zero none nothing still waiting esper respond contest escri ofrec ofres mensaje dias semana repl bid paso que$ oferta']},
 {id:'sol_uno',grupo:'solicitud',cuando:'a su solicitud respondió uno solo, o pocos',de:{lo:'solo_uno'},pistas:['solo$ sola$ un$ uno una$ apenas pocos only just$ one$ single','escri propuesta precio oferta mando llego respond contest sent price offer bid proposal repl']},
 {id:'sol_editar',grupo:'solicitud',cuando:'corregir o agregar algo a su solicitud',de:{sitio:'editar_solicitud'},pistas:[PUBLICO,'edit cambi corre corri equivoc ekivok agreg mal$ falt olvid foto wrong add$ change fix$ typed mistake photo picture forgot era$ eran$']},
 {id:'sol_cerrar',grupo:'solicitud',cuando:'quitar su solicitud, ya no la quiere',no:'cancelar una cita o una mesa',de:{sitio:'cerrar'},pistas:[PUBLICO,'quit cerr borr elimin cancel baj arrepen ya$ sigan down$ remove delete close anymore']},
 {id:'sol_ya',grupo:'solicitud',cuando:'ya consiguió quién y no sabe qué hacer con su solicitud',de:{lo:'ya_consegui'},pistas:[PUBLICO,'ya$ consegui encontre contrate hizo hicieron already found hired did$ done']},
 {id:'sol_ver',grupo:'solicitud',cuando:'dónde está su solicitud o cómo va',de:{lo:'ver_solicitud'},pistas:[PUBLICO,'donde ver$ veo encuentr aparec aparez quedo paso where see$ find$ status show']},
 {id:'sol_elegir',grupo:'solicitud',cuando:'aceptar o escoger una propuesta que recibió',de:{sitio:'elegir'},pistas:['propuesta oferta offer proposal bid$ bids$ precios solicitud request','elij elegir escog escoj acept digo si$ gusto choose pick$ accept yes like']},
 {id:'sol_otra_vez',grupo:'solicitud',cuando:'volver a publicar una solicitud suya que se cerró',de:{sitio:'republicar'},pistas:[PUBLICO,'volver vuelv nuevo otra$ again repost reopen reabr']},
 {id:'sol_quien_ve',grupo:'solicitud',cuando:'quién ve su solicitud',de:{sitio:'quien_la_ve'},pistas:[PUBLICO,'ver$ ven$ ve$ vea mundo todos see$ sees visible everyone who$']},
 {id:'clave',grupo:'cuenta',cuando:'no puede entrar a su cuenta de aquí; contraseña',no:'clave de wifi, banco o cerradura',de:{lo:'clave'},pistas:[MI_CUENTA+' contrasen clave$ password datos details','no$ olvid acuerdo recuerdo incorrect contrasen clave$ password wrong cant$ cannot forgot mal$']},
 {id:'cel_nuevo',grupo:'cuenta',cuando:'cambió o perdió el teléfono o número y no puede entrar a su cuenta',no:'reparar un teléfono',de:{lo:'aparato_nuevo'},pistas:['cel$ celular telefono numero aparato compu phone number device computer','cambi nuevo nueva otro perdi rob new$ changed lost stolen entrar meter ingres account cuenta perfil log$']},
 {id:'correo_no_llega',grupo:'cuenta',cuando:'no le llega el correo o el código para entrar',no:'un paquete',de:{lo:'no_llega'},pistas:['correo codigo email mail$ code$ enlace link$ recuperar reset','no$ nunca never lleg apare espera waiting didnt doesnt still nada show$ showed arriv']},
 {id:'correo_olvidado',grupo:'cuenta',cuando:'no recuerda con qué correo se registró',de:{sitio:'correo_olvidado'},pistas:['correo email gmail hotmail cuenta','cual acuerdo recuerdo olvid registr nose se$ which remember forgot signed']},
 {id:'cambiar_datos',grupo:'cuenta',cuando:'cambiar su nombre, foto, correo o teléfono en su cuenta',no:'trámites de cédula',de:{lo:'cambiar_datos'},pistas:['nombre apellido correo telefono numero foto datos name email phone photo','cambi perfil cuenta mal$ corregir corrij actualiz otro profile account change wrong misspell update']},
 {id:'menos_correos',grupo:'cuenta',cuando:'dejar de recibir correos o avisos',no:'oficina de correos',de:{sitio:'menos_correos'},pistas:['correos correo email emails mails notificac avisos novedades spam bandeja publicidad','dej no$ para$ paro parar quit desuscrib stop$ unsubscribe many$ tantos much less recib mand llen']},
 {id:'borrar_cuenta',grupo:'cuenta',cuando:'eliminar su cuenta o sus datos',de:{sitio:'eliminar_cuenta'},pistas:['cuenta perfil datos usuario account profile data$ registro todo$ esto$','borr elimin cerrar quit salg salir baja usar delete remove close wipe out$ leave']},
 {id:'mi_telefono',grupo:'cuenta',cuando:'quién ve su número o cómo ocultarlo',de:{sitio:'mi_telefono'},pistas:['numero telefono whatsapp cel$ number phone','ver$ ven$ vea ocult quit publico llam privad hide see$ show public private calling']},
 {id:'otro_aparato',grupo:'cuenta',cuando:'lo que guardó en un aparato no sale en otro',de:{sitio:'otro_aparato'},pistas:['cel$ celular compu tele aparato phone computer laptop device','guard sale$ apare hice saved show$ made']},
 {id:'mensajes',grupo:'cuenta',cuando:'dónde están sus conversaciones',de:{sitio:'mensajes'},pistas:['mensaj chat conversac messages inbox','donde ver$ veo encuentr where see$ find$']},
 {id:'favoritos',grupo:'cuenta',cuando:'dónde quedó lo que guardó en favoritos',de:{sitio:'favoritos'},pistas:['corazon favorit guard heart saved favorite','donde ver$ veo encuentr quedo where see$ find$ go$']},
 {id:'mal_trabajo',grupo:'queja',cuando:'a quien contrató le quedó mal el trabajo o no volvió, y no pide a otro',no:'un aparato dañado sin que nadie lo tocara',de:{lo:'mal_trabajo'},pistas:[HECHO,MAL+' medio$ medias volvio volvieron volver back$ halfway unfinished finish levant desprend responde']},
 {id:'se_fue_plata',grupo:'queja',cuando:'le pagó a alguien que no cumplió o desapareció',no:'estafa del banco o la tarjeta',de:{sitio:'no_llego_y_cobro'},pistas:['pague deposit sinpe adelant plata mitad dinero paid$ money half$ transfer','no$ nunca desapare bloque aparec never blocked gone disappear vanish contest estaf scam']},
 {id:'no_contesta',grupo:'queja',cuando:'le escribió a un profesional y no contesta',de:{sitio:'no_contesta'},pistas:['escribi llame mande messaged texted called wrote contacted','no$ nadie visto$ contest respond ghost answer repl nothing never']},
 {id:'reportar',grupo:'queja',cuando:'denunciar un perfil',de:{sitio:'reportar'},pistas:['report denunci quejar queja complain','perfil profile persona someone tipo senor guy']},
 {id:'usan_lo_mio',grupo:'queja',cuando:'otro perfil usa sus fotos o su nombre',de:{sitio:'usa_lo_mio'},pistas:['fotos foto nombre photos pictures name identidad','mis$ mi$ my$ copi rob usa$ usan using stole perfil profile']},
 {id:'resena_falsa',grupo:'queja',cuando:'le dejaron a él una reseña mala o falsa',de:{lo:'resena_en_mi_perfil'},pistas:[RESENA,'fals mentir mal$ mala$ malas una$ one$ fake bad$ never nunca me$ mi$ injust competen']},
 {id:'resena_mia',grupo:'queja',cuando:'cambiar o borrar una reseña que él escribió',de:{sitio:'resena_editar'},pistas:[RESENA,'cambi edit borr quit escribi puse deje change delete remove wrote left']},
 {id:'resena_dejar',grupo:'queja',cuando:'calificar a quien le trabajó',de:{sitio:'resena_dejar'},pistas:[RESENA,'dej pon pong donde como$ dar$ doy leave how$ where give']},
 {id:'neg_mio',grupo:'negocio',cuando:'SU negocio sale aquí con un dato malo',no:'crear o diseñar algo para su negocio',de:{lo:'negocio_mio'},pistas:['mi$ mis$ nuestr my$ our$','sale$ sales$ apare horario cierra abre$ telefono direccion distrito viejo wrong shows hours closing address mal$ equivoc']},
 {id:'neg_ajeno',grupo:'negocio',cuando:'un negocio AJENO sale con datos malos o ya cerró',no:'pregunta a qué hora abre',de:{lo:'negocio_ajeno'},pistas:[NEGOCIO,'cerro serro cerrad existe equivoc mal$ sale$ otra$ closed wrong anymore belongs exist numero']},
 {id:'cot_donde',grupo:'documento',cuando:'dónde quedó la cotización que hizo aquí',de:{doc:'cotizacion',que:'guardada'},pistas:[COTIZA,'donde parte veo ver$ encuentr guard quedo apare where find$ see$ saved go$']},
 {id:'cot_editar',grupo:'documento',cuando:'corregir una cotización que ya hizo',de:{doc:'cotizacion',que:'cambiar'},pistas:[COTIZA,'edit cambi corre corri mal$ equivoc olvid falt wrong change fix$ mistake forgot']},
 {id:'cot_moneda',grupo:'documento',cuando:'su cotización en dólares o colones',no:'cambiar dinero',de:{lo:'moneda'},pistas:[COTIZA,'dolar colones moneda dollar currency usd$ gringo']},
 {id:'cot_mandar',grupo:'documento',cuando:'enviar o descargar la cotización que hizo',no:'que le coticen a él',de:{doc:'cotizacion',que:'mandar'},pistas:[COTIZA,'mand envi pas$ paso descarg baj pdf imprim compart send share download print']},
 {id:'cv_bajar',grupo:'documento',cuando:'descargar o enviar el currículum o carta que hizo aquí',de:{doc:'cv',que:'descargar'},pistas:['curric cv$ resume hoja$ carta letter','descarg baj pdf imprim mand saco download print file$ send termin finish']},
 {id:'cv_donde',grupo:'documento',cuando:'dónde quedó su currículum o cómo cambiarlo',de:{doc:'cv',que:'cambiar'},pistas:['curric cv$ resume hoja$','donde guard quedo edit cambi corre where saved find$ change']},
 {id:'reserva',grupo:'reserva',cuando:'cancelar, cambiar o ver una reserva de mesa que ya hizo',no:'reservar por primera vez',de:{reserva:true},pistas:['reserv mesa aparte booked booking table reservation','cancel no$ llego cambi aviso donde ya$ cant$ late change move see$']},
 {id:'adelanto',grupo:'pago',cuando:'si paga antes o da adelanto a quien le trabaja',no:'préstamos',de:{lo:'adelantado'},pistas:['adelant antes$ mitad 50$ anticip deposit upfront before half$ advance','pag pide piden cobr plata dinero dar$ money pay$ paying wants empezar start']},
 {id:'pago',grupo:'pago',cuando:'a quién o cómo se le paga el trabajo contratado aquí',no:'pagar recibos o impuestos',de:{sitio:'pago'},pistas:['pago$ pagar paga$ pay$ payment sinpe tarjeta','ustedes quien como$ aqui you$ here app how$ who$ worker muchach']},
 {id:'garantia',grupo:'pago',cuando:'quién responde si el trabajo falla después',de:{lo:'garantia'},pistas:['garanti warrant guarant cubre$ responde responsab covers liable','dan$ da$ si$ quien mal$ despues trabajo falla dan if$ who$ wrong later work']},
 {id:'revisan',grupo:'pago',cuando:'si ContrataCR investiga o verifica a los profesionales',no:'contratar un investigador',de:{lo:'revisamos'},pistas:['ustedes investig verific revisan ladron antecedent confia seguro you$ check vet$ background trust safe','gente persona ellos profesional senor viene casa quien sale$ people pros workers them$ guys listing before']},
 {id:'vender',grupo:'otro',cuando:'publicar un carro, casa o cosa suya para vender aquí',no:'buscar quien se la venda (corredor)',de:{lo:'no_se_vende'},pistas:['vend venta sell selling sale$ anunci','carro casa casita lote finca moto apartament aqui aca pagina app car$ house truck condo lot$ here site']},
 {id:'empleo_nadie',grupo:'otro',cuando:'publicó un empleo y nadie se postula',no:'él busca empleo',de:{lo:'empleo_sin_postulantes'},pistas:['empleo puesto vacante job$ opening vacancy position','nadie aplic postul apunt nobody applicants applied no$ one$']},
];
const POR_ID=new Map(TEMAS.map(t=>[t.id,t]));

/** Off unless ASISTENTE_TEMAS=on. With it off the question to the model is, letter by letter, the one of before. */
export const conTemas=()=>process.env.ASISTENTE_TEMAS?.trim()==='on';

/** As it sounds, so «serro», «presio» and «kitar» are the words they mean. The clues are written normally and go through the same. */
const suena=(t:string)=>t.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').replace(/ch/g,'x').replace(/qu(?=[ei])/g,'k').replace(/c(?=[ei])/g,'s').replace(/z/g,'s').replace(/[cq]/g,'k').replace(/h/g,'').replace(/v/g,'b').replace(/ll/g,'y').replace(/([a-z])\1/g,'$1').trim();
const inicios=(x:string)=>new RegExp(`(?:^| )(?:${x.split(' ').map(w=>w.endsWith('$')?`${suena(w)}(?![^ ])`:suena(w)).join('|')})`,'g');
let pistas:{t:Tema;a:RegExp;b:RegExp}[]|null=null;
/** Which group the last answer was of, by how it starts. */
let grupos:Map<string,string>|null=null;
const cuantas=(t:string,r:RegExp)=>new Set([...t.matchAll(r)].map(m=>m.index)).size;
/** The topics the message could be, the nearest first. Only decides which ones are asked about, never which one it is. */
export function temasCercanos(text:string,dichos:readonly string[]=[]):Tema[]{
 const t=suena(text);if(!t)return [];
 pistas??=TEMAS.map(x=>({t:x,a:inicios(x.pistas[0]),b:inicios(x.pistas[1])}));
 grupos??=new Map(TEMAS.flatMap(x=>[false,true].flatMap(sesion=>(['es','en'] as const).map(l=>[respuestaDelTema(x.id,l,{sesion,profesional:sesion})!.text.slice(0,60),x.grupo] as const))));
 const grupo=grupos.get((dichos.at(-1)??'').slice(0,60));
 return pistas.map(({t:x,a,b},i)=>{const n=cuantas(t,a),m=cuantas(t,b);return {x,i,p:(n&&m?n+m:0)+(x.grupo===grupo?1:0)};}).filter(y=>y.p>0).sort((u,v)=>v.p-u.p||u.i-v.i).map(y=>y.x);
}
/** What the list may add to the question, in letters: about 450 tokens. */
const LETRAS=1_500;
const linea=(t:Tema)=>`\n${t.id}: ${t.cuando}${t.no?` (no: ${t.no})`:''}`;
/** The ones that are asked, up to that size: the near ones, the rest of their groups and then the others. With only one on the list it would be
 *  chosen for not having where to go, and the near ones come from loose words. */
export function temasQueCaben(cercanos:readonly Tema[]):Tema[]{
 const van:Tema[]=[],grupos=new Set(cercanos.map(t=>t.grupo)),orden=[...cercanos,...TEMAS.filter(t=>grupos.has(t.grupo)),...TEMAS];let n=0;
 for(const t of new Set(orden)){const k=linea(t).length;if(n+k>LETRAS)break;n+=k;van.push(t);}
 return van;
}
export const DE_LO_SUYO='de_lo_suyo';
/** What is added to the question the model already gets, at the end, so the beginning stays in its cache. */
export const preguntaDeTemas=(temas:readonly Tema[])=>`
- ${DE_LO_SUYO}: habla de algo que YA hizo o tiene en ContrataCR, o de lo que le pasó con alguien que contrató, y es uno de estos temas. En "fijo", el id exacto; si ninguno calza, "ninguno" y otra acción. Si pide a alguien que haga un trabajo, es buscar aunque cuente lo que pasó.${temas.map(linea).join('')}`;
/** The id, only if it is one of those that were asked. Anything else (invented, a sentence, a link) is null. */
export const temaValido=(crudo:unknown,temas:readonly Tema[]):string|null=>typeof crudo==='string'&&temas.some(t=>t.id===crudo.trim())?crudo.trim():null;

/** The verified answer of a topic. null = there is no such topic. */
export function respuestaDelTema(id:string,l:L,q:Quien):Respuesta|null{
 const de=POR_ID.get(id)?.de;if(!de)return null;
 if('lo' in de)return lo(de.lo,l,q);
 if('sitio' in de)return respuestaDelSitio(de.sitio,l);
 if('doc' in de)return delDocumento(de.doc,de.que,l,q);
 return respuestaDeLoQuePide({tipo:'mi_reserva'},l,{label:'',text:''});
}
