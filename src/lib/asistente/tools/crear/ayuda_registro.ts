import {z} from 'zod';
import {defineTool,params,texto,textoObligatorio} from '@/lib/asistente/define';
import {prefijo} from '@/lib/asistente/tools/crear/_comun';

/**
 * Ayuda para entrar a ContrataCR. No guarda nada. Sigue el registro único (docs/features/registro-unico.md, 2026-12-16):
 * /registro pregunta «Busco servicios» (→ /registro/cliente) u «Ofrezco servicios» (→ /registro/profesional, con el campo
 * opcional «Nombre comercial o de su negocio» que busca el negocio en el directorio y lleva al reclamo al terminar;
 * ?negocio=1 enfoca ese campo). No hay registro aparte de negocio.
 */
const TEMAS=['elegir','registrarse_cliente','registrarse_profesional','iniciar_sesion','recuperar_contrasena'] as const;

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
   if(conSesion)return {kind:'answer',text:'Ya tiene la sesión abierta.',href:`${p}/dashboard/profesional`,ctaLabel:'Ir a Mi panel'};
   return {kind:'answer',text:'Puede entrar con su correo y contraseña, o con Google o Apple si se registró así.',href:`${p}/login`,ctaLabel:'Iniciar sesión'};
  }
  if(i.tema==='recuperar_contrasena')return {kind:'answer',text:'Escriba el correo de su cuenta y le enviaremos un enlace para crear una contraseña nueva. Si no lo ve, revise la carpeta de correo no deseado.',href:`${p}/olvide-contrasena`,ctaLabel:'Recuperar contraseña'};
  if(i.tema==='registrarse_profesional'){
   if(ctx.user?.isProfessional)return {kind:'answer',text:'Su cuenta ya ofrece servicios. Desde Mi panel puede completar su perfil y agregar servicios.',href:`${p}/dashboard/profesional?mode=offer`,ctaLabel:'Ir a Mi panel'};
   if(conSesion)return {kind:'answer',text:'Con su misma cuenta puede ofrecer servicios: en Mi panel cambie a «Ofrecer servicios» y complete su perfil profesional.',href:`${p}/dashboard/profesional?mode=offer`,ctaLabel:'Ofrecer mis servicios'};
   const negocio=i.negocio
    ?` En «Nombre comercial o de su negocio» escriba «${i.negocio}»: si ya aparece en el directorio, lo elige y al terminar puede reclamarlo.`
    :' Si tiene un negocio, escriba su nombre comercial en el campo «Nombre comercial o de su negocio (opcional)»: si ya aparece en el directorio, puede reclamarlo al terminar.';
   return {kind:'answer',text:`Elija «Ofrezco servicios» y complete el formulario. Es gratis y toma menos de 2 minutos.${negocio}`,href:`${p}/registro/profesional${i.negocio?'?negocio=1':''}`,ctaLabel:'Ofrezco servicios'};
  }
  if(i.tema==='registrarse_cliente'){
   if(conSesion)return {kind:'answer',text:'Ya tiene una cuenta: con ella puede buscar profesionales y publicar solicitudes.',href:`${p}/dashboard/profesional?mode=use`,ctaLabel:'Ir a Mi panel'};
   return {kind:'answer',text:'Elija «Busco servicios» para crear su cuenta y contratar: puede buscar profesionales, pedir cotizaciones y publicar solicitudes. Es gratis.',href:`${p}/registro/cliente`,ctaLabel:'Busco servicios'};
  }
  if(conSesion)return {kind:'answer',text:'Ya tiene una cuenta. Con ella puede contratar y también ofrecer servicios: en Mi panel cambie entre «Usar servicios» y «Ofrecer servicios».',href:`${p}/dashboard/profesional`,ctaLabel:'Ir a Mi panel'};
  return {kind:'answer',text:'Hay una sola cuenta con dos formas de empezar: «Busco servicios» si quiere contratar, u «Ofrezco servicios» si trabaja por su cuenta o tiene un negocio. Las dos son gratis.',href:`${p}/registro`,ctaLabel:'Crear cuenta'};
 },
});
