// node --test scripts/asistente/ronda_46.test.mjs
// Round 46: a fixed answer leaves only for its own question. The inventory of all of them, each with three questions it does not answer.
import test from 'node:test';
import assert from 'node:assert/strict';
process.env.NEXT_PUBLIC_DIR_ENABLED='true';process.env.DIR_ENABLED='true';process.env.PRO_ENABLED='true';process.env.ASISTENTE_COTIZACIONES='on';process.env.ASISTENTE_FLUJOS='';
const {rutaLocal}=await import('./_ruta-local.mjs');
/** What the model would choose, when a test needs it. */
let elige=null;
const ruta=await rutaLocal({guiada:true,ia:async(_,x)=>{if(!elige||x.tools)throw new Error('no model');return {response:JSON.stringify(elige)};}});
const log=console.log;console.log=(...a)=>/^\[(?:asistente|ai-assistant)\]/.test(String(a[0]))?undefined:log(...a);console.warn=console.error=()=>{};
const {charla}=await import('./_varios-turnos.mjs'),src=new URL('../../src/lib/asistente/',import.meta.url).href;
const {CLAVES_FIJAS,CON_DETECTOR,toca,clavesDe,codigoPedido,pideConsejo,pideEmpleos,pideOficio,preguntaSiEsBueno}=await import(src+'toca.ts'),{temaFijo,respuestaFija}=await import(src+'limites.ts'),{cabe}=await import(src+'cabe.ts'),{comprobar}=await import(src+'comprobar.ts');
const {flujoDe}=await import(src+'flujos/registro.ts'),{vaALaHerramienta}=await import(src+'a-la-herramienta.ts');
const turnos=async(textos,l='es')=>(await charla(ruta,textos,l)).map(x=>x.texto);

const NO_LE_TOCA={
 'lo:negocio_viejo':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:codigo_invalido':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:cobro_profesional':['quién repara lavadoras','ocupo uno en Tibás','is the first one open'],'lo:cobro_cliente':['quién repara lavadoras','ocupo uno en Tibás','is the first one open'],'lo:solicitud_borrada':['quién repara lavadoras','ocupo uno en Tibás','is the first one open'],'lo:solicitud_numero':['quién repara lavadoras','ocupo uno en Tibás','is the first one open'],'lo:perfil_oculto':['quién repara lavadoras','ocupo uno en Tibás','is the first one open'],
 'lo:plan_pago':['quién repara lavadoras','ocupo uno en Tibás','is the first one open'],'lo:que_ayuda':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],'lo:solicitud_propuestas':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],'lo:postulacion_retirada':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],'lo:direccion_publica':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_resenas':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:correo_privado':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:codigo_pasos':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:resena_mia_editar':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_ubicacion':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_lugar':['quién repara lavadoras','ocupo uno para mañana','how much for a haircut'],
 'lo:negocio_traspaso':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:cv_corregir':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:postulacion_otra':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:mensaje_visto':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:mensaje_sin_respuesta':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:foto_cuantas':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:foto_quitar':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:precio_visita':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:solicitud_fotos':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_fotos':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_cambio':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:solicitud_quien':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:postulacion_fija':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:perfil_hecho':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_pendiente':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:perfil_ya':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:precios_servicio':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:resena_llego':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:fotos_perfil':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:propuesta_estado':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:propuesta_cambiar':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:cuenta_ya':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:google_otra':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:negocio_sin_contactos':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:perfil_no_sale':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:salir_primero':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:categoria_cambiar':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:categoria_no_borra':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:foto_dura':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:foto_varias':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:foto_falla':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:postulacion_enviada':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:categoria_elija':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:foto_vieja':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:postulacion_vista':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:empleo_reciente':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:solicitud_elegir':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:solicitud_otros':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:solicitud_ya_cerrada':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:solicitud_siguen':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:cuenta_misma':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:google_falla':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:favoritos_siguen':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:escriba_soporte':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'lo:resena_publica':['quién repara lavadoras','ocupo uno en Tibás','how much is a haircut'],
 'fija:ccr_costo':['quién repara lavadoras','me equivoqué de provincia','is the first one any good'],
 'fija:ccr_contacto':['es techo de zinc, lo cambio?','cómo borro la solicitud','can I clean it myself'],
 'fija:ccr_resenas':['donde veo trabajos de bodega','me conviene comprar otra','with vegan options'],
 'fija:ccr_dejar_resena':['me piden un código','donde guardo los perfiles','it is in Nosara'],
 'fija:ccr_factura':['es bueno el primero','cómo cambio la clave','do you have an app'],
 'fija:ccr_garantia':['donde veo mis favoritos','cómo cambio el correo','do you do background checks'],
 'fija:ccr_datos':['como mando mis datos','I want to delete my phone number from my profile','a donde envío mi información para el empleo'],
 'fija:tramite':['lo cambio o se arregla?','me conviene arreglarla o comprar otra','can I just clean it myself'],
 'fija:telefono':['se me quebró la pantalla del celular','es bueno el primero','with vegan options'],
 'fija:cuenta_correo':['cómo borro la foto','quién ve la solicitud','is it expensive'],
 'fija:cuenta_clave':['se me olvidó la clave del wifi','me equivoqué de provincia','where are my favorites'],
 'fija:cedula':['cómo cambio la foto','hay más opciones','who can come this week'],
 'fija:sin_respuesta':['cuánto cobran','en Heredia','find me one please'],
 'fija:hacer_factura':['la factura de la luz me llegó muy alta','donde veo empleos','ustedes me dan factura?'],
 'fija:salario_minimo':['cuánto cobra un pintor','donde veo trabajos de bodega','is the first one good'],
 'fija:robot':['cuánto dura la solicitud','en Cartago','with vegan options'],
 'fija:tarjeta':['es bueno el primero','cómo cierro la solicitud','can I clean it myself'],
 'fija:idioma':['cómo aplico','hay más','is it expensive'],
 'fija:gracias':['cuánto cobran','me piden un código','where can I rent a tent'],
 'fija:cierre':['cuánto cobran','en Heredia centro','where are my favorites'],
 'fija:uso':['cuánto cobran','en Heredia','with vegan options'],
 'fija:queja':['en Heredia','cuánto cobran','with vegan options'],
 'fija:sin_ficha':['con opciones veganas','ocupo un plomero','can I clean it myself'],
 'fija:varios':['quién afila cuchillos','en Heredia','I need a tattoo removed'],
 'fija:precios':['en Heredia','es bueno el primero','can I clean it myself'],
 'fija:precio_de_algo':['en Heredia','es bueno el primero','can I clean it myself'],
 'fija:fuera':['busco un plomero','cómo borro mi cuenta','I need a plumber'],
 'sitio:costo':['quién repara lavadoras','me equivoqué de provincia','is the first one any good'],
 'sitio:mi_telefono':['como mando mis datos','quiero quitar mi número del perfil','how do I apply'],
 'sitio:resena_dejar':['me piden un código','donde guardo los perfiles','it is in Nosara'],
 'sitio:resena_falsa':['donde veo trabajos de bodega','me conviene comprar otra','with vegan options'],
 'sitio:sin_movimiento':['cuánto cobran','en Heredia','find me one please'],
 'sitio:compartir_cuenta':['cómo comparto un perfil','en Heredia','can I share a job'],
 'sitio:como_funciona':['no funciona la lavadora','do you do background checks','me piden un código'],
 'sitio:sin_costo_oculto':['cómo cierro la solicitud','en Heredia','can I clean it myself'],
 'sitio:entrar':['cómo borro mi cuenta','es bueno el primero','with vegan options'],
 'sitio:codigo':['me están pidiendo un código','me llegó un mensaje de uno que dice ser de ustedes pidiéndome un código','someone texted me asking for the code'],
 'sitio:correo_olvidado':['me piden un código','es bueno el primero','can I clean it myself'],
 'sitio:eliminar_cuenta':['quiero borrar mi número','cómo elimino la solicitud','I want to delete my phone number from my profile'],
 'sitio:menos_correos':['no me llega el código al correo','cómo cambio mi correo','in Heredia'],
 'sitio:cerrar':['cómo cierro mi cuenta','cómo borro una reseña','quiero quitar la foto'],
 'sitio:republicar':['cómo borro la solicitud','es bueno el primero','is it expensive'],
 'sitio:editar_solicitud':['cómo cambio la clave','quiero editar una reseña','how do I change my email? wrong password'],
 'sitio:duracion':['es bueno el primero','cómo borro la foto','can I clean it myself'],
 'sitio:cuantas_propuestas':['es bueno el primero','cómo borro la foto','can I clean it myself'],
 'sitio:quien_la_ve':['cómo la borro','en Heredia','can I clean it myself'],
 'sitio:avisar_demas':['cuánto cobran','en Heredia','can I clean it myself'],
 'sitio:elegir':['cuánto dura','en Heredia','can I clean it myself'],
 'sitio:no_contesta':['cuánto dura','en Heredia','with vegan options'],
 'sitio:no_llego_y_cobro':['en Heredia','es bueno el primero','with vegan options'],
 'sitio:sin_espanol':['en Heredia','es bueno el primero','with vegan options'],
 'sitio:mensajes':['me llegó un mensaje pidiéndome un código','es bueno el primero','with vegan options'],
 'sitio:favoritos':['donde quedó guardado mi currículum','es bueno el primero','can I clean it myself'],
 'sitio:otro_aparato':['se me quebró la pantalla del teléfono','quién repara la computadora','can someone fix my phone'],
 'sitio:pago':['es bueno el primero','cómo borro la foto','can I clean it myself'],
 'sitio:cobro_visita':['es bueno el primero','en Heredia','can I clean it myself'],
 'sitio:confianza':['do you do background checks','revisan los antecedentes','me piden un código'],
 'sitio:licencias':['es bueno el primero','en Heredia','can I clean it myself'],
 'sitio:reportar':['es bueno el primero','cómo cambio la foto','can I clean it myself'],
 'sitio:usa_lo_mio':['es bueno el primero','cuánto cobran','can I clean it myself'],
 'sitio:resena_nombre':['cuánto cobran','en Heredia','can I clean it myself'],
 'sitio:resena_editar':['me equivoqué de provincia','cómo cambio la foto','I posted the wrong province'],
 'lo:sin_avance':['cuánto cobran','es bueno el primero','with vegan options'],
 'lo:escribales':['cuánto cobran','es bueno el primero','with vegan options'],
 'lo:solo_uno':['cuánto cobran','en Heredia','with vegan options'],
 'lo:ver_solicitud':['cuánto cobran','me conviene comprar otra','is it expensive'],
 'lo:ya_consegui':['cuánto cobran','en Heredia','with vegan options'],
 'lo:clave':['es bueno el primero','en Heredia','with vegan options'],
 'lo:no_llega':['es bueno el primero','en Heredia','with vegan options'],
 'lo:a_soporte':['es bueno el primero','en Heredia','with vegan options'],
 'lo:con_google':['es bueno el primero','cómo entro','can I clean it myself'],
 'lo:no_recuerda':['es bueno el primero','en Heredia','with vegan options'],
 'lo:que_se_borra':['es bueno el primero','en Heredia','with vegan options'],
 'lo:resenas_al_borrar':['cómo borro la foto','en Heredia','can I clean it myself'],
 'lo:resenas_mias':['donde veo empleos','en Heredia','can I clean it myself'],
 'lo:sin_vuelta':['es bueno el primero','en Heredia','with vegan options'],
 'lo:sin_entrar':['es bueno el primero','en Heredia','with vegan options'],
 'lo:reclamo_quien':['cuánto dura','en Heredia','me piden un código'],
 'lo:adelantado':['es bueno el primero','en Heredia','with vegan options'],
 'lo:garantia':['cuánto dura','en Heredia','with vegan options'],
 'lo:seguro':['cuánto dura','en Heredia','with vegan options'],
 'lo:contrato':['cuánto dura','en Heredia','with vegan options'],
 'lo:de_cual':['cuánto dura','en Heredia','with vegan options'],
 'lo:aparato_nuevo':['quién repara la pantalla del celular','es bueno el primero','fix my phone'],
 'lo:cambiar_datos':['cuánto dura','en Heredia','with vegan options'],
 'lo:mal_trabajo':['cuánto cobran','en Heredia','with vegan options'],
 'lo:resena_en_mi_perfil':['cómo cambio la foto','en Heredia','can I clean it myself'],
 'lo:negocio_mio':['cuánto cobran','es bueno el primero','with vegan options'],
 'lo:negocio_ajeno':['cuánto cobran','es bueno el primero','with vegan options'],
 'lo:moneda':['cuánto cobran','es bueno el primero','is it expensive'],
 'lo:revisamos':['cuánto cobran','en Heredia','with vegan options'],
 'lo:no_se_vende':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:empleo_sin_postulantes':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:codigo_pedido':['cuánto cobran','no me llega el código','can I clean it myself'],
 'lo:codigo_dado':['cuánto cobran','no me llega el código','can I clean it myself'],
 'lo:codigo_sin_pedir':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:codigo_ayuda':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:codigo_no_dado':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:quitar_telefono':['cómo borro mi cuenta','quiero quitar la foto','delete my review'],
 'lo:perfil_resenas':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:perfil_reactivar':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:perfil_chats':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:dato_cambiado':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:dato_fotos':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:dato_chats':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:cobro_porcentaje':['quién repara lavadoras','en Heredia','can I clean it myself'],
 'lo:cobro_financia':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:perfil_plazo':['quién repara lavadoras','en Heredia','can I clean it myself'],
 'lo:siguen_escribiendo':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:cuenta_sigue':['cuánto cobran','en Heredia','can I clean it myself'],
 'doc:mandar':['cuánto cobran','es bueno el primero','can I clean it myself'],
 'doc:descargar':['es bueno el primero','en Heredia','can I clean it myself'],
 'doc:guardada':['donde veo trabajos de bodega','y donde hay empleos','where do I see jobs'],
 'doc:cambiar':['donde veo trabajos de bodega','donde están las vacantes','where are the jobs'],
 'doc:gratis':['es bueno el primero','en Heredia','can I clean it myself'],
 'doc:cuenta':['es bueno el primero','en Heredia','can I clean it myself'],
 'doc:abrir':['donde veo trabajos','quién lo hace','where are the jobs'],
 'guia:crear_solicitud':['me salio que mi solicitud expiro','donde veo las propuestas que me mandaron','como se si ya vieron mi solicitud'],
 'guia:hacer_cv':['no quiero que mi jefe vea mi curriculum','quien ve mi curriculum','is my resume private'],
 'lo:salir':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:otra_cuenta':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:resena_borrar':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:cv_privado':['cuánto cobran','en Heredia','can I clean it myself'],
 'lo:estafa_no_contestar':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:estafa_pasos':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:sin_devolver':['en Escazú','ocupo un plomero en Heredia','with vegan options'],
 'lo:empleo_contacto':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:postulacion_contacto':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:negocio_contacto':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:solicitud_contacto':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:empleo_aparece':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:negocio_aparece':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:solicitud_aparece':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:publicado_donde':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:empleo_quitar':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:empleo_editar':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:negocio_corregir':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:correo_mal_escrito':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:negocio_zonas':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:correo_en_uso':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:cambiar_correo':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:resenas_del_negocio':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:codigo_otro':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:codigo_espera':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:perfil_falso':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:reporte_confidencial':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:reporte_plazo':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:resena_mia_donde':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:resena_sin_nombre':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:codigo_no_llega':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:cuenta_no_mia':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:suplantacion':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:solicitud_editar':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:postulacion_quitar':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:cuenta_bloqueada':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:empleo_pide_plata':['en Escazú','ocupo un plomero en Heredia','with vegan options'],
 'lo:verificacion_dura':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:pasar_profesional':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:registro_oficio':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:aviso_respuesta':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:aviso_correo':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:robo':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:reclamo_dura':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:cotizacion_pedida':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:a_varios':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'lo:menos_avisos':['cuánto cobra un pintor','ocupo un plomero en Heredia','with vegan options'],
 'copia:yaLoHizo':['do you do background checks','cuánto cobran','me piden un código'],
};
test('every fixed answer has its line, and does not leave for three questions that are not its own',()=>{
 const propias=new Set([...CON_DETECTOR.map(x=>`fija:${x}`),'fija:ccr_sin_dato']);
 assert.deepEqual(CLAVES_FIJAS.filter(x=>!propias.has(x)&&!NO_LE_TOCA[x]),[]);
 const mal=[];for(const [clave,frases] of Object.entries(NO_LE_TOCA)){assert.ok(CLAVES_FIJAS.includes(clave),clave);assert.equal(frases.length,3);for(const f of frases)if(toca(clave,f))mal.push(`${clave}: ${f}`);}
 assert.deepEqual(mal,[]);
 // Those with their own detector: none of the questions above sets them off.
 for(const f of new Set(Object.values(NO_LE_TOCA).flat()))assert.ok(!CON_DETECTOR.includes(temaFijo(f))||/clave|password|c[oó]digo/i.test(f),`${temaFijo(f)}: ${f}`);
 // The answer is recognised by its text, whoever gave it.
 assert.ok(clavesDe(respuestaFija('tramite','es')).includes('fija:tramite'));assert.deepEqual(clavesDe({kind:'answer',text:'Fontanería en Heredia:'}),[]);
});
test('the model choosing one that does not belong is corrected',()=>{
 const M={tool:'buscar_opciones',input:{que:'Reparación de electrodomésticos',lugar:'Barva'},items:[{title:'Uno Dos',href:'/profesionales/uno',subtitle:'4.8 ★ (8)'}],vistos:[],foco:null};
 for(const [clave,frases] of Object.entries(NO_LE_TOCA)){
  const [de,tema]=clave.split(':'),a=de==='fija'?{a:'fija',tema}:de==='sitio'?{a:'sitio',tema}:null;if(!a)continue;
  for(const f of frases)for(const m of [null,M]){const r=comprobar(a,f,m,[],true);assert.ok(!r||r.a!==a.a||r.tema!==tema,`${clave}: ${f}`);}
 }
 assert.equal(comprobar({a:'fija',tema:'tramite'},'me conviene arreglarla o comprar otra?',M,[],true).a,'consejo');
 assert.equal(comprobar({a:'fija',tema:'tramite'},'necesito permiso de la municipalidad?',null,[],true).tema,'tramite');
});
test('practical advice is told from the law, from a search and from the account',()=>{
 for(const [t,x] of [['lo cambio o se arregla?','cambiar'],['¿me conviene arreglarla o comprar otra?','cambiar'],['vale la pena arreglarla','cambiar'],['tiene arreglo?','cambiar'],['should I repair it or replace it?','cambiar'],['is it worth fixing','cambiar'],['can it be fixed?','cambiar'],['can I just clean it myself','yo'],['lo puedo hacer yo mismo?','yo'],['es peligroso?','grave'],['can it wait?','grave']])assert.equal(pideConsejo(t),x,t);
 for(const t of ['busco quien repare y cambie llantas','cambiar la clave','cuál de los dos me sale mejor','y si no tiene arreglo dónde venden usadas?','cómo sé yo si es bueno','can I delete my account myself','quiero cambiar el piso'])assert.equal(pideConsejo(t),null,t);
 assert.equal(pideConsejo('es grave?','Medicina general'),null);
});
test('somebody asks for a code: es, en and by any channel',async()=>{
 for(const t of ['me están pidiendo un código','me escribieron por whatsapp y me piden un codigo','un mae q dice ser de contratacr me pide la clave','me llamaron de parte de ustedes para que les de el código','me llego un mensaje de uno q dice ser de ustedes pidiendome un codigo','por sinpe me piden el pin','un mae me escribio al whatsapp diciendo q trabaja con ustedes y quiere el codigo q me llego','me llamaron del banco dicen, q les de el pin para un sinpe','un perfil me pidió la contraseña','ustedes piden códigos por whatsapp?','alguien que dice que es de ContrataCR me pide un depósito',
  'someone is asking me for a code','a guy texted me saying he is from ContrataCR and wants my password','they want the code that came to my phone','I got a call asking for a verification code','does ContrataCR ever ask for my password by phone?'])assert.equal(codigoPedido(t,[],[]),'codigo_pedido',t);
 for(const t of ['ya le di el código','I already gave him the code','le mandé el código por whatsapp'])assert.equal(codigoPedido(t,[],[]),'codigo_dado',t);
 for(const t of ['no me llega el código','la página me pide un código y no llega','me piden el código postal','necesito cambiar mi clave','alguien que instale un portón con clave','I never got the code','the site asks for a code when I sign up','ocupo un plomero, me pide un depósito?','busco un electricista'])assert.equal(codigoPedido(t,[],[]),null,t);
 const r=await turnos(['me piden un codigo por whatsapp','ya se lo di que hago']);assert.match(r[0],/^Puede ser una estafa/);assert.match(r[1],/^Cambie ya su contraseña/);
 const e=await turnos(['someone says they are from ContrataCR and asks for my code','I already gave it to them','what do I do now'],'en');assert.match(e[0],/^This may be a scam/);assert.match(e[1],/^Change your password now/);assert.match(e[2],/^Write to support and say/);
 assert.match((await turnos(['me piden un código por whatsapp','no se los di']))[1],/^Hizo bien/);assert.match((await turnos(['me piden un código','qué hago si ya lo di']))[1],/^Cambie ya su contraseña/);
});
test('each one goes to its own answer',async()=>{
 for(const [l,textos,x] of [['es',['ya publiqué algo pero me equivoqué de provincia, cómo lo cambio'],/"Editar"/],['es',['donde guardo los q me gustaron para verlos despues'],/Mis favoritos/],['es',['trabajo de mesero en Jacó','como mando mis datos'],/"Postularme"/],
  ['en',['do you do background checks'],/^We do not check criminal records/],['es',['revisan los antecedentes de la gente?'],/^No (?:revisamos|comprobamos)/],['en',['I want to delete my phone number from my profile','will people still be able to message me?'],/^Yes: they write to the number/],
  ['es',['electricista en Belén','el primero que sale es bueno?'],/tiene \d\.\d ★/],['en',['electrician in Belen','can I ask several of them for a quote at once?'],/^Open each profile/],
  ['es',['pintor en Tibás','pidale precio a varios'],/^Entre al perfil de cada uno|^Abra/],['es',['construcción en Curridabat','quien la hace'],/^Construcción en Curridabat/],['es',['donde estan los que marque con corazon','no me salen'],/queda en su cuenta/],['es',['necesito permiso para construir una tapia?'],/municipalidad/],['es',['fletes en Alajuela','mañana'],/Anotado|solicitud/],
  ['es',['la lavadora no centrifuga','en Barva','me conviene arreglarla o comprar otra'],/^Eso se lo dice mejor.*Publicar una solicitud.*Ver más opciones/s],['en',['my AC is leaking','Jaco','can I just clean it myself'],/^I cannot promise that from here/]])
  {const v=(await turnos(textos,l)).at(-1);assert.match(v,x,`${textos.join(' / ')} => ${v}`);}
});
test('the same question said another way',async()=>{
 for(const [l,textos,x] of [['es',['esto tiene algun costo escondido'],/^No hay costos escondidos/],['en',['is there a catch','so the plumber pays nothing either?'],/no commission/],['es',['se me fue la clave, como hago'],/le enviamos un enlace/],
  ['es',['cuantos dias queda puesta mi solicitud','y si nadie responde'],/^Lamento la espera/],['es',['cuantos dias queda puesta mi solicitud','la puedo volver a poner'],/public|solicitud/i],['en',['how long does my request stay up','can I take it down sooner','and put it back later'],/again|post/i],
  ['es',['el pintor me dejo botado el trabajo y le di la mitad','q hago'],/"Reportar"/],['es',['puedo pagar con tarjeta'],/^El pago lo acuerda/],['en',['can I pay in dollars'],/^You agree the payment/],['en',['do they speak english'],/^Yes/],
  ['es',['mi negocio sale con el horario malo'],/corrija el horario/],['es',['mi negocio sale con el horario malo','no soy el dueño pero quiero avisar'],/Sugerir un cambio/],['es',['ocupo pasar mi cuenta a mi nuevo telefono'],/no depende del teléfono/],
  ['es',['alguien de la pagina me pidio plata por sinpe para activar mi cuenta'],/estafa/],['es',['alguien de la pagina me pidio plata por sinpe para activar mi cuenta','se la mande ayer'],/OIJ/],['en',['I got an email with a code but I never asked for one'],/^Do not share it/],
  ['es',['me salio q mi solicitud expiro','por q'],/30 días sin movimiento/],['es',['como se si ya vieron mi solicitud'],/^Está en Mis solicitudes/],['es',['donde veo las propuestas q me mandaron','como escojo una'],/Elegir a este profesional/],['es',['donde veo las propuestas q me mandaron','como escojo una','y a los otros q les digo'],/^No hace falta/],
  ['es',['puedo publicar un trabajo de medio tiempo para mi soda','cuanto cuesta'],/es gratis/],['es',['no quiero q mi jefe vea mi curriculum'],/"Mostrar en mi perfil"/],['es',['un profesional me trato muy mal'],/"Reportar"/],['es',['un profesional me trato muy mal','donde lo digo','el se da cuenta?'],/confidencial/],
  ['en',['how do I delete a review I wrote'],/no option to delete it/],['en',['how do I delete a review I wrote','can they see it was me'],/not anonymous/],['es',['quiero cambiar el correo de mi cuenta','y mi numero'],/^Su nombre, su foto/],['es',['hotel en Monteverde','q admita perros'],/no lo dicen|directamente/],
  ['es',['puedo publicar un trabajo de medio tiempo para mi soda','cuanto cuesta','cuanto dura publicado'],/^Ese dato no lo tengo/],
  ['en',['how do I log out'],/tap "Log out"/],['es',['como cierro sesion'],/"Salir"/],['es',['me aparecen dos cuentas'],/^No elimine ninguna/],['es',['el electricista me dice q le pague antes de venir','es normal?'],/^Eso lo acuerda directamente/],['en',['he wants me to pay before he comes'],/^You agree that directly/],
  ['es',['la solicitud la ve cualquiera?'],/^Les avisamos/],['es',['cuanto cuesta anunciarme aqui'],/es gratis/],['es',['como borro mi cuenta'],/Eliminar cuenta/],
  ['es',['es seguro meter mi cedula ahi'],/nunca se publica/],['es',['ocupo una niñera en Curridabat','revisan quien es'],/^No comprobamos/]])
  {const v=(await turnos(textos,l)).at(-1);assert.match(v,x,`${textos.join(' / ')} => ${v}`);}
 for(const [t,x] of [['puedo poner fotos',/Volver a publicar/],['restaurante donde pueda pagar con tarjeta en Heredia',/^El pago/],['se me fue la clave de la caja fuerte',/le enviamos un enlace/]])assert.doesNotMatch((await turnos([t]))[0],x,t);
});
test('each tool that is opened empty: three questions that are not to open it',()=>{
 const NO={hacer_cotizacion:['busco un pintor','quien ve mi cotizacion','is it expensive'],hacer_cv:['donde veo trabajos','busco un plomero','is my resume private'],hacer_carta:['cambiar mi contraseña','un restaurante a la carta','the menu'],pedir_cotizacion:['quien ve mi telefono','es bueno el primero','can I clean it myself'],
  publicar_empleo:['busco empleo de mesero','donde veo trabajos','any jobs in Atenas'],publicar_promocion:['donde veo promociones','promociones en Heredia','any deals'],postularme:['ocupo un plomero','es bueno el primero','can I clean it myself'],enviar_propuesta:['donde veo las propuestas que me mandaron','es bueno el primero','how do I choose a proposal'],
  cambiar_precio:['cuanto cobra un pintor','es caro','is it expensive'],agregar_servicio:['busco servicio de limpieza','es bueno el primero','can I clean it myself'],cambiar_horario:['a que hora abren','esta abierto','are they open sunday'],cambiar_zonas:['en Heredia','otra zona','near Uvita'],favorito:['es bueno el primero','en Heredia','with vegan options'],
  caso_soporte:['soporte para televisor','en Heredia','can I clean it myself'],redactar_resena:['tiene buenas reseñas','cual tiene mejor nota','do they have reviews'],configurar_perfil:['ver el perfil del primero','en Heredia','can I clean it myself']};
 const mal=[];for(const [id,frases] of Object.entries(NO)){assert.ok(vaALaHerramienta(id),id);for(const f of frases)if(flujoDe(f)?.id===id&&toca(`guia:${id}`,f))mal.push(`${id}: ${f}`);}assert.deepEqual(mal,[]);
});
test('openings, and work that no category does',async()=>{
 for(const [t,x] of [['donde veo trabajos de bodega','bodega'],['despues donde veo trabajos de mesero','mesero'],['donde ver vacantes de chofer','chofer'],['donde salen los trabajos',''],['vacantes','']])assert.equal(pideEmpleos(t),x,t);
 for(const t of ['quien hace trabajos de pintura','donde veo mis trabajos','como publico un empleo','trabajos de pintura','fotos de trabajos'])assert.equal(pideEmpleos(t),null,t);
 for(const t of ['quien arregla sombrillas','who sharpens knives in Escazu'])assert.equal(pideOficio(t),true,t);assert.equal(pideOficio('quien gano el mundial'),false);
 const r=await turnos(['quiero hacer mi currículum','despues donde veo trabajos de bodega en Alajuela']);assert.match(r[1],/empleos.*bodega.*Alajuela/s);
});
test('the category does that work',()=>{
 for(const [que,t] of [['Zapatería','quien afila cuchillos y tijeras'],['Salones de belleza y barberías','i need a tattoo removed'],['Salones de belleza y barberías','ocupo que me borren un tatuaje'],['Fumigación','hay abejas en el alero, no las quiero matar'],['Fumigación','un nido de avispas, pero no quiero q las maten']])assert.equal(cabe(que,t,[],/\bneed\b/.test(t)?'en':'es'),false,t);
 for(const [que,t] of [['Zapatería','se me despegó la suela de los zapatos'],['Zapatería','arreglar un bolso de cuero'],['Salones de belleza y barberías','un corte de pelo'],['Fumigación','hay cucarachas en la cocina']])assert.equal(cabe(que,t,[],'es'),true,t);
});
test('nothing of the request is lost in silence',async()=>{
 const flete=(await turnos(['ocupo un flete para unas cajas y una cama de Heredia a Limón']))[0];assert.match(flete,/hasta Limón/);assert.doesNotMatch(flete,/camas/);
 assert.match((await turnos(['necesito un flete de guapiles a san jose']))[0],/donde termina el viaje.*sale de Gu[aá]piles/);
 assert.match((await turnos(['airport shuttle from Liberia to Samara, 5 people'],'en'))[0],/the trip is to S[aá]mara, and the rest/);
 assert.match((await turnos(['fumigación, hay abejas en el alero','Atenas','no las quiero matar']))[2],/No encontré en ContrataCR una categoría/);
 assert.match((await turnos(['do I need a lawyer to buy a lot in Uvita?'],'en'))[0],/depends on your case/);
 for(const t of ['el primero es bueno?','is the second one any good?','que tan confiable es el primero'])assert.equal(preguntaSiEsBueno(t),true,t);assert.equal(preguntaSiEsBueno('busco un buen plomero'),false);
});
