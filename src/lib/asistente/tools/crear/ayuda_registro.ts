import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {l,prefijo} from '@/lib/asistente/tools/crear/_comun';

/**
 * Ayuda para entrar a ContrataCR. No guarda nada. Sigue el registro único (docs/features/registro-unico.md, 2026-12-16):
 * /registro pregunta «Busco servicios» (→ /registro/cliente) u «Ofrezco servicios» (→ /registro/profesional, con el campo
 * opcional «Nombre comercial o de su negocio» que busca el negocio en el directorio y lleva al reclamo al terminar;
 * ?negocio=1 enfoca ese campo). No hay registro aparte de negocio.
 */
const TEMAS=['elegir','registrarse_cliente','registrarse_profesional','registrar_negocio','negocio_requisitos','negocio_reclamar','negocio_menu','negocio_costo','negocio_sin_local','negocio_ingles','negocio_salir','iniciar_sesion','recuperar_contrasena'] as const;

export default defineTool({
 name:'ayuda_registro',
 group:'crear',
 description:'Explicar cómo crear una cuenta («Busco servicios» para contratar u «Ofrezco servicios» para trabajar o registrar un negocio), iniciar sesión o recuperar la contraseña, y llevar al paso correcto.',
 parameters:params({
  tema:{description:'Qué necesita. elegir = no sabe qué cuenta crear.',enum:TEMAS},
  negocio:'Nombre del negocio si quiere registrar o reclamar un negocio; texto vacío si no.',
 },['negocio']),
 input:z.object({tema:textoObligatorio(40).pipe(z.enum(TEMAS)),negocio:texto(120)}),
 auth:'public',
 write:false,
 status:'live',
 backedBy:'src/app/[locale]/registro (registro único), /login, /olvide-contrasena',
 async propose(i,ctx){
  const p=prefijo(ctx);
  const conSesion=!!ctx.user;
  if(i.tema==='iniciar_sesion'){
   if(conSesion)return {kind:'answer',text:l(ctx,'Ya tiene la sesión abierta.','You are already signed in.'),href:`${p}/dashboard/profesional`,ctaLabel:l(ctx,'Ir a Mi panel','Go to My panel')};
   return {kind:'answer',text:l(ctx,'Puede entrar con su correo y contraseña, o con Google o Apple si se registró así.','You can sign in with your email and password, or with Google or Apple if you registered that way.'),href:`${p}/login`,ctaLabel:l(ctx,'Iniciar sesión','Sign in')};
  }
  if(i.tema==='recuperar_contrasena')return {kind:'answer',text:l(ctx,'Escriba el correo de su cuenta y le enviaremos un enlace para crear una contraseña nueva. Si no lo ve, revise la carpeta de correo no deseado.','Enter the email of your account and we will send you a link to create a new password. If you do not see it, check your spam folder.'),href:`${p}/olvide-contrasena`,ctaLabel:l(ctx,'Recuperar contraseña','Reset password')};
  // An owner: how the business gets listed, free, and then only the steps that are left.
  if(i.tema.startsWith('negocio')||i.tema==='registrar_negocio'){
   const paso=(tema:string,es:string,en:string)=>({label:l(ctx,es,en),text:l(ctx,es,en),clave:`negocio:${tema}`}),abrir={href:`${p}/registro/profesional?negocio=1`,ctaLabel:l(ctx,'Registrar mi negocio','Register my business')};
   const pasos=[paso('negocio_requisitos','¿Qué necesito para registrarlo?','What do I need to register it?'),paso('negocio_reclamar','¿Y si mi negocio ya aparece?','What if my business is already listed?')];
   const texto={registrar_negocio:l(ctx,'Puede poner su negocio en ContrataCR gratis. Toque "Registrar mi negocio" y escriba el nombre: si ya aparece en el directorio, lo elige y lo reclama; si no, completa sus datos, zona y contacto.','You can list your business on ContrataCR for free. Tap "Register my business" and type its name: if it is already in the directory, pick it and claim it; if not, fill in your details, area and contact.'),
    negocio_requisitos:l(ctx,'Para empezar bastan su correo, el nombre del negocio, qué ofrece, la zona y un teléfono o WhatsApp para que le contacten. Las fotos y el horario los puede agregar después. Es gratis.','To start you only need your email, the name of the business, what it offers, the area and a phone or WhatsApp so people can reach you. You can add photos and hours later. It is free.'),
    negocio_reclamar:l(ctx,'Si su negocio ya aparece, abra su página y toque "Reclamar este negocio". Es gratis; se le pide una prueba de que es suyo, por ejemplo un código al correo del negocio. Si otra persona ya lo administra y no debería, escriba a soporte para que lo revisen.','If your business is already listed, open its page and tap "Claim this business". It is free; you are asked for proof that it is yours, for example a code sent to the business email. If someone else manages it and should not, write to support so it can be reviewed.'),
    negocio_menu:l(ctx,'El menú, las fotos y el horario se cambian cuando el negocio ya está a su nombre: primero lo registra o lo reclama, y después los edita desde Mi panel. Si no encuentra dónde, escriba a soporte y le ayudan.','The menu, photos and hours can be changed once the business is yours: first register or claim it, and then edit them from My panel. If you cannot find where, write to support and they will help.'),
    negocio_costo:l(ctx,'No cuesta nada: registrar el negocio y aparecer en las búsquedas es gratis, y ContrataCR no cobra comisión por los clientes que le escriban.','It costs nothing: listing the business and showing up in searches is free, and ContrataCR takes no commission from the clients who write to you.'),
    negocio_sin_local:l(ctx,'No hace falta un local. Al registrarse indica las zonas donde atiende y sale en las búsquedas de esos lugares.','You do not need a fixed place. When you sign up you choose the areas where you work, and you show up in searches for those places.'),
    negocio_salir:l(ctx,'Puede salirse cuando quiera, sin costo: en su panel, en Cuenta y seguridad, elige Eliminar cuenta. Si solo quiere una pausa, ahí mismo puede deshabilitarla.','You can leave whenever you want, at no cost: in your panel, under Account and security, choose Delete account. If you only want a break, you can disable it there.'),
    negocio_ingles:l(ctx,'Sí, puede registrarse con la página en inglés.','Yes, you can sign up using the site in English.')}[i.tema as 'registrar_negocio'];
   return {kind:'answer',text:texto,...abrir,hecho:[`negocio:${i.tema}`],followUps:[...pasos,...(i.tema==='negocio_reclamar'||i.tema==='negocio_menu'?[{label:l(ctx,'Escribir a soporte','Write to support'),text:l(ctx,'Escribir a soporte','Write to support'),clave:'flujo:caso_soporte'}]:[])].filter(x=>x.clave!==`negocio:${i.tema}`)};
  }
  if(i.tema==='registrarse_profesional'){
   if(ctx.user?.isProfessional)return {kind:'answer',text:l(ctx,'Su cuenta ya ofrece servicios. Desde Mi panel puede completar su perfil y agregar servicios.','Your account already offers services. From My panel you can complete your profile and add services.'),href:`${p}/dashboard/profesional?mode=offer`,ctaLabel:l(ctx,'Ir a Mi panel','Go to My panel')};
   if(conSesion)return {kind:'answer',text:l(ctx,'Con su misma cuenta puede ofrecer servicios: en Mi panel cambie a "Ofrecer servicios" y complete su perfil profesional.','You can offer services with this same account: in My panel switch to "Offer services" and complete your profile.'),href:`${p}/dashboard/profesional?mode=offer`,ctaLabel:l(ctx,'Ofrecer mis servicios','Offer my services')};
   const negocio=i.negocio
    ?l(ctx,` En "Nombre comercial o de su negocio" escriba "${i.negocio}": si ya aparece en el directorio, lo elige y al terminar puede reclamarlo.`,` In the business name field type "${i.negocio}": if it is already listed, pick it and you can claim it at the end.`)
    :l(ctx,' Si tiene un negocio, escriba su nombre comercial en el campo "Nombre comercial o de su negocio (opcional)": si ya aparece en el directorio, puede reclamarlo al terminar.',' If you have a business, type its name in the optional business name field: if it is already listed, you can claim it at the end.');
   return {kind:'answer',text:l(ctx,`Elija "Ofrezco servicios" y complete el formulario. Es gratis y toma menos de 2 minutos.${negocio}`,`Choose "I offer services" and fill in the form. It is free and takes less than 2 minutes.${negocio}`),href:`${p}/registro/profesional${i.negocio?'?negocio=1':''}`,ctaLabel:l(ctx,'Ofrezco servicios','I offer services')};
  }
  if(i.tema==='registrarse_cliente'){
   if(conSesion)return {kind:'answer',text:l(ctx,'Ya tiene una cuenta: con ella puede buscar profesionales y publicar solicitudes.','You already have an account: you can use it to search and to post requests.'),href:`${p}/dashboard/profesional?mode=use`,ctaLabel:l(ctx,'Ir a Mi panel','Go to My panel')};
   return {kind:'answer',text:l(ctx,'Elija "Busco servicios" para crear su cuenta y contratar: puede buscar profesionales, pedir cotizaciones y publicar solicitudes. Es gratis.','Choose "I need services" to create your account: you can search, ask for quotes and post requests. It is free.'),href:`${p}/registro/cliente`,ctaLabel:l(ctx,'Busco servicios','I need services')};
  }
  if(conSesion)return {kind:'answer',text:l(ctx,'Ya tiene una cuenta. Con ella puede contratar y también ofrecer servicios: en Mi panel cambie entre "Usar servicios" y "Ofrecer servicios".','You already have an account. You can hire and also offer services with it: in My panel switch between "Use services" and "Offer services".'),href:`${p}/dashboard/profesional`,ctaLabel:l(ctx,'Ir a Mi panel','Go to My panel')};
  return {kind:'answer',text:l(ctx,'Hay una sola cuenta con dos formas de empezar: "Busco servicios" si quiere contratar, u "Ofrezco servicios" si trabaja por su cuenta o tiene un negocio. Las dos son gratis.','There is one account with two ways to start: "I need services" if you want to hire, or "I offer services" if you work for yourself or have a business. Both are free.'),href:`${p}/registro`,ctaLabel:l(ctx,'Crear cuenta','Create account')};
 },
});
