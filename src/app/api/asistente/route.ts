import {accionDe,decideAhora,leerAhora,type Paso} from '@/lib/asistente/ahora';
import {cabe,nombreDe} from '@/lib/asistente/cabe';
import {elegirCategoria,resolverCategoria} from '@/lib/asistente/categoria';
import {comprobar,deSuSolicitud} from '@/lib/asistente/comprobar';
import {getCustomCategories} from '@/lib/data/categories';
import {catalogoAntesDeBuscar,ensureServerCategoryCatalog} from '@/lib/data/server-category-catalog';
import {DIR_ENABLED} from '@/lib/directory/feature-flags';
import {prefijoDeIdioma} from '@/lib/prefijo-de-idioma';
import {getTranslations} from 'next-intl/server';
import {routing} from '@/i18n/routing';
import {PRO_ADMINS_ONLY,PRO_ENABLED} from '@/lib/pro/enabled';
import {enforceRateLimit,enforceRateLimitKey} from '@/lib/rate-limit';
import {createClient} from '@/lib/supabase/server';
import {knownPerson} from '@/lib/supabase/get-user';
import {createAdminClient} from '@/lib/supabase/admin';
import {getApiAdmin} from '@/lib/auth/admin';
import {proBannedFlag} from '@/lib/pro/access';
import {applyConfirmed,getTool,proposeCall,toolsFor} from '@/lib/asistente/registry';
import {chooseModel,classifyIntent,routeAndExtract,type AiRunner} from '@/lib/asistente/router';
import {chipsParaPregunta,contextoDeApertura,CHARLA_LARGO,CHARLA_MAX,limpiarHistorial,presupuestoDeTexto,respuestaGuiadaAReplies,type AsistenteReply} from '@/lib/asistente/respuesta';
import {decidir} from '@/lib/asistente/decidir';
import {cortesia,facturaConMontos,respuestaFija,sinPreambulo,temaDeCuenta} from '@/lib/asistente/limites';
import {delSitio,juntarDelSitio,respuestaDelSitio} from '@/lib/asistente/sobre-el-sitio';
import {enVezDe,loQueQuiereDecir,noEraEso,preguntaConfianza,preguntaDeTodos,seOfrece,sinZona,sobreSuReserva} from '@/lib/asistente/correccion';
import {asiente,certezaSinLugar,queSeConserva} from '@/lib/asistente/que-se-conserva';
import {dudaDeLoSuyo,loSuyo,mobiliarioDelEvento,pideAOtro,siSinPregunta,sinLoPublicado,yaNoBusca} from '@/lib/asistente/lo-suyo';
import {conTemas,esDeLoSuyo,lo,respuestaDelTema,temasCercanos,temasQueCaben} from '@/lib/asistente/temas';
import {masOMenos,sobreMiCuenta} from '@/lib/asistente/cuenta-y-perfil';
import {delTemaAbierto,deLaRonda52,deLaRonda53,deLaRonda54,quienVeMiCorreo,temaAbierto,trasLaUbicacion} from '@/lib/asistente/tema-abierto';
import {conEvidencia,loNombrado,nombraEso} from '@/lib/asistente/evidencia';
import {pideCerrarSolicitud} from '@/lib/asistente/cerrar-solicitud';
import {tecnicoSinCategoria,certezaDe,esUnaClaseDe,objetivoDe} from '@/lib/asistente/objetivo';
import {trasFumigar,deMonte} from '@/lib/asistente/fumigacion';
import {cobraMasDeNoche,pideColgar} from '@/lib/asistente/del-pedido';
import {IGUAL,comoLeDecia,elegirRespuesta,enVezDeRepetir,esDelTrabajo,preguntaDelTrabajo,esFlojo,esVerificada,porRegla,reglaDeMas,textoVerificado,vieneAlCaso} from '@/lib/asistente/elegir-respuesta';
import {cuentaAlgo,esPregunta} from '@/lib/asistente/es-pregunta';
import {VERIFICADAS} from '@/lib/asistente/respuestas-verificadas';
import {conCantidadCorregida,deLaCasa,ivaSoloEnLaObra,loQueQueda,notaEscolar} from '@/lib/asistente/de-la-casa';
import {noEsDelUso,pareceDelUso,pideQueDecir,usoDeLaApp} from '@/lib/asistente/uso-de-la-app';
import {DE_MI_NEGOCIO_PRO,elegirPantalla,esDelPerfil,esPantalla,pantallaPorRegla,siguePantalla,textoDePantalla} from '@/lib/asistente/pantallas-de-la-app';
import {conOtraCantidad,conSusPalabras,esOtraCuenta,loContado,PIDE_MENSAJE,pidioIncluir} from '@/lib/asistente/dato-del-trabajo';
import {medidaPedida,siNombraTrabajo,todoEnLaGuia,trabajoDeVisita} from '@/lib/asistente/tools/general/ver_precios';
import {conLugar,filtrosDeEmpleo,loDiceTodo,lugarDe,lugarDudoso,lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {directoryAssistantAnswer} from '@/lib/directory/assistant-tools-server';
import {completar,completarTodos,lugarPorPreguntar,lugarSolo} from '@/lib/asistente/completar';
import {dejaYPide} from '@/lib/asistente/volver';
import {idiomaDelMensaje} from '@/lib/asistente/idioma';
import {flujoDe,getFlujo,documentoNombrado,esDocumento,pideDocumento} from '@/lib/asistente/flujos/registro';
import {fold,zonaDe} from '@/lib/asistente/flujos/leer';
import {dejaYPregunta,esquemaDeEstado,iniciar,loDeja,mejorBusca,turno,type Turno} from '@/lib/asistente/flujos/motor';
import {extraerConModelo,iaDeFlujo} from '@/lib/asistente/flujos/modelo';
import {conCondiciones,delViaje} from '@/lib/asistente/condiciones';
import {flujosDelChat,laHerramienta,paraUnCliente,sigueElDocumento,sigueLaResena,textosDeFicha,vaALaHerramienta} from '@/lib/asistente/a-la-herramienta';
import {cotizaAqui,cotizacionSinDueno,respondeQueEsSuya,sigueCotizando} from '@/lib/asistente/de-quien-la-cotizacion';
import {accionPorReglas,cotizaASuCliente,esCotizacionPropia,interpretar,laDeAntes,laOfrecida,nombradaSola,precioDeOtra,sobreContratacr,sobreSuNegocio,type Accion,type Pedido} from '@/lib/asistente/interpretar';
import {conSegunda,continuar,deReserva,detallesDelChat,faltaConfirmar,mismaBusqueda,necesitaLeerse,preguntaPrecio,segundaNecesidad,type Entorno} from '@/lib/asistente/continuar';
import {busquedaDe,conBusqueda,esBusqueda,fichaDeEnlace,memoriaDe,memoriaDelFlujo,sinLista} from '@/lib/asistente/memoria';
import {conSalida,masOpciones,opciones} from '@/lib/asistente/salida';
import {conPreguntarAntes,esDeTienda,siLoTienen} from '@/lib/asistente/donde-consigo';
import {cartaDeCobro,cartaDeReferencia,renuncia,llenarHueco,preguntaEnIngles,recadoEnEspanol,recadoEnIngles,recibo,constancia,datoSinpe,papelFalso} from '@/lib/asistente/recado-y-carta';
import {compararOfertas,NO_SOLO_PRECIO} from '@/lib/asistente/comparar-ofertas';
import {mejorTema,pideEmpleos,toca,tocaRespuesta} from '@/lib/asistente/toca';
import {respuestaDeDueno,temaDeDueno,temaSuelto,type Suyos} from '@/lib/asistente/mi-negocio';
import {aviso as avisoDePide,loQuePide,puestoSolo,respuestaDeLoQuePide} from '@/lib/asistente/lo-que-pide';
import {esUnServicioPara,sinElNegocio} from '@/lib/asistente/para-un-negocio';
import {esDelDictado,opcionesPro,respuestaPro,temaDesdeMiNegocio,temaPro} from '@/lib/asistente/mi-negocio-pro';
import {dosPedidos,tareasDeTodero} from '@/lib/asistente/dos-pedidos';
import {fichaAbierta} from '@/lib/asistente/pagina';
import {parteDelPedido,pideGrua,pideTraslado} from '@/lib/asistente/del-pedido';
import {leerEstado,yaLoHizo} from '@/lib/asistente/ya-lo-hizo';
import {QUE_TRABAJO,manoDeObra,sinSeparar} from '@/lib/asistente/mano-de-obra';
import {datoDelTrabajo} from '@/lib/asistente/dato-del-trabajo';
import {areaDe,avisoDeCaro,cuentaDe,deLaCotizacionAjena,delDocumento,documentoAbierto,esDelDocumento,hayConstancia,leParecioCaro,quiereCobrar} from '@/lib/asistente/documento-y-montos';
import {preguntaConcreta,respuestaConcreta} from '@/lib/asistente/pregunta-concreta';
import {otraFrase} from '@/lib/asistente/sin-precio';
import {conLoBienEscrito} from '@/lib/asistente/faltas';
import {COMO_SUBO_FOTOS,sigueElRegistro,asuntoDe,esDudaDelDocumento,dudaDelUso} from '@/lib/asistente/dudas-del-uso';
import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {tieneSuCaso,delCaso} from '@/lib/asistente/del-caso';
import {ABIERTO,docDe,esDeAsunto,porAsunto,preguntaAlgo} from '@/lib/asistente/por-asunto';
import {cuentaCorrida} from '@/lib/asistente/cuenta-corrida';
import {conPorcentajes,conRegalo,SOLO_IVA,conAclaraciones,cuentaDeLaCharla,montoAMedias,montosQueFaltan,NO_SE_SUMA,preguntaPorLaParte} from '@/lib/asistente/cuenta-de-la-charla';
import {deLaMismaCuenta,noEsCuenta} from '@/lib/asistente/no-es-cuenta';
import {pideDe,type Pide} from '@/lib/asistente/documento-por-partes';
import {abreSolo,cuentaEntre,delAdelanto,delHilo,documentoHablado,loDadoContraLoPactado,saldoDeLaCharla,masDelRecado,papelParaQuien,type DelHilo} from '@/lib/asistente/del-hilo';
import {esMensajeEscrito,esTextoDeDocumento,mensajeParaAlguien,textoDeDocumento} from '@/lib/asistente/texto-para-copiar';
import {conExtras,conMoneda,cuentaClara,entreVarios,faltaMoneda,MONEDAS,parteDe,deLaCuentaDicha,libroDelChat,PREGUNTA_MONEDA,vueltoDe,type DelChat} from '@/lib/asistente/cuentas-claras';
import {deLaPersona,enHerida,solasDeHerida} from '@/lib/asistente/herida';
import {afinar,avisoSolo,soloBusca,conHumo,conZona,enPeligro,noEsPeligro,oficioDe,peligroDicho,TODOS,sinOficio as soloAviso,solasDePeligro,peligroDe,yaHerido,type Peligro} from '@/lib/asistente/peligro';
import {casoDeCotizacion,sinLoQuePoneElCliente} from '@/lib/asistente/casos-de-cotizacion';
import {comoLoDijo,loQueVaGratis} from '@/lib/asistente/como-lo-dijo';
import {conCambiosDeIdea,conDobleCambio} from '@/lib/asistente/cambia-de-idea';
import {conRebajaAcordada,conRebajaResuelta,rebajaPedida} from '@/lib/asistente/rebaja';
import {PIDE_CUENTA,abreElDocumento,anotaEnCurso,avisoDeRebaja,vuelveALaCotizacion,cuentaLoSuyo,documentoEnCurso,LO_SUYO,LO_SUYO_MAS,trozoDe,sigueElDocumentoEnCurso,completarCortado,type Doc,type RespuestaEnCurso} from '@/lib/asistente/documento-en-curso';
import {DE_VARIOS,numerosDeLaCuenta,RESULTADO,cifraLeida,comprobarLectura,daUnTotal,hacerComparacion,hacerCuenta,leerCuenta,pideLoQueFalta,SIN_TOTAL,valeLeerla} from '@/lib/asistente/cuenta-leida';
import {aColones} from '@/lib/asistente/a-colones';
import {pedidoAparte} from '@/lib/asistente/pedido-aparte';
import {comoCantidad,noMeLaDan,ponerFecha,productoSolo,sinElPapel,volverA} from '@/lib/asistente/volver-al-papel';
import {cuentaMixta} from '@/lib/asistente/cuenta-mixta';
import {cuentaExacta,otroTotal,trae} from '@/lib/asistente/cuenta-exacta';
import {cifrasDe,esDeLaCuenta,daUnaSuma,sinExplicar} from '@/lib/asistente/total-explicado';
import {cvEnOrden} from '@/lib/asistente/cv-en-orden';
import {loSabido,sumaSeguida} from '@/lib/asistente/lo-sabido';
import {sinOficioPrestado} from '@/lib/asistente/oficio-prestado';
import {pideSubirNivel,sinFormulaCruda,sinSubirNivel} from '@/lib/asistente/nivel-dicho';
import {permiso} from '@/lib/asistente/permisos';
import {arancel,requisitos} from '@/lib/asistente/arancel';
import {contratoDeAlquiler,textoFinal,pideDecirle,decirEscrito,DE_OTRO_TEMA,escritoDe,escritoSinModelo,esOtroEscrito,mensajeCorto,nombraPapel,pideCifra,pideMensaje,valeLeerEscrito} from '@/lib/asistente/otra-carta';
import {aTiempo,PLAZO_MS} from '@/lib/asistente/a-tiempo';
import {avisoSinPoner,conLoDeAntes,esDeAntes,sinPoner,textoDado} from '@/lib/asistente/lo-ultimo';
import {conPrecioNuevo,decirDictada,leerContada,leerDictada} from '@/lib/asistente/cotizacion-dictada';
import {cuidadosDe,respuestaCuidada} from '@/lib/asistente/cuidado';
import {preguntaDelSitio} from '@/lib/asistente/pregunta-del-sitio';
import {sueldoPorDia} from '@/lib/asistente/sueldo-por-dia';
import {sinEsperar,solasSinEsperar} from '@/lib/asistente/sin-esperar';
import {aparatoQuemado,avisoPara,avisoSeguro,conNoMezcle,reparaAparato} from '@/lib/asistente/aviso-seguro';
import {noEspere} from '@/lib/asistente/no-espere';
import {cuantasUnidades} from '@/lib/asistente/cuantas-unidades';
import {comoSuma,entraYSale,FALTA_DE_GANANCIA,gananciaOReparto} from '@/lib/asistente/ganancia-y-reparto';
import {aceptaEscribir,casoCon,mensajeDelCaso} from '@/lib/asistente/caso';
import {yaLoTiene,casoPorReglas,cuentaSuCaso,type Caso,leerConsulta,soloApunta,valeConsulta,type Consulta} from '@/lib/asistente/consulta';
import {loQueNoSe,respuestaGeneral,type General} from '@/lib/asistente/respuestas-generales';
import {pideElPapel} from '@/lib/asistente/sin-cupo';
import {pasa,quienEs,saca,termino} from '@/lib/asistente/conserva-lo-dicho';
import {completarDocumento,conSuEncabezado,decirDocumento,deEsteTurno,esDocLeido,leerDocumento,pideElTexto,type DelDocumento} from '@/lib/asistente/documento-leido';
import {deUnaParte} from '@/lib/asistente/cuenta-de-una-parte';
import {CUPO_POR_MINUTO,delModelo,modeloPrimero,sinNegarLaLista,type TurnoDeCharla} from '@/lib/asistente/modelo-primero';
import {repartoConMedias} from '@/lib/asistente/reparto-medias';
import {cotizaElMismo,esDespido,loQueLeDeben} from '@/lib/asistente/lo-delicado';
import {danoDeMueble,esMensaje,quienLoRepara} from '@/lib/asistente/nada-se-pierde';
import {derechoLaboral,esLaboral,mandaAUnaOficina,pideAbogado} from '@/lib/asistente/laboral';
import {aLaVista,AHORA_NO,frenteALoDicho,loYaDicho} from '@/lib/asistente/sin-cupo';
import {sinLetrasAjenas} from '@/lib/asistente/letras-ajenas';
import {noTodavia} from '@/lib/asistente/antes-de-volver';
import {repartoDesigual} from '@/lib/asistente/reparto-desigual';
import {preguntaConHilo} from '@/lib/asistente/pregunta-con-hilo';
import {olorDeDesague} from '@/lib/asistente/olor-de-desague';
import {cuentaEnElTexto} from '@/lib/asistente/cuenta-en-el-texto';
import {PREGUNTA_SI_BUSCA,TEXTO_QUIZAS,quizasPeligro} from '@/lib/asistente/quizas-peligro';
import {conCambiosPuestos} from '@/lib/asistente/dato-corregido';
import {cuentaCorta} from '@/lib/asistente/cuentas-cortas';
import {humoDeTomacorriente,sinDesviar} from '@/lib/asistente/sin-desviar';
import {loNuevo,sigoCon,sigueLoAbierto} from '@/lib/asistente/sigue-lo-abierto';
import {VARIOS,avisoDeSeguridad,pidePrecio,riesgoDe,temaFijo} from '@/lib/asistente/limites';
import {saludUrgente,sinSolicitud as sinPublicar} from '@/lib/asistente/urgencia';
import {enOtroTurno,pareceOtra,vuelveA} from '@/lib/asistente/volver';
import {seccionesDelAsistente} from '@/lib/directory/assistant-places';
import {acceptsRequests} from '@/lib/data/accepts-requests';
import type {AssistantUser,ToolContext,ToolResult} from '@/lib/asistente/types';
import {POST as respuestaGuiada} from '@/app/api/ai-assistant/route';

// Asistente único (docs/asistente/plan.md). Vive en el Worker aux (cloudflare-worker.js AUX_PATH), junto con la
// respuesta guiada de /api/ai-assistant, que reutiliza tal cual para buscar (catálogo y zonas, 0 neuronas).
// POST {action:'propose',text,history,context} → classifyIntent → (buscar: respuesta guiada primero) → routeAndExtract →
//      proposeCall. NADA se guarda: las herramientas de escritura devuelven una tarjeta «Confirmar».
// POST {action:'confirm',card:{tool,input}} → applyConfirmed (única puerta de escritura; revisa permiso y entrada otra vez).
// ctx.user sale de la sesión del servidor; el permiso admin_pro es el mismo de proApiAccess (rol admin + TOTP, PRO_ENABLED).
// Registros: solo conteos (grupo, herramienta, tokens); nunca el texto, teléfonos ni correos.

const headers={'Cache-Control':'no-store, private'};
/** An answer to a flow is one more request and rarely uses the model: its own, wider limit (many phones share one address). */
const FLUJO_POR_MINUTO=120;
const PROPONER_POR_MINUTO=40,PROPONER_POR_DIA_CUENTA=300,CONFIRMAR_POR_MINUTO=20,CONFIRMAR_POR_DIA_CUENTA=150;
/** Tope global diario de llamadas reales al modelo (como el de Pro); ASISTENTE_TOPE_DIARIO=0 apaga el modelo. */
const TOPE_DIARIO_DEFECTO=2000;
/** Presupuesto de tokens por petición: salida máxima del modelo (la entrada se limita en presupuestoDeTexto; los tiempos y
 *  el reintento con el modelo rápido los pone routeAndExtract). */
const MAX_TOKENS_SALIDA=600;
/** A flow writes longer texts (a letter): its own ceiling. */
const MAX_TOKENS_FLUJO=1600;

/** A pasted list (the lines of a quote, a résumé) is longer than a question. */
const FLUJO_TEXTO_MAX=4000;
const falla=(status:number,error:string,reason?:string)=>Response.json({error,...(reason?{reason}:{})},{status,headers});
const WEEKDAYS=['domingo','lunes','martes','miércoles','jueves','viernes','sábado'];
function hoyCR(now=new Date()){const local=new Date(now.getTime()-6*3600000);return {date:local.toISOString().slice(0,10),weekday:WEEKDAYS[local.getUTCDay()]!};}

type AiBinding={run(model:string,inputs:Record<string,unknown>):Promise<unknown>};
async function workersAi():Promise<AiBinding|null>{
 try{const {getCloudflareContext}=await import('@opennextjs/cloudflare');return (getCloudflareContext().env as {AI?:AiBinding}).AI??null;}catch{return null;}
}

/** La cuenta de la sesión. isAdminPro replica proApiAccess: PRO_ENABLED, rol admin verificado (TOTP), sin bloqueo ni baneo. */
async function usuarioDeSesion():Promise<AssistantUser|null>{
 const supabase=await createClient();
 const user=await knownPerson(supabase);
 if(!user)return null;
 const db=createAdminClient();
 const [{data:profile},banned]=await Promise.all([db.from('profiles').select('role,is_disabled,is_provider').eq('id',user.id).maybeSingle(),proBannedFlag(db,user.id)]);
 if(!profile||profile.is_disabled)return {id:user.id,isProfessional:false,isAdminPro:false};
 const isAdminPro=PRO_ENABLED&&profile.role==='admin'&&banned===false&&Boolean(await getApiAdmin());
 return {id:user.id,isProfessional:profile.is_provider===true,isAdminPro};
}

/** The businesses the account of the session manages right now, from the database and not from its copy: somebody removed a minute ago has none. */
async function susNegocios(id:string):Promise<Suyos>{
 const nada:Suyos={negocios:[],reclamos:[]};
 if(!DIR_ENABLED)return nada;
 try{
  const db=createAdminClient(),[{businessPlaces},{openClaims},perfil]=await Promise.all([import('@/lib/directory/business-access'),import('@/lib/directory/open-claims'),db.from('profiles').select('is_disabled').eq('id',id).maybeSingle()]);
  if(!perfil.data||perfil.data.is_disabled)return nada;
  const [negocios,reclamos]=await Promise.all([businessPlaces(db,id),openClaims(db,id)]);
  return {negocios,reclamos};
 }catch{return nada;}
}

/** null = autorizado; si no, la respuesta que lleva a Negocio › Configuración › Integraciones. Falla cerrado. */
async function permisoDeIaPro(owner:string,locale:'es'|'en'):Promise<AsistenteReply|null>{
 const [{readSettings},{consentCoversWorkersAi},{aiErrorCopy}]=await Promise.all([import('@/lib/pro/ai/service'),import('@/lib/pro/assistant/model'),import('@/lib/pro/ai/features')]);
 let reason:'consent_required'|'consent_outdated'|null=null;
 try{const settings=await readSettings(createAdminClient(),owner);reason=!settings.consent?'consent_required':!consentCoversWorkersAi(settings.consentVersion)?'consent_outdated':null;}
 catch{reason='consent_required';}
 if(!reason)return null;
 return {kind:'answer',text:aiErrorCopy[reason]?.[locale]??aiErrorCopy[reason]!.es,href:`${prefijoDeIdioma(locale)}/dashboard/profesional?tab=pro_company&empresa=integraciones`,ctaLabel:(await getTranslations({locale,namespace:'asistenteApi'}))('integraciones')};
}

/** Los tableros (empleos, solicitudes, promociones) pueden leer la tabla entera hasta tres veces por pregunta. */
/** «la garita de alajuela. does it cost a lot»: a name in lower case does not make the message Spanish. */
const sinSuLugar=(text:string)=>{const f=text===text.toLowerCase()?lugarEnFrase(text)?.frase:null;return f?text.replace(new RegExp(`${f}(?: de (?:san jose|alajuela|cartago|heredia|guanacaste|puntarenas|limon))?`,'i'),' '):text;};
const TABLEROS=new Set(['buscar_empleos','buscar_solicitudes','buscar_promociones']);
const TABLERO_POR_MINUTO=30;
/** «Publicar una solicitud con esto»: about the last list. */
const CON_ESTO=/\b(?:con esto|con eso|with this|with that)\b/i;
/** With a request already open, its button under the answer would start another one. */
const sinSolicitud=(r:AsistenteReply):AsistenteReply=>r.kind==='answer'&&r.followUps?{...r,followUps:r.followUps.filter(f=>!/solicitud|request/i.test(f.text))}:r;
/** Searches read profiles and the copy of the directory: their own limit. Wide: a phone
 *  network or a home shares one address, and with 10 a minute a person was stopped at the second message (2026-12-23). */
const BUSQUEDA_POR_MINUTO=60,BUSQUEDA_POR_DIA=3000;
/** Several limits read at the same time: the answer waits for one trip to the database, not for each. */
const primero=async(...limites:(Promise<Response|null>|null)[])=>(await Promise.all(limites)).find(Boolean)??null;
async function limiteDeTableros(req:Request,tools:string[]){
 if(tools.includes('buscar_opciones')){
  const limited=await primero(enforceRateLimit(req,'ai-assistant-directory',BUSQUEDA_POR_MINUTO,60000),enforceRateLimit(req,'ai-assistant-directory-day',BUSQUEDA_POR_DIA,86400000));
  if(limited)return limited;
 }
 return tools.some(name=>TABLEROS.has(name))?enforceRateLimit(req,'asistente-tablero',TABLERO_POR_MINUTO,60000):null;
}

function mismoOrigen(req:Request){
 const host=req.headers.get('host')||new URL(req.url).host;
 return req.headers.get('origin')===`${new URL(req.url).protocol}//${host}`;
}

/** All the questions to the model of one message share the same time (a-tiempo.ts); a request made inside another one keeps its clock. */
const PLAZOS=new WeakMap<Request,number>();
const plazoDe=(req:Request)=>{const p=PLAZOS.get(req)??Date.now()+PLAZO_MS;PLAZOS.set(req,p);return p;};
const conSuReloj=(de:Request,req:Request)=>{PLAZOS.set(req,plazoDe(de));return req;};
/** The model for a flow: a real call counts in the daily limit; null = no model or limit reached. */
const modeloDeFlujo=(req:Request,/** modelo-primero.ts has its own clock and never asks twice. */directo=false)=>async():Promise<AiRunner|null>=>{
 console.log('[asistente] model',JSON.stringify({path:'flujo'}));
 const binding=await workersAi();
 // Over the limit per minute the flow goes on without the model, question by question.
 if(!binding||await enforceRateLimit(req,'asistente',PROPONER_POR_MINUTO,60000)||await topeDiarioAlcanzado())return null;
 const run:AiRunner=(model,inputs)=>binding.run(model,{...inputs,max_tokens:Math.min(Number(inputs.max_tokens)||MAX_TOKENS_SALIDA,MAX_TOKENS_FLUJO)});
 return directo?run:aTiempo(run,plazoDe(req));
};
/** Quotes in the chat: off unless ASISTENTE_COTIZACIONES=on. Off, the assistant sends to the tool that makes them. */
const cotizacionesEnChat=()=>flujosDelChat()&&process.env.ASISTENTE_COTIZACIONES?.trim()==='on';
/** A chat with a guided flow open sends its state; photos already uploaded arrive as `respuesta`. */
function flujoDeLaPeticion(raw:Record<string,unknown>){
 const estado=esquemaDeEstado.safeParse(raw.flujo);if(!estado.success)return null;
 const flujo=getFlujo(estado.data.id);if(!flujo)return null;
 const r=raw.respuesta as {campo?:unknown;valor?:unknown}|undefined;
 const respuesta=r&&typeof r.campo==='string'&&Array.isArray(r.valor)?{campo:r.campo.slice(0,60),valor:r.valor.filter((v):v is string=>typeof v==='string'&&v.length<=600).slice(0,10)}:undefined;
 return {flujo,estado:estado.data,respuesta};
}

async function topeDiarioAlcanzado(){
 const n=Number(process.env.ASISTENTE_TOPE_DIARIO);
 const tope=Number.isInteger(n)&&n>=0&&n<=100000?n:TOPE_DIARIO_DEFECTO;
 if(tope===0)return true;
 return !!(await enforceRateLimitKey('asistente-global:'+new Date().toISOString().slice(0,10),tope,86400000));
}

/** La respuesta guiada de siempre (/api/ai-assistant), llamada en el mismo proceso: misma sesión y mismas cookies. */
async function guiada(req:Request,body:Record<string,unknown>,locale:'es'|'en'):Promise<{replies:AsistenteReply[];understood:boolean}|null>{
 const h=new Headers(req.headers);h.delete('content-length');h.set('content-type','application/json');
 const res=await respuestaGuiada(new Request(new URL('/api/ai-assistant',req.url),{method:'POST',headers:h,body:JSON.stringify(body)}));
 if(!res.ok)return null;
 const payload=await res.json().catch(()=>null) as Record<string,unknown>|null;
 if(!payload?.answer)return null;
 return {replies:respuestaGuiadaAReplies(payload,locale),understood:payload.understood!==false};
}

const enIdioma=(r:ToolResult,idioma:'es'|'en'):ToolResult=>r.kind==='question'&&r.flujo?{...r,flujo:{...r.flujo,estado:{...r.flujo.estado,idioma}}}:r.kind==='confirm'&&r.card.flujo?{...r,card:{...r.card,flujo:{...r.card.flujo,idioma}}}:r;
/** A request, an account or an appointment they already have: that is not a form of this chat. */
const SOBRE_LO_SUYO=/\b(?:cancel|cerr|cierr|elimin|borr|clos|delet)\w*\b.{0,30}\b(?:solicitud|cuenta|cita|reserva\w*|request|account|appointment|booking|suscrip\w*|subscription)\b/i;
/** «Cancelar la mesa que reservé»: one thing by its name, not this conversation. */
const CANCELA_ALGO=/\b(?:cancel(?:ar|o|e)?|anul(?:ar|o|e))\s+(?:la|el|las|los|mi|una?|the|my|our)\s+(?!(?:whole|solicitud|curr[ií]cul\w*|cv|carta|cotizaci[oó]n|publicaci[oó]n|pedido|formulario|request|resume|letter|cover|quote|post)\b)\p{L}{3,}/iu;
/** «Entonces publíquelo», «ok let's do the request»: post what is being talked about. */
const PUBLIQUELO=/^(?:(?:ok|okay|si|bueno|entonces|mejor|dele|and|then|well|yes|please|por favor) )*(?:(?:yo )?(?:(?:la|lo|voy a|vamos a|quiero|prefiero) )?(?:publi(?:co|car|carl[oa]|quel[oa]|quemosl[oa]|quemos|que(?: eso)?))(?: (?:mejor|la solicitud|una solicitud))?|(?:hagamos|hagame|prepare|preparemos|mande|quiero|hacer|publicar|publique) (?:la|una|esa) solicitud|(?:(?:lets|let us|let me|ill|i will|id rather|i would rather|can i|i want to|i can) )?(?:just )?(?:post|publish)(?: (?:it|that|one|what i need))?(?: instead)?|(?:(?:lets|let us|we can|can we|i want to|id like to) )?(?:do|make|post|send|prepare|start|create) (?:the|a|my) request)(?: (?:entonces|then|please|por favor|gracias|thanks))*$/;
/** A recommendation or a statement for somebody: they write it. «Recomendación de una niñera» looks for one. */
/** A letter or a statement, with its greeting: no list under it. */
const ES_UN_PAPEL=/(?:^|\n)\s*["“]?(?:Estimad[oa]|Dear |To whom|A quien corresponda|(?:INVOICE|RECEIPT|FACTURA|RECIBO)\s*\n)/;
const PAPEL_PARA=/^(?:(?:una?|la|ocupo|necesito|quiero|i need|write|a|the) )*(?:carta de )?(?:(?:recomendacion|referencia|constancia|recommendation|reference)(?: letter)? (?:para|for) (?:una?|la|el|mi|my|our|a|an|the) |(?:constancia|comprobante|proof|statement|letter) (?:de que|that|saying|stating) )/;
type Dicho={/** Their messages, with each part that was asked again in its place (cuenta-de-la-charla.ts). */cuenta?:ReturnType<typeof conAclaraciones>;/** The chat that came is longer than what was sent. */cortado?:boolean;/** A model read the sum, and it was compared there. */leida?:boolean;/** The first model answered, and it was checked there. */delPrimero?:true;/** The first model was for this message and it did not answer: the chat, to not go against it (sin-cupo.ts). */sinPrimero?:TurnoDeCharla[];/** Its fixed text says it all (sin-esperar.ts): no warning on top. */completa?:boolean;/** A fixed answer that says to go now (no-espere.ts). */urgente?:boolean;/** A fixed warning that goes before what they asked for (aviso-seguro.ts). */seguro?:string;/** A message to fill in, when nothing better comes for somebody who has to write to another person. */corto?:string;/** They asked for a result of their numbers. */pideTotal?:boolean;/** Which document's tool was opened after each message of `todo`. */abrio?:readonly (Doc|null)[];/** What was asked before each message of `todo`, and before this one. */pidio?:readonly (Pide|null)[];/** Answered from what was open (sigue-lo-abierto.ts): nothing more general takes its place. */sigue?:boolean;/** A message to the public assistant that passed the first checks. */publico?:boolean;texto:string;locale:'es'|'en';antes:string[];avisos:string;/** Where the last search was. */lugar?:string;/** A form of before was open and is over. */cerro?:boolean;/** Signed in, without a professional profile. */cliente?:boolean;/** A danger that no rule knew, read by the model in the question it was already asked. */peligro?:Peligro|null;/** The chat as it goes, only when there is no form open. */turnos?:{role:'user'|'assistant';content:string}[];profesional?:boolean;sesion?:boolean;/** All they wrote in this chat, not only the last messages. */todo?:string[];/** The reading of the sum was not sure: its figure, or null when the numbers are not of one sum (cuenta-leida.ts). */cifra?:string|null;/** No model said which letter it is: this goes in the place of the tool of cover letters, and of nothing else (otra-carta.ts). */sinCarta?:string|null;/** The model was already asked which document it is. */leyoCarta?:boolean;/** A model was asked about the sum. */leyo?:boolean};
/** Today as a letter says it, in both languages, so that «el 30» has its month. */
const enPalabras=(fecha:string)=>(['es','en'] as const).map(l=>new Date(`${fecha}T12:00:00Z`).toLocaleDateString(l==='es'?'es-CR':'en-US',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})).join(', ');
/** A text to copy, and under it what the last message said and it does not have (lo-ultimo.ts). */
const conAviso=(x:string,ultimo:string,l:'es'|'en'):string=>{const t=termino(ultimo,false)||pideElPapel(ultimo)||pasa(ultimo)||saca(ultimo)?null:textoDado(x),y=t?avisoSinPoner(sinPoner(t,ultimo),l):'';return y?`${x}\n${y}`:x;};
/** An advice («with no experience, put…») to a message that also told something they did: that it was read, and how to get it in the text. Round 72. */
const conLoContado=(x:string,crudo:string,l:'es'|'en'):string=>{const y=sinPoner('.',crudo).find(z=>/^(?:(?:y|pero|and|but|s[ií]|yo|i) )*(?:ayud[eé]|trabaj[eé]|cuid[eé]|vend[ií]|limpi[eé]|cocin[eé]|atend[ií]|helped|worked|cleaned|cooked|sold|took care)(?!\p{L})/iu.test(z));return y?`${x}\n${l==='es'?`Esto que me contó sirve: "${y}". Cuando quiera el texto para copiar, dígame "escríbalo".`:`What you told me helps: "${y}". When you want the text to copy, tell me "write it".`}`:x;};
/** The last answer, whole: the history is cut at 400 characters, and a letter is longer. */
const ultimoDicho=(h:unknown):string=>{const x=Array.isArray(h)?(h as {role?:unknown;content?:unknown}[]).findLast(y=>y?.role==='assistant')?.content:'';return typeof x==='string'?x.slice(0,2500):'';};
const BOTON_GENERAL={septico:['genSepticoBoton','genSepticoTexto'],techos:['genTechosBoton','genTechosTexto'],inodoro:['genInodoroBoton','genInodoroTexto'],pintura:['genPintarBoton','genPintarTexto']} as const;
/** A plain answer (respuestas-generales.ts), with its button or its question. */
function enGeneral(g:General,copia:Awaited<ReturnType<typeof getTranslations>>,l:'es'|'en'):AsistenteReply{
 const datos={...g.datos};if(g.clave==='genAguinaldoFalta')datos.falta=(datos.falta??'').split(',').map(x=>copia(({monto:'genFaltaMonto',dias:'genFaltaDias',desde:'genFaltaDesde'} as Record<string,string>)[x]!)).join('; ');
 const text=copia(g.clave,datos),varios=g.trabajos?respuestaFija('varios',l):null;
 return varios?.kind==='question'?{kind:'question',text,chips:varios.chips}:{kind:'answer',text,followUps:g.busca?[{label:copia(BOTON_GENERAL[g.busca][0]),text:copia(BOTON_GENERAL[g.busca][1])}]:masOpciones(copia)};
}
/** The chat of the browser forgets the old form, unless this answer opens a search of its own. */
async function conFinDeFlujo(r:Response):Promise<Response>{
 if(!r.ok)return r;
 const cuerpo=await r.json() as {replies?:AsistenteReply[]};
 return Response.json({...cuerpo,...(cuerpo.replies?.some(x=>x.kind==='question'&&x.flujo)?{}:{finDeFlujo:true})},{headers});
}
/** No answer of the public assistant ends without something to tap (salida.ts), also when something failed here. */
async function conOpciones(r:Response,dicho:Dicho):Promise<Response>{
 if(!dicho.publico||!r.ok&&r.status!==500&&r.status!==503)return r;
 const copia=await getTranslations({locale:dicho.locale,namespace:'asistenteApi'}),items=opciones(dicho.locale,copia,PRO_ENABLED);
 const cuerpo=await r.json().catch(()=>({})) as {replies?:AsistenteReply[]};
 if(!r.ok)return Response.json({replies:[{kind:'answer',text:copia('falloOpciones'),items}],group:'general'},{headers});
 // «Ok» as the first message is not a goodbye.
 const solas=(dicho.antes.length?['emergencia','cierre','gracias'] as const:['emergencia','cierre'] as const).map(t=>{const x=respuestaFija(t,dicho.locale);return x.kind==='answer'?x.text:'';}).concat(solasDePeligro(dicho.locale),solasSinEsperar(dicho.locale));
 return Response.json({...cuerpo,...(cuerpo.replies?{replies:conSalida(dicho.cliente?cuerpo.replies.map(x=>paraUnCliente(x,dicho.locale)):cuerpo.replies,items,solas)}:{})},{headers});
}
/** Round 57: an answer that says nothing of what was asked (the same card again, the category of a loose word, «I did not get that») is read once more
 *  against the closed list of checked answers (elegir-respuesta.ts). Danger and health never go through here. */
const BOTON_ESCRITO=/^(?:.* (?:cerca de mi|near me)|que necesito para registrarlo|what do i need to register it|y si mi negocio ya aparece|what if my business is already listed)$/;
const COMO_ESTA=/^(?:(?:ya|aun|todavia|y|pero|es que|el|ella|mi \w+|and|but|he|she) )*(?:esta|estaba|quedo|sigue|lo tengo|la tengo|lo tenemos|la tenemos|tiene|respira|hes|shes|is(?! there)|its|was|has) /;
const NOMBRA_DOCUMENTO=/\b(?:curriculum|cv|hoja de vida|carta|resume|cover letter)\b/;
const PIDE_LA_HERRAMIENTA=/^(?:\S+ ){0,2}(?:como (?:hago|creo|empiezo|abro)|hacer|quiero hacer|ocupo hacer|abrir|how do i (?:make|create|start|open)|make|open) (?:(?:el|la|un|una|mi|my|a|the) )?(?:curriculum|cv|carta|resume|cover letter|letter|cotizacion|quote)\W*$/;
const copiaDe=(l:'es'|'en',que:string)=>l==='en'?`Noted: "${que.replace(/["“”]/g,'')}". If you want me to look for someone, tell me what for and in which area.`:`Anotado: "${que.replace(/["“”]/g,'')}". Si quiere que le busque a alguien, dígame para qué y en qué zona.`;
/** With the resume or the letter open by their own words, what can be asked of it, in place of the general menu. After everything else had its turn. */
async function conDocumento(r:Response,dicho:Dicho):Promise<Response>{
 if(!dicho.publico||!r.ok||!dicho.turnos)return r;
 const c=await r.json() as {replies?:AsistenteReply[]},x=c.replies?.[0],l=dicho.locale,igual=()=>Response.json(c,{headers});
 if(c.replies?.length!==1||!x||x.kind!=='answer'||!/^(?:No le entend[ií]|Empecemos por algo sencillo|I did not quite (?:get|understand)|Let us start simple)/.test(x.text??''))return igual();
 const antes=dicho.antes.slice(-6),deOtra=antes.some(y=>/\b(?:renunci\w*|caser[oa]|due[nñ][oa]|escuela|vacaciones|banco|permiso|queja|landlord|school|resign\w*|apartamento)\b/i.test(y))&&!antes.some(y=>/\b(?:curr[ií]culum|cv|resume|hoja de vida)\b/i.test(y)),doc=documentoHablado([],dicho.texto)??(deOtra?null:docDe(antes.slice(-4),false));
 if(!doc)return igual();
 const dato=!preguntaAlgo(dicho.texto)&&!/^\W*(?:no|s[ií]|yes|ok|skip|omitir|saltar|sigamos|listo|next|siguiente)\W*$/i.test(dicho.texto)?textoVerificado('doc_dato',l,{sesion:!!dicho.sesion,profesional:!!dicho.profesional,asunto:doc})?.texto:null,texto=dato&&!dicho.turnos.slice(-6).some(t=>t.content===dato)?dato:ABIERTO[doc][l];
 return Response.json({replies:[{kind:'answer',text:texto,href:`${prefijoDeIdioma(l)}/dashboard/profesional?tab=${doc}`,ctaLabel:doc==='cv'?l==='en'?'Go to my resume':'Ir a mi currículum':l==='en'?'Go to my letter':'Ir a mi carta'}],group:'general'},{headers});
}
const PESTANA:Record<Doc,[string,Record<'es'|'en',string>]>={cv:['/dashboard/profesional?tab=cv&nuevo=1',{es:'Hacer mi currículum',en:'Make my resume'}],carta:['/dashboard/profesional?tab=carta&nuevo=1',{es:'Hacer mi carta',en:'Write my letter'}],cotizacion:['/cotizar',{es:'Ir a Cotizaciones',en:'Open Quotes'}],oferta:['/registro/profesional',{es:'Ofrezco servicios',en:'I offer services'}]};
function enCursoAReply(d:RespuestaEnCurso,l:'es'|'en'):Response{
 const [ruta,ir]=PESTANA[d.doc];return Response.json({replies:[{kind:'answer',text:l==='es'?d.texto.replace(/(?<![\d.,])(\d{1,3})\.5(?= (?:d[ií]as?|horas?)\b)/g,'$1,5'):d.texto,href:`${prefijoDeIdioma(l)}${ruta}`,ctaLabel:ir[l],...(d.seguir?{followUps:d.seguir.map(x=>({label:x,text:x}))}:{})}],group:'general'},{headers});
}
/** Round 87: with a resume, a letter or a quote under way, what goes under an answer is that document, not the general menu, and «is it one of these?» asks
 *  for what they were telling. The last step: nothing else changes the answer after it. */
async function conSuDocumento(r:Response,dicho:Dicho):Promise<Response>{
 if(!dicho.publico||!r.ok)return r;
 const l=dicho.locale,todo=dicho.todo??[],ahora=documentoEnCurso(todo,dicho.texto,l,dicho.abrio,dicho.pidio)?.doc,/* A message that nobody understood does not close it. */antes=ahora||!todo.length?undefined:documentoEnCurso(todo.slice(0,-1),todo.at(-1)!,l,dicho.abrio?.slice(0,-1),dicho.pidio?.slice(0,-1))?.doc;if(!ahora&&!antes)return r;
 const cuerpo=await r.json() as {replies?:AsistenteReply[]},copia=await getTranslations({locale:l,namespace:'asistenteApi'}),menu=opciones(l,copia,PRO_ENABLED).map(x=>x.href).join(),x=cuerpo.replies?.at(-1);
 if(x?.kind!=='answer'||x.items?.map(i=>i.href).join()!==menu)return Response.json(cuerpo,{headers});
 const perdido=[copia('noEntendiOpciones'),copia('queBuscaOtra')].includes(x.text),doc=ahora??(perdido?antes:undefined);if(!doc||doc==='oferta')return Response.json(cuerpo,{headers});
 const [ruta,ir]=PESTANA[doc],resto={kind:x.kind,...(x.busqueda?{busqueda:x.busqueda}:{}),...(x.followUps&&!perdido?{followUps:x.followUps}:{})};
 return Response.json({...cuerpo,replies:[...cuerpo.replies!.slice(0,-1),{...resto,text:perdido?copia('noEntendiDocumento'):x.text,href:`${prefijoDeIdioma(l)}${ruta}`,ctaLabel:ir[l]}]},{headers});
}
/** What the amounts of the quote add up to; null if one of them has no sure place, or something else changes the total. */
function totalDicho(todo0:readonly string[],l:'es'|'en'):string|null{
 const todo=sinLoQuePoneElCliente(todo0);
 /* Something that goes free is not in the sum for sure, unless it is only a gift with no price. */if(conRegalo([...conCambiosDeIdea(todo).xs,'']).some(x=>/\b(?:gratis|por cuenta (?:mia|nuestra)|cortesia|sin costo|se l[oa]s? regalo|no (?:se )?l[eoa]s? (?:la )?cobro|waive\w*|on me|on the house|for free|free of charge|no charge)\b/.test(fold(x))))return null;
 const c=cuentaDeLaCharla([...conPorcentajes(conRebajaAcordada(todo,l)),l==='es'?'cuánto es el total':'how much is the total'],l,false);
 /* With a percent off, what is left is the total. */const menos=c&&'texto' in c?/(?:Con [\d,]+ % menos|With [\d.]+% off) \([^)]*\): ([₡$][\d.,]*\d)\.$/.exec(c.texto)?.[1]:null;if(menos)return menos;
 return c&&'texto' in c&&!/(?:% menos|% off|Con la rebaja|With the discount)/.test(c.texto)&&/[+×]/.test(c.texto)&&(c.texto.match(/=/g)??[]).length===1?c.suma:null;
}
/** An answer that took one word of what they were telling: a list, the menu, «in which province?», the same button again. */
/** Only «I did not understand»: what is said of a list, or of what was noted, is an answer. */
const NO_LEYO=/^(?:No le entend[ií]|Empecemos por algo sencillo|I did not quite (?:get|understand)|Let us start simple|Todav[ií]a no (?:encontr[eé]|identifiqu[eé])|I have not identified|I found no)/;
const SIN_LEER=/^(?:No pude responder en este|I could not answer|Publique una solicitud|Post a request|No le entend[ií]|Empecemos por algo sencillo|I did not quite (?:get|understand)|Let us start simple|Anotado|Noted|¿Busca |Are you looking for |Puede ser una de estas|It could be one|Todav[ií]a no (?:encontr[eé]|identifiqu[eé]|tengo un precio)|I (?:found no|have not identified|do not have a published)|Por ahora no hay|There are no|There is nothing|Eso se escribe directamente|You write that directly|Eso sirve\. En el curr|That helps\. In the resume|Sobre su (?:curr[ií]culum|carta) le puedo|About your (?:resume|letter), I can|Eso conf[ií]rmelo directamente|Eso no lo puedo confirmar|I cannot confirm|Los perfiles no lo dicen|The profiles do not say|No tienen el tel[eé]fono publicado|Cuando quiera, escr[ií]bame|Con eso no puedo ayudarle|I cannot help with that)/;
const esLista=(x:AsistenteReply):boolean=>'busqueda' in x&&!!x.busqueda||x.kind==='question'&&!!x.chips?.length&&!/IVA|VAT|colones|es por todo o por unidad|for all of them or for each/.test(x.text)||'items' in x&&!!x.items?.some(i=>/\/(?:profesionales|lugares|negocio)/.test(i.href));
/** What they tell is not a search (sin-desviar.ts): it takes the place of a list, the menu, «in which province?» or the same answer again, and never of a good one. */
async function conSentido(r:Response,dicho:Dicho):Promise<Response>{
 if(!dicho.publico||!r.ok||!dicho.turnos||dicho.sigue||dicho.peligro||flujosDelChat()||riesgoDe(dicho.texto,dicho.antes)||saludUrgente(dicho.texto,dicho.antes,dicho.locale))return r;
 const l=dicho.locale,dichos=dicho.turnos.filter(t=>t.role==='assistant').map(t=>t.content),s=sinDesviar(dicho.texto,{antes:dicho.antes,dichos,lista:null,l});if(!s)return r;
 const c=await r.json() as {replies?:AsistenteReply[]},x=c.replies?.[0],igual=()=>Response.json(c,{headers});
 if(!x||x.kind==='confirm'||x.kind==='draft'||!('text' in x)||x.text?.includes('9-1-1'))return igual();
 // With a document open, only what cannot be of it.
 if(!/^(?:fuga|factura|costo_documento)$/.test(s.caso)&&documentoEnCurso(dicho.todo??[],dicho.texto,l,dicho.abrio,dicho.pidio))return igual();
 const lista=esLista(x),repite=!/[=₡$]/.test(x.text!)&&!!dichos.at(-1)&&dichos.at(-1)!.length>60&&x.text!.slice(0,60)===dichos.at(-1)!.slice(0,60),deCotizar=s.caso==='factura'&&/^(?:En Cotizaciones|In Quotes|Las cotizaciones|Quotes for|Eso se|You write)/.test(x.text!);
 if(s.caso==='fuga'&&lista&&x.kind==='answer'){console.log('[asistente] propose',JSON.stringify({path:'sin_desviar',caso:'fuga_lista'}));return Response.json({...c,replies:[{...x,text:`${l==='es'?'Mientras tanto, cierre la llave de paso (la de debajo, o la general junto al medidor) y no toque enchufes ni aparatos con agua cerca.':'Meanwhile, close the shut-off valve (the one underneath, or the main one next to the meter) and do not touch outlets or appliances with water near them.'}\n\n${x.text}`},...c.replies!.slice(1)]},{headers});}
 if(s.caso!=='costo_documento'&&!(s.caso==='comparar'&&/^(?:No hay (?:un )?m[aá]ximo|There is no maximum)/.test(x.text!))&&!SIN_LEER.test(x.text!)&&!repite&&!deCotizar&&!(lista&&!/^(?:dos_pisos|ruido|factura|fuga)$/.test(s.caso)))return igual();
 console.log('[asistente] propose',JSON.stringify({path:'sin_desviar',caso:s.caso}));
 const h=s.herramienta?PESTANA[s.herramienta.slice(6) as Doc]:null;
 return Response.json({replies:[{kind:'answer',text:s.texto,...(h?{href:`${prefijoDeIdioma(l)}${h[0]}`,ctaLabel:h[1][l]}:{}),...(s.seguir?{followUps:s.seguir.map(y=>({label:y,text:y}))}:{})}],group:'general'},{headers});
}
/** `tarde`: after the other readers of documents, only for what nobody knew. */
async function conEnCurso(r:Response,dicho:Dicho,tarde=false):Promise<Response>{
 if(!dicho.publico||!r.ok||!dicho.turnos||dicho.sigue||dicho.peligro||flujosDelChat())return r;
 const l=dicho.locale,k=documentoEnCurso(dicho.todo??[],dicho.texto,l,dicho.abrio,dicho.pidio);if(!k){const ya=(dicho.todo??[]).slice(-4).some(x=>cuentaLoSuyo(x,l))&&dicho.turnos.some(t=>t.role==='assistant'&&(t.content===LO_SUYO[l].texto||t.content===LO_SUYO_MAS[l]));if(!cuentaLoSuyo(dicho.texto,l)&&!(ya&&trozoDe(dicho.texto,l))||riesgoDe(dicho.texto,dicho.antes))return r;const c=await r.clone().json() as {replies?:AsistenteReply[]},x=c.replies?.[0];return x&&'text' in x&&x.text&&/^(?:No le entend|Empecemos por algo|I did not quite|Let us start|¿Busca |Are you looking for|¡Hola!|Hello|Hi)/.test(x.text)?Response.json({replies:[{kind:'question',text:ya?LO_SUYO_MAS[l]:LO_SUYO[l].texto,chips:LO_SUYO[l].opciones.map(y=>({label:y,text:y}))}],group:'general'},{headers}):r;}if(riesgoDe(dicho.texto,dicho.antes)||saludUrgente(dicho.texto,dicho.antes,l))return r;
 const c=await r.json() as {replies?:AsistenteReply[]},x=c.replies?.[0],igual=()=>Response.json(c,{headers});
 if(!x||x.kind==='confirm'||x.kind==='draft'||!('text' in x)||x.text?.includes('9-1-1')&&!/No doy consejos m[eé]dicos|I do not give medical advice/.test(x.text))return igual();
 /* «Ando buscando brete y ocupo el currículum»: both were answered. */if(k.abre&&c.replies!.length>1)return igual();
 /* «Cuánto me tiene que dar en total», when it cannot be added up: that is the answer. */const cuentan=PIDE_CUENTA.test(fold(dicho.texto))||/^(?:y |and |entonces |so )*(?:cuanto|how much)\b/.test(fold(dicho.texto));if(cuentan&&/^(?:No se lo puedo sumar|I cannot add)/.test(x.text))return igual();
 const lista=esLista(x),ficha=textosDeFicha(l).some(f=>x.text!.startsWith(f))||/^(?:Las cotizaciones para sus clientes|Quotes for your clients)/.test(x.text),primera=!dicho.todo?.length,antes=primera?null:documentoEnCurso((dicho.todo??[]).slice(0,-1),dicho.todo!.at(-1)!,l,dicho.abrio,dicho.pidio?.slice(0,-1));
 /* «Cuido adultos mayores» is one more fact: the advice for another matter does not take it. */const dato=!!antes&&!cuentan&&(k.datos.length>antes.datos.length||k.dudas.length>antes.dudas.length&&/^(?:No se lo puedo|I cannot add)/.test(x.text))&&!esPregunta(dicho.texto)&&/^(?:Eso cuenta como experiencia|That counts as experience|Siga en este orden|Go on in this order|Ponga solo el a[nñ]o|Put only the year|No se lo puedo sumar con seguridad: alg|I cannot add it up safely: some)/.test(x.text);
 /* Another matter in the middle of the quote: its answer, and back to what was told, which is still there (round 82). */
 if(k.doc==='cotizacion'&&antes?.datos.length&&!lista&&!SIN_LEER.test(x.text)&&x.kind==='answer'){
  const vuelve=k.dudas.length>antes.dudas.length&&rebajaPedida(dicho.texto)?avisoDeRebaja(k,l):esPregunta(dicho.texto)&&k.datos.length===antes.datos.length&&!/=|[₡$]\d|(?:cotizaci[oó]n sigue|quote is still|escríbalo|write it)/.test(x.text)?vuelveALaCotizacion(k,l):'';
  if(vuelve&&!x.text.includes(vuelve)){const {opciones:_,...y}=x as typeof x&{opciones?:unknown};void _;return Response.json({...c,replies:[{...y,text:`${x.text}\n${vuelve}`,href:x.href??`${prefijoDeIdioma(l)}${PESTANA.cotizacion[0]}`,ctaLabel:x.href?x.ctaLabel:PESTANA.cotizacion[1][l]}]},{headers});}
 }
 if(!lista&&!SIN_LEER.test(x.text)&&!(ficha&&antes&&!esPregunta(dicho.texto))&&!dato)return igual();
 /* «Plomero en Heredia», right after the button: that is what they are looking for. */if(lista&&x.kind==='answer'&&!antes?.datos.length&&/^\s*\p{L}+(?: \p{L}+)? (?:en|in) \p{Lu}\p{L}+(?: \p{L}+)?\s*$/u.test(dicho.texto))return igual();
 const d=anotaEnCurso(k,dicho.texto,{antes,dichos:dicho.turnos.filter(t=>t.role==='assistant').map(t=>t.content),l});if(!d||/* A failure that came after the first look: what they told is noted all the same. */(d.caso==='curso_nose')!==tarde&&!(tarde&&k.doc==='cv'&&/^(?:No pude responder|I could not answer)/.test(x.text))||d.caso==='curso_nose'&&'busqueda' in x&&!!x.busqueda&&x.kind==='answer')return igual();
 console.log('[asistente] propose',JSON.stringify({path:'en_curso',caso:d.caso}));return enCursoAReply(d,l);
}
/** The messages of the sum that is open, also the ones that are out of the last 8: back while they speak of amounts, with two others in between at most. */
function deEstaCuenta<T extends {role:string;content:string}>(todo:readonly T[],ultimos:readonly T[]):readonly T[]{
 let i=todo.length-ultimos.length,vacios=0,desde=i;if(i<=0)return ultimos;
 for(i--;i>=0&&vacios<=2;i--){const h=todo[i]!;if(h.role!=='user')continue;const ns=numerosDichos(h.content);if(ns.some(n=>n.monto||n.valores[0]!>=100||/%|por ?ciento|percent|[$₡]|\b(?:dollars?|d[oó]lares|usd|bucks|colones|each|cada un[oa])\b/i.test(h.content))){vacios=0;desde=i;}else if(!ns.length)vacios++;}
 return todo.slice(desde);
}
/** Only what cannot be read another way: «plus 25 for parts», «they already gave me 50», «10 % de descuento», «it is in dollars». «La mano de obra es 110» may take the place of another amount: it is not added here. */
function sigueLaCuenta(x:string):boolean{
 const t=fold(x).replace(/['’]/g,'').replace(/[.,!]+$/,'').trim();if(t.split(/\s+/).length>11||esPregunta(x)||/\b(?:no|not|mejor|perdon|sorry|actually|digo|wait|son|eran?|cobraba|busco|necesito|i need|si|if)\b/.test(t.replace(/^(?:ya|already) /,'')))return false;
 const n=numerosDichos(x).length;
 return n===1&&/^(?:y|and|mas|plus|also|tambien|ademas|agreg\w+|add|sum\w+) .*\b(?:de|por|for|en|del?)\b/.test(t)||n===1&&/\b(?:ya|already|adelant\w*|anticipo|deposit\w*|up front|sena|abono)\b/.test(t)&&/\b(?:me|they|he|she|client[ea]?|customer|le)\b.*\b(?:dio|dieron|pag\w+|gave|paid|deposit\w*|adelant\w*|abon\w*)\b/.test(t)||n===1&&/(?:%|por ?ciento|percent)/.test(t)&&/\b(?:descuento|rebaj\w*|discount|off|menos|baj(?:e|ar|arle|o)|lower)\b/.test(t)||!n&&/\b(?:en|in|son) (?:dolares|dollars|usd|bucks)\b/.test(t);
}
async function conVerificada(req:Request,r:Response,dicho:Dicho):Promise<Response>{
 const turnos=dicho.turnos,texto=dicho.texto.trim();
 if(dicho.sigue||!dicho.publico||!r.ok||!turnos||texto.length<4||texto.length>400||process.env.ASISTENTE_ELEGIR?.trim()==='off')return r;
 // «Está en la cama», with somebody hurt or not answering: how they are, never a shop that sells beds. What was said about 9-1-1 stands.
 const auxilio=turnos.filter(t=>t.role==='assistant').slice(-2).findLast(t=>t.content.includes('9-1-1'));
 if(auxilio&&!dicho.peligro&&COMO_ESTA.test(fold(texto))&&!/\b(?:busco|ocupo|necesito|quiero|looking for|i need)\b/.test(fold(texto))){
  const c=await r.json() as {replies?:AsistenteReply[]};
  if(c.replies?.some(x=>'items' in x&&!!x.items?.length||'chips' in x&&!!x.chips?.length)&&!c.replies.some(x=>'text' in x&&!!x.text?.includes('9-1-1')))return Response.json({replies:[{kind:'answer',text:auxilio.content}],group:'general'},{headers});
  return Response.json(c,{headers});
 }
 if(dicho.peligro||riesgoDe(texto,dicho.antes)||saludUrgente(texto,dicho.antes,dicho.locale)||temaFijo(texto)==='emergencia'||yaHerido(texto)||turnos.slice(-6).some(t=>t.role==='assistant'&&t.content.includes('9-1-1')))return r;
 // A button says what it does: it is not a question to look for in the list.
 if(BOTON_ESCRITO.test(fold(texto).replace(/[^a-z0-9ñ ]+/g,'').trim()))return r;
 const cuerpo=await r.json() as {replies?:AsistenteReply[]},igual=()=>Response.json(cuerpo,{headers}),x=cuerpo.replies?.[0];
 if(!x||cuerpo.replies!.length!==1||!('text' in x)||!x.text||x.kind!=='answer'&&x.kind!=='question')return igual();
 if(esDeAsunto(x.text,dicho.locale))return igual();
 const copiaApi=await getTranslations({locale:dicho.locale,namespace:'asistenteApi'});
 /* «Confirm it with the institution in charge»: which one, when it is known. */if(/^(?:Eso depende de su caso|That depends on your case)/.test(x.text)&&!('items' in x&&x.items?.length)){const g=loQueNoSe(texto);if(!['genNoSe','genCadaCuanto'].includes(g.clave))return Response.json({replies:[{kind:'answer',text:copiaApi(g.clave),followUps:masOpciones(copiaApi)}],group:'general'},{headers});}
 const l=dicho.locale,dichos=turnos.filter(t=>t.role==='assistant').map(t=>t.content),asunto=asuntoDe('',dicho.antes,dichos),ultimo=dichos.at(-1)??'',lista='items' in x&&!!x.items?.length||'busqueda' in x&&!!x.busqueda;
 /* No published price, asked a second time: said another way. */x.text=otraFrase(x.text,dichos,l);
 const abierto=!!asunto||esVerificada(ultimo)||!/:$/.test(ultimo.trim().split('\n')[0]!)&&/ContrataCR|soporte|support|Cotizaciones|Quotes|rese[nñ]a|\breview\b|\b(?:su|mi|la) cuenta\b|\b(?:your|my|the) account\b/i.test(ultimo);
 const nombra=certezaDe(texto,l)==='segura'||!!lugarEnFrase(texto)||/* Which of their own businesses. */'items' in x&&!!x.items?.some(i=>/\/dashboard\//.test(i.href??'')),flojo=esFlojo({text:x.text,lista},{texto,dichos,abierto,nombra,fichas:textosDeFicha(l)}),deRegla=(id=>reglaDeMas(id,{text:x.text,lista})?null:id)(porRegla(texto,asunto,ultimo,turnos.map(t=>t.content))),/* Their own screen of photos is better than how it is done. */regla=deRegla==='msj_sin_respuesta'&&!flojo&&/de la lista|(?:on|in|from) the list/i.test(x.text)?null:deRegla==='per_casos'&&!flojo&&'href' in x&&/\/dashboard\//.test(x.href??'')?null:deRegla,deEso=!regla&&!abierto&&!BOTON_ESCRITO.test(fold(texto))&&(lista||/^(?:¿Busca |Are you looking for )/.test(x.text))&&preguntaDelTrabajo(texto),trabajo=!regla&&!abierto&&(deEso||esDelTrabajo({text:x.text,lista},{texto,dichos,nombra}));if(!flojo&&!regla&&!trabajo)return igual();
 const ficha=textosDeFicha(l).some(f=>x.text!.startsWith(f));
 // They ask for the tool itself, by its name: its card is the answer, also the second time.
 if(ficha&&!regla&&PIDE_LA_HERRAMIENTA.test(fold(texto)))return igual();
 const run=regla?null:await modeloDeFlujo(req)(),leida=regla??(run&&trabajo?await elegirRespuesta({text:texto,turnos,trabajo},run,{ASISTENTE_MODELO_ACCION:process.env.ASISTENTE_MODELO_ACCION}):null)??(run&&flojo?await elegirRespuesta({text:texto,turnos,...(flojo==='repite'&&!ficha?{propuesta:x.text}:{})},run,{ASISTENTE_MODELO_ACCION:process.env.ASISTENTE_MODELO_ACCION}):null),/* Round 61: chosen as the nearest one, of something the person never talked about. */id=leida&&leida!==IGUAL&&!vieneAlCaso(leida,[...dicho.antes,texto])?null:leida,documento=asunto==='cv'||asunto==='carta'?asunto:null;if(id===IGUAL)return igual();
 const v=id?textoVerificado(id,l,{sesion:!!dicho.sesion,profesional:!!dicho.profesional,asunto}):null,ya=!!v&&dichos.slice(-6).some(d=>d.trim().slice(0,380)===v.texto.trim().slice(0,380));
 /* Round 61: a question that also named the need («questions for a nanny interview») leaves it said for the next message. */const busca=regla&&!dichos.length&&certezaDe(texto,l)==='segura'&&'busqueda' in x&&x.busqueda?{busqueda:x.busqueda}:{},da=(text:string,ruta:string|null,ir:string|null)=>Response.json({replies:[{kind:'answer',text,...busca,...(ruta&&ir?{href:/^https?:/.test(ruta)?ruta:`${prefijoDeIdioma(l)}${ruta}`,ctaLabel:ir}:{})}],group:'general'},{headers});
 if(v){const mas=ya?VERIFICADAS.find(y=>y.id===id)?.mas?.[l]:undefined,dicha=!!mas&&dichos.slice(-6).some(d=>d.trim()===mas);
  // The same thing a third time to somebody who only tells one more detail: it is noted.
  if(trabajo&&ya&&(!mas||dicha)&&!esPregunta(texto))return lista?da(copiaDe(l,texto),null,null):igual();
  return da(!ya?v.texto:mas&&!dicha?mas:comoLeDecia(v.texto,l),v.ruta,v.ir);}
 // Nothing here answers it: said as it is, with who does know, instead of the menu or of «which service?».
 /* It has to do with that work, and nothing here answers it: that is said first, and the search stays below. */if(deEso&&!!run&&!documento&&(lista||/^(?:¿Busca |Are you looking for )/.test(x.text))){const dice=copiaApi('genNoSeOficio');if(!dichos.slice(-6).some(d=>d.startsWith(dice)))return Response.json({...cuerpo,replies:[{...x,text:/* Not «I did not get that» after an answer. */NO_LEYO.test(x.text)?dice:`${dice} ${x.text}`}]},{headers});}
 if((trabajo||flojo==='no_supo')&&!documento&&!lista&&(esPregunta(texto)||/^(?:is|are|does|do|can|es|son|hay|se puede)\b/.test(fold(texto)))&&NO_LEYO.test(x.text)&&!/:$/.test(ultimo.trim().split('\n')[0]!)){const dice=copiaApi(loQueNoSe(texto).clave);if(!dichos.slice(-6).includes(dice))return da(dice,null,null);}
 // «Y si no tengo…» goes on with what was being told; and makers of resumes, because of the word that was already on the table: nobody asked for one.
 const deLaPalabra=flojo==='suelta'&&!!run&&(/^(?:y|and|pero|but) (?:si|que pasa si|if|what if) /.test(fold(texto))||!!documento&&/curr[ií]culum|resume|cover letter|carta/i.test(x.text)&&!/curr|\bcv\b|hoja de vida|resume|letter|carta/i.test(texto));
 const pregunta=/\?\s*$/.test(texto)||/^(?:(?:y|and|pero|but) )?(?:que|como|cuando|cuant|donde|cual|puedo|se puede|what|how|when|where|which|can|do|does|is|should)\b/.test(fold(texto));
 // The card of the tool is no answer to a question about what goes in it.
 if(!(flojo==='repite'&&ficha&&!!documento&&!NOMBRA_DOCUMENTO.test(fold(texto)))&&!deLaPalabra&&!(flojo==='ficha'&&!!run&&pregunta))return igual();
 const otra=enVezDeRepetir({documento:!!documento,pregunta,l});
 return dichos.slice(-6).some(d=>d.trim()===otra)?igual():da(otra,documento?null:'/soporte',documento?null:l==='en'?'Go to support':'Ir a soporte');
}
/** Somebody is sick or hurt: hospitals, clinics, pharmacies or 9-1-1, never a request to post (urgencia.ts). */
async function enUrgencia(r:Response,dicho:Dicho):Promise<Response>{
 if(!dicho.publico||!r.ok||dicho.urgente||!saludUrgente(dicho.texto,dicho.antes,dicho.locale))return r;
 const cuerpo=await r.json() as {replies?:AsistenteReply[]};if(!cuerpo.replies)return Response.json(cuerpo,{headers});
 const riesgo=riesgoDe(dicho.texto,dicho.antes),lugar=cuerpo.replies.map(x=>'busqueda' in x?x.busqueda?.input.lugar:'').find(Boolean)||lugarEnFrase(dicho.texto)?.lugar.etiqueta||dicho.lugar||'';
 const solas=(['emergencia','cierre','gracias'] as const).map(t=>{const x=respuestaFija(t,dicho.locale);return x.kind==='answer'?x.text:'';}).concat(solasDePeligro(dicho.locale));
 return Response.json({...cuerpo,replies:sinPublicar(cuerpo.replies,{escrito:cuerpo.replies.length===1&&!cuerpo.replies.some(esLista)&&(x=>'text' in x&&!!x.text&&esMensajeEscrito(x.text))(cuerpo.replies[0]!)||cuerpo.replies.length===1&&!cuerpo.replies.some(esLista)&&esMensaje([...dicho.antes.slice(-4),dicho.texto].filter(x=>esMensaje([x])).slice(-1)),locale:dicho.locale,lugar,textos:[...dicho.antes.slice(-4),dicho.texto],avisos:`${dicho.avisos}\n${riesgo?avisoPara(riesgo,dicho.texto,dicho.locale):''}`,solas,secciones:seccionesDelAsistente()})},{headers});
}
/** Topics where «I already did that» goes to the team. */
const CON_SOPORTE:readonly string[]=['codigo','correo_olvidado','entrar','otro_aparato','eliminar_cuenta'];
/** They ask for somebody or something: a search, whatever else it tells. */
const PIDE_A_ALGUIEN=/^(?:(?:hola|buenas|hi|hello|y|and|ok|mae|oiga) )*(?:busco|buscamos|ocupo|ocupamos|necesito|necesitamos|quiero|quisiera|ando buscando|looking for|i need|we need|i want|find|recomiend\w*|donde|where)\b/;
const DESDE_DONDE=/^(?:(?:y|es que|no|pero|well|but|it was|lo|la|los|las|i) )*(?:hice|guarde|puse|empece|era|estaba|fue|made|did|saved|started) ?(?:it|them|that)? ?(?:desde|en|from|on|with|con) (?:el|la|mi|un|una|my|the|an?) (?:\w+ ?){1,5}$/;
/** Labels of the buttons that already mean one thing. */
const BOTONES=['masOpciones','comoContacto','cuantoCuesta','publicarConEsto','opcionSolicitud','siEso','otraCosa','verSodas','hacerCv','textoEsParaCliente','textoQueCoticen'] as const;
const OTRA_COSA=/^(?:no,? )?(?:es otra cosa|ninguna(?: de (?:esas|estas))?|it is something else|its something else|none of (?:them|these|those))$/;
const esOtraCosa=(t:string|undefined)=>!!t&&(OTRA_COSA.test(fold(t))||noEraEso(t));
/** The button «Abiertos ahora» of a list (buscar_opciones.ts): the kind of place by its own name, and where. */
function botonAbierto(text:string,l:'es'|'en'){
 const m=/^(.+?) (?:con horario abierto|abiertos ahora|open now)(?: (?:en|in) (.+))?$/i.exec(text),o=m?objetivoDe(m[1]!,l):null;
 if(!m||!o||fold(o.etiqueta[l])!==fold(m[1]!)||m[2]&&!lugarDe(m[2]))return null;
 return {que:o.etiqueta[l],lugar:m[2]??'',abierto_ahora:'sí'};
}
/** Who fixes a danger (peligro.ts), as the catalogue has it: of «a|b», the first one that is a category by that very name; if none, the last. */
function oficioDelCatalogo(oficio:string,l:'es'|'en'):string{
 const todos=oficio.split('|');
 for(const c of todos.slice(0,-1)){const o=objetivoDe(c,'es');if(o&&fold(o.etiqueta.es)===fold(c))return o.etiqueta[l];}
 const u=todos.at(-1)!;return objetivoDe(u,'es')?.etiqueta[l]??u;
}
const TECNICO_SOLO=/^(?:(?:hola|buenas|busco|ocupo|necesito|quiero|hay|i|need|want|a|an|un|una|algun|looking for|el|the) )*(?:tecnicos?|reparador|technicians?|repair(?:man| guy| person)|tech)(?: (?:por favor|please|en|in|urgente?) ?.*)?$/;
export async function POST(req:Request){
 const dicho:Dicho={texto:'',locale:'es',antes:[],avisos:''},atendida=await atender(req,dicho),respondida=await conCuentaExacta(await conDondeConsigo(await conLoYaDicho(await enUrgencia(await conSuDocumento(await conEnCurso(await conDocumento(await conOpciones(await conSentido(await conEnCurso(await conVerificada(req,await conCuentaSegura(req,atendida,dicho),dicho),dicho),dicho),dicho),dicho),dicho,true),dicho),dicho),dicho),dicho),dicho),r=dicho.cerro?await conFinDeFlujo(respondida):respondida,deRegla=dicho.texto?riesgoDe(dicho.texto,dicho.antes):null,riesgo=deRegla??dicho.peligro??null;
 // Electricity, gas or an animal in danger: one sentence of safety before anything else, said once, also over the limit.
 const emergencia=respuestaFija('emergencia',dicho.locale),fija=emergencia.kind==='answer'?emergencia.text:'',solo=!!riesgo&&(TODOS as readonly string[]).includes(riesgo)?avisoSolo(riesgo as Peligro,dicho.texto,dicho.locale,!deRegla):null,grave=!!solo,aviso=riesgo?solo??conHumo(avisoPara(riesgo,dicho.texto,dicho.locale),dicho.texto,dicho.locale):temaFijo(dicho.texto)==='emergencia'?(dicho.texto?enHerida(dicho.texto,{antes:dicho.antes,dichos:[],peligro:t=>!!peligroDe(t),certera:()=>false,l:dicho.locale})?.texto:null)??fija:'';
 /* It already says to go now: «take it today» on top would say less. */if(dicho.urgente&&(dicho.completa||!riesgo||/^animal/.test(riesgo)))return r;
 if(!aviso&&dicho.seguro&&(r.ok||r.status===429||r.status===503)){const c=r.ok?await r.json() as {replies?:AsistenteReply[]}:{replies:[],group:'general'};return Response.json({...c,replies:[{kind:'answer',text:dicho.seguro},...(c.replies??[])]},{headers});}
 if(!aviso||dicho.avisos.includes(aviso))return r;
 // Somebody is already hurt: 9-1-1 first, with no «if», and no list under it.
 if(grave&&(r.ok||r.status===429||r.status===503))return Response.json({replies:[{kind:'answer',text:aviso}],group:'general'},{headers});
 if(!r.ok)return r.status===429||r.status===503?Response.json({replies:[{kind:'answer',text:aviso}],group:'general'},{headers}):r;
 if(!riesgo)return r;
 const cuerpo=await r.json() as {replies?:AsistenteReply[]};
 return Response.json({...cuerpo,replies:[{kind:'answer',text:aviso},...(cuerpo.replies??[]).filter(x=>x.kind!=='answer'||x.text!==fija&&x.text!==aviso)]},{headers});
}
/** The whole account read again (cuenta-exacta.ts, round 128): an answer with another total does not go out, whoever wrote it. */
async function conCuentaExacta(r:Response,dicho:Dicho):Promise<Response>{
 if(!r.ok||!dicho.publico||!dicho.turnos||dicho.urgente||dicho.seguro||dicho.peligro||dicho.leida||flujosDelChat())return r;
 const l=dicho.locale,/* The beginning may be out of what was sent: then nothing is said. */aclaro=!!dicho.cuenta?.aclaro,suyos=aclaro?dicho.cuenta!.dichos:dicho.cuenta?.dichos.slice(0,-1)??dicho.antes,ahora=aclaro?l==='es'?'cuánto es el total':'how much is the total':dicho.texto,leida=dicho.cortado?null:cuentaExacta(ahora,suyos,l),k=leida&&sinExplicar(ahora,suyos,leida.texto,l)?null:leida;
 /* The discount the client asks for, right after the account: it is not agreed yet (round 82). */
 if(!k&&!dicho.delPrimero&&rebajaPedida(dicho.texto)&&/(?:con los montos que me dio|with the amounts you gave me):\n•/.test(dicho.turnos.at(-1)?.content??'')){const e=documentoEnCurso(dicho.todo??[],dicho.texto,l,dicho.abrio,dicho.pidio);if(e?.doc==='cotizacion')return Response.json({replies:[{kind:'answer',text:avisoDeRebaja(e,l)}],group:'general'},{headers});}
 if(riesgoDe(dicho.texto,dicho.antes))return r;if(!k)return conTotalExplicado(r,dicho,ahora,suyos);
 const c=await r.json() as {replies?:AsistenteReply[]},x=c.replies?.[0],t=x&&'text' in x?x.text??'':'',igual=()=>Response.json(c,{headers});
 if(!x||x.kind==='confirm'||x.kind==='draft'||t.includes('9-1-1')||/* The example of that notice has amounts of its own. */!SIN_SUMA.test(t)&&trae(t,k))return igual();
 /* A summary, or a change that was noted, with another total: only that is put right. */if(!dicho.delPrimero&&/^(?:Todav[ií]a no|Not yet|Listo, lo cambi|Done, I changed)/.test(t))return Response.json({...c,replies:[{...x,text:t.replace(/\bTotal: [₡$]?[\d.,]*\d/,()=>k.total)},...c.replies!.slice(1)]},{headers});
 /* It already asks which currency, with its buttons. */if(k.texto.endsWith('?')&&/moneda|currency/i.test(t))return igual();
 /* Opening the tool is the whole answer (solo_guia.test.mjs), unless they ask how much it is. */if(abreElDocumento(t)==='cotizacion'&&k.pide!=='total')return igual();
 const otro=otroTotal(t,k)||/* Its amounts are of the account, and something is left out. */daUnaSuma(t)&&!!sinExplicar(ahora,suyos,t,l);/* Some price that was told, and no sum: nothing to say. */if(!otro&&!k.suya&&!SIN_SUMA.test(t))return igual();
 const nada=!dicho.delPrimero&&k.pide!=='texto'&&(esLista(x)||SIN_LEER.test(t)||SIN_CUENTA.test(t)||x.kind==='question'||c.replies!.some(esLista));
 if(!otro&&!nada&&k.pide!=='total'){
  /* A quote that is being told: the change is noted as before, with what it adds up to. */if(dicho.delPrimero||!k.cambia||!k.va||!/^(?:Va en |It goes in |El cliente es |The client is )/.test(t))return igual();
  return Response.json({...c,replies:[{...x,text:conLaSuma(t,k.va)},...c.replies!.slice(1)]},{headers});
 }
 if(dicho.delPrimero&&!otro)return igual();
 console.log('[asistente] propose',JSON.stringify({path:'cuenta_exacta',primero:!!dicho.delPrimero,otro}));const [ruta,ir]=PESTANA.cotizacion,vende=/\b(?:cotiz\w*|proforma|factura|client\w*|customer|cobro|le cobr\w*|i charge|quote|estimate|invoice)\b/.test(fold([...(dicho.todo??[]),dicho.texto].join(' ')));
 return Response.json({replies:[{kind:'answer',text:k.texto,...(vende?{href:`${prefijoDeIdioma(l)}${ruta}`,ctaLabel:ir[l]}:{followUps:masOpciones(await getTranslations({locale:l,namespace:'asistenteApi'}))})}],group:'general'},{headers});
}
/** No reading of the whole account: a total stands only if every number and every change of theirs has its place in it (total-explicado.ts). If not, that piece is asked. */
async function conTotalExplicado(r:Response,dicho:Dicho,ahora:string,suyos:readonly string[]):Promise<Response>{
 const c=await r.json() as {replies?:AsistenteReply[]},x=c.replies?.[0],t=x&&'text' in x?x.text??'':'',l=dicho.locale,igual=()=>Response.json(c,{headers});if(!x||x.kind==='confirm'||x.kind==='draft'||t.includes('9-1-1'))return igual();
 const suma=daUnaSuma(t),/* The sum that was on the screen, when what they say now was not understood. */previa=suma||!(esLista(x)||SIN_LEER.test(t)||NO_PUDO.test(t)||x.kind==='question'&&!documentoEnCurso(dicho.todo??[],dicho.texto,l,dicho.abrio,dicho.pidio))?'':dicho.turnos?.findLast(h=>h.role==='assistant')?.content??'';
 if(!suma&&!daUnaSuma(previa))return igual();
 const vista=dicho.turnos?.findLast(h=>h.role==='assistant')?.content??'',/* The same result, said again with no operations. */repite=suma&&!/\d/.test(ahora)&&!/[×+÷]/.test(t)&&daUnaSuma(vista)&&cifrasDe(t).every(v=>cifrasDe(vista).includes(v)),falta=sinExplicar(ahora,suyos,suma?repite?`${vista}\n${t}`:t:previa,l);if(!falta||!suma&&(!dicho.texto.includes(falta)||!esDeLaCuenta(falta)||/* Another question, or something else they look for. */NO_ES_LA_CUENTA.test(fold(dicho.texto))&&!/\b(?:cuant[oa]s?|how much|total|whats? (?:left|the total))\b/.test(fold(dicho.texto))||/^(?:No puedo ayudar con|Con eso no|I cannot help with)/.test(t)))return igual();
 console.log('[asistente] propose',JSON.stringify({path:'sin_explicar',suma}));
 /* What was noted stays, without that total. */if(/^(?:Todav[ií]a no|Not yet|Listo, lo cambi|Done, I changed)/.test(t))return Response.json({...c,replies:[{...x,text:t.replace(/\n- Total: [^\n]*| ?\bTotal: [₡$]?[\d.,]*\d\.?/,'')},...c.replies!.slice(1)]},{headers});
 const pregunta=preguntaPorLaParte(falta,l),otraVez=dicho.turnos?.some(h=>h.role==='assistant'&&h.content===pregunta);
 return Response.json({replies:[{kind:'answer',text:otraVez?SIN_TOTAL[l]:pregunta,followUps:otraVez?[]:[{label:NO_SE_SUMA[l],text:NO_SE_SUMA[l]}]}],group:'general'},{headers});
}
const NO_ES_LA_CUENTA=/\b(?:quien|donde|consigo|ocupo|busco|recomiend\w*|como le|who|where|why|which|would|looking for|what kind|normal|decent)\b/,NO_PUDO=/^(?:Ahora mismo no pude agregar|I could not add that right now)/;
/** Before the question it ends with, that the next message answers. */
const conLaSuma=(t:string,va:string)=>{const q=t.indexOf('?'),i=q<0?-1:t.lastIndexOf('¿',q)>=0?t.lastIndexOf('¿',q):t.lastIndexOf('. ',q)+2;return i<2?`${t}\n${va}`:`${t.slice(0,i)}${va} ${t.slice(i)}`;};
const SIN_SUMA=/^(?:No quiero darle un total|I do not want to give you a total|No se lo puedo sumar|I cannot add it up)/;
/** Answers to a sum that give no sum. */
const SIN_CUENTA=/^(?:No quiero darle un total|I do not want to give you a total|No se lo puedo sumar|I cannot add it up|Las cotizaciones para sus|Quotes for your|Ahora mismo no pude|I could not add|El precio lo decide|Each one sets|No tengo un precio|I do not have a pub|Por ahora no hay|There are no|Eso sirve|That helps|Unos montos est|¿Cu[aá]nto era lo|En Cotizaciones|In Quotes|Eso se escribe|Para hacerle la cuenta me falta)/;
async function conDondeConsigo(r:Response,dicho:Dicho):Promise<Response>{
 // «¿Dónde consigo X?» (donde-consigo.ts): nobody here knows who has it.
 if(!r.ok||!dicho.publico||dicho.urgente||dicho.seguro)return r;
 const c=await r.json() as {replies?:AsistenteReply[]},si=siLoTienen(dicho.texto,dicho.todo??dicho.antes,dicho.locale);
 return Response.json({...c,...(c.replies?{replies:si??conPreguntarAntes(c.replies,dicho.texto,dicho.locale)}:{})},{headers});
}
/** Letters of another alphabet go out (letras-ajenas.ts); and an answer of the way of before does not go against what the first model said (sin-cupo.ts). */
/** A paper of the model: each job with what is its own (rounds 122 and 123). */
const enOrden=(t:string,dichos:readonly string[])=>cvEnOrden(sinOficioPrestado(t,dichos),dichos);
async function conLoYaDicho(r:Response,dicho:Dicho):Promise<Response>{
 if(!r.ok||!dicho.publico)return r;
 const c=await r.json() as {replies?:AsistenteReply[]},dichos=[...(dicho.todo??[]),dicho.texto],suyo=dichos.join(' '),/* Nobody is sent into a tank or onto a roof, whoever wrote it (cuidado.ts). */cuida=(t:string)=>dicho.delPrimero||dicho.urgente?t:respuestaCuidada(t,dichos,dicho.locale),replies=c.replies?.map(x=>'text' in x&&x.text?{...x,text:(dicho.delPrimero?enOrden:String)(sinFormulaCruda(sinSubirNivel(cuida(sinLetrasAjenas(x.text,suyo)),dichos,dicho.locale),dicho.locale),dichos)}:x),x=replies?.[0];
 /* A list, «are you looking for…?» or the menu, to somebody who is telling that a person is not well (quizas-peligro.ts). */if(x&&!dicho.urgente&&!dicho.seguro&&!dicho.delPrimero&&quizasPeligro(dicho.texto)){const t='text' in x?x.text??'':'';if(esLista(x)||replies!.some(esLista)&&!/9-1-1/.test(JSON.stringify(replies))||NO_LEYO.test(t)||SIN_LEER.test(t)||PREGUNTA_SI_BUSCA.test(t)){console.log('[asistente] propose',JSON.stringify({path:'quizas_peligro'}));return Response.json({replies:[{kind:'answer',text:TEXTO_QUIZAS[dicho.locale]}],group:'general'},{headers});}}
 if(dicho.sinPrimero&&x&&!dicho.urgente&&!dicho.seguro){
  const t='text' in x?x.text??'':'',como=frenteALoDicho(dicho.sinPrimero,t,NO_LEYO.test(t)||SIN_LEER.test(t)||esLista(x)),no=AHORA_NO[dicho.locale];
  if(como!=='sigue')console.log('[asistente] propose',JSON.stringify({path:'sin_primero',como}));
  if(como!=='sigue')return Response.json({replies:[{kind:'answer',text:como==='otra_cifra'?SIN_TOTAL[dicho.locale]:no.texto,...(como==='perdida'?{followUps:[{label:no.otra,text:dicho.sinPrimero.at(-1)!.content}]}:{})}],group:'general'},{headers});
 }
 return Response.json({...c,...(replies?{replies}:{})},{headers});
}
/** The reading of the sum was not sure (cuenta-leida.ts): a total of the rules stands only if it is the same figure. */
async function conCuentaSegura(req:Request,r:Response,dicho:Dicho):Promise<Response>{
 if(!r.ok||!dicho.publico&&dicho.cifra===undefined&&!dicho.sinCarta&&!dicho.corto)return r;
 const c=await r.json() as {replies?:AsistenteReply[]},x=c.replies?.[0],t=x&&'text' in x?x.text??'':'',aCarta=!!c.replies?.some(y=>'href' in y&&/tab=carta\b/.test(String(y.href??'')));
 // Before opening the tool of cover letters: is it one? Unless they said so, or it is already open.
 if(aCarta&&!dicho.leyoCarta&&process.env.ASISTENTE_OTRA_CARTA?.trim()!=='off'&&!/cover letter|carta de presentaci[oó]n/i.test([...(dicho.todo??[]),dicho.texto].join(' '))&&!dicho.abrio?.includes('carta')){
  const todo=[...(dicho.todo??[]).slice(-11),dicho.texto],run=await modeloDeFlujo(req)(),k=run?await escritoDe(todo,dicho.locale,run,{ASISTENTE_MODELO_ACCION:process.env.ASISTENTE_MODELO_ACCION}):null;
  if(k?.tipo==='otro'){dicho.sigue=true;return Response.json({replies:[{kind:'answer',text:decirEscrito(k,dicho.locale,!nombraPapel(todo)),followUps:masOpciones(await getTranslations({locale:dicho.locale,namespace:'asistenteApi'}))}],group:'general'},{headers});}
 }
 // The rules took a small number as thousands, and the model did not confirm it.
 if(dicho.leyo&&!dicho.sigue&&dicho.cifra===undefined&&daUnTotal(t)&&/(?:Tomé|I took) "\d{1,3}"/.test(t))dicho.cifra=null;
 if(dicho.corto&&!dicho.sigue&&x&&!t.includes('9-1-1')&&(SIN_LEER.test(t)||esLista(x)||/^(?:Con eso no puedo ayudarle|I cannot help with that)/.test(t))){dicho.sigue=true;return Response.json({replies:[{kind:'answer',text:dicho.corto,followUps:masOpciones(await getTranslations({locale:dicho.locale,namespace:'asistenteApi'}))}],group:'general'},{headers});}
 /* «Carta para el casero», alone: it is a letter, whatever the rest looks like. */if(dicho.sinCarta&&(aCarta||/^(?:(?:una?|la|mi|a|the|my) )?(?:carta|cartica|letter)\b/.test(fold(dicho.texto)))){dicho.sigue=true;return Response.json({replies:[{kind:'answer',text:dicho.sinCarta}],group:'general'},{headers});}
 if(dicho.cifra===undefined)return Response.json(c,{headers});
 /* «So what do i owe him total», with numbers that nobody could place: a list or «I did not understand» is not the answer. */const perdido=dicho.pideTotal&&!!x&&!daUnTotal(t)&&!t.includes('9-1-1')&&(SIN_LEER.test(t)||esLista(x));
 if(!perdido&&!daUnTotal(t)||!perdido&&dicho.cifra!==null&&new RegExp(`(?<![\\d.,])${dicho.cifra.replace(/[.]/g,'\\.')}(?![\\d]|[.,]\\d)`).test(t))return Response.json(c,{headers});
 dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'cuenta_sin_seguridad'}));return Response.json({replies:[{kind:'answer',text:SIN_TOTAL[dicho.locale],followUps:masOpciones(await getTranslations({locale:dicho.locale,namespace:'asistenteApi'}))}],group:'general'},{headers});
}
async function atender(req:Request,dicho:Dicho):Promise<Response>{
 plazoDe(req);
 let raw:Record<string,unknown>;
 try{
  const text=await req.text();
  if(text.length>65536)return falla(413,'El mensaje es demasiado largo.');
  raw=conLoBienEscrito(JSON.parse(text||'{}'));
 }catch{return falla(400,'No entendí la solicitud. Intente de nuevo.');}
 const platform=raw.platform==='native'?'native':'web';
 // En producción (sin directorio) el asistente sigue siendo solo de la app, igual que /api/ai-assistant.
 if(!DIR_ENABLED&&platform!=='native')return falla(404,'No disponible');
 const pagina:'es'|'en'=routing.locales.find(l=>l===raw.locale)??'es';
 // The answer goes in the language of the message; a card is confirmed in the language of the page.
 // «Forget that for now, how do I find an accountant»: what comes after is read alone (sigue-lo-abierto.ts).
if(raw.action!=='confirm'&&!raw.flujo){const x=loNuevo(String(raw.text??''));/* The place that was said still counts: with one, the chat is kept. */if(x&&!limpiarHistorial(raw.history).some(h=>h.role==='user'?lugarEnFrase(h.content):/* «Olvídelo, solo el currículum», after a danger: that is not forgotten (round 103). */h.content.includes('9-1-1')))raw={...raw,text:x,history:[],lista:undefined};}
/* Another matter in between, and back to the paper; or a whole sum with a paper open (volver-al-papel.ts, round 126). */if(raw.action!=='confirm'&&!raw.flujo&&!flujosDelChat()&&(raw.context as {contexto?:unknown}|undefined)?.contexto!=='negocio'){const crudo=String(raw.text??''),todos=limpiarHistorial(Array.isArray(raw.charla)?raw.charla:raw.history,CHARLA_MAX,CHARLA_LARGO),l=idiomaDelMensaje(sinSuLugar(crudo.slice(0,1200)),pagina,null),v=volverA(crudo,todos,l),solo=!v&&!todos.some(h=>h.content.includes('9-1-1'))&&sinElPapel(crudo,todos);if(!v&&!solo&&todos.length&&/^\W*que sean \d/i.test(crudo))raw={...raw,text:comoCantidad(crudo,l)};if(v||solo){const h=v?.turnos??[],esta=new Set(h.map(y=>y.role+y.content.slice(0,300)));console.log('[asistente] propose',JSON.stringify({path:v?'vuelve':'aparte'}));raw={...raw,text:v?.texto??crudo,charla:h,history:limpiarHistorial(raw.history,8,6000).filter(y=>esta.has(y.role+y.content.slice(0,300))),lista:undefined};}}
const anteriores=limpiarHistorial(raw.history).filter(item=>item.role==='user').map(item=>item.content),previo=anteriores.at(-1)??null;
 const delFlujo=(['es','en'] as const).find(l=>l===(raw.flujo as {estado?:{idioma?:unknown}}|undefined)?.estado?.idioma||l===(raw.flujo as {idioma?:unknown}|undefined)?.idioma);
 // The name of one of the list («Casa Verde»), tapped or written: a name has no language.
 const dichoYa=fold(String(raw.text??'').slice(0,200)),esNombre=!!dichoYa&&!!memoriaDe(raw.lista)?.items.some(x=>fold(x.title)===dichoYa);
 const locale:'es'|'en'=raw.action==='confirm'?pagina:idiomaDelMensaje(esNombre?'':sinSuLugar(String(raw.text??'').slice(0,1200)),delFlujo??pagina,delFlujo?null:anteriores);
 const copia=await getTranslations({locale,namespace:'asistenteApi'});
 try{
  // Dos asistentes con el mismo motor: el público («publico») y el de Mi negocio («negocio», el botón de Mi negocio). Solo
  // el contexto exacto 'negocio' ofrece las herramientas de Mi negocio (admin_pro); en el público la cuenta admin se trata
  // como profesional, así nunca le salen tarjetas de Mi negocio y las que lleguen por «Confirmar» fallan cerradas.
  const ctxRaw=(raw.context??{}) as {contexto?:unknown};
  const contexto=ctxRaw.contexto==='negocio'||raw.contexto==='negocio'?'negocio':'publico';
  // The approved services, before any rule or list is read: without them «paneles solares» does not exist.
  const [cuenta]=await Promise.all([usuarioDeSesion(),contexto==='publico'?catalogoAntesDeBuscar():null]);
  const user:AssistantUser|null=cuenta&&contexto!=='negocio'?{...cuenta,isProfessional:cuenta.isProfessional||cuenta.isAdminPro,isAdminPro:false}:cuenta;
  const modelEnv={ASISTENTE_MODELO_BUSCAR:process.env.ASISTENTE_MODELO_BUSCAR,ASISTENTE_MODELO_ACCION:process.env.ASISTENTE_MODELO_ACCION};
  const ctx:ToolContext={locale,idiomaApp:pagina,user,today:hoyCR(),req,contado:anteriores.slice(-4).join('. ').slice(0,600),...(contexto==='publico'?{pregunta:String(raw.text??'').slice(0,200)}:{}),frenoDeBusqueda:async tool=>!!await limiteDeTableros(req,[tool]),ia:iaDeFlujo(modeloDeFlujo(req),modelEnv),
   // Each confirmed summary has its key: a double tap or a repeated request finds it used.
   unaVez:user?async clave=>{const r=await enforceRateLimitKey(`asistente-una-vez:${user.id}:${clave}`,1,86400000);return !r?'nueva':r.status===429?'repetida':'sin_respuesta';}:undefined};

  /** The limit of the day says so, and that the chat stays: «wait a moment» would not be true. */
  const delDia=(r:Response|null)=>r?.status===429?Response.json({error:copia('limiteDelDia')},{status:429,headers:{...headers,'Retry-After':r.headers.get('Retry-After')??'3600'}}):r;
  const aCotizaciones=():AsistenteReply=>vaALaHerramienta('hacer_cotizacion')?laHerramienta('hacer_cotizacion',ctx):{kind:'answer',text:copia('cotizacionesEnHerramienta'),href:`${prefijoDeIdioma(locale)}/cotizar`,ctaLabel:copia('irACotizaciones')};
  /** Not understood: it says so and offers where to go, never a guess. */
  const deLoAbierto=()=>{const m=memoriaDe(raw.lista);return {antes:anteriores,dichos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),lista:m?.items.length?{que:m.input.que??'',lugar:m.input.lugar??''}:null,l:locale};};
  const masDeLoMismo=(t:string)=>contexto==='publico'&&trasNoHaber()&&!t.includes('?')&&t.trim().split(/\s+/).length>=4&&t.length<=160&&!/\b(?:ningun[oa]?|none|asked|pedi|entiend\w*|understand|eso no|not what|quien|donde|como|who|where|how|what|cual)\b/.test(fold(t));
  const noEntendido=(clave='noEntendiOpciones'):AsistenteReply=>{
   const sigo=contexto==='publico'&&(clave==='noEntendiOpciones'||clave==='queBuscaOtra')&&anteriores.length?sigoCon(String(raw.text??''),deLoAbierto()):null;if(sigo)return {kind:'answer',text:sigo.texto};
   return noEntendido0(clave);};
  const noEntendido0=(clave:string):AsistenteReply=>
   // More about what nobody does («que no la maten»): noted, it goes in the request.
   clave==='noEntendiOpciones'&&masDeLoMismo(String(raw.text??''))?{kind:'answer',text:copia('anotadoTambien',{que:String(raw.text).trim().replace(/["“”]/g,'').replace(/[.!?]+$/,'')}),followUps:[PUBLICAR]}
   :clave==='noEntendiOpciones'&&contexto==='publico'&&!anteriores.length&&!documentoEnCurso([],String(raw.text??''),locale)&&sinElNegocio(String(raw.text??''))!==String(raw.text??'')
   // Something for a business, and no category is called like that: it was understood, there is nobody under that name.
   ?{kind:'answer',text:copia('negocioSinCategoria'),followUps:[{label:copia('opcionSolicitud'),text:copia('opcionSolicitud')}],href:`${prefijoDeIdioma(locale)}/servicios`,ctaLabel:copia('negocioVerCategorias')}
   :{kind:'answer',text:copia(clave),items:opciones(locale,copia,PRO_ENABLED)};
  /** A flow starts here; one the assistant no longer runs is its manual tool, empty (a-la-herramienta.ts). */
  const abrir:typeof iniciar=async(f,texto,c,o)=>vaALaHerramienta(f.id)?laHerramienta(f.id,c,{...f.contexto?.({path:contextoDeApertura(raw.context).path,slug:contextoDeApertura(raw.context).slug}),...o?.datos},contextoDeApertura(raw.context).path):iniciar(f,texto,c,o);

  if(raw.action==='confirm'){
   if(!mismoOrigen(req))return falla(403,'Origen no autorizado.');
   // Los mismos límites que proponer: por minuto (cuenta o IP) y por día por cuenta. Confirmar no llama al modelo
   // (apply() solo guarda), así que no gasta del tope diario de llamadas al modelo.
   const limited=await enforceRateLimit(req,'asistente-confirmar',CONFIRMAR_POR_MINUTO,60000)
    ??(user?await enforceRateLimitKey('asistente-confirmar:'+user.id,CONFIRMAR_POR_MINUTO,60000)??delDia(await enforceRateLimitKey('asistente-confirmar-dia:'+user.id,CONFIRMAR_POR_DIA_CUENTA,86400000)):null);
   if(limited)return limited;
   const card=raw.card as {tool?:unknown;input?:unknown}|undefined;
   if(!card||typeof card.tool!=='string'||!card.input||typeof card.input!=='object')return falla(400,'Revise los datos antes de confirmar.');
   // Mi negocio: la autorización de IA de Integraciones se revisa también al confirmar (pudo retirarla entre medio).
   const deMiNegocio=getTool(card.tool)?.group==='negocio';
   if(deMiNegocio&&user?.isAdminPro&&!vaALaHerramienta(card.tool)){
    const sinPermiso=await permisoDeIaPro(user.id,locale);
    if(sinPermiso)return Response.json({ok:false,error:sinPermiso.kind==='answer'?sinPermiso.text:'',href:sinPermiso.kind==='answer'?sinPermiso.href:null,ctaLabel:sinPermiso.kind==='answer'?sinPermiso.ctaLabel:null},{status:403,headers});
   }
   if(vaALaHerramienta(card.tool)&&(!deMiNegocio||user?.isAdminPro)){const h=laHerramienta(card.tool,ctx);return Response.json({ok:false,error:h.text,href:h.href,ctaLabel:h.ctaLabel},{status:400,headers});}
   if(card.tool==='hacer_cotizacion'&&!cotizacionesEnChat())return Response.json({ok:false,error:copia('cotizacionesEnHerramienta'),href:`${prefijoDeIdioma(locale)}/cotizar`,ctaLabel:copia('irACotizaciones')},{status:400,headers});
   const result=await applyConfirmed({tool:card.tool,input:card.input as Record<string,unknown>},ctx);
   console.log('[asistente] confirm',JSON.stringify({tool:card.tool,ok:result.ok,signedIn:!!user,contexto}));
   return Response.json(result,{status:result.ok?200:400,headers});
  }

  // A guided flow is open in this chat: the message is its answer, unless it asks something else.
  // Safety is looked at on every message, also when the limit stops the rest.
  const larga=raw.flujo||!Array.isArray(raw.charla)?limpiarHistorial(raw.history):limpiarHistorial(raw.charla,CHARLA_MAX,CHARLA_LARGO);
  Object.assign(dicho,{cortado:larga.length>=(Array.isArray(raw.charla)?CHARLA_MAX:8),todo:larga.filter(h=>h.role==='user').map(h=>h.content),/* The tool that was opened with each of their messages: «cotización para evento», and then «180 mil las 5 horas». */abrio:larga.flatMap((h,i)=>h.role!=='user'?[]:[abreElDocumento(larga[i+1]?.role==='assistant'?larga[i+1]!.content:'')]),pidio:(ps=>[...larga.flatMap((h,i)=>h.role==='user'?[ps(i)]:[]),ps(larga.length)])((i:number)=>larga[i-1]?.role==='assistant'?pideDe(larga[i-1]!.content):null),cuenta:conAclaraciones(larga,String(raw.text??'')),cliente:!!user&&!user.isProfessional,sesion:!!user,profesional:!!user?.isProfessional,turnos:raw.flujo||raw.action==='confirm'?undefined:limpiarHistorial(raw.history),lugar:contexto==='publico'?memoriaDe(raw.lista)?.input.lugar??'':'',publico:contexto==='publico',texto:contexto==='publico'?String(raw.text??'').slice(0,1200):'',locale,antes:anteriores,avisos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content).join('\n')});
  /** The messages of the sum that is open, with what was asked and answered about it. */
  function losDeLaCuenta():string[]{return conCantidadCorregida(conPrecioNuevo(comoLoDijo(conAclaraciones(deEstaCuenta(larga,limpiarHistorial(raw.history)),String(raw.text??'')).dichos)));}
  /** The sum read by the model and made by the code. null = not sure: the rules. */
  const daUnaCifra=(xs:string[])=>numerosDeLaCuenta(xs).filter(n=>n.v>=5).length>1;
  /** In a quote, what the rules are sure of (casos-de-cotizacion.ts) goes before any other reading of its amounts. */
  function elCaso(dichos:readonly string[]):Response|null{
   const c=casoDeCotizacion(losDeLaCuenta(),locale);if(!c)return null;console.log('[asistente] propose',JSON.stringify({path:'documento_y_montos',que:c.caso}));
   if(c.chips)return Response.json({replies:[{kind:'question',text:c.texto,chips:c.chips.map(x=>({label:x,text:x}))}],group:'general'},{headers});
   const h=laHerramienta('hacer_cotizacion',ctx);return Response.json({replies:[{kind:'answer',text:c.caso!=='cantidad_dudosa'&&h.kind==='answer'&&!dichos.slice(-3).some(d=>/(?:montos que usted me dio|amounts you gave me)/.test(d))?`${c.texto}\n${copia('montosSuyos')}`:c.texto,...(h.kind==='answer'?{href:h.href,ctaLabel:h.ctaLabel}:{})}],group:'general'},{headers});
  }
  /* A receipt or a certificate of work is written further down, by code: not a sum to read, nor a message to make up. */
  function esPapelDeAqui():boolean{const todo=[...anteriores.slice(-5),String(raw.text??'')];return !!(recibo(todo,locale)??constancia([String(raw.text??'')],locale));}
  async function porCuenta(todos:string[]):Promise<Response|null>{
   if(esPapelDeAqui())return null;
    const dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content);
    if(documentoAbierto(dichos)==='cotizacion'||anteriores.slice(-6).some(quiereCobrar)||cotizaAqui(anteriores.slice(-8))){const c=elCaso(dichos);if(c){dicho.sigue=true;return c;}}
    /* «The first class is free»: the total without knowing how much comes off is another one. */const gratis=loQueVaGratis(todos,locale);if(gratis){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'cuenta_leida',que:'gratis'}));return Response.json({replies:[{kind:'answer',text:pideLoQueFalta(gratis,locale),followUps:masOpciones(copia)}],group:'general'},{headers});}
    /* What the client buys and a figure that was changed are explained already: nobody reads them again as loose numbers. */const limpios=conDobleCambio(sinLoQuePoneElCliente(todos),true).xs.filter(x=>x.trim()),aclarados=limpios.length?limpios:todos;
    const run=await modeloDeFlujo(req)(),crudo=run?(dicho.leyo=true,comoSuma(await leerCuenta(aclarados,run,modelEnv,locale),aclarados)):null,leida=comprobarLectura(crudo,aclarados,false,locale),da=(text:string,que:string,h?:ReturnType<typeof laHerramienta>|null)=>{dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'cuenta_leida',que}));return Response.json({replies:[{kind:'answer',text,...(h?{href:h.href,ctaLabel:h.ctaLabel}:{followUps:masOpciones(copia)})}],group:'general'},{headers});};
    // What came in less what went out, and a split that is not equal (ganancia-y-reparto.ts).
    const otra=gananciaOReparto(crudo,aclarados,numerosDeLaCuenta(aclarados),locale);if(otra)return 'falta' in otra?da(pideLoQueFalta(otra.falta,locale),'falta'):da(otra.texto,'ganancia');
    dicho.leida=!!crudo;if(leida&&'falta' in leida)return da(pideLoQueFalta(leida.falta,locale),'falta');
    if(leida&&'ofertas' in leida)return da(hacerComparacion(leida,locale),'comparar');
    const texto=leida?hacerCuenta(leida,locale):null,unidades=texto?null:cuantasUnidades(crudo,aclarados,locale);if(unidades)return da(unidades,'unidades');
    // Quotes only for who charges: not for who pays, splits or gets change.
    if(texto){const h=/\b(?:me (?:cobran?|cotizar?on|pid(?:e|en))|charges?|they want|le (?:pago|di|doy)|voy a pagar|cobra|somos|nos)\b/.test(fold(aclarados.join(' ')))||/(?:Vuelto|Change|Menos ₡|Less |Entre|Split|no alcanza|not enough)/.test(texto)||!/\b(?:cotiz\w*|client\w*|customer\w*|quote|estimate|invoic\w*|cobr(?:o|ar|arle)|le cobro|i charge)\b/.test(fold(aclarados.join(' ')))?null:laHerramienta('hacer_cotizacion',ctx);return da(h&&!dichos.slice(-3).some(d=>/(?:montos que usted me dio|amounts you gave me)/.test(d))?`${texto}\n${copia('montosSuyos')}`:texto,'leida',h);}
    // The two were told and nobody could place them: asked, and never the total of both, which is what the rules give.
    if(!texto&&entraYSale(aclarados)&&daUnaCifra(aclarados))return da(pideLoQueFalta(FALTA_DE_GANANCIA[locale],locale),'falta');
    const clase=(crudo as {clase?:unknown}|null)?.clase;if(typeof clase==='string'&&!/otra/.test(clase)){dicho.cifra=cifraLeida(crudo,aclarados,locale);dicho.pideTotal=RESULTADO.test(fold(String(raw.text??'')));}
    return null;
  }
  /** Each kind of message goes to who can answer it; null = the way of before, with the message whole when it leaned on the ones before it. */
  const nombraOficio=(x:string)=>!!certezaDe(x,locale);
  let consultada=false,/** «I have no period for that», of the rules: only if the reading of the whole chat has nothing better. */sinDato:General|null=null;
  /** They told their case and asked for nobody: what can be done now, and never a list of professionals. */
  function suCaso(caso:Caso,que:string):Response{
   const oficio=que&&certezaDe(que,locale)==='segura'?objetivoDe(que,locale)?.etiqueta[locale]??'':'',uno=(k:Parameters<typeof copia>[0],texto=copia(k))=>({label:copia(k),text:texto}),escribir=uno('casoEscribirle',copia('casoEscribirleTexto'));
   const [clave,followUps]=caso==='ofrece'?['casoOfrece',[uno('casoCotizar'),...(oficio?[uno('casoCuantoCobran',copia('casoCuantoCobranTexto',{que:oficio}))]:[]),uno('casoPerfil')]] as const:caso==='hecho'?['casoHecho',[escribir,...(oficio?[uno('casoOtraPersona',copia('buscoQue',{que:oficio}))]:[])]] as const:caso==='alguien'?['casoAlguien',[escribir]] as const:['casoListo',masOpciones(copia)] as const;
   dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'cuenta_su_caso',caso}));return Response.json({replies:[{kind:'answer',text:copia(clave),followUps}],group:'general'},{headers});
  }
  async function laConsulta(apunta=false):Promise<Response|null>{
   const crudo=String(raw.text??''),turnos=limpiarHistorial(raw.history),dichos=turnos.filter(h=>h.role==='assistant').map(h=>h.content),m=memoriaDe(raw.lista),certeza=certezaDe(crudo,locale);
   if(process.env.ASISTENTE_CONSULTA?.trim()==='off'||esPapelDeAqui()||decideAhora()||!valeConsulta(crudo)||temaFijo(crudo)||cortesia(crudo)||riesgoDe(crudo,anteriores)||saludUrgente(crudo,anteriores,locale)||BOTONES.some(k=>copia(k)===crudo)||BOTON_ESCRITO.test(fold(crudo).replace(/[^a-z0-9ñ ]+/g,'').trim())||lugarSolo(crudo,locale)||esOtraCosa(crudo))return null;
   /* «Ceramic or metal, which holds up better» is one too. */const pregunta=esPregunta(crudo)||/\b(?:cual|which|what|que) (?:one )?(?:\w+ ){0,3}(?:mejor|better|best|conviene|dura mas|lasts?)\b/.test(fold(crudo));
   /* The rules know it whole: a search, the site, a tool, somebody who offers, a document. */const narra=cuentaSuCaso(crudo);if(certeza==='segura'&&!pregunta&&!narra||/^(?:¿Busca |Are you looking for )/.test(dichos.at(-1)??'')&&crudo.trim().split(/\s+/).length<=3||sobreContratacr(crudo)||temaDeCuenta(crudo)||(d=>!!d&&!(d.suelto&&anteriores.length))(temaDeDueno(crudo))||delSitio(crudo,anteriores.at(-1)??'').temas.length||flujoDe(crudo)||pideDocumento(crudo)||seOfrece(crudo,locale)||cotizaASuCliente(crudo,anteriores)&&!(narra&&!/\b(?:cotiz\w*|client\w*|quote|estimate|proforma)\b/.test(fold(crudo)))||documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio)||esDocLeido(dichos.at(-1)??''))return null;
   /* What decides without the model (decidir.ts): a price of a service that is named, jobs, a fixed answer; and what is said of the list on screen. */const ap=contextoDeApertura(raw.context),d=apunta||narra?null:decidir(crudo,{pagina:locale,user,slug:ap.slug,path:ap.path});
   if(d&&(d.via==='fija'||d.via==='guiada'||d.via==='flujo'||d.via==='herramienta'&&(d.tool==='ver_precios'?!!certeza||!!d.input.servicio:d.tool!=='buscar_opciones'||d.confianza==='alta'&&!pregunta&&(crudo.trim().split(/\s+/).length<=4||PIDE_A_ALGUIEN.test(fold(crudo)))))||!apunta&&(!!m&&!pregunta&&!!accionPorReglas(crudo,m)||!(narra&&(certeza==='segura'||yaLoTiene(crudo)))&&temasCercanos(crudo,dichos).length>0))return null;
   const asunto=asuntoDe('',anteriores,dichos),sabe=porRegla(crudo,asunto,dichos.at(-1)??'',turnos.map(t=>t.content))||porAsunto(crudo,{antes:anteriores,dichos,lista:!!m?.items.length,l:locale})||dudaDelUso(crudo,{antes:anteriores,dichos,primero:true,l:locale})||sinDesviar(crudo,{antes:anteriores,dichos,lista:null,l:locale});if((sabe||asunto&&!narra)&&!apunta)return null;
   consultada=true;const run=await modeloDeFlujo(req)(),k:Consulta|null=run?await leerConsulta({turnos,texto:crudo,dichos:[...(dicho.todo??anteriores),crudo],l:locale},run,modelEnv):null;
   /* It did not come, and there is no time for another reader: said so, and never «I did not understand». */if(!k&&run&&anteriores.length&&(apunta||esPregunta(crudo))&&plazoDe(req)-Date.now()<700){dicho.sigue=true;return Response.json({replies:[{kind:'answer',text:copia('consultaTarde'),followUps:[{label:copia('consultaOtraVez'),text:crudo}]}],group:'general'},{headers});}
   /* No time either, and the list would be of what they already have. */const reglas=narra?casoPorReglas(crudo):null;if(!k&&!(run&&reglas&&certeza==='segura'&&plazoDe(req)-Date.now()<1500))return null;
   if(!k||k.quiere==='otra'&&reglas)return suCaso(reglas!,k?.oficio??'');
   console.log('[asistente] propose',JSON.stringify({path:'consulta',quiere:k.quiere,de:k.de,quito:k.quito,hay:!!k.texto}));
   const /* A trade that matched by a loose word («técnico de refrigeración», IT support) does not count. */oficio=k.oficio&&certezaDe(k.oficio,'es')==='segura'?objetivoDe(k.oficio,'es')?.etiqueta[locale]??null:k.oficio&&certezaDe(k.completo,locale)?objetivoDe(k.completo,locale)?.etiqueta[locale]??null:null,busca=oficio?[{label:copia('buscarOtra',{que:oficio}),text:copia('buscoQue',{que:oficio})}]:masOpciones(copia),da=(text:string,followUps=busca)=>{dicho.sigue=true;return Response.json({replies:[{kind:'answer',text,followUps}],group:'general'},{headers});};
   if(k.quiere==='cuenta')return porCuenta(losDeLaCuenta());
   if(k.quiere==='escribirle'){
    const todo=[...(dicho.todo??[]).slice(-11),crudo],x=await escritoDe(todo,locale,run!,modelEnv,false,enPalabras(ctx.today.date));
    if(x?.tipo!=='otro')return null;console.log('[asistente] propose',JSON.stringify({path:'otro_escrito',modelo:true}));return da(conAviso(decirEscrito(x,locale,!nombraPapel(todo)),crudo,locale),masOpciones(copia));
   }
   if(k.quiere==='saber'){
    if(k.de==='salud'){const uno=copia('consultaSalud');return da(dichos.some(d=>d.startsWith(uno.slice(0,40)))?copia('consultaSaludMas'):uno);}
    /* The office in charge, when it is known which; and a practical one with nothing left to say. */if(k.de==='legal')return da(copia(loQueNoSe(k.completo).clave));
    if(!k.texto)return da(copia(oficio&&!/\b(?:cada cuanto|cuant[oa]s?|how (?:often|long|many|much))\b/.test(fold(k.completo||crudo))?'consultaFalla':'consultaNoSe'));
    const nota=copia('consultaNota'),sano=conNoMezcle(k.texto,crudo,locale);return da(dichos.some(d=>d.endsWith(nota))?sano:`${sano}\n${nota}`);
   }
   if(k.quiere==='contar'&&k.caso)return suCaso(k.caso,oficio??'');
   /* «Y si no puede arreglarlo me cobra igual?»: it is agreed with them before. */if(k.quiere==='contratar'&&anteriores.length&&/\b(?:cobr\w*|charg\w*|pag[oaue]\w*|pay)\b/.test(fold(crudo))&&/\b(?:si no|aunque|igual|if (?:he|she|they|it)|even if|still)\b/.test(fold(crudo)))return da(copia('consultaAcordar'),masOpciones(copia));
   /* «Le pago igual?», of a job that went wrong: what to do before paying, with no law in it. */if(k.quiere==='pagarle')return da(copia('consultaPagarle'));
   /* «Cuál sale más barata»: the guide has no price of the two, and the one of something else is no answer. */if((k.quiere==='precio'||k.quiere==='precio_cosa')&&/\b(?:cual(?:es)?|que|which|what) (?:de (?:l[oa]s )?(?:dos|2) )?(?:\w+ ){0,2}(?:mas|menos|cheap\w*|less|more|costs? less)\b/.test(fold(crudo)))return da(copia('consultaCual'));
   /* The price of a thing, that nobody here charges. */if(k.quiere==='precio_cosa'&&!nombraOficio(crudo))return da(copia('consultaPrecio'),masOpciones(copia));
   /* «And whats it usually cost», «quien me lo hace»: the message whole, for who searches. */
   if((k.quiere==='precio'||k.quiere==='buscar')&&anteriores.length&&certeza!=='segura'&&oficio){const z=lugarEnFrase(crudo)?.lugar.etiqueta;raw={...raw,lista:k.quiere==='buscar'?undefined:raw.lista,text:k.quiere==='precio'?`${locale==='es'?'cuánto cuesta':'how much is'} ${oficio}`:conZona(oficio,z,locale)};}
   return null;
  }
  let enFlujo=contexto==='publico'?flujoDeLaPeticion(raw):null;
  // A form left open in the chat from before: it is over, and this message is a normal one. What was saved stays where it is.
  if(enFlujo&&vaALaHerramienta(enFlujo.flujo.id)){dicho.cerro=true;enFlujo=null;}
  const limited=await primero(enFlujo?enforceRateLimit(req,'asistente-flujo',FLUJO_POR_MINUTO,60000):enforceRateLimit(req,'asistente',PROPONER_POR_MINUTO,60000),
   user?enforceRateLimitKey('asistente-dia:'+user.id,PROPONER_POR_DIA_CUENTA,86400000).then(delDia):null);
  if(limited)return limited;
  if(contexto==='publico'&&!enFlujo){
   const humo=humoDeTomacorriente(String(raw.text??''),{antes:anteriores,dichos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),l:locale});
   if(humo){console.log('[asistente] propose',JSON.stringify({path:'peligro',abre:'humo'}));return Response.json({replies:[{kind:'answer',text:humo}],group:'general'},{headers});}
  }
  // What the rules and the model answered badly and cannot wait (sin-esperar.ts, round 101). Fixed texts.
  if(contexto==='publico'&&!enFlujo){
   const crudo=String(raw.text??''),e=sinEsperar(crudo,anteriores,limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),locale,anteriores.slice(-4).some(x=>peligroDe(x)==='gas'));
   if(e){console.log('[asistente] propose',JSON.stringify({path:'sin_esperar',caso:e.caso,busca:!!e.busca}));
    if(e.busca)dicho.seguro=e.texto;
    else{dicho.sigue=true;dicho.urgente=true;dicho.completa=true;const que=e.oficio?objetivoDe(e.oficio,'es')?.etiqueta[locale]??'':'';return Response.json({replies:[{kind:'answer',text:e.texto,...(que?{followUps:[{label:copia('buscarOtra',{que}),text:conZona(que,lugarEnFrase(crudo)?.lugar.etiqueta,locale)}]}:{})}],group:'general'},{headers});}}
  }
  // Somebody may get hurt (peligro.ts): what to do now goes first and then who fixes it, there. The questions about it have their answer.
  if(contexto==='publico'&&!enFlujo&&!dicho.seguro){
   const dicho=String(raw.text??''),m=memoriaDe(raw.lista),x=enPeligro(dicho,{antes:anteriores,dichos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),lista:m?.tool==='buscar_opciones'?{que:m.input.que??'',lugar:m.input.lugar??''}:null,certera:()=>dicho.length<=200&&certezaDe(dicho,locale)==='segura',l:locale,deAntes:riesgoDe}),oficio=/* «La tele huele a quemado»: who repairs it, not an electrician. */x&&aparatoQuemado(dicho)?reparaAparato(dicho):x?.que??x?.oficio,que=oficio?oficioDelCatalogo(oficio,locale):'';
   if(x){
    console.log('[asistente] propose',JSON.stringify({path:'peligro',abre:x.abre,busca:!!x.que}));
    if(!x.que)return Response.json({replies:[x.texto?{kind:'answer',text:x.texto,...(que?{followUps:[{label:copia('quienLoArregla'),text:conZona(que,x.lugar,locale)}]}:{})}:respuestaFija('emergencia',locale)],group:'general'},{headers});
    const limite=await limiteDeTableros(req,['buscar_opciones']);if(limite)return limite;
    const input={que,lugar:x.lugar??''};
    return Response.json({replies:[conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input},ctx),busquedaDe('buscar_opciones',input))],group:'buscar'},{headers});
   }
  }
  // Somebody is hurt and there is no danger left around them (herida.ts): 9-1-1, what to do meanwhile, and each question has its own answer.
  // A known sign that cannot wait: a cat that cannot pee, a dog that ate poison (no-espere.ts). Fixed texts.
  if(contexto==='publico'&&!enFlujo){
   const e=noEspere(String(raw.text??''),anteriores,limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??'',locale);
   if(e){dicho.sigue=true;dicho.urgente=true;console.log('[asistente] propose',JSON.stringify({path:'no_espere',caso:e.caso}));const que=e.animal?objetivoDe('veterinaria','es')?.etiqueta[locale]??'':locale==='es'?'hospitales':'hospitals',z=lugarEnFrase(String(raw.text??''))?.lugar.etiqueta;return Response.json({replies:[{kind:'answer',text:e.texto,followUps:[{label:copia('buscarOtra',{que}),text:conZona(que,z,locale)}]}],group:'general'},{headers});}
  }
  // A house that was just fumigated, and a pool whose bottom is not seen: not yet (antes-de-volver.ts). Fixed texts.
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const crudo=String(raw.text??''),n=noTodavia(crudo,anteriores,locale);
   if(n){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'no_todavia',caso:n.caso}));const que=n.oficio?objetivoDe(n.oficio,'es')?.etiqueta[locale]??'':'';return Response.json({replies:[{kind:'answer',text:n.texto,...(que?{followUps:[{label:copia('buscarOtra',{que}),text:conZona(que,lugarEnFrase(crudo)?.lugar.etiqueta,locale)}]}:{})}],group:'general'},{headers});}
  }
  // With pest control on screen: the baby, the cats, how long to stay out (fumigacion.ts). Before any reading of the model, that answered with the list again.
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''))&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const lista=memoriaDe(raw.lista),fumigan=lista?.tool==='buscar_opciones'?trasFumigar(String(raw.text??''),{que:lista.input.que??'',antes:anteriores,dichos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),l:locale}):null;
   if(fumigan){console.log('[asistente] propose',JSON.stringify({path:'del_pedido',parte:'fumigar'}));return Response.json({replies:[{kind:'answer',text:fumigan,followUps:[{label:copia('comoContacto'),text:copia('comoContacto')}]}],group:'buscar'},{headers});}
  }
  // A drain that smells, and whether it is dangerous (olor-de-desague.ts); and a split that is not equal, said with words (reparto-desigual.ts).
  if(contexto==='publico'&&!enFlujo&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const crudo=String(raw.text??''),huele=olorDeDesague(crudo,anteriores,locale),que=huele?objetivoDe('plomería','es')?.etiqueta[locale]??'':'';
   if(huele){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'olor_de_desague'}));return Response.json({replies:[{kind:'answer',text:huele,...(que?{followUps:[{label:copia('buscarOtra',{que}),text:conZona(que,lugarEnFrase(crudo)?.lugar.etiqueta,locale)}]}:{})}],group:'general'},{headers});}
   const medias=riesgoDe(crudo,anteriores)?null:repartoConMedias([...(dicho.todo??[]),crudo],locale);
   if(medias){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'reparto_medias'}));return Response.json({replies:[{kind:'answer',text:medias,followUps:masOpciones(copia)}],group:'general'},{headers});}
   const d=riesgoDe(crudo,anteriores)||documentoAbierto(limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content))?null:repartoDesigual([...(dicho.todo??[]),crudo],locale);
   if(d){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'reparto_desigual',falta:!!d.falta}));return Response.json({replies:[d.chips?{kind:'question',text:d.texto,chips:d.chips.map(x=>({label:x,text:x}))}:{kind:'answer',text:d.texto,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // «If they pay me so much a month, how much is it a day» (sueldo-por-dia.ts, round 103): a division, in either order.
  if(contexto==='publico'&&!enFlujo&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const s=sueldoPorDia(String(raw.text??''),locale);
   if(s){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'sueldo_por_dia'}));return Response.json({replies:[{kind:'answer',text:s,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // «Me dio 150 mil nada más, ¿cuánto falta?»: what was handed over against what was agreed (del-hilo.ts). Before the model, that took the first for the second.
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const f=loDadoContraLoPactado(String(raw.text??''),anteriores,limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),locale)??saldoDeLaCharla(String(raw.text??''),anteriores,locale);
   if(f){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'lo_dado'}));return Response.json({replies:[{kind:'answer',text:f,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // A plain question that is of what they were talking about: what to ask before hiring, «can I say no» (pregunta-con-hilo.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const crudo=String(raw.text??''),zona=lugarSolo(crudo,locale)??lugarSolo(crudo.replace(/^(?:(?:yo|i|es|its|it's|it is) )?(?:(?:vivo|estoy|live|am|i'm|im) )?(?=(?:en|in) )/i,''),locale),p=preguntaConHilo(crudo,dicho.todo??anteriores,limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??'',locale,zona?.etiqueta,lugarEnFrase(crudo)?.lugar.etiqueta);
   if(p)console.log('[asistente] propose',JSON.stringify({path:'pregunta_con_hilo'}));
   if(p&&'di' in p)raw={...raw,text:p.di};
   else if(p){dicho.sigue=true;const que=p.busca?objetivoDe(p.busca,'es')?.etiqueta[locale]:undefined,z=[...anteriores.slice(-4),crudo].map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean);
    return Response.json({replies:[p.curriculum?{...laHerramienta('hacer_cv',ctx),text:p.texto}:{kind:'answer',text:p.texto,followUps:que?[{label:copia('buscarOtra',{que}),text:conZona(que,z,locale)}]:masOpciones(copia)}],group:'general'},{headers});}
  }
  // An electric shower, a gas cylinder, brakes that fail, acid in a drain (aviso-seguro.ts): the warning is fixed, and never of the model.
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const a=avisoSeguro(String(raw.text??''),anteriores,limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),locale);
   if(a)console.log('[asistente] propose',JSON.stringify({path:'aviso_seguro',caso:a.caso,busca:a.busca}));
   if(a&&(a.busca||a.caso==='aparato'&&casoCon(String(raw.text??''),locale)))dicho.seguro=a.texto;
   else if(a){dicho.sigue=true;const que=objetivoDe(a.oficio,'es')?.etiqueta[locale];return Response.json({replies:[{kind:'answer',text:a.texto,followUps:que?[{label:copia('buscarOtra',{que}),text:conZona(que,lugarEnFrase(String(raw.text??''))?.lugar.etiqueta,locale)}]:masOpciones(copia)}],group:'general'},{headers});}
  }
  if(contexto==='publico'&&!enFlujo){
   const h=enHerida(String(raw.text??''),{antes:anteriores,dichos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),peligro:t=>!!peligroDe(t),/* «In Quepos»: where they are, not something they look for. */certera:()=>!lugarSolo(dicho.texto,locale)&&dicho.texto.length<=200&&certezaDe(dicho.texto,locale)==='segura',lugar:!!lugarSolo(dicho.texto,locale)||!!lugarSolo(dicho.texto.replace(/^(?:nosotros |ahorita |we |i )?(?:estamos|estoy|vivimos|vive|esta|está|are|am|we're|were|i'm|im|he's|she's|hes|shes)\s+(?=(?:en|in|at)\s)/i,''),locale),l:locale});
   if(h){console.log('[asistente] propose',JSON.stringify({path:'herida',abre:h.abre}));return Response.json({replies:[{kind:'answer',text:h.texto,...(h.leve?{followUps:[{label:locale==='es'?'Ver hospitales y clínicas':'See hospitals and clinics',text:`${locale==='es'?'hospitales':'hospitals'}${(z=>z?` ${locale==='es'?'en':'in'} ${z}`:'')([...anteriores.slice(-4),dicho.texto].map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean))}`}]}:{})}],group:'general'},{headers});}
  }
  // Opened on a screen of Mi negocio: what they want to do there is the button to its screen. After whatever cannot wait: somebody who may
  // get hurt is never sent to a screen. Every screen checks the access again.
  if(contexto==='publico'&&!enFlujo&&PRO_ENABLED&&user&&(!PRO_ADMINS_ONLY||cuenta?.isAdminPro)){
   const crudo=String(raw.text??''),tema=riesgoDe(crudo,anteriores)||temaFijo(crudo)==='emergencia'?null:temaDesdeMiNegocio(crudo,contextoDeApertura(raw.context).path);
   if(tema&&!(/* A quote or a CV being dictated: «cambie el precio» is of the document. */esDelDictado(crudo,tema)&&documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio))){console.log('[asistente] propose',JSON.stringify({path:'desde_mi_negocio',tema}));return Response.json({replies:[respuestaPro(tema,locale)],group:'general'},{headers});}
  }
  /* A whole request for something else, with a paper or a sum on screen: it leaves it (pedido-aparte.ts, round 125). */const alaVista=contexto==='publico'&&!enFlujo&&!flujosDelChat()?larga.findLast(h=>h.role==='assistant')?.content??'':'',conPapel=!!alaVista&&(esOtroEscrito(alaVista)||esDeAntes(alaVista)||aLaVista(alaVista)==='papel'),aparte=!!alaVista&&/* «Un anuncio», «un mensaje»: what they look for is what it says. */(!/\b(?:anuncio|mensaj\w*|publicacion|post|ad|message|text)\b/.test(fold(anteriores.at(-1)??''))||/^(?:find me|show me|busqueme|gracias|thanks)\b/.test(fold(String(raw.text??'')))||/* The message is already written. */esMensajeEscrito(limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??''))&&pedidoAparte(String(raw.text??''),locale,conPapel),sinAparte=(xs:readonly string[])=>xs.filter(y=>!pedidoAparte(y,locale,true));
  let cuentaDosMonedas:string|null=null;const daMixta=(x:string)=>{dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:'cuenta_mixta'}));return Response.json({replies:[[...(dicho.todo??anteriores),String(raw.text??'')].some(y=>/\b(?:cotiz\w*|proforma|presupuesto|factura|quote|estimate|invoice)\b/i.test(y))?{...laHerramienta('hacer_cotizacion',ctx),text:x}:{kind:'answer',text:x}],group:'general'},{headers});};
  // A blank of the text on screen, told afterwards, and what an official paper costs: by code, model or not (round 117).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)){
   const crudo=String(raw.text??''),abierto=!!documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio),/* A resume or a letter being told keeps the name itself. */lleno=abierto?null:ponerFecha(limpiarHistorial(raw.history,8,6000).findLast(h=>h.role==='assistant')?.content??'',crudo,locale)??noMeLaDan(crudo,locale)??llenarHueco(/* Whole, as the browser sends it: the history read by the model is cut at 400, and a letter rewritten from that came back cut. */limpiarHistorial(raw.history,8,6000).findLast(h=>h.role==='assistant')?.content??'',crudo),/* With a resume open it is answered there. */tasa=lleno||abierto?null:arancel(crudo,locale)??requisitos(crudo,limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??'',locale);
   /* Two currencies, or a change after the conversion: the whole account again (round 123). */const mixta=lleno||tasa?null:cuentaMixta(crudo,dicho.todo?.length?dicho.todo:anteriores,locale);
/* A whole quote of the model on screen, with its client: the model changes it, and this one stands if it does not answer. */if(mixta){if(modeloPrimero()&&/\[[^\]]{3,}\]|^(?:Cotización|Factura|Quote|Invoice)\b/m.test(limpiarHistorial(raw.history,8,6000).findLast(h=>h.role==='assistant')?.content??''))cuentaDosMonedas=mixta;else return daMixta(mixta);}
   /* The sum goes on, or a short thing that is known (round 123). */const ultima=limpiarHistorial(raw.history,8,6000).findLast(h=>h.role==='assistant')?.content??'',sabido=lleno||tasa||abierto||mixta?null:sumaSeguida(crudo,ultima,locale)??loSabido(crudo,ultima,locale)??deLaCasa(crudo,ultima,locale)??productoSolo(crudo,locale),quedan=lleno||tasa||sabido?null:loQueQueda(crudo,anteriores,locale);
   if(quedan){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:'lo_que_queda'}));return Response.json({replies:[{kind:'answer',text:quedan,followUps:masOpciones(copia)}],group:'general'},{headers});}
   if(sabido){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:'lo_sabido'}));return Response.json({replies:[{kind:'answer',text:sabido,followUps:masOpciones(copia)}],group:'general'},{headers});}
   /* Their account in dollars, put in colones with their rate (round 122). */const colones=lleno||tasa||mixta?null:aColones(crudo,limpiarHistorial(raw.history,8,6000),locale,xs=>{const c=xs.length?cuentaDeLaCharla([...conPorcentajes(xs),locale==='es'?'cuánto es el total':'how much is the total'],locale,false):null;return c&&'texto' in c?c.texto:null;});
   if(colones){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:'a_colones'}));return Response.json({replies:[{kind:'answer',text:colones}],group:'general'},{headers});}
   /* Who gives a permit, and a language put higher than they said it (round 121). */const fija=lleno||tasa?null:pideSubirNivel(anteriores,crudo,locale)??(abierto?null:permiso(crudo,limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??'',locale));
   if(fija){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:'nivel_o_permiso'}));return Response.json({replies:[{kind:'answer',text:fija,followUps:masOpciones(copia)}],group:'general'},{headers});}
   if(lleno||tasa){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:lleno?'hueco':'arancel'}));return Response.json({replies:[{kind:'answer',text:lleno??tasa!.texto,...(tasa?.manejo?{href:`${prefijoDeIdioma(locale)}/guias-de-precios/clases-manejo`,ctaLabel:copia('irAPrecios')}:{followUps:masOpciones(copia)})}],group:'general'},{headers});}
  }
  // A receipt with its amount is written by code, model or not (recado-y-carta.ts): who signs is the person, and nothing is refused.
  // Also by code: a paper with something untrue is not written, a SINPE number is not an amount, and offers are compared with their arithmetic.
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!dicho.seguro&&!riesgoDe(String(raw.text??''),anteriores)){
   const crudo=String(raw.text??''),todo=[...anteriores.slice(-5),crudo];
   const falso=papelFalso(crudo,locale),escuela=falso||modeloPrimero()?null:notaEscolar(todo,locale),suyo=falso?null:datoSinpe(crudo,locale),hayRecibo=falso||suyo?null:recibo(todo,locale),/* Asked whole: the model changes it afterwards. */suya=falso||suyo||hayRecibo?null:constancia([crudo],locale)??contratoDeAlquiler(crudo,locale)??(modeloPrimero()||aparte?null:contratoDeAlquiler(sinAparte(todo),locale)??renuncia(sinAparte(todo),locale));
   const comparadas=falso||suyo||hayRecibo||todo.slice(-4).some(x=>NO_SOLO_PRECIO.test(x))?null:compararOfertas(todo,locale,true);
   const hecho=falso??escuela??(suyo&&!documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio)?suyo:null)??hayRecibo??suya??comparadas;
   if(hecho){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano',clave:falso?'papel_falso':hayRecibo?'recibo':suya?'constancia':comparadas?'ofertas':'sinpe'}));return Response.json({replies:[{kind:'answer',text:hecho,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // «¿Tengo que pagar algo?», of who offers their work here: what it costs is known.
  if(contexto==='publico'&&!enFlujo&&anteriores.slice(-3).some(x=>!!seOfrece(x,locale))&&/^(?:(?:y|and|pero|but|ok) )*(?:(?:tengo|hay|habria|do i|is there|hay que) (?:que |have to |anything to )?(?:pagar?|pay)\w*\b.{0,20}|(?:es|sale|is it|its) (?:gratis|free)|cuanto (?:cuesta|vale|cobran)|(?:me )?cobran(?: algo| comision)?|how much (?:is it|does it cost)|(?:is there|do you (?:charge|take)) (?:a |any )?(?:fee|cost|commission))$/.test(fold(String(raw.text??''))))return Response.json({replies:[respuestaFija('ccr_costo',locale)],group:'general'},{headers});
  // Using the app itself, with ASISTENTE_ORDEN on: the closed list of its screens (pantallas-de-la-app.ts, round 119). By rule, whether the model answers or not; the rest is chosen inside the block below.
  let leidaPantalla=false;
  const dePantalla=(id:string,porRegla=false)=>{
   const tema=(DE_MI_NEGOCIO_PRO as Record<string,Parameters<typeof respuestaPro>[0]|undefined>)[id],l=locale;
   if(tema&&PRO_ENABLED&&user&&(!PRO_ADMINS_ONLY||cuenta?.isAdminPro)){console.log('[asistente] propose',JSON.stringify({path:'pantalla',id,pro:true}));return Response.json({replies:[respuestaPro(tema,l)],group:'general'},{headers});}
   const v=textoDePantalla(id,l,{sesion:!!user,profesional:!!user?.isProfessional});if(!v)return null;
   const ya=limpiarHistorial(raw.history).slice(-6).some(h=>h.role==='assistant'&&h.content.trim().slice(0,200)===v.texto.trim().slice(0,200));/* Chosen again right after it was said: they ask something else. */if(ya&&!porRegla)return null;dicho.sigue=true;dicho.sinPrimero=undefined;
   console.log('[asistente] propose',JSON.stringify({path:'pantalla',id}));return Response.json({replies:[{kind:'answer',text:ya?comoLeDecia(v.texto,l):v.texto,...(v.ruta&&v.ir?{href:`${prefijoDeIdioma(l)}${v.ruta}`,ctaLabel:v.ir}:{followUps:masOpciones(copia)})}],group:'general'},{headers});
  };
  const deSuNegocio=DIR_ENABLED&&contexto==='publico'&&!!user&&!!temaDeDueno(String(raw.text??''))&&(pareceDelUso(String(raw.text??''))||usoDeLaApp(String(raw.text??'')))&&(await susNegocios(user.id)).negocios.length>0,/* With their business known, the button goes to the screen of that business (mi-negocio.ts). */deUnaPantalla=!deSuNegocio&&contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!dicho.seguro&&!riesgoDe(String(raw.text??''),anteriores)&&!contextoDeApertura(raw.context).slug&&/* A paper or a sum on screen: it is about that. */!aLaVista(larga.findLast(h=>h.role==='assistant')?.content??'')&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio),/* The rules cost nothing and go with the order off too (round 124); choosing from the list takes a model. */pantallas=modeloPrimero()&&deUnaPantalla;
  if(deUnaPantalla&&!noEsDelUso(String(raw.text??''))){const ultima=larga.findLast(h=>h.role==='assistant')?.content??'',id=siguePantalla(String(raw.text??''),larga.filter(h=>h.role==='assistant').slice(-2).map(h=>h.content))??pantallaPorRegla(String(raw.text??''),esDelPerfil(ultima)),/* With the order off, the screens of a business already have their answers, with the button to theirs. */suya=!modeloPrimero()&&!!temaDeDueno(String(raw.text??''))&&(!!user||/^(?:app_negocio|app_responder_resena|neg_|res_)/.test(id??'')),r=id&&!suya?dePantalla(id,true):null;if(r)return r;}
  // The model answers, with the whole chat, and the code checks it (modelo-primero.ts). Off unless ASISTENTE_ORDEN=modelo. Danger went before; what the app
  // knows for sure (a search that is clear, a published price, the site, a button, a place for the list on screen) is not of the model, and costs no call.
  if(modeloPrimero()&&contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!dicho.seguro&&!riesgoDe(String(raw.text??''),anteriores)&&/* Until when the marchamo is paid: the date is verified, and the model said it had none (round 116). */!/^(?=.*\bmarchamo\b)(?=.*\b(?:cuando|hasta que (?:dia|fecha)|fecha limite|vence|deadline|due|when|last day)\b)/.test(fold(String(raw.text??'')))&&/* How much the aguinaldo of their helper is: the law says it, and the model did not. */!/^(?=.*\baguinaldo\b)(?=.*\b(?:cuanto se (?:le )?(?:paga|da)|cuanto le (?:toca|pago|doy|corresponde))\b)/.test(fold(String(raw.text??'')))){
   const crudo=String(raw.text??''),leDeben=loQueLeDeben(crudo,anteriores),t=fold(crudo),m=memoriaDe(raw.lista),pregunta=esPregunta(crudo),fijo=temaFijo(crudo),sigue=!!documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio),ap=contextoDeApertura(raw.context),d=decidir(crudo,{pagina:locale,user,slug:ap.slug,path:ap.path});
   /* What they do with the list on screen: a name, the phone, others, nearer. A remark is not that. */const deLaLista=(a:ReturnType<typeof accionPorReglas>)=>!!a&&!['dato','no_claro','pregunta_a_todos','consejo'].includes(a.a)&&!(a.a==='detalle'&&!a.n&&t.split(' ').length>2);
   /* «Listo», «so how much is it all», with a text or a sum of the model in sight: of that one (round 93). «Gracias» alone is the goodbye. */const loUltimo=larga.findLast(h=>h.role==='assistant')?.content??'',tema=d.via==='fija'?d.tema:null,conHilo=tema==='gracias'?!/\b(?:gracias|thanks?|thx)\b/.test(t)&&(termino(crudo,false)||/* «Me voy el 30 de enero», in a letter: a fact, not a goodbye. */t.split(' ').length>=4)&&(loUltimo.split('\n').filter(x=>x.trim()).length>=4||/\[[^\]]{3,}\]/.test(loUltimo)):(tema==='precios'||/* «Cuánto me deben», with that sum on screen. */tema==='limite-legal')&&(/ = [₡$]?\d|\btotal\b[^\n]{0,20}\d/i.test(loUltimo)||aLaVista(loUltimo)==='cuenta'&&larga.some(h=>h.role==='user'&&/\d/.test(h.content)))&&pideCifra(crudo)||/* A claim of their job is told, not sent to a lawyer (laboral.ts). */tema==='limite-legal'&&esLaboral(crudo)||leDeben||/* «Recomendación para una niñera»: a paper of theirs, not a search. */PAPEL_PARA.test(t);
   const deLaApp=aparte||!conHilo&&/* «Factura: 5 horas a 15 mil»: written, as in the other words for it. */!facturaConMontos(crudo)&&(sigueElRegistro(crudo,loUltimo,locale)||/* «Dónde consigo cemento»: the shops of the site, not «I have no directory». */!sigue&&esDeTienda(crudo,locale)||!!ap.slug||!!seOfrece(crudo,locale)&&/* «Soy Greivin, de la cocina», under a letter: it is for the letter. */aLaVista(loUltimo)!=='papel'||pideCerrarSolicitud(crudo)||BOTONES.some(k=>copia(k)===crudo)||/* «Cómo agrego un servicio»: a screen of the app. With a paper or a sum on screen it is about that. */!sigue&&!aLaVista(loUltimo)&&(usoDeLaApp(crudo)||deSuNegocio)||!sigue&&preguntaDelSitio(crudo)||!!sobreContratacr(crudo)&&!pideQueDecir(crudo)||!!temaDeCuenta(crudo)||!!fijo&&fijo!=='limite-legal'||!sigue&&(d.via==='fija'||d.via==='guiada'&&(delSitio(crudo,anteriores.slice(-4)).temas.length>0||/\b(?:mi|la|my|the) (?:cuenta|perfil|foto|clave|contrasena|account|profile|photo|picture|password)\b/.test(t)))
    ||!sigue&&(!!m&&(!!lugarSolo(crudo,locale)||!pregunta&&deLaLista(accionPorReglas(crudo,m)))||d.via==='herramienta'&&(d.tool==='buscar_empleos'?/* Asked, not told: «trabajo en una ferretería hace 7 años» is of their resume. */!sigue&&/\b(?:hay (?:trabajo|empleos?|brete|vacantes?)|any (?:jobs?|work|vacanc\w+))\b/.test(t):d.tool==='ver_precios'?!!d.input.servicio:!pregunta&&d.confianza==='alta'&&certezaDe(crudo,locale)==='segura'&&(PIDE_A_ALGUIEN.test(t)||crudo.trim().split(/\s+/).length<=4&&(!anteriores.length||!!lugarEnFrase(crudo))))));
   /* Not one of the plain ones, and it may be about using the app: chosen from the list before the model, which does not know the screens, is asked. */const ultimaSuya=larga.findLast(h=>h.role==='assistant')?.content??'',turnosDeAntes=limpiarHistorial(raw.history),yaLaSabe=sigueElRegistro(crudo,ultimaSuya,locale)||/* «Cómo subo fotos»: of what is asked first. */COMO_SUBO_FOTOS.test(fold(crudo))||!!temaDeCuenta(crudo)||!!sobreContratacr(crudo)||delSitio(crudo).temas.length>0||BOTONES.some(k=>copia(k)===crudo)||esDeTienda(crudo,locale);
   if(pantallas&&!yaLaSabe&&(usoDeLaApp(crudo)||pareceDelUso(crudo,esPantalla(ultimaSuya),!!ultimaSuya))){const correr=await modeloDeFlujo(req,true)();leidaPantalla=!!correr;const id=correr?await elegirPantalla(crudo,turnosDeAntes,correr,{ASISTENTE_MODELO_ACCION:process.env.ASISTENTE_MODELO_ACCION}):null,r=id?dePantalla(id):null;if(r)return r;}
   const run=deLaApp?null:await modeloDeFlujo(req,true)();
   const charla:TurnoDeCharla[]=[...larga.map(h=>({role:h.role,content:h.content})),{role:'user',content:crudo}],x=run?await delModelo(charla,locale,run,{hasta:plazoDe(req),apoyo:process.env.ASISTENTE_APOYO?.trim()==='on',primero:async()=>CUPO_POR_MINUTO()>0&&!await enforceRateLimitKey('asistente-primero',CUPO_POR_MINUTO(),60000)}):null;
   /* No room, late or it failed (sin-cupo.ts): what they ask for may be on screen already. */if(!x&&cuentaDosMonedas)return daMixta(cuentaDosMonedas);if(!x&&!deLaApp){const ya=loYaDicho(charla,locale);if(ya){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'sin_primero',ya:true}));return Response.json({replies:[{kind:'answer',text:ya,followUps:masOpciones(copia)}],group:'general'},{headers});}dicho.sinPrimero=charla;}
   /* What they are owed for their job, with no model: the right in general, and not what a lawyer costs. */if(!x&&leDeben)return Response.json({replies:[{kind:'answer',text:derechoLaboral([...anteriores.slice(-5).filter(y=>esDespido(y)),crudo].join('. '),locale),followUps:masOpciones(copia)}],group:'general'},{headers});
   /* It sent them to support: the list may know it. */if(x&&'texto' in x&&pantallas&&!leidaPantalla&&(!ultimaSuya||pareceDelUso(crudo,esPantalla(ultimaSuya),true))&&run&&!aLaVista(x.texto)&&/\b(?:soporte|support)\b/i.test(x.texto)&&!noEsDelUso(crudo)){const id=await elegirPantalla(crudo,turnosDeAntes,run,{ASISTENTE_MODELO_ACCION:process.env.ASISTENTE_MODELO_ACCION},plazoDe(req)-Date.now()-200),r=id?dePantalla(id):null;if(r)return r;}
   /* The first model was asked and did not come, and the whole resume was told in this message: its text, and not only the tool (round 126). */if(!x&&run){const k=documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio),d=k?.abre&&k.doc==='cv'&&k.datos.length>=2?sigueElDocumentoEnCurso(documentoEnCurso([...(dicho.todo??[]),crudo],locale==='es'?'escríbalo':'write it',locale)??k,locale==='es'?'escríbalo':'write it',{dichos:[],total:()=>null,l:locale}):null;
    if(d?.caso==='curso_texto'||d?.caso==='curso_fin'){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'en_curso',caso:'curso_sin_primero'}));return enCursoAReply({...d,texto:conSuEncabezado(d.texto,{doc:'cv',dichos:[...(dicho.todo??[]),crudo],turnos:larga,crudo,l:locale,k:k!,ajeno:y=>!!lugarSolo(y,locale)||certezaDe(y,locale)==='segura'})},locale);}}
   if(x&&'texto' in x&&x.cortado){const k=documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio);if(k?.doc==='cv')x.texto=completarCortado(x.texto,k,locale);}
   if(x){
    dicho.sigue=true;dicho.delPrimero=true;console.log('[asistente] propose',JSON.stringify({path:'modelo_primero',modelo:x.modelo.split('/').at(-1),correcciones:x.correcciones,falta:'falta' in x}));
    /* Its total did not add up: the reading that the code adds (round 121). */if('falta' in x){const r=await porCuenta(losDeLaCuenta());if(r)return r;}
    if('falta' in x)return Response.json({replies:[{kind:'answer',text:x.falta,followUps:masOpciones(copia)}],group:'general'},{headers});
    /* A quote of theirs for a client: the tool, and not who does that work. */const cotiza=cotizaElMismo([...anteriores,crudo])&&!PIDE_A_ALGUIEN.test(t),a=cotiza&&(x.accion?.tipo==='buscar'||x.accion?.tipo==='abrir'&&x.accion.que==='solicitud')?{tipo:'abrir',que:'cotizaciones'} as const:x.accion,ID={curriculum:'hacer_cv',carta:'hacer_carta',cotizaciones:'hacer_cotizacion',solicitud:'crear_solicitud'} as const;
    if(a?.tipo==='buscar'&&/* Who cleans houses does not go into a tank. */!(cuidadosDe([...anteriores.slice(-4),crudo]).includes('cerrado')&&/^limpieza/i.test(objetivoDe(a.que,'es')?.etiqueta.es??''))&&!(deMonte([...anteriores,crudo])&&/fumig|plaga|pest/i.test(`${a.que} ${objetivoDe(a.que,locale)?.etiqueta.es??''}`))&&certezaDe(a.que,locale)==='segura'&&cabe(objetivoDe(a.que,locale)?.etiqueta[locale]??a.que,a.que,[...anteriores,crudo],locale)){
     const papelDeAlguien=[...anteriores.slice(-6),crudo].some(y=>PAPEL_PARA.test(fold(y)))||esMensaje([...anteriores,crudo]),ofreceSuTrabajo=anteriores.some(y=>!!seOfrece(y,locale)),etiqueta=objetivoDe(a.que,locale)?.etiqueta[locale]??a.que,/* The place as they said it: a district alone («Jacó», from the model) named no place, and the list was of the whole country. */z=(lugarEnFrase(crudo)?.lugar??lugarDe(a.lugar)??lugarEnFrase(a.lugar)?.lugar)?.etiqueta;
     const roto=danoDeMueble([...anteriores,crudo]),oficina=mandaAUnaOficina(x.texto),reclama=!PIDE_A_ALGUIEN.test(t)&&(roto||oficina&&objetivoDe(a.que,'es')?.servicio!=='legal'),repara=roto&&!oficina?objetivoDe(quienLoRepara([...anteriores,crudo]),'es')?.etiqueta[locale]:undefined;
     /* An office takes that claim, or that same list is already on screen: a button, not the list again. */if(objetivoDe(a.que,'es')?.servicio==='legal'&&(mandaAUnaOficina(x.texto)||[...anteriores.slice(-5),crudo].some(y=>esLaboral(y)))&&!pideAbogado([...anteriores,crudo])||m?.tool==='buscar_opciones'&&m.items.length>0&&fold(m.input.que??'')===fold(etiqueta)&&(!z||z===(m.input.lugar||undefined))&&!PIDE_A_ALGUIEN.test(t)||/* A claim goes to whoever sold it, and damage to who repairs it. */reclama||/* A sum of theirs, or their own trade. */!PIDE_A_ALGUIEN.test(t)&&(aLaVista(x.texto)==='cuenta'||/* The answer is the paper itself. */ES_UN_PAPEL.test(x.texto)||ofreceSuTrabajo||papelDeAlguien)||PAPEL_PARA.test(t))return Response.json({replies:[{kind:'answer',text:x.texto,followUps:ofreceSuTrabajo||papelDeAlguien||ES_UN_PAPEL.test(x.texto)||reclama&&!repara?masOpciones(copia):[{label:copia('buscarOtra',{que:repara??etiqueta}),text:conZona(repara??etiqueta,z,locale)},{label:copia('opcionSolicitud'),text:copia('opcionSolicitud')}]}],group:'general'},{headers});
     const input={que:etiqueta,lugar:z??''},limite=await limiteDeTableros(req,['buscar_opciones']);
     if(!limite){const r=conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input},ctx),busquedaDe('buscar_opciones',input)) as AsistenteReply;const dicho='items' in r&&r.items?.length?sinNegarLaLista(x.texto):x.texto;
     return Response.json({replies:['text' in r?{...r,text:dicho?`${dicho}\n\n${r.text}`:r.text}:r],group:'buscar'},{headers});}
    }
    const h=a?.tipo!=='abrir'?null:a.que==='empleos'?{href:`${prefijoDeIdioma(locale)}/empleos`,ctaLabel:copia('irAEmpleos')}:a.que==='precios'?{href:`${prefijoDeIdioma(locale)}/guias-de-precios`,ctaLabel:copia('irAPrecios')}:laHerramienta(ID[a.que],ctx);
    return Response.json({replies:[{kind:'answer',text:x.texto,...(h?{href:h.href,ctaLabel:h.ctaLabel}:a?.tipo==='buscar'?{followUps:[{label:copia('opcionSolicitud'),text:copia('opcionSolicitud')}]}:{followUps:masOpciones(copia)})}],group:'general'},{headers});
   }
  }
  // With no model or with none that answered: two offers to choose from are compared, not added, and a message is written from their words.
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!dicho.seguro&&!riesgoDe(String(raw.text??''),anteriores)){
   const todo=[...anteriores.slice(-5),String(raw.text??'')],hecho=compararOfertas(todo,locale)??recadoEnEspanol(todo,locale)??preguntaEnIngles(todo,locale);
   if(hecho){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano'}));return Response.json({replies:[{kind:'answer',text:hecho,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // «Sí», after the offer to write it (caso.ts).
  const ofrecio=(['casoPedido','casoCobro','casoCita','casoEscuela','casoCochera','casoLlave','casoAlguien'] as const).some(k=>limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content.startsWith(copia(k).slice(0,40)));
  if(contexto==='publico'&&!enFlujo&&ofrecio&&aceptaEscribir(String(raw.text??'')))raw={...raw,text:copia('casoEscribirleTexto')};
  // «Una carta para la vecina», alone: what they want to say is asked, with no model (del-hilo.ts).
  const papel=contexto==='publico'&&!enFlujo&&!flujosDelChat()?papelParaQuien(String(raw.text??''),locale)??masDelRecado(String(raw.text??''),larga.findLast(h=>h.role==='assistant')?.content??'',locale):null;
  if(papel){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'papel_para_quien'}));return Response.json({replies:[{kind:'answer',text:papel.texto,...(papel.empleo?{followUps:[{label:papel.empleo,text:papel.empleo}]}:{})}],group:'general'},{headers});}
  // Which document they ask for: only a resume, a cover letter and a quote have a tool here (otra-carta.ts). For any other, a short text with what they told.
  // «Listo», «ya», with a letter or a statement in sight: that is the final one, and it is whole (otra-carta.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&termino(String(raw.text??''),false)){
   const u=larga.findLast(h=>h.role==='assistant')?.content??'',t=esOtroEscrito(u)?textoDado(u):null;
   if(t){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'otro_escrito',modelo:false,final:true}));return Response.json({replies:[{kind:'answer',text:textoFinal(t,locale),followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!aparte&&process.env.ASISTENTE_OTRA_CARTA?.trim()!=='off'&&!riesgoDe(String(raw.text??''),anteriores)&&(x=>!x||x==='limite-legal')(temaFijo(String(raw.text??'')))){
   const crudo=String(raw.text??''),todo=[...sinAparte((dicho.todo??[]).slice(-11)),crudo],ultima=larga.findLast(h=>h.role==='assistant')?.content??'',sigue=esOtroEscrito(ultima)||esDeAntes(ultima)&&!documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio);
   /* With no model: a message told in English, a reference letter or a receipt, in pieces (recado-y-carta.ts). */
   const aMano=recadoEnIngles(todo,locale)??cartaDeReferencia(todo,locale)??renuncia(todo,locale)??contratoDeAlquiler(todo,locale)??constancia(todo,locale)??notaEscolar(todo,locale)??recibo(todo,locale)??cartaDeCobro(todo,locale);
   if(aMano||valeLeerEscrito(todo,sigue)&&!(pideCifra(crudo)&&valeLeerla(todo))){dicho.leyoCarta=true;
    const run=await modeloDeFlujo(req)(),x=run?await escritoDe(todo,locale,run,modelEnv,sigue,enPalabras(ctx.today.date),sigue?textoDado(ultima)??'':''):null,texto=x?.tipo==='otro'?decirEscrito(x,locale,!nombraPapel(todo)||larga.slice(-7).some(h=>h.role==='assistant'&&esOtroEscrito(h.content))):null;/* What was written by code is not replaced by the empty form. */if(!x&&!aMano)dicho.sinCarta=escritoSinModelo(todo,locale,sigue);
    /* No model, or it did not answer: what can be put together from their words. All of it is rebuilt, so a name put right is not something lost; nor the last thing told, when the reading left it out (round 125). */if(aMano&&(!x||!!texto&&conAviso(texto,crudo,locale)!==texto)){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'a_mano'}));return Response.json({replies:[{kind:'answer',text:aMano,followUps:masOpciones(copia)}],group:'general'},{headers});}
    // The reading did not come and there was a text: that one, with what is missing from it (lo-ultimo.ts).
    const deAntes=!x&&sigue?conLoDeAntes(ultimoDicho(raw.history),crudo,locale):null;if(deAntes){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'otro_escrito',modelo:false,clave:'de_antes'}));return Response.json({replies:[{kind:'answer',text:deAntes,followUps:masOpciones(copia)}],group:'general'},{headers});}
    // The reading did not come: two lines for the boss are not lost for that, and never «I cannot help with that».
    const corto=!x&&!nombraPapel(todo)&&(pideMensaje(crudo)||sigue)?mensajeCorto(todo,locale):null;const textoCorto=corto?[copia('msjCopie'),copia(corto.clave,{dia:corto.dia}),copia('msjMas')].join('\n'):'';/* One to fill in waits: the rules may have a better one, with what they told. */if(corto?.clave==='msjCompletar')dicho.corto=textoCorto;else if(corto){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'otro_escrito',modelo:false,clave:corto.clave}));return Response.json({replies:[{kind:'answer',text:textoCorto,followUps:masOpciones(copia)}],group:'general'},{headers});}
    if(texto){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'otro_escrito',modelo:!!x}));return Response.json({replies:[{kind:'answer',text:conAviso(texto,crudo,locale),followUps:masOpciones(copia)}],group:'general'},{headers});}
    // Nothing came in time, and they were waiting for their message: said so, with the way to try again.
    if(!x&&run&&(pideMensaje(crudo)||pideDecirle(crudo))&&plazoDe(req)-Date.now()<700&&!dicho.corto&&!dicho.sinCarta){dicho.sigue=true;return Response.json({replies:[{kind:'answer',text:copia('escritoTarde'),followUps:[{label:copia('casoEscribirle'),text:crudo}]}],group:'general'},{headers});}
    // It is one of the tools, and their words do not name it.
    const suya=x?.tipo==='curriculum'?'cv':x?.tipo==='carta_empleo'?'carta':null;
    if(suya&&!documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio)&&!limpiarHistorial(raw.history).some(h=>h.role==='assistant'&&(abreElDocumento(h.content)||esDocLeido(h.content)))){
     dicho.sigue=true;/* They already told it, and now they ask for the text. */const d=run&&todo.length>2?await leerDocumento(suya,todo,locale,run,modelEnv):null;
     return d?enCursoAReply({caso:'curso_leido',doc:suya,texto:decirDocumento(d,suya,locale)},locale):Response.json({replies:[laHerramienta(`hacer_${suya}`,ctx)],group:'general'},{headers});
    }
   }
  }
  // They accepted, and nothing wrote it: a message ready to send, with their own sentence and nothing added.
  if(contexto==='publico'&&!enFlujo&&ofrecio&&fold(String(raw.text??''))===fold(copia('casoEscribirleTexto'))){
   const crudo=anteriores.at(-1)??'',c=casoCon(crudo,locale),m=c&&'clave' in c?mensajeDelCaso(c.clave,crudo,locale):null;
   if(m){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'caso_mensaje'}));return Response.json({replies:[{kind:'answer',text:`${copia('msjCopie')}\n"${m}"\n${copia('msjMas')}`,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // «Pedí dos pizzas y llegó solo una»: what happened with somebody, and not a search (caso.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!ofrecio&&!dicho.leyoCarta&&!riesgoDe(String(raw.text??''),anteriores)&&!temaFijo(String(raw.text??''))&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const crudo=String(raw.text??''),/* «Quiero poner una queja de un negocio»: that is of the site. */c=/\b(?:quejas?|denunci\w*|report\w*|complain\w*)\b/.test(fold(anteriores.at(-1)??''))?null:casoCon(crudo,locale);
   if(c&&'hecho' in c){if(certezaDe(c.hecho,locale)==='segura')return suCaso('hecho',c.hecho);}
   else if(c){const que=c.busca?objetivoDe(c.busca,'es')?.etiqueta[locale]:undefined,otra=c.tambien?objetivoDe(c.tambien,'es')?.etiqueta[locale]:undefined,z=lugarEnFrase(crudo)?.lugar.etiqueta,enZona=(x:string)=>z?`${x} ${locale==='es'?'en':'in'} ${z}`:x;dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'caso_con',clave:c.clave}));return Response.json({replies:[{kind:'answer',text:copia(c.clave),followUps:[...(c.tambien?[]:[{label:copia('casoEscribirle'),text:copia('casoEscribirleTexto')}]),...[que,otra].flatMap(x=>x?[{label:copia('buscarOtra',{que:x}),text:enZona(copia('buscoQue',{que:x}))}]:[])]}],group:'general'},{headers});}
  }
  // Several jobs for a handyman, each of its own trade: which one first (dos-pedidos.ts).
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)&&!temaFijo(String(raw.text??''))){
   const xs=tareasDeTodero(String(raw.text??''),anteriores,locale);
   if(xs){dicho.sigue=true;return Response.json({replies:[{kind:'question',text:locale==='es'?'Son trabajos distintos, y puede que los haga más de una persona. ¿Con cuál empezamos?':'These are different jobs, and more than one person may do them. Which one do we start with?',chips:xs.map(x=>({label:x.charAt(0).toUpperCase()+x.slice(1),text:x}))}],group:'buscar'},{headers});}
  }
  // «Técnico de ascensores»: there is no category for it, and it is not IT support (tecnicoSinCategoria). And «what about solar panels», right after.
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)&&!temaFijo(String(raw.text??''))&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const crudo=String(raw.text??''),ultima=limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??'',tras=(['sinTecnico','sinTecnicoSinLista'] as const).some(k=>ultima.startsWith(copia(k,{que:'|'}).split('|')[0]!))?/^(?:(?:ok|bueno|and|y|entonces|then) )*(?:(?:what|how) about|(?:y )?(?:de|para|uno de)|y) (?:(?:el|la|los|las) )?(.+)$/.exec(fold(crudo).replace(/[?¿!.,]+/g,' ').trim())?.[1]:undefined,
    z=lugarEnFrase(crudo),cual=()=>tecnicoSinCategoria(z?` ${fold(crudo)} `.replace(` ${z.frase} `,' '):crudo,locale)??(tras?tecnicoSinCategoria(locale==='es'?`tecnico de ${tras}`:`${tras} technician`,locale):null);
   // Before saying that there is none, the list is read as it is now; without it, that is what is said (tecnicoSinCategoria knows only the first list).
   let que=cual();if(que){await ensureServerCategoryCatalog();que=cual();}
   if(que){const leida=getCustomCategories().length>0;dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'sin_tecnico',leida}));return Response.json({replies:[{kind:'answer',text:copia(leida?'sinTecnico':'sinTecnicoSinLista',{que}),followUps:[{label:copia('opcionSolicitud'),text:copia('opcionSolicitud')}]}],group:'buscar'},{headers});}
  }
  // «Quote: garden cleanup 85, tree trimming 140»: their lines, added up, and the empty tool (cotizacion-dictada.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)){
   const k=leerDictada([...(dicho.todo??[]),String(raw.text??'')])??leerContada([...(dicho.todo??[]),String(raw.text??'')]),h=k?laHerramienta('hacer_cotizacion',ctx):null;
   if(k&&h){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'cotizacion_dictada',iva:k.iva}));return Response.json({replies:[{...h,text:decirDictada(k,locale)}],group:'general'},{headers});}
  }
  // A plain question that has its answer: the aguinaldo, SINPE for a visitor, a septic tank, «a guy for stuff around the house» (respuestas-generales.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)&&(x=>!x||x==='limite-legal')(temaFijo(String(raw.text??'')))){
   const crudo=String(raw.text??''),dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),trozos=(clave:string)=>copia(clave,{cuenta:'|',falta:'|',palabra:'|',ingles:'|',pct:'|',monto:'|',parte:'|',total:'|',sigue:'|',anio:'|'}).split('|').map(x=>x.slice(0,40)),g=documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio)||esDocLeido(dichos.at(-1)??'')||esOtroEscrito(dichos.at(-1)??'')?null:respuestaGeneral(crudo,{antes:dicho.todo??anteriores,dichos,l:locale,hoy:ctx.today.date,lista:!!memoriaDe(raw.lista)?.items.length,era:(d,clave)=>trozos(clave).every(x=>d.includes(x))});
   if(g?.di){const z=lugarEnFrase(crudo)?.lugar.etiqueta;raw={...raw,text:`${copia('genSepticoTexto')}${z?` ${locale==='es'?'en':'in'} ${z}`:''}`};}
   else if(g?.clave==='genCadaCuanto'&&process.env.ASISTENTE_CONSULTA?.trim()!=='off')sinDato=g;
   else if(g){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'general',clave:g.clave}));return Response.json({replies:[enGeneral(g,copia,locale)],group:'general'},{headers});}
  }
  // «The VAT only on the labor»: it was put on all of it (de-la-casa.ts, round 124).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()){const t=ivaSoloEnLaObra(losDeLaCuenta(),locale);if(t){dicho.sigue=true;dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'cuenta_en_el_texto',que:'iva_en_la_obra'}));return Response.json({replies:[{kind:'answer',text:t,followUps:masOpciones(copia)}],group:'general'},{headers});}}
  // The change, a tip between people, what one of them already put: with every number in its place, no model is asked (cuenta-en-el-texto.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)&&!temaFijo(String(raw.text??''))&&!documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)){
   const losSuyos=sinLoQuePoneElCliente(losDeLaCuenta()),delTexto=cuentaEnElTexto(losSuyos,locale),texto=delTexto??cuentaCorta(losSuyos,locale);if(texto){dicho.sigue=true;/* Every number has its place: it is not held against what the first model said. */if(!delTexto)dicho.sinPrimero=undefined;console.log('[asistente] propose',JSON.stringify({path:'cuenta_en_el_texto'}));return Response.json({replies:[texto.endsWith('?')?{kind:'question',text:texto,chips:[]}:{kind:'answer',text:texto,followUps:masOpciones(copia)}],group:'general'},{headers});}
  }
  // A sum of their own numbers: the model reads the lines and the code adds them up (cuenta-leida.ts); without a sure reading, or with no model, the rules below. Measured in rounds 68 and 69.
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&process.env.ASISTENTE_CUENTA_LEIDA?.trim()!=='off'&&!riesgoDe(String(raw.text??''),anteriores)&&(x=>!x||x==='limite-legal')(temaFijo(String(raw.text??'')))){
   const doc=documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)?.doc,aclarados=losDeLaCuenta();
   if(doc!=='cv'&&doc!=='carta'&&valeLeerla(aclarados,/ = [₡$]?\d/.test(limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??''))){const r=await porCuenta(aclarados);if(r)return r;}
  }
  const /* A place or a trade is not a name. */esAjeno=(x:string)=>!!lugarSolo(x,locale)||certezaDe(x,locale)==='segura';
  // The resume or the letter they are telling, read whole by the model (documento-leido.ts); without it, or if the last message is not of it, the rules below.
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&process.env.ASISTENTE_DOCUMENTO_LEIDO?.trim()!=='off'&&!riesgoDe(String(raw.text??''),anteriores)&&(x=>!x||x==='limite-legal')(temaFijo(String(raw.text??'')))){
   const crudo=String(raw.text??''),k=documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio),doc=k&&!k.abre&&(k.doc==='cv'||k.doc==='carta')?k.doc:!k&&esDocLeido(larga.findLast(h=>h.role==='assistant')?.content??'')&&!DE_OTRO_TEMA.test(fold(crudo))?'cv':!k?pideElTexto([...(dicho.todo??[]),crudo]):null;
   /* «Put fluent, it looks better», after «a little»: that answer is of the rules. */if(doc&&(!k||sigueElDocumentoEnCurso(k,crudo,{dichos:[],total:()=>null,l:locale})?.caso!=='curso_exagera')){
    /* What the text had stays in it, and who it is goes on top (conserva-lo-dicho.ts). With nothing new to read, no model is asked. */
    const o:DelDocumento={doc,dichos:[...(dicho.todo??[]),crudo],turnos:larga,crudo,l:locale,k,ajeno:esAjeno},e=deEsteTurno(o),ya=e.soloEso&&e.previo.length?completarDocumento(null,o,e):null,llego:{si?:boolean}={},run=ya?null:await modeloDeFlujo(req)(),d=run?await leerDocumento(doc,[...(dicho.todo??[]).slice(-11),crudo],locale,run,modelEnv,llego):null,x=ya??(d?completarDocumento(d,o,e):null);
    /* The reading did not come: the text of before with what the rules took of the last message; and what is missing from it is said. */const otro=!x&&!llego.si&&e.previo.length?completarDocumento(null,o,e):null,entero=x??(otro&&!sinPoner(otro.texto,crudo).length&&!/* Nothing new in it: «y ahora en inglés» is for the rules. */larga.some(h=>h.content.includes(`"${otro.texto}"`))?otro:null),deAntes=!entero&&!llego.si?conLoDeAntes(ultimoDicho(raw.history),crudo,locale):null;if(deAntes){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'en_curso',caso:'curso_de_antes'}));return enCursoAReply({caso:'curso_leido',doc,texto:deAntes,seguir:[locale==='es'?'Escríbalo':'Write it']},locale);}
    if(entero){dicho.sigue=true;console.log('[asistente] propose',JSON.stringify({path:'en_curso',caso:'curso_leido',quiere:entero.quiere,modelo:!!d}));const texto=decirDocumento(entero,doc,locale,larga.some(h=>h.role==='assistant'&&/dígame "listo"|tell me "done"/.test(h.content)));return enCursoAReply({caso:'curso_leido',doc,texto:e.soloEso?texto:conAviso(texto,crudo,locale)},locale);}}
  }
  // The document they are telling: its text, what is missing, and what is not so (documento-en-curso.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''),anteriores)&&((x:string|null|undefined)=>!x||x==='limite-legal'||x==='gracias'||x==='cierre')(temaFijo(String(raw.text??'')))){
   const crudo=String(raw.text??''),k=documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio);
   let yaDicho:string|null=null;/* «Yendry», alone: it is the name, and it is not asked again. */if(k&&(k.doc==='cv'||k.doc==='carta')&&!k.abre&&!k.nombre){const p=quienEs(larga,crudo,null,esAjeno);if(p.nombre){yaDicho=p.ultimo?null:p.nombre;k.nombre=p.nombre;k.datos=k.datos.filter(x=>fold(x.texto)!==fold(p.nombre!));if(p.ultimo)k.parte=true;}}
   const d=k&&sigueElDocumentoEnCurso(k,crudo,{dichos:larga.filter(h=>h.role==='assistant').map(h=>h.content),total:mas=>k.doc==='cotizacion'?totalDicho([...(dicho.todo??[]),...(mas?[mas]:[])],locale):null,l:locale});
   /* Told bit by bit: it is of the document, whatever it looks like. */const parte=!d&&k?.parte&&!k.abre?anotaEnCurso(k,crudo,{antes:(a=>a&&yaDicho?{...a,nombre:yaDicho}:a)(documentoEnCurso((dicho.todo??[]).slice(0,-1),dicho.todo?.at(-1)??'',locale,dicho.abrio,dicho.pidio?.slice(0,-1))),dichos:larga.filter(h=>h.role==='assistant').map(h=>h.content),l:locale}):null;
   if(parte){console.log('[asistente] propose',JSON.stringify({path:'en_curso',caso:parte.caso}));return enCursoAReply(parte,locale);}
   if(d){console.log('[asistente] propose',JSON.stringify({path:'en_curso',caso:d.caso}));const de=d.doc;return enCursoAReply((d.caso==='curso_texto'||d.caso==='curso_fin')&&(de==='cv'||de==='carta')?{...d,texto:conAviso(conSuEncabezado(d.texto,{doc:de,dichos:[...(dicho.todo??[]),crudo],turnos:larga,crudo,l:locale,k,ajeno:esAjeno}),crudo,locale)}:d,locale);}
  }
  // «Is that bad», «que puede ser»: only the whole chat says of what (consulta.ts).
  {const r=contexto==='publico'&&!enFlujo&&!flujosDelChat()&&anteriores.length&&soloApunta(String(raw.text??''))?await laConsulta(true):null;if(r)return r;}
  // «The guy who fixed my roof never finished»: they tell their case, and the trade in it is not what they look for.
  {const r=contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!consultada&&cuentaSuCaso(String(raw.text??''))&&!tieneSuCaso(String(raw.text??''))?await laConsulta():null;if(r)return r;}
  // A message with no request of its own is about what was open: the price of the visit, no reviews, «me da pena» (sigue-lo-abierto.ts).
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)&&(x=>!x||x==='limite-legal')(temaFijo(String(raw.text??'')))){
   const h=sigueLoAbierto(String(raw.text??''),deLoAbierto());
   if(h?.di!==undefined)raw={...raw,text:h.di};
   else if(h){
    dicho.sigue=/^(?:ninera|dano|nino)/.test(h.caso);console.log('[asistente] propose',JSON.stringify({path:'sigue_abierto',caso:h.caso}));const cot=h.ir==='cotizar'?laHerramienta('hacer_cotizacion',ctx):null;
    return Response.json({replies:[{kind:'answer',text:h.texto,...(cot?.kind==='answer'?{href:cot.href,ctaLabel:cot.ctaLabel}:h.ir==='registro'?{href:`${prefijoDeIdioma(locale)}/registro/profesional`,ctaLabel:copia('ofrezcoServicios')}:{}),...(h.busca?{followUps:[{label:locale==='es'?'Buscar niñera':'Find a nanny',text:h.busca}]}:{})}],group:'general'},{headers});
   }
  }
  // What they themselves said they were doing: the resume that is not finished, who lost the job, a message to somebody they know (del-hilo.ts).
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)&&(x=>!x||x==='limite-legal')(temaFijo(String(raw.text??'')))){
   const crudo=String(raw.text??''),dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),m=memoriaDe(raw.lista);let h=delHilo(crudo,{antes:anteriores,dichos,lista:!!m?.items.length,oficio:x=>certezaDe(x,locale)?objetivoDe(x,locale)?.etiqueta[locale].toLowerCase()??null:null,lugar:x=>lugarEnFrase(x)?.lugar.etiqueta??'',l:locale});h=!h||h.caso==='doc_afirma'?porAsunto(crudo,{antes:anteriores,dichos,lista:!!m?.items.length,solas:true,l:locale}) as DelHilo|null??h:h;/* «Did he owe me change?»: a sum, and not a debt. */if(h?.caso==='me_deben'&&(/\b(?:change|vuelto)\b/i.test(crudo)||deUnaParte([...(dicho.todo??[]).slice(-12),crudo],locale)))h=null;
   if(h){
    console.log('[asistente] propose',JSON.stringify({path:'del_hilo',caso:h.caso}));
    if(h.di)raw={...raw,text:h.di};
    else if(h.herramienta)return Response.json({replies:[laHerramienta(`hacer_${h.herramienta}`,ctx)],group:'general'},{headers});
    else{
     const v=h.verificada?textoVerificado(h.verificada,locale,{sesion:!!user,profesional:!!user?.isProfessional,...(h.doc?{asunto:h.doc}:{})}):null,texto=(x=>x&&(h!.doc==='cv'||h!.doc==='carta')?conLoContado(x,crudo,locale):x)(v?.texto??h.texto),abre=h.doc?laHerramienta(`hacer_${h.doc}`,ctx):null,ruta=h.ruta==='empleos'?'/empleos':h.ruta==='registro'?'/registro/profesional':v?.ruta??null,ir=h.ruta==='empleos'?locale==='es'?'Ver empleos':'See jobs':h.ruta==='registro'?copia('ofrezcoServicios'):v?.ir??null;
     if(texto)return Response.json({replies:[{kind:'answer',text:texto,...(abre?.kind==='answer'?{href:abre.href,ctaLabel:abre.ctaLabel}:ruta&&ir?{href:`${prefijoDeIdioma(locale)}${ruta}`,ctaLabel:ir}:{}),...(h.seguir?{followUps:h.seguir.map(x=>({label:x,text:x}))}:{})}],group:'general'},{headers});
    }
   }
  }
  // Damp on a wall, something to study, a worker who broke something, and how whoever offers gets found (del-caso.ts).
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''),anteriores)){
   const crudo=String(raw.text??''),dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),m=memoriaDe(raw.lista),z=lugarEnFrase(crudo)??(lugarSolo(crudo,locale)?lugarEnFrase(crudo):null);
   const d=temaFijo(crudo)?null:delCaso(crudo,{antes:anteriores,dichos,lista:m?.tool==='buscar_opciones'?{que:m.input.que??'',hay:m.items.length>0}:null,documento:!!documentoAbierto(dichos)||documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio)?.abre===false,lugar:z?.lugar.etiqueta??'',frase:z?.frase??'',ofrece:[...anteriores.slice(-7),crudo].some(x=>!!seOfrece(x,locale)),l:locale});
   if(d){
    console.log('[asistente] propose',JSON.stringify({path:'del_caso',caso:d.caso}));
    if('di' in d)raw={...raw,text:d.di};
    else{
     const input=d.que?{que:objetivoDe(d.que,'es')?.etiqueta[locale]??d.que,lugar:d.lugar??z?.lugar.etiqueta??''}:null;
     if(d.lista&&input){const limite=await limiteDeTableros(req,['buscar_opciones']);if(limite)return limite;const r=conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input},ctx),busquedaDe('buscar_opciones',input)) as AsistenteReply;return Response.json({replies:[d.texto&&r.kind==='answer'?{...r,text:`${d.texto}\n\n${r.text}`}:r],group:'buscar'},{headers});}
     const v=d.verificada?textoVerificado(d.verificada,locale,{sesion:!!user,profesional:!!user?.isProfessional}):null,texto=v?.texto??(d.copia?copia(d.copia,{lugar:z?.lugar.etiqueta??''}):d.texto),ruta=d.registro?'/registro/profesional':v?.ruta??null,ir=d.registro?copia('ofrezcoServicios'):v?.ir??null;
     if(d.herramienta)return Response.json({replies:[laHerramienta(d.herramienta,ctx)],group:'general'},{headers});
     if(texto)return Response.json({replies:[{kind:'answer',text:texto,...(input?{busqueda:busquedaDe('buscar_opciones',input)}:{}),...(d.boton?{followUps:[{label:d.boton,text:d.boton}]}:{}),...(ruta&&ir?{href:`${prefijoDeIdioma(locale)}${ruta}`,ctaLabel:ir}:{})}],group:'general'},{headers});
    }
   }
  }
  // What the last message wants, with all that came before (consulta.ts): after the rules that have a checked answer for it, and before a loose word opens a list.
  const consulta=contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!consultada?await laConsulta():null;if(consulta)return consulta;
  if(sinDato){dicho.sigue=true;return Response.json({replies:[enGeneral(sinDato,copia,locale)],group:'general'},{headers});}
  // «Who puts grab bars in that bathroom», after the fall: where they said they are, not the whole country.
  if(contexto==='publico'&&!enFlujo&&!memoriaDe(raw.lista)&&/\b(?:quien|quién|alguien|ocupo|necesito|busco|who|someone|need|looking for|find)\b/i.test(String(raw.text??''))&&!lugarEnFrase(String(raw.text??''))){
   const fijas=new Set([...solasDeHerida('es'),...solasDeHerida('en')]),hubo=limpiarHistorial(raw.history).some(h=>h.role==='assistant'&&fijas.has(h.content)),donde=hubo?anteriores.slice(-5).map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean):undefined;
   if(donde)raw={...raw,text:`${String(raw.text).trim().replace(/[?!.\s]+$/,'')} ${locale==='es'?'en':'in'} ${donde}`};
  }
  // «Ok find me someone else in Atenas», with a list on screen: the same need, there. «Empleos así»: the jobs, not a position called «así».
  if(contexto==='publico'&&!enFlujo){
   const t=String(raw.text??''),contado=memoriaDe(raw.lista)?undefined:anteriores.slice(-5).filter(cuentaAlgo).at(-1),que=memoriaDe(raw.lista)?.tool==='buscar_opciones'?memoriaDe(raw.lista)!.input.que??'':contado?/(?:offered to|ofreci[oó]) (?:a )?(.+?)(?= (?:for|por|a mitad)\b|$)/i.exec(contado)?.[1]??objetivoDe(contado,locale)?.etiqueta[locale]??'':'',z=lugarEnFrase(t)?.lugar.etiqueta;
   if(que&&z&&/^(?:(?:ok|okay|bueno|entonces|mejor|then|so|and|y|can you|could you|please|por favor) )*(?:(?:find|get|show|give)(?: me)? (?:someone|somebody|anyone|another(?: one)?)(?: else)?|(?:busque|consiga|muestre|deme|digame)(?:me)? (?:a )?(?:otr[oa]|otra persona|alguien(?: mas)?|uno|una)) (?:en|in|near|cerca de) /.test(fold(t).replace(/[.,!?]/g,'')))raw={...raw,text:`${que} ${locale==='es'?'en':'in'} ${z}`};
   if(/(?:empleos?|trabajos?|vacantes|jobs) (?:as[ií]|like (?:that|this))\W*$/i.test(t))raw={...raw,text:t.replace(/ (?:as[ií]|like (?:that|this))\W*$/i,'').replace(/^(?:y )?d[oó]nde (?:veo|encuentro|hay) (?:los |las )?/i,'')};
  }
  // «How much is the vaccine», with vets on screen: the animal's, not a child's.
  if(contexto==='publico'&&!enFlujo&&/veterinari/i.test(memoriaDe(raw.lista)?.input.que??'')&&/\b(?:vacun|vaccin)/i.test(String(raw.text??''))&&!/\b(?:hij[oa]s?|beb[eé]s?|ni[nñ][oa]s?|gripe|covid|kids?|child\w*|baby|flu)\b/i.test(String(raw.text??''))){
   if(/\b(?:cu[aá]nto|precio|vale|how much|price|cost)/i.test(String(raw.text)))return Response.json({replies:[{kind:'question',text:locale==='es'?'No tengo publicado el precio de esa vacuna, y no quiero darle un monto que no es. Llame a la veterinaria que le quede mejor y pregunte el precio, si la tienen y si es con cita. ¿De cuál quiere el teléfono?':'I do not have a published price for that vaccine, and I do not want to give you a wrong amount. Call the vet that suits you and ask for the price, whether they have it and whether you need an appointment. Which one do you want the phone of?',chips:memoriaDe(raw.lista)!.items.slice(0,5).map(y=>({label:y.title,text:y.title}))}],group:'buscar'},{headers});
   raw={...raw,text:`${String(raw.text).trim().replace(/[?!.\s]+$/,'')} ${locale==='es'?'de la mascota':'for the pet'}`};
  }
  // A quote, a resume or a letter being dictated, its amounts, and the quote somebody gave them (documento-y-montos.ts).
  if(contexto==='publico'&&!enFlujo&&!flujosDelChat()&&!riesgoDe(String(raw.text??''))){
   const escritos=[...anteriores,String(raw.text??'')],extras=conExtras(conPorcentajes(sinLoQuePoneElCliente(escritos))),monedas=conMoneda(extras)??(extras.some((x,i)=>x!==escritos[i])?extras:null),contados=monedas?.slice(0,-1)??anteriores,crudo=monedas?.at(-1)??String(raw.text??''),dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),enCurso0=(k=>k&&!k.abre?k.doc:null)(documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)),doc=documentoAbierto(dichos)??(enCurso0&&enCurso0!=='oferta'?enCurso0:null)??(memoriaDe(raw.lista)?.items.length?null:documentoHablado(anteriores)??abreSolo(String(raw.text??''))),cobra=anteriores.slice(-6).some(quiereCobrar)||cotizaAqui(anteriores.slice(-8));
   // The text itself, when that is what they ask for, and the plain questions about the site and the documents (round 56).
   const turnos=limpiarHistorial(raw.history),iBase=turnos.findLastIndex(h=>h.role==='assistant'&&!!deLaCuentaDicha(h.content)),delChat:DelChat={previos:deLaMismaCuenta(contados),llena:Array.isArray(raw.history)&&raw.history.length>=8,base:iBase<0||turnos.slice(iBase+1).some(h=>h.role==='user'&&noEsCuenta(h.content)==='dudoso')?null:deLaCuentaDicha(turnos[iBase]!.content),despues:deLaMismaCuenta(turnos.slice(iBase+1).filter(h=>h.role==='user').map(h=>h.content))},/* A date, a phone, two offers: no reader of amounts takes it (no-es-cuenta.ts). */ajena0=noEsCuenta(crudo);
   // Every amount of the chat has a place, or there is no total: the part that was not understood is asked (cuenta-de-la-charla.ts).
   const {dichos:dichosAsi,aclaro,abierta}=conAclaraciones(deEstaCuenta(larga,turnos).map(h=>h.role==='user'?{...h,content:sinLoQuePoneElCliente([h.content])[0]!}:h),String(raw.text??'')),aclarados=(xs=>{/* «Son 4 visitas», after «3 visitas de 22 mil»: the 3 is no longer said (round 104). A change in this very message has its own reader. */if(/\d/.test(xs.at(-1)??''))return xs;const ys=conCambiosPuestos(xs);return ys.map((y,i)=>i===ys.length-1?xs[i]!:y);})(conPrecioNuevo(comoLoDijo(dichosAsi))),decirCuenta=(texto:string,que:string)=>{const h=/\b(?:me (?:cobran?|cotizar?on|pid(?:e|en))|charges?|they want|le (?:pago|di|doy)|voy a pagar|cobra|somos|nos)\b/.test(fold(aclarados.join(' ')))||que==='falta'||/(?:Vuelto|Change|Menos ₡|Entre|Split|no alcanza|not enough)/.test(texto)?null:laHerramienta('hacer_cotizacion',ctx);console.log('[asistente] propose',JSON.stringify({path:'documento_y_montos',que}));if(que==='falta')return Response.json({replies:[{kind:'question',text:texto,chips:[{label:NO_SE_SUMA[locale],text:NO_SE_SUMA[locale]}]}],group:'general'},{headers});return Response.json({replies:[{kind:'answer',text:h?.kind==='answer'&&!dichos.slice(-3).some(d=>/(?:montos que usted me dio|amounts you gave me)/.test(d))?`${texto}\n${copia('montosSuyos')}`:texto,...(h?.kind==='answer'?{href:h.href,ctaLabel:h.ctaLabel}:{})}],group:'general'},{headers});};
   /* What the client buys, the hours of several people, two currencies and «3 cortinas 75 mil» (casos-de-cotizacion.ts). */
   if((doc==='cotizacion'||cobra)&&!temaFijo(crudo)){const c=elCaso(dichos);if(c)return c;}
   {const una=deUnaParte(aclarados,locale);if(una)return decirCuenta(una,'parte');}
   /* «Me pagaron con un billete de 20 mil», with a sum open: the change. */const conCuenta=dichos.slice(-3).some(d=>!!deLaCuentaDicha(d)||/[₡$×] ?[\d.,]+.* = /.test(d)),pagoCon=conCuenta&&!esPregunta(crudo)&&/\b(?:billetes?|bills?|notes?)\b/i.test(crudo)&&/\b(?:pag\w*|dio|dieron|di|doy|gave|paid|hand\w*|con|with)\b/i.test(crudo);
   const conPct=conPorcentajes(aclarados),charla=temaFijo(crudo)?null:pagoCon?cuentaDeLaCharla([...conPct,locale==='es'?'cuánto es el vuelto':'how much is the change'],locale):cuentaDeLaCharla(conPct,locale,aclaro),laCharla=()=>!charla?null:'falta' in charla?/* Asked again and still not clear: the tool, line by line. */aclaro&&dichos.at(-1)===preguntaPorLaParte(charla.falta,locale)?null:decirCuenta(preguntaPorLaParte(charla.falta,locale),'falta'):decirCuenta(charla.texto,'charla');
   /* The discount was settled with this message: the sum with it, or without it. */if(charla&&'texto' in charla&&(conRebajaResuelta(aclarados).at(-1)!==aclarados.at(-1)||conCambiosDeIdea(aclarados).ultimo!==null)){const r=laCharla();if(r)return r;}
   /** What another reader is about to say, unless it leaves out something they told. */
   const siCuadra=(texto:string,deMas=0)=>{const parte=charla&&'texto' in charla&&charla.partes;if(parte&&!abierta&&!new RegExp(`(?<!\\d)${parte}(?!\\d)`).test(texto.replace(/[\d.,]{4,}/g,' ')))return decirCuenta((charla as {texto:string}).texto,'charla');if(!/\d/.test(texto)||!abierta&&montosQueFaltan(aclarados,texto)<=deMas&&(!charla||'falta' in charla||texto.includes(charla.suma)||!charla.cambiados.some(x=>texto.includes(x))))return null;const c=abierta?{falta:abierta}:charla??cuentaDeLaCharla(conPct,locale,aclaro,true);return c?decirCuenta('falta' in c?preguntaPorLaParte(c.falta,locale):c.texto,'falta' in c?'falta':'charla'):null;};
   if(charla&&(aclaro||pagoCon||'texto' in charla&&(charla.billetes||SOLO_IVA.test(fold(crudo))||/\b(?:me (?:queda|falta) debiendo|quedan? debiendo|debe|still owe\w*|whats? left|left to pay)\b/.test(fold(crudo))&&/\b(?:quedan?|left)\b/.test(charla.texto)||/\b(?:total|sum[ae]\w*)\b.*\b(?:mand\w*|envi\w*|send\w*|pas[ae]\w*)\b/.test(fold(crudo))))){const r=laCharla();if(r)return r;}
   const vuelto0=vueltoDe(crudo,contados,locale),/* Several lines and what was given, all in one: the other reader asked for what they had already said. */vuelto=vuelto0&&!/ − /.test(vuelto0)&&/\d/.test(crudo)?cuentaCorrida([...anteriores,crudo],locale)??vuelto0:vuelto0;
   if(vuelto){const otra=!/\d/.test(vuelto)||!/ [−=] /.test(vuelto)?laCharla():siCuadra(vuelto);if(otra)return otra;console.log('[asistente] propose',JSON.stringify({path:'documento_y_montos',que:'vuelto'}));return Response.json({replies:[{kind:'answer',text:vuelto}],group:'general'},{headers});}
   const reparto=cuentaEntre(crudo,{antes:anteriores,dichos,l:locale})??delAdelanto(crudo,anteriores,locale)??entreVarios(crudo,{dicho:dichos.at(-1)??'',antes:anteriores.slice(-2),l:locale})??parteDe(crudo,locale);
   if(reparto){const otra=siCuadra(reparto,1);if(otra)return otra;console.log('[asistente] propose',JSON.stringify({path:'documento_y_montos',que:'reparto'}));return Response.json({replies:[{kind:'answer',text:reparto}],group:'general'},{headers});}
   {const fijo=temaFijo(crudo);if(!fijo||fijo==='limite-legal'){
    const conLista=!!memoriaDe(raw.lista)?.items.length,yaDicho=doc==='cv'||doc==='carta'?delDocumento(crudo,{sigue:dichos.slice(-3).some(esDelDocumento),doc,constancia:hayConstancia(anteriores),previos:anteriores,l:locale}):null,copiar=!fijo&&!documentoEnCurso(dicho.todo??[],crudo,locale,dicho.abrio,dicho.pidio)&&!(yaDicho&&!/^(?:Yo no l|I do not make)/.test(yaDicho.texto))&&(doc==='cv'||doc==='carta')?textoDeDocumento(crudo,{doc,antes:anteriores,dichos,l:locale}):null,mensaje=copiar||fijo?null:mensajeParaAlguien(crudo,{antes:anteriores,dichos,lista:conLista&&!temaAbierto(dichos),libro:()=>libroDelChat(numerosDichos(crudo).length?crudo:null,delChat),l:locale}),/* «Y si me paga en tres tractos», with a sum open: it is of that sum, and never the advice of who hires. */deLaSuma=/\b(?:tractos|pagos|cuotas|partes|payments|installments|parts)\b/i.test(crudo)&&dichos.slice(-3).some(d=>/(?:montos que usted me dio|amounts you gave me)/.test(d)),duda0=copiar||mensaje||deLaSuma?null:dudaDelUso(crudo,{antes:anteriores,dichos,primero:true,l:locale}),/* «Me despidieron, ¿lo cuento?», in a resume, is not a legal question. */duda=fijo&&duda0?.de!=='documento'?null:duda0,h=copiar?laHerramienta(`hacer_${doc as 'cv'|'carta'}`,ctx):null;
    if(copiar||mensaje||duda){console.log('[asistente] propose',JSON.stringify({path:'texto_y_dudas',que:copiar?'documento':mensaje?'mensaje':duda!.de}));return Response.json({replies:[{kind:'answer',text:copiar??mensaje??duda!.texto,...(h?{href:h.href,ctaLabel:h.ctaLabel}:duda?.ruta?{href:`${prefijoDeIdioma(locale)}${duda.ruta}`,ctaLabel:duda.ir!}:{})}],group:'general'},{headers});}
   }}
   const sumado=dichos.slice(-3).some(d=>/(?:montos que usted me dio|amounts you gave me)/.test(d)),libro=ajena0?null:cuentaClara(crudo,delChat,{abierta:doc==='cotizacion'||cobra,sumado,l:locale}),dudoso=ajena0?null:libro&&libro!=='duda'?{texto:libro.texto,dictado:true}:libro??((x=>x&&x!=='duda'&&x.dictado&&(delChat.llena||/* One amount without a sure place: the other reader does not add it up either. */!/(?:%|por ?ciento|percent) (?:de|of) /i.test(crudo)&&libroDelChat(crudo,delChat)===null)?'duda' as const:x)(cuentaDe(crudo,doc==='cotizacion'||cobra?anteriores.slice(-6):[],locale,sumado))),deOtro=!!libro&&libro!=='duda'&&libro.ajena;
   if(libro&&libro!=='duda'){const otra=siCuadra(libro.texto);if(otra)return otra;}
   if(dudoso==='duda'&&faltaMoneda([...contados.slice(-6),crudo]))return Response.json({replies:[{kind:'question',text:PREGUNTA_MONEDA[locale],chips:MONEDAS[locale].map(x=>({label:x,text:x}))}],group:'general'},{headers});
   // «35 metros a 6500 el metro», and what follows of it, when the other readers have no answer (cuenta-corrida.ts).
   if(ajena0==='dudoso'&&anteriores.some(x=>/\b(?:cotiza|proforma|quote\b|estimate\b)/i.test(x))&&/\d/.test(crudo)&&!esPregunta(crudo)){const h=laHerramienta('hacer_cotizacion',ctx);return Response.json({replies:[{kind:'answer',text:copia('montosDudosos'),...(h.kind==='answer'?{href:h.href,ctaLabel:h.ctaLabel}:{})}],group:'general'},{headers});}
   const corrida0=/\b(?:cotiz\w*|proforma|presupuesto|quote|estimate|invoice|factura)\b/i.test(String(raw.text??''))&&!anteriores.length?null:!libro||libro==='duda'?!dudoso||dudoso==='duda'?cuentaCorrida(comoLoDijo(sinLoQuePoneElCliente([...anteriores,String(raw.text??'')])),locale):null:null,/* «We are 4» is not four dollars. */son=DE_VARIOS.exec(fold([...anteriores.slice(-4),String(raw.text??'')].join(' . ')))?.[0].match(/\d+/)?.[0],corrida=corrida0&&son&&new RegExp(`\\+ [$₡]?${son}(?![\\d.,]*\\d)`).test(corrida0)?null:corrida0;
   if(corrida){/* «Ciento y resto»: the number in sight is not the amount, whoever adds it up. */const sin=!abierta&&(!charla||'falta' in charla)?charla??cuentaDeLaCharla(conPct,locale,aclaro,true):null,otra=sin&&'falta' in sin&&montoAMedias(sin.falta)&&!(aclaro&&dichos.at(-1)===preguntaPorLaParte(sin.falta,locale))?decirCuenta(preguntaPorLaParte(sin.falta,locale),'falta'):siCuadra(corrida);if(otra)return otra;const h=/\b(?:me (?:cobran?|cotizar?on|pid(?:e|en))|charges?|they want|le pago|voy a pagar|cobra)\b/.test(fold([...anteriores.slice(-4),String(raw.text??'')].join(' ')))?null:laHerramienta('hacer_cotizacion',ctx);console.log('[asistente] propose',JSON.stringify({path:'documento_y_montos',que:'corrida'}));return Response.json({replies:[{kind:'answer',text:h?.kind==='answer'&&!sumado?`${corrida}\n${copia('montosSuyos')}`:corrida,...(h?.kind==='answer'?{href:h.href,ctaLabel:h.ctaLabel}:{})}],group:'general'},{headers});}
   if(!dudoso||dudoso==='duda'){const r=laCharla();if(r)return r;}
   // One amount more, the currency or what they were paid, with a sum open: the same sum goes on.
   if((!dudoso||dudoso==='duda')&&!charla&&conCuenta&&!ajena0&&sigueLaCuenta(crudo)){const c=cuentaDeLaCharla(conPct,locale,aclaro,true);if(c&&'texto' in c)return decirCuenta(c.texto,'charla');}
   if(dudoso==='duda'){const h=laHerramienta('hacer_cotizacion',ctx);return Response.json({replies:[{kind:'answer',text:copia('montosDudosos'),...(h.kind==='answer'?{href:h.href,ctaLabel:h.ctaLabel}:{})}],group:'general'},{headers});}
   const cuenta=dudoso,area=cuenta?null:areaDe(crudo,anteriores.slice(-5),locale),suyo=cuenta||area?null:delDocumento(crudo,{sigue:dichos.slice(-3).some(esDelDocumento),doc:doc??(cobra?'cotizacion':null),constancia:hayConstancia(anteriores),previos:anteriores,l:locale}),ajena=cuenta||area||suyo||doc==='cotizacion'?null:deLaCotizacionAjena(crudo,anteriores,locale);
   const abrir=deOtro?null:cuenta?.dictado?'cotizacion':suyo?.abrir??null,h=abrir?laHerramienta(`hacer_${abrir}`,ctx):null;
   const texto=cuenta?.dictado?`${cuenta.texto}${/(?:montos que usted me dio|amounts you gave me)/.test(dichos.at(-1)??'')?'':`\n${copia(deOtro?'montosAjenos':'montosSuyos')}`}`:cuenta?.texto??area??suyo?.texto??ajena;
   if(cuenta?.dictado&&!deOtro){const otra=siCuadra(cuenta.texto);if(otra)return otra;}
   if(texto){console.log('[asistente] propose',JSON.stringify({path:'documento_y_montos',que:cuenta?'cuenta':area?'area':suyo?'documento':'cotizacion_ajena'}));return Response.json({replies:[{kind:'answer',text:texto,...(h?{href:h.href,ctaLabel:h.ctaLabel}:{})}],group:'general'},{headers});}
   // The matter they ask about, when nothing above had the answer (por-asunto.ts).
   const asunto=porRegla(crudo,asuntoDe('',anteriores,dichos),dichos.at(-1)??'',turnos.map(t=>t.content))?null:porAsunto(String(raw.text??''),{antes:anteriores,dichos,lista:!!memoriaDe(raw.lista)?.items.length,l:locale});
   if(asunto){
    const v=asunto.verificada?textoVerificado(asunto.verificada,locale,{sesion:!!user,profesional:!!user?.isProfessional,...(asunto.doc?{asunto:asunto.doc}:{})}):null,dice=v?.texto??asunto.texto,a=asunto.doc?laHerramienta(`hacer_${asunto.doc}`,ctx):null;
    console.log('[asistente] propose',JSON.stringify({path:'por_asunto',caso:asunto.caso}));
    if(dice)return Response.json({replies:[{kind:'answer',text:dice,...(a?.kind==='answer'?{href:a.href,ctaLabel:a.ctaLabel}:v?.ruta&&v.ir?{href:`${prefijoDeIdioma(locale)}${v.ruta}`,ctaLabel:v.ir}:{})}],group:'general'},{headers});
   }
   if(quiereCobrar(crudo))return Response.json({replies:[laHerramienta('hacer_cotizacion',ctx)],group:'general'},{headers});
   // «And by the month?», «how much for the whole day»: the same prices, measured that way.
   const mem=memoriaDe(raw.lista),servicio=mem?.tool==='buscar_opciones'&&mem.items.length&&crudo.trim().split(/\s+/).length<=7&&medidaPedida(crudo)&&/^\W*(?:y |and |ok |entonces |what about )*(?:cu[aá]nto |how much )?(?:(?:me )?(?:sale|cobran?|cuesta|vale|es|is it|do they charge|would it be) )?(?:por|al|la|el|cada|a|an|per|for|by|the)\b/i.test(crudo)?objetivoDe(mem.input.que??'',locale)?.servicio:undefined;
   if(servicio){console.log('[asistente] propose',JSON.stringify({path:'por_medida'}));return Response.json({replies:[await proposeCall({tool:getTool('ver_precios')!,input:{servicio,lugar:mem!.input.lugar??'',trabajo:''}},ctx)],group:'buscar'},{headers});}
   const rato=masOMenos(crudo,dichos.at(-1)??'',locale);
   if(rato)return Response.json({replies:[{kind:'answer',text:rato,followUps:[{label:copia('opcionSolicitud'),text:copia('opcionSolicitud'),clave:'publicar:'}]}],group:'buscar'},{headers});
   // «And the oil change?», after asking a price: the price of that one.
   const otroPrecio=mem?.tool==='buscar_opciones'&&/^\W*(?:y|and|what about|how about)\s/i.test(crudo)&&crudo.trim().split(/\s+/).length<=7&&/(?<!\p{L})(?:cu[aá]nto|precio|how much|price)(?!\p{L})/iu.test(anteriores.at(-1)??'')&&!lugarEnFrase(crudo)?objetivoDe(mem.input.que??'',locale)?.servicio:undefined;
   if(otroPrecio&&siNombraTrabajo(otroPrecio,crudo)!==''&&siNombraTrabajo(otroPrecio,'xx')===''){return Response.json({replies:[await proposeCall({tool:getTool('ver_precios')!,input:{servicio:otroPrecio,lugar:mem!.input.lugar??'',trabajo:crudo.slice(0,200)}},ctx)],group:'buscar'},{headers});}
   // They offer their work and now say where: not a list of who does the same.
   const donde=/"(?:Ofrezco servicios|I offer services)"/.test(dichos.at(-1)??'')&&!mem?.items.length&&lugarSolo(crudo,locale)?lugarEnFrase(crudo)?.lugar.etiqueta:undefined;
   if(donde)return Response.json({replies:[{kind:'answer',text:copia('zonaDeQuienOfrece',{lugar:donde}),href:`${prefijoDeIdioma(locale)}/registro/profesional`,ctaLabel:copia('ofrezcoServicios')}],group:'general'},{headers});
   const caro=leParecioCaro(crudo),de=caro?objetivoDe(crudo,locale)?.servicio:undefined;
   if(caro){
    const p=de?await proposeCall({tool:getTool('ver_precios')!,input:{servicio:de,lugar:'',trabajo:crudo.replace(/[₡$]?\s?\d[\d.,]*\s*(?:mil|k|colones|d[oó]lares|dollars|usd)?/gi,' ').slice(0,200)}},ctx):null,conMonto=p?.kind==='answer'&&/₡|\$/.test(p.text)?p:null;
    return Response.json({replies:[conMonto?{...conMonto,text:`${avisoDeCaro(caro,locale)}\n\n${conMonto.text}`}:{kind:'answer',text:avisoDeCaro(caro,locale),followUps:[{label:copia('opcionSolicitud'),text:copia('opcionSolicitud'),clave:'publicar:'}]}],group:'buscar'},{headers});
   }
  }
  /** What they told of this need that the first line of the message to copy does not have. */
  const contadoDe=(m:NonNullable<ReturnType<typeof memoriaDe>>)=>loContado(anteriores,{que:m.input.que??'',lugar:m.input.lugar??'',ya:[],deOtra:x=>{const o=objetivoDe(x,locale);return !!o&&certezaDe(x,locale)==='segura'&&fold(o.etiqueta[locale])!==fold(m.input.que??'');}});
  // What was lost of the request (del-pedido.ts): the tow truck, the ride from the airport, who can come today, another one of the list.
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''))){
   const dicho=String(raw.text??''),m=memoriaDe(raw.lista),grua=pideGrua(dicho,anteriores,m),traslado=!grua&&!m&&pideTraslado(dicho),parte=grua||traslado?null:parteDelPedido(dicho,m);
   if(grua||traslado){
    const limite=await limiteDeTableros(req,['buscar_opciones']);if(limite)return limite;
    const input={que:objetivoDe(grua?'grúa':'transporte privado','es')?.etiqueta[locale]??(grua?'grúa':'transporte privado'),lugar:grua?grua.lugar:lugarEnFrase(dicho)?.lugar.etiqueta??''},r=conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input},ctx),busquedaDe('buscar_opciones',input)) as AsistenteReply;
    console.log('[asistente] propose',JSON.stringify({path:'del_pedido',parte:grua?'grua':'traslado'}));
    const hasta=grua?.hasta?copia('viajeHasta',{lugar:grua.hasta}):traslado&&r.kind==='answer'?delViaje(dicho,'transport',r.text,locale):'';
    return Response.json({replies:[hasta&&r.kind==='answer'?{...r,text:`${hasta}\n\n${r.text}`}:r],group:'buscar'},{headers});
   }
   // «And at night?», after a price: whether it costs more.
   if(cobraMasDeNoche(dicho,[...anteriores.slice(-2)],limpiarHistorial(raw.history).filter(h=>h.role==='assistant').at(-1)?.content??''))return Response.json({replies:[{kind:'answer',text:copia('masDeNoche')}],group:'buscar'},{headers});
   // «A handyman to hang a mirror»: who installs and hangs, there.
   const colgar=m?.items.length?null:pideColgar(dicho,anteriores);
   if(colgar){
    const limite=await limiteDeTableros(req,['buscar_opciones']);if(limite)return limite;
    /* The nearest by its words is not enough: without that category, the rest reads the message. */const o=objetivoDe('instalaciones y armado de muebles','es'),input={que:o&&/instalaciones/i.test(o.etiqueta.es)?o.etiqueta[locale]:'',lugar:colgar.lugar};
    if(input.que){console.log('[asistente] propose',JSON.stringify({path:'del_pedido',parte:'colgar'}));return Response.json({replies:[conCondiciones(conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input},ctx),busquedaDe('buscar_opciones',input)) as AsistenteReply,dicho,locale)],group:'buscar'},{headers});}
   }
   // With vets on screen, what they tell of the animal is for the call; it is not somebody's child.
   const animal=m?.items.length&&/veterinari|\bvets?\b/i.test(m.input.que??'')&&dicho.trim().split(/\s+/).length<=12&&!/(?<!\p{L})(?:busco|ocupo|necesito|quiero|need|looking|find|hij[oa]|son|daughter|primer[oa]?|segund[oa]|es[ea](?! edad)|abiert[oa]s?|open|cu[aá]nto|precio|how much|price|tel[eé]fono|phone|know|conoce\p{L}*|groom\p{L}*|peluquer\p{L}*|hay|qui[eé]n|who|otr[oa]s?|also|any)(?!\p{L})/iu.test(dicho)&&!lugarEnFrase(dicho)?/(?<!\p{L})(?:a esa edad|qu[eé] edad|desde cu[aá]ndo|cada cu[aá]nto|ya se la|ya puede|what age|at that age|how often|old enough|too young|how old should|how old does)(?!\p{L})/iu.test(dicho)?'mascotaEdad':/(?<!\p{L})(?:cachorr\p{L}*|perr\p{L}*|gat[oa]s?|gatit\p{L}*|meses|semanas de|a[nñ]os|kilos|raza|pupp\p{L}*|kittens?|dogs?|cats?|months?|weeks? old|years? old|breed)(?!\p{L})/iu.test(dicho)?'mascotaDato':null:null;
   if(animal&&m)return Response.json({replies:[{kind:'question',text:copia(animal),chips:m.items.slice(0,5).map(y=>({label:y.title,text:y.title}))}],group:'buscar'},{headers});
   // «In Tamarindo», after «a handyman»: the place is kept and the job is what is missing.
   const alli=!m&&VARIOS.test((anteriores.at(-1)??'').toLowerCase())?lugarSolo(dicho,locale):null;
   if(alli){const zona=lugarEnFrase(dicho)?.lugar.etiqueta??dicho.trim();return Response.json({replies:[{kind:'question',text:copia('variosAhi',{lugar:zona}),chips:(locale==='es'?['Fontanería','Electricidad','Carpintería','Instalaciones y armado de muebles']:['Plumbing','Electrical','Carpentry','Handyman & furniture assembly']).map(x=>({label:x,text:conZona(x,zona,locale)}))}],group:'buscar'},{headers});}
   // «Does the second one deliver?»: that it is not known, and how to find out (pregunta-concreta.ts).
   const uno=preguntaConcreta(dicho,m),concreta=parte&&!(uno?.n&&parte.p!=='otros')?null:uno;
   // «What do I write to them»: the message itself, to copy.
   if(m?.tool==='buscar_opciones'&&m.items.length&&(PIDE_MENSAJE.test(fold(dicho))||/* «Make it in Spanish», «escríbamelo», of the message that was just given. */fold(dicho).split(' ').length<=7&&(/\b(?:in|en|al?) (?:spanish|espanol|english|ingles)\b/.test(fold(dicho))||/^(?:(?:ok|y|and|please|por favor) )*(?:escrib(?:a|ame|amelo|alo|emelo)|redacte(?:lo|melo)|write (?:it|that)(?: for me| down)?)(?: por favor| please)?$/.test(fold(dicho)))&&/(?:copiar este mensaje|copy this message|para copiar:|to copy:)/.test(limpiarHistorial(raw.history).findLast(h=>h.role==='assistant')?.content??'')))return Response.json({replies:[{kind:'answer',text:datoDelTrabajo(PIDE_MENSAJE.test(fold(dicho))?dicho.trim():'write the message',{nombre:(m.input.que??'').toLowerCase(),lugar:m.input.lugar??'',dichos:limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),hay:true,l:locale,...(/(?<!\p{L})(?:in spanish|en espa[nñ]ol|in english|en ingl[eé]s)(?!\p{L})/iu.test(dicho)?{en:{l:/spanish|espa[nñ]ol/i.test(dicho)?'es' as const:'en' as const,nombre:(objetivoDe(m.input.que??'',locale)?.etiqueta[/spanish|espa[nñ]ol/i.test(dicho)?'es':'en']??'').toLowerCase()}}:{}),pedido:conSusPalabras(anteriores,m.input.que??'',m.input.lugar??'',locale,x=>(o=>o?fold(o.etiqueta[locale])===fold(m.input.que??''):null)(objetivoDe(x,locale))),contado:contadoDe(m),incluir:pidioIncluir(dicho,anteriores)}),followUps:[{label:copia('comoContacto'),text:copia('comoContacto')},{label:copia('opcionSolicitud'),text:copia('opcionSolicitud'),clave:'publicar:'}]}],group:'buscar'},{headers});
   if(concreta&&m){
    const x=concreta.n?m.items[concreta.n-1]:undefined,f=x?fichaDeEnlace(x.href):null,limite=f?await limiteDeTableros(req,['ver_ficha']):null;if(limite)return limite;
    const leida=f?.tipo==='negocio'?await proposeCall({tool:getTool('ver_ficha')!,input:{...f,tema:'telefono'}},ctx):null,horas=f?.tipo==='negocio'&&concreta.tema==='horario'?await proposeCall({tool:getTool('ver_ficha')!,input:{...f,tema:'horario'}},ctx):null,horario=horas?.kind==='answer'&&/\d/.test(horas.text)?horas.text:'',tel=leida?.kind==='answer'?/\+?\d[\d -]{6,}\d/.exec(leida.text)?.[0]??'':'',profesional=x?f?.tipo==='profesional':m.items.every(y=>/\/profesionales\//.test(y.href));
    console.log('[asistente] propose',JSON.stringify({path:'del_pedido',parte:'concreta'}));
    const texto=respuestaConcreta(concreta,{nombre:x?.title??'',profesional,tel,horario,l:locale});
    return Response.json({replies:[x?{kind:'answer',text:texto,href:x.href,ctaLabel:copia('verPagina'),foco:x.href}:{kind:'question',text:texto,chips:m.items.slice(0,5).map(y=>({label:y.title,text:y.title}))}],group:'buscar'},{headers});
   }
   if(parte&&m){
    const dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),publicar={label:copia('opcionSolicitud'),text:copia('opcionSolicitud'),clave:'publicar:'},seguir=[publicar,{label:copia('comoContacto'),text:copia('comoContacto')}],da=(texto:string,mas:Partial<Extract<AsistenteReply,{kind:'answer'}>>={}):Response=>Response.json({replies:[{kind:'answer',text:texto,followUps:seguir,...mas}],group:'buscar'},{headers});
    console.log('[asistente] propose',JSON.stringify({path:'del_pedido',parte:parte.p}));
    if(parte.p==='disponible'){const cuando=copia(`cuando_${parte.cuando}`),uno=copia('disponible',{cuando});return da(dichos.slice(-4).some(x=>x.startsWith(uno.slice(0,24)))?copia('disponibleOtra',{cuando}):uno);}
    if(parte.p==='lluvia'||parte.p==='incluye'||parte.p==='plazo'||parte.p==='mal')return da(copia(({lluvia:'siLlueve',incluye:'queIncluye',plazo:'dependeDeEllos',mal:'siQuedaMal'} as const)[parte.p]));
    if(parte.p==='destino')return m.input.lugar&&fold(m.input.lugar)!==fold(parte.lugar)?da(copia('viajeHasta',{lugar:parte.lugar})):Response.json({replies:[{kind:'question',text:copia('viajeDesde',{lugar:parte.lugar}),chips:/\b(?:aeropuerto|airport)\b/i.test(anteriores.slice(-4).join(' '))?[{label:copia('aeropuertoSjo'),text:copia('enAlajuela')},{label:copia('aeropuertoLir'),text:copia('enLiberia')}]:[]}],group:'buscar'},{headers});
    if(parte.p==='otros'){
     const foco=parte.n||m.items.findIndex(x=>x.href===m.foco)+1||1,quedan=m.items.filter((_,i)=>i!==foco-1);
     if(quedan.length&&foco<=m.items.length)return da(copia(quedan.length===1?'quedaUno':'quedanEstos',{nombre:m.items[foco-1]!.title}),{items:quedan.map(x=>({title:x.title,href:x.href,...(x.subtitle?{subtitle:x.subtitle}:{})})),followUps:[{label:copia('masOpciones'),text:copia('masOpciones')},...(quedan.some(x=>/\/profesionales\//.test(x.href))?[publicar]:[])]});
    }
    if(parte.p==='detalle')return da(datoDelTrabajo(dicho.trim().replace(/["“”]/g,'').replace(/[.!?]+$/,''),{nombre:(x=>/^\p{Lu}{2}/u.test(x)?x:x.charAt(0).toLowerCase()+x.slice(1))(m.input.que??''),lugar:m.input.lugar??'',dichos,hay:m.items.length>0,l:locale,pedido:conSusPalabras(anteriores,m.input.que??'',m.input.lugar??'',locale,x=>(o=>o?fold(o.etiqueta[locale])===fold(m.input.que??''):null)(objetivoDe(x,locale))),contado:contadoDe(m)}));
   }
  }
  // Their request, their password, their complaint, the document of the last answer (lo-suyo.ts): before «ya no la ocupo» is read as leaving.
  if(contexto==='publico'&&!enFlujo&&!riesgoDe(String(raw.text??''))){
   const dichos=limpiarHistorial(raw.history).filter(h=>h.role==='assistant').map(h=>h.content),m=memoriaDe(raw.lista);
   // A fixed answer leaves only for its own question (toca.ts), and what was getting the text of another one has its own.
   const quien={sesion:!!user,profesional:!!user?.isProfessional},crudo=String(raw.text??'');
   // What they already did, or failed (ya-lo-hizo.ts): never explained from the start. Who manages a business has its own screens (mi-negocio.ts).
   /* «Puse mal la dirección de mi negocio» is theirs, not somebody's private data. */const contado=temaFijo(crudo)&&!(temaFijo(crudo)==='privado'&&leerEstado(crudo))?null:yaLoHizo(crudo,{dichos,antes:anteriores,lista:!!m?.items.length,texto:c=>lo(c,locale,quien).text}),hecho=contado&&contado!=='negocio_viejo'&&user&&temaDeDueno(crudo)?null:contado;
   // Only the visit: the guide of the trade they are looking at has it, or it is said that it has not. With the trade in the message, the prices answer.
   const abierta=m?.tool==='buscar_opciones'?m.input.que??'':'',suya=hecho==='precio_visita'&&certezaDe(crudo,locale)?objetivoDe(crudo,locale)?.servicio??'':'',visita=hecho==='precio_visita'?certezaDe(crudo,locale)?!suya||trabajoDeVisita(suya,locale)?'otra':null:abierta&&trabajoDeVisita(abierta,locale):null;
   // Only the labor: of the trade they name or are looking at, never of building a house because of the words.
   const mano=temaFijo(crudo)?null:manoDeObra(crudo,{abierta,antes:anteriores,dicho:dichos.at(-1)??'',l:locale});
   if(mano){
    if(!mano.servicio)return Response.json({replies:[{kind:'answer',text:QUE_TRABAJO[locale]}],group:'buscar'},{headers});
    const r=await proposeCall({tool:getTool('ver_precios')!,input:{servicio:mano.servicio,lugar:m?.input.lugar??''}},ctx);
    return Response.json({replies:[r.kind==='answer'?{...r,text:`${r.text}\n\n${sinSeparar(/guias-de-precios/.test(r.href??'')&&!/sin materiales|mano de obra|without materials|labou?r/i.test(r.text),locale)}`}:r],group:'buscar'},{headers});
   }
   if(visita&&visita!=='otra')return Response.json({replies:[await proposeCall({tool:getTool('ver_precios')!,input:{servicio:abierta,lugar:m!.input.lugar??'',trabajo:visita}},ctx)],group:'buscar'},{headers});
   // How long until the profile shows has other answers for who tells more (what they did, their own business): this one comes after them.
   const cuenta=temaFijo(crudo)?null:sobreMiCuenta(crudo,{antes:anteriores,dichos,lista:!!m?.items.length}),plazo=cuenta==='perfil_aprobacion'||cuenta==='negocio_pendiente';
   if(cuenta&&!plazo)return Response.json({replies:[lo(cuenta,locale,quien)],group:'general'},{headers});
   const deLa54=temaFijo(crudo)?null:deLaRonda54(crudo,{dichos,antes:anteriores,lista:!!m?.items.length&&!temaAbierto(dichos)});
   if(deLa54)return Response.json({replies:[lo(deLa54,locale,quien)],group:'general'},{headers});
   const deLa53=temaFijo(crudo)?null:deLaRonda53(crudo,{dichos,lista:!!m?.items.length&&!temaAbierto(dichos)});
   if(deLa53)return Response.json({replies:[lo(deLa53,locale,quien)],group:'general'},{headers});
   /* Also over a fixed limit: «a profile that uses the name of my cousin» is to be reported, not refused. */const delSitio=temaFijo(crudo)==='emergencia'?null:deLaRonda52(crudo,{dichos,lista:!!m?.items.length&&!temaAbierto(dichos)});
   if(delSitio)return Response.json({replies:[lo(delSitio,locale,quien)],group:'general'},{headers});
   const reportado=temaFijo(crudo)?null:trasLaUbicacion(crudo,dichos);if(reportado)return Response.json({replies:[lo(reportado,locale,quien)],group:'general'},{headers});
   if(hecho&&visita!=='otra')return Response.json({replies:[lo(hecho,locale,quien)],group:'general'},{headers});
   const delCorreo=temaFijo(crudo)?null:quienVeMiCorreo(crudo,{dichos,lista:!!m?.items.length&&!temaAbierto(dichos)});
   if(delCorreo)return Response.json({replies:[lo(delCorreo,locale,quien)],group:'general'},{headers});
   const mejor=temaFijo(String(raw.text??''))&&!/\bc[oó]digo|\bcode\b/i.test(String(raw.text??''))?null:mejorTema(String(raw.text??''),{dichos,antes:anteriores,memoria:m,quien,ctx,path:contextoDeApertura(raw.context).path});
   /* «¿Y la dirección de mi casa?» is theirs, not somebody's private data. */const loMio=temaFijo(crudo)==='privado'&&/\b(?:mi|mis|my)\b/i.test(crudo);
   const abierto=mejor||temaFijo(String(raw.text??''))&&!loMio?null:delTemaAbierto(String(raw.text??''),{dichos,lista:!!m?.items.length&&!temaAbierto(dichos),l:locale});
   const propio=mejor||abierto?null:loSuyo(String(raw.text??''),{doc:(k=>k&&!k.abre&&k.doc!=='oferta'?k.doc:null)(documentoEnCurso(dicho.todo??[],String(raw.text??''),locale,dicho.abrio,dicho.pidio)),dichos,memoria:m,quien,l:locale});
   const suyo=mejor??(abierto?lo(abierto,locale,quien):null)??(propio&&tocaRespuesta(propio,String(raw.text??''),anteriores,true)?propio:null)??siSinPregunta(String(raw.text??''),dichos,m,locale);
   if(suyo)return Response.json({replies:[suyo],group:'general'},{headers});
   if(cuenta&&!(user&&temaDeDueno(crudo)))return Response.json({replies:[lo(cuenta,locale,quien)],group:'general'},{headers});
   // What none of the readers above has, before a word of it is taken for a category (round 56).
   const queda=temaFijo(crudo)||temaDeDueno(crudo)?null:dudaDelUso(crudo,{antes:anteriores,dichos,primero:false,l:locale});
   if(queda){console.log('[asistente] propose',JSON.stringify({path:'texto_y_dudas',que:queda.de}));return Response.json({replies:[{kind:'answer',text:queda.texto,...(queda.ruta?{href:`${prefijoDeIdioma(locale)}${queda.ruta}`,ctaLabel:queda.ir!}:{})}],group:'general'},{headers});}
  }
  // Leaving comes first on every message, with a form open or not. «Luego lo hago, ¿hay trabajos desde la casa?» leaves and asks.
  const sigue=contexto==='publico'?dejaYPide(String(raw.text??''),locale):null,entero=sigue&&!enFlujo?sigue:String(raw.text??''),resto=contexto==='publico'&&sigue?sigue:contexto==='publico'&&!loDeja(entero)?dejaYPregunta(entero)??(enFlujo?.flujo.id==='publicar_empleo'?mejorBusca(entero,locale):null):null;
  // «¿Y cómo la cancelo?», after booking a table: the reservation, not this conversation.
  if(contexto==='publico'&&!enFlujo&&sobreSuReserva(entero,anteriores))return Response.json({replies:[respuestaDeLoQuePide({tipo:'mi_reserva'},locale,{label:'',text:''})!],group:'general'},{headers});
  if(contexto==='publico'&&!enFlujo&&(loDeja(entero)&&!(memoriaDe(raw.lista)?.items.length&&/^\W*(?:para )?(?:ma[nñ]ana|tomorrow)\W*$/i.test(entero))&&!SOBRE_LO_SUYO.test(entero)&&!CANCELA_ALGO.test(entero)||yaNoBusca(entero,locale)))return Response.json({replies:[respuestaFija('cierre',locale)],group:'general'},{headers});
  if(resto&&enFlujo&&!enFlujo.respuesta){
   enFlujo=null;const r=await atender(conSuReloj(req,new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({...raw,text:resto,flujo:undefined})})),{...dicho}),otro=await r.json().catch(()=>({})) as {replies?:AsistenteReply[]};
   return Response.json({...otro,replies:[{kind:'answer',text:copia('formularioCerrado')},...(r.ok?otro.replies??[]:[])],...(otro.replies?.some(x=>'flujo' in x&&x.flujo)?{}:{finDeFlujo:true})},{headers});
  }
  const {text:leido,history}=presupuestoDeTexto(sinPreambulo(entero),limpiarHistorial(raw.history)),deEmpleo=contexto==='publico'&&!enFlujo&&previo?puestoSolo(previo):null,donde=deEmpleo?lugarSolo(leido,locale):null,tal=deEmpleo&&donde?copia('empleoDeEn',{puesto:deEmpleo,lugar:donde.etiqueta}):contexto==='publico'&&!enFlujo?mobiliarioDelEvento(leido,anteriores,locale,memoriaDe(raw.lista)?.input.que):leido;
  // «No, digo plomero»: the plumber, in the place already said (correccion.ts).
  const escrito=contexto==='publico'&&!enFlujo&&anteriores.length?enVezDe(loQueQuiereDecir(tal,locale,memoriaDe(raw.lista)),previo,locale,memoriaDe(raw.lista)):tal;
  // A short message read with the ones before it (completar.ts): «Poás», «y también el correo».
  const completos=contexto==='publico'?completarTodos(anteriores,locale):anteriores,anterior=completos.at(-1)??null;
  let text=contexto==='publico'?completar(escrito,completos,locale):escrito;
  let otra:ToolResult|null=null,yaLeida:Accion|null=null,/** The job, as the reader of categories wrote it. */trabajo='',/** The list of categories was already read whole for this message. */elegida=false,/** The model was needed and did not answer in time, or not at all. */fallo=false;
  // What the last list said (memoria.ts): follow-ups are read against it, first with rules and then with one small model call.
  const memoria=contexto==='publico'?(/* «Es otra cosa»: that search is over. */esOtraCosa(anteriores.at(-1))?null:memoriaDe(raw.lista))??memoriaDelFlujo(enFlujo?.estado,locale):null;
  /** The place outlives a search that was not it. */
  const zonaDicha=memoria?.input.lugar??(contexto==='publico'&&esOtraCosa(anteriores.at(-1))?memoriaDe(raw.lista)?.input.lugar:undefined);
  /** Never over a rule that says it is not one, nor again once its warning was given. */
  let posible:Peligro|null=null,leidaPorCategoria=false;
  const leePeligro=(k:Peligro|null|undefined)=>{if(k&&contexto==='publico'&&!enFlujo&&!dicho.peligro&&!riesgoDe(escrito,anteriores)&&!noEsPeligro(escrito)&&!temaFijo(escrito)&&!peligroDicho(dichos)&&!anteriores.slice(-4).some(x=>riesgoDe(x))&&/* Only somebody they look for: nothing has happened. */!soloBusca([...anteriores.slice(-3),escrito].map(x=>(z=>z?` ${fold(x)} `.replace(` ${z.frase} `,' '):x)(lugarEnFrase(x)))))dicho.peligro=afinar(k,escrito);};
  const leer=async(pedido:Omit<Pedido,'text'|'turnos'|'memoria'>&{text?:string})=>{
   const run=await modeloDeFlujo(req)(),r=run?await interpretar({turnos:history,memoria,text,...pedido},run,modelEnv):null;
   console.log('[asistente] interpret',JSON.stringify({accion:r?.accion?.a??null,peligro:r?.peligro??null,ms:r?.ms??0,tokensIn:r?.in??0,tokensOut:r?.out??0}));
   if(!r?.accion)fallo=true;
   if(history.length)leePeligro(r?.peligro);else posible=r?.peligro??null;
   return r?.accion??null;
  };
  /** The category that solves it, from the closed list (categoria.ts). null = no answer; an empty list = the directory has none. */
  const elegir=async()=>{
   elegida=true;
   const run=await modeloDeFlujo(req)(),r=run?await elegirCategoria({text,turnos:history},run,modelEnv):null;trabajo=r?.trabajo??'';
   console.log('[asistente] categoria',JSON.stringify({n:r?.categorias.length??null,peligro:r?.peligro??null,ms:r?.ms??0,tokensIn:r?.in??0,tokensOut:r?.out??0}));
   if(!r)fallo=true;
   leidaPorCategoria=!!r;leePeligro(r?.peligro);
   return r;
  };
  /** The same for this message alone, without the need of before. */
  const elegirSola=async()=>{
   const run=await modeloDeFlujo(req)(),r=run?await elegirCategoria({text,turnos:[]},run,modelEnv):null;
   console.log('[asistente] categoria',JSON.stringify({sola:true,n:r?.categorias.length??null,ms:r?.ms??0,tokensIn:r?.in??0,tokensOut:r?.out??0}));
   return r;
  };
  /** The need of an earlier message, named for certain in it. */
  const sabida=(que:string)=>anteriores.some(x=>certezaDe(x,locale)==='segura'&&objetivoDe(x,locale)?.etiqueta.es===que);
  /** The last thing said was «are you looking for…?», about something nobody named. */
  const sinContestar=()=>memoria?.tool==='buscar_opciones'&&!memoria.items.length&&!memoria.vistos.length&&!!memoria.input.que&&/^(?:¿Busca |Are you looking for )/.test(history.findLast(h=>h.role==='assistant')?.content??'')&&!sabida(objetivoDe(memoria.input.que,locale)?.etiqueta.es??'');
  let otraSola:ReturnType<typeof elegirSola>|null=null;
  // A list or a price only of a category that does what they ask for (cabe.ts), whoever chose it.
  const dichos=history.filter(h=>h.role==='assistant').map(h=>h.content),PUBLICAR={label:copia('opcionSolicitud'),text:copia('opcionSolicitud'),clave:'publicar:'};
  const sinOficio=['sinOficio','sinOficioOtra','sinOficioPrecio','sinCategoria','noEsClaro','noEsClaroUna'].map(k=>copia(k as 'sinOficio')),trasNoHaber=()=>{const x=dichos.at(-1)??'';return sinOficio.some(y=>x.startsWith(y))||x.startsWith(copia('sinOficioZona',{lugar:'|'}).split('|')[0]!)&&x.includes(copia('sinOficioZona',{lugar:'|'}).split('|')[1]!.slice(0,30));};
  /** After «nobody does that» there is no list, and the place already said still counts. */
  const zonaDeAntes=!memoria&&dichos.slice(-3).some(x=>sinOficio.some(y=>x.startsWith(y)))?completos.slice(-4).map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean)??'':'';
  const nadie=(lugar:string):AsistenteReply=>({kind:'answer',text:lugar&&lugarEnFrase(text)&&trasNoHaber()?copia('sinOficioZona',{lugar}):dichos.some(x=>sinOficio.slice(0,4).some(y=>x.startsWith(y)))?copia('sinOficioOtra'):copia('sinOficio'),followUps:[PUBLICAR]});
  /** Nothing names a category: what the chat is about goes on, or it is asked. Never a list, nor «nobody does that». */
  const sinEvidencia=():AsistenteReply=>temaAbierto(dichos)||anterior&&(temaDeCuenta(anterior)||temaFijo(anterior)==='clave'||delSitio(anterior,completos.slice(-4,-1)).temas.length)?/\?\s*$/.test(text)||!toca('copia:yaLoHizo',text)?respuestaFija('ccr_sin_dato',locale):{kind:'answer',text:copia('yaLoHizo'),href:`${prefijoDeIdioma(locale)}/soporte`,ctaLabel:copia('irASoporte')}:noEntendido();
  const nombrado=(que:string)=>contexto!=='publico'||!!enFlujo||!!riesgoDe(text,anteriores)||!nombreDe(que)||memoria?.tool==='buscar_opciones'&&nombreDe(memoria.input.que??'')===nombreDe(que)||nombraEso(que,text,completos,locale);
  const hace=(que:string)=>contexto!=='publico'||cabe(que,text,completos,locale,trabajo);
  const proponer=async(name:string,input:Record<string,unknown>):Promise<ToolResult>=>{
   const que=name==='buscar_opciones'?input.que:name==='ver_precios'?input.servicio:null;
   if(typeof que==='string'&&que&&!nombrado(que)){
    console.log('[asistente] propose',JSON.stringify({path:'sin_evidencia',tool:name}));return sinEvidencia() as ToolResult;
   }
   if(typeof que==='string'&&que&&!hace(que)){
    console.log('[asistente] propose',JSON.stringify({path:'no_cabe',tool:name}));
    // The rules chose it with a word: the whole list is read before saying that nobody does it.
    const releer=name==='buscar_opciones'&&!elegida&&!memoria,e=releer?await elegir():null,otraMejor=e?.segura?e.categorias.find(x=>hace(x)):undefined;
    if(otraMejor){const suyo={...input,que:objetivoDe(otraMejor,'es')?.etiqueta[locale]??otraMejor};return sinLista(conBusqueda(await proposeCall({tool:getTool(name)!,input:suyo},ctx),busquedaDe('buscar_opciones',suyo)));}
    // Nobody could read it: «there is no category» would be a guess too.
    if(releer&&!e)return sinLista(noEntendido() as ToolResult);
    return name==='ver_precios'?{kind:'answer',text:copia('sinOficioPrecio'),followUps:[PUBLICAR]}:sinLista(nadie(typeof input.lugar==='string'?input.lugar:'') as ToolResult);
   }
   return proposeCall({tool:getTool(name)!,input},ctx);
  };
  // A quote left open in the chat from before: it ends, and the next message is a normal one.
  if(enFlujo?.flujo.id==='hacer_cotizacion'&&!cotizacionesEnChat())return Response.json({replies:[aCotizaciones()],group:'crear',finDeFlujo:true},{headers});
  if(enFlujo){
   // The lines of the message count here (a list, the rows of a quote).
   const dicho=String(raw.text??'').trim().slice(0,FLUJO_TEXTO_MAX);
   const nuevo=dicho.length<=90&&!enFlujo.estado.otra&&!loDeja(dicho)?flujoDe(dicho):null;
   const empiezaOtro=nuevo&&nuevo.interrumpe!==false&&nuevo!==enFlujo.flujo&&!(esDocumento(nuevo.id)&&esDocumento(enFlujo.flujo.id)&&!pideDocumento(dicho))&&(esDocumento(nuevo.id)&&pideDocumento(dicho)||nuevo.empieza.exec(fold(dicho).replace(/^(ahora )?(quiero|necesito|deseo|i want to|i need to|now) /,''))?.index===0);
   // «Para doña Marta, pintar 3 cuartos a 40 mil cada uno»: the person's own quote, not a request for one.
   if(enFlujo.flujo.id==='crear_solicitud'&&(esCotizacionPropia(dicho)||cotizaASuCliente(dicho))){
    if(!cotizacionesEnChat())return Response.json({replies:[aCotizaciones()],group:'crear',finDeFlujo:true},{headers});
    const suya=getFlujo('hacer_cotizacion')!;
    return Response.json({replies:[enIdioma(await abrir(suya,`Cotización ${dicho}`,ctx,{extraer:extraerConModelo(modeloDeFlujo(req),ctx.today,modelEnv)}),locale)],group:'crear'},{headers});
   }
   const t:Turno=empiezaOtro?{via:'libre'}:await turno(enFlujo.flujo,enFlujo.estado,dicho,ctx,{respuesta:enFlujo.respuesta,interpretar:(texto,flujo)=>leer({text:texto,flujo}),extraer:extraerConModelo(modeloDeFlujo(req),ctx.today,modelEnv)});
   console.log('[asistente] propose',JSON.stringify({path:'flujo',flujo:enFlujo.flujo.id,via:t.via,signedIn:!!user}));
   // A prepared search ends with its answer (guiados.ts).
   if(t.via==='flujo')return Response.json({replies:[enIdioma(t.result,locale)],group:'crear',...(enFlujo.flujo.resultado&&t.result.kind==='answer'?{finDeFlujo:true}:{})},{headers});
   if(t.via==='cancelado')return Response.json({replies:[t.result],group:'crear',finDeFlujo:true},{headers});
   // A question in the middle: it is answered below and the flow's question comes back after it.
   if(t.via==='duda'){otra=t.pregunta;yaLeida=t.accion??null;}
  }
  // It was not an answer: a normal message, with its limit.
  const deMas=enFlujo?await enforceRateLimit(req,'asistente',PROPONER_POR_MINUTO,60000):null;
  if(deMas)return deMas;
  const respuesta=await conPeligro(await responder());
  if(!otra||!respuesta.ok)return respuesta;
  const cuerpo=await respuesta.json() as {replies?:AsistenteReply[]};
  // The summary stays where it is: it is not repeated below each answer.
  const vuelve:AsistenteReply=otra.kind==='confirm'&&enFlujo?.estado.campo===null?{kind:'answer',text:copia('resumenPendiente')}:otra as AsistenteReply;
  return Response.json({...cuerpo,replies:[...(cuerpo.replies??[]).slice(0,2).filter(r=>r.kind!=='confirm').map(sinSolicitud),enIdioma(vuelve,delFlujo??locale)]},{headers});

  /** The answer to what was read. null = the way of before answers it. */
  async function delPaso(paso:Paso):Promise<Response|null>{
   const da=(replies:AsistenteReply[])=>Response.json({replies,group:'buscar'},{headers}),nombre=(x:string)=>objetivoDe(x,'es')?.etiqueta[locale]??x;
   if('emergencia' in paso)return da([respuestaFija('emergencia',locale)]);
   if('opciones' in paso)return da([noEntendido()]);
   if('flujo' in paso)return vaALaHerramienta(paso.flujo)?da([laHerramienta(paso.flujo,ctx)]):null;
   if('cual' in paso)return da([{kind:'question',text:copia('cualLugar',{lugar:paso.cual[0]!.split(',')[0]!}),chips:paso.cual.map(x=>({label:x,text:copia('queEnLugar',{que:nombre(paso.que),lugar:x})})),busqueda:busquedaDe('buscar_opciones',{que:nombre(paso.que)})}]);
   if('zona' in paso){const texto=copia('enQueZona',{que:nombre(paso.zona)});return da([{kind:'question',text:texto,chips:chipsParaPregunta(texto,locale),busqueda:busquedaDe('buscar_opciones',{que:nombre(paso.zona)})}]);}
   const {accion}=paso;
   const replies=await continuar(accion,memoria,text,{ctx,copia:copia as Entorno['copia'],dichos,usar:async(name,input)=>await limiteDeTableros(req,[name])?{kind:'answer',text:copia('error')}:proponer(name,input),cabe:hace,nadie});
   return replies?da(replies.map(r=>conCondiciones(r,text,locale)).map(r=>r.kind==='question'?{...r,chips:r.chips??chipsParaPregunta(r.text,locale)}:r)):null;
  }
  /** What ContrataCR has for it: the nearest list with its warning, a screen or the board of jobs. */
  async function deOtraCosa(p:NonNullable<ReturnType<typeof loQuePide>>):Promise<AsistenteReply[]|null>{
   const lugar=lugarEnFrase(text)?.lugar.etiqueta??memoria?.input.lugar??'',busca=async(name:'buscar_opciones'|'buscar_empleos',input:Record<string,string>):Promise<AsistenteReply|null>=>{
    const limite=await limiteDeTableros(req,[name]);return limite?{kind:'answer',text:copia('error')}:conBusqueda(await proposeCall({tool:getTool(name)!,input},ctx),busquedaDe(name,input)) as AsistenteReply;};
   if(p.tipo==='vacante')return [laHerramienta('publicar_empleo',ctx)];
   if(p.tipo==='empleo'){const f=filtrosDeEmpleo(text),r=await busca('buscar_empleos',{puesto:p.puesto,lugar,modalidad:f.workplace,tipo:f.employment,experiencia:f.experience});return r&&[r];}
   if(p.tipo==='mesa_o_mueble'){
    const e:Entorno={ctx,copia:copia as Entorno['copia'],dichos:[],usar:async(name,input)=>proposeCall({tool:getTool(name)!,input},ctx)};
    return continuar({a:'entre',cuales:['Restaurantes',objetivoDe('muebles','es')?.etiqueta.es??'Carpintería'],lugar},null,text,e);
   }
   const a=avisoDePide(p,locale);
   if(!a){const publicar=copia('opcionSolicitud');return [respuestaDeLoQuePide(p,locale,{label:publicar,text:publicar})!];}
   // «Mesa en un restaurante italiano», «cabina para el sábado»: that kind of place.
   const suyo=objetivoDe(text,locale),de=p.tipo==='mesa'?['restaurantes','cafes']:p.tipo==='cuarto'?['hospedaje']:[],que=suyo?.pagina&&de.includes(suyo.pagina.section)?suyo.etiqueta[locale]:objetivoDe(a.que,'es')?.etiqueta[locale]??a.que;
   const r=await busca('buscar_opciones',{que,lugar});
   return r?[r.kind==='answer'?{...r,text:`${a.texto}\n\n${r.text}`}:r]:null;
  }
  /** Said by the model and not by a rule: only the warning when nobody is to be looked for, and who fixes it when the rest was not understood. */
  async function conPeligro(r:Response):Promise<Response>{
   // In the first message both are asked: the reader of categories decides, and the other one counts when that one did not answer.
   if(!leidaPorCategoria)leePeligro(posible);
   const k=dicho.peligro;if(!k||!r.ok)return r;
   console.log('[asistente] propose',JSON.stringify({path:'peligro_leido',peligro:k}));
   const aviso=avisoDeSeguridad(k,locale);if(soloAviso(k))return Response.json({replies:[{kind:'answer',text:aviso}],group:'general'},{headers});
   const cuerpo=await r.json() as {replies?:AsistenteReply[]},hay=cuerpo.replies?.some(x=>/* A cracked wall is not for who paints it. */!((k==='estructura'||k==='sismo')&&'busqueda' in x&&/gypsum|drywall|pintur|paint|impermeab|waterproof/i.test(String(x.busqueda?.input.que??'')))&&'items' in x&&x.items?.length&&'busqueda' in x&&x.busqueda||k==='otro'&&x.kind==='question');
   if(hay)return Response.json(cuerpo,{headers});
   const que=oficioDe(k,escrito);if(!que||await limiteDeTableros(req,['buscar_opciones']))return Response.json({replies:[],group:'general'},{headers});
   const input={que:oficioDelCatalogo(que,locale),lugar:lugarEnFrase(escrito)?.lugar.etiqueta??zonaDicha??''};
   return Response.json({replies:[conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input},ctx),busquedaDe('buscar_opciones',input))],group:'buscar'},{headers});
  }
  async function responder():Promise<Response>{
  if(text.length<2)return Response.json({replies:[noEntendido('vacio')]},{headers});
  // Their button for «none of these»: it is never searched, and the same question is not asked again.
  const abiertos=contexto==='publico'&&!enFlujo?botonAbierto(escrito,locale):null;
  if(abiertos){
   const limite=await limiteDeTableros(req,['buscar_opciones']);if(limite)return limite;
   return Response.json({replies:[conBusqueda(await proposeCall({tool:getTool('buscar_opciones')!,input:abiertos},ctx),busquedaDe('buscar_opciones',abiertos))],group:'buscar'},{headers});
  }
  if(contexto==='publico'&&!enFlujo&&esOtraCosa(escrito)&&(anteriores.length||!noEraEso(escrito)))return Response.json({replies:[noEntendido('otraCosaDigame')],group:'buscar'},{headers});
  // Their own business: its screen, empty, and of the right one (mi-negocio.ts).
  const enPro=contexto==='negocio'&&!!user?.isAdminPro,dueno=DIR_ENABLED&&!enFlujo&&!riesgoDe(escrito,anteriores)&&temaFijo(escrito)!=='emergencia'?temaDeDueno(escrito)??(enPro?temaSuelto(escrito):null):null;
  if(dueno){
   const r=respuestaDeDueno(dueno,escrito,locale,{sesion:!!user,profesional:!!user&&(user.isProfessional||user.isAdminPro)},user?await susNegocios(user.id):{negocios:[],reclamos:[]});
   if(r&&!(enPro&&!dueno.rubro&&temaPro(escrito)&&dueno.tema!=='menu'&&dueno.tema!=='reservas'&&dueno.tema!=='resenas'&&dueno.tema!=='eventos')){
    console.log('[asistente] propose',JSON.stringify({path:'su_negocio',tema:dueno.tema,signedIn:!!user}));
    return Response.json({replies:[r],group:'general'},{headers});
   }
  }
  if(enPro&&!flujosDelChat()){
   const tema=temaPro(escrito);
   if(tema)return Response.json({replies:[respuestaPro(tema,locale)],group:'negocio'},{headers});
  }
  const apertura=contextoDeApertura(raw.context);
  // «San Rafael» is in twelve cantons: the one of the last search, or it is asked.
  const varios=contexto==='publico'&&!enFlujo?lugarPorPreguntar(text,locale,memoria?.input.lugar,escrito,history.map(h=>h.content)):null,cual=varios&&!('texto' in varios)?varios:null;
  if(varios&&'texto' in varios)text=varios.texto;
  // After «call 9-1-1», what they go on telling is still the emergency (and after the invoice, still the invoice), unless they clearly ask for something else.
  if(contexto==='publico'&&!enFlujo){
   const ultima=history.findLast(h=>h.role==='assistant')?.content??'',fija=(vaALaHerramienta('hacer_cotizacion')?['emergencia','hacer_factura'] as const:['emergencia'] as const).map(t=>respuestaFija(t,locale)).find(f=>f.kind==='answer'&&ultima.startsWith(f.text));
   if(fija&&!cortesia(text)&&!temaFijo(text)&&!flujoDe(text)&&!pideDocumento(text)&&!(/9-1-1/.test(ultima)&&/\b(?:hospital\w*|clinic\w*|farmacias?|pharmac\w*)\b|^(?:(?:y|and|ok) )*(?:despues|luego|later|tambien|also)\b.*\b(?:quien|donde|ocupo|busco|who|where|need)\b/.test(fold(text)))&&!(certezaDe(text,locale)&&/\b(?:busco|ocupo|necesito|quiero|donde|quien|looking for|need|find|where|who)\b/i.test(fold(text)))){
    // An emergency that herida.ts does not know by name: what they ask about the person still has its answer.
    const suya=/9-1-1/.test(ultima)&&!/\b(?:suicid\w*|matarme|morir\w*|quitarme la vida|kill myself|end my life|want to die|rob\w*|asalt\w*|ladron\w*|breaking in|broke in)\b/.test(fold(anteriores.join(' ')))?deLaPersona('sin_sentido',text,locale):null;
    return Response.json({replies:[suya?{kind:'answer',text:suya}:fija],group:'general'},{headers});
   }
  }
  // The public assistant decides with rules first (decidir.ts, 0 neurons): fixed limits, screens, one search by category.
  const riesgo=riesgoDe(text,anteriores),mascota=riesgo==='animal'||riesgo==='animal_hoy',forzado=!riesgo||!['electrico','animal','animal_hoy','bebe'].includes(riesgo)||enFlujo||temaFijo(text)||flujoDe(text)?null:mascota?/veterinari/i.test(String(memoria?.input.que??''))?null:'veterinaria':riesgo==='bebe'?memoria||certezaDe(text,locale)==='segura'?null:'pediatría':!memoria&&certezaDe(text,locale)!=='segura'?'electricista':null;
  // Nobody does that and now they say where, how much or how: it is about that same thing, never another guess nor the list of before.
  if(contexto==='publico'&&!enFlujo&&!forzado&&trasNoHaber()&&!temaFijo(text)&&/* «Puerto Viejo» names no door. */(z=>!certezaDe(z?fold(escrito).replace(z.frase,' ').trim()||'en':escrito,locale))(lugarEnFrase(escrito))&&escrito.trim().split(/\s+/).length<=8&&!flujoDe(text)){
   const d=lugarDudoso(escrito),alli=lugarEnFrase(escrito)??(lugarSolo(escrito,locale)?lugarEnFrase(text):null);
   const r:AsistenteReply|null=alli&&!/\b(?:who|anyone|someone|somebody|quien|alguien|alguno|donde|where|venden?|hac\w+|hag\w+|make|fix\w*)\b/.test(fold(escrito))?{kind:'answer',text:copia('sinOficioZona',{lugar:d?.nombre??alli.lugar.etiqueta}),followUps:[PUBLICAR]}:pidePrecio(escrito)?{kind:'answer',text:copia('sinOficioPrecio'),followUps:[PUBLICAR]}:/\b(?:a distancia|virtual\w*|online|en l[ií]nea|remot\w*|presencial\w*|in person)\b/i.test(escrito)||/^[^?¿]*\d[^?¿]*$/.test(escrito)?{kind:'answer',text:copia('anotadoTambien',{que:escrito.trim().replace(/["“”]/g,'').replace(/[.!?]+$/,'')}),followUps:[PUBLICAR]}:null;
   if(r){console.log('[asistente] propose',JSON.stringify({path:'tras_no_haber',surface:apertura.surface}));return Response.json({replies:[r],group:'buscar'},{headers});}
  }
  let decision=contexto==='publico'?decidir(forzado?forzado+(lugarEnFrase(text)?` en ${lugarEnFrase(text)!.frase}`:''):text,{pagina:locale,user,anterior,anteriores:completos,empleo:memoria?.tool==='buscar_empleos'&&memoria.input.puesto==='empleo'?memoria.input.lugar??'':null,slug:apertura.slug,path:apertura.path}):null;
 // «¿Dónde veo trabajos de bodega?»: the openings, never who does that work nor the résumé of just before.
  const vacantes=contexto==='publico'&&!enFlujo&&!forzado&&decision&&!(decision.via==='herramienta'&&decision.tool==='buscar_empleos')?(z=>pideEmpleos(z?text.replace(new RegExp(`\\s*(?:en|in)?\\s*${z.frase.replace(/[^\p{L}\p{N} ]/gu,'.')}`,'iu'),''):text))(lugarEnFrase(text)):null;
  if(decision&&vacantes!=null)decision={idioma:decision.idioma,via:'herramienta',tool:'buscar_empleos',input:{puesto:vacantes||'empleo',lugar:lugarEnFrase(text)?.lugar.etiqueta??''},confianza:'alta',plan:null};
 // A fixed answer of the rules that is not of this question: the message is read instead.
  if(decision?.via==='fija'&&!decision.producto&&!toca(`fija:${decision.tema}`,text,completos)||decision?.via==='flujo'&&!toca(`guia:${decision.flujo}`,text))decision={idioma:decision.idioma,via:'pregunta',lugar:null};
  // «Me arrepentí de lo que publiqué»: posted already, never the form to post another. What else it asks for is read alone.
  const publicado=decision?.via==='flujo'&&decision.flujo==='crear_solicitud'&&!enFlujo&&!forzado?sinLoPublicado(text):null;
  if(publicado!==null){
   const solo=pideAOtro(publicado,locale)?decidir(publicado,{pagina:locale,user,slug:apertura.slug,path:apertura.path}):null;
   decision=solo?.via==='herramienta'?solo:{idioma:decision!.idioma,via:'pregunta',lugar:null};
  }
  const conResena=contexto==='publico'&&!enFlujo&&!temaFijo(text)&&vaALaHerramienta('redactar_resena')?sigueLaResena(text,history.findLast(h=>h.role==='assistant')?.content??'',ctx,apertura.path):null;
  if(conResena){
   console.log('[asistente] propose',JSON.stringify({path:'sigue_resena',surface:apertura.surface}));
   return Response.json({replies:[conResena],group:'general'},{headers});
  }
  // A business is named and it is not what they look for: a job, premises, equipment, a table (lo-que-pide.ts).
  const ficha=!!apertura.slug||!!fichaAbierta(apertura.path),dicta=vaALaHerramienta('hacer_cotizacion')&&!!sigueElDocumento(text,history.findLast(h=>h.role==='assistant'&&!esDelDocumento(h.content)&&!esDudaDelDocumento(h.content)&&!esTextoDeDocumento(h.content))?.content??'',ctx);
  const otraCosa=decision&&!enFlujo&&!forzado&&!riesgo&&!ficha&&!dicta&&!temaFijo(text)&&!esCotizacionPropia(text)&&!cotizaASuCliente(text,anteriores)&&!dosPedidos(text,locale)?loQuePide(text,locale):null,suFlujo=otraCosa?flujoDe(text):null;
  if(otraCosa&&(!suFlujo||otraCosa.tipo==='empleo'&&otraCosa.deja&&esDocumento(suFlujo.id)&&!pideDocumento(text))&&!(otraCosa.tipo==='empleo'&&decision?.via==='herramienta'&&decision.tool==='buscar_empleos')&&!(memoria&&['equipo','mesa_o_mueble','abrir','en_venta'].includes(otraCosa.tipo))){
   const r=await deOtraCosa(otraCosa);
   if(r){console.log('[asistente] propose',JSON.stringify({path:'lo_que_pide',tipo:otraCosa.tipo,surface:apertura.surface}));return Response.json({replies:r,group:'buscar'},{headers});}
  }
  // One reading of the whole conversation decides (ahora.ts). A button, or a message that its rules explain whole, needs no model.
  if(decideAhora()&&decision&&!enFlujo&&!forzado&&!apertura.slug&&!fichaAbierta(apertura.path)&&!temaFijo(text)&&!cortesia(text)&&!BOTONES.some(k=>copia(k)===escrito)&&!(loDiceTodo(escrito)&&certezaDe(escrito,locale)==='segura')){
   // Only a place, and only one is called so: the same need there.
   const solo=memoria?.tool==='buscar_opciones'?accionPorReglas(escrito,memoria):null,alli=solo?.a==='buscar'&&!solo.servicio&&!lugarDudoso(escrito)?solo:null;
   const run=await modeloDeFlujo(req)(),l=run&&!alli?await leerAhora({text:escrito,turnos:history,memoria},run,modelEnv):null,paso:Paso|null=alli?{accion:alli}:l?accionDe(l,{text:escrito,memoria,dichos:[...anteriores,escrito],locale}):null;
   console.log('[asistente] ahora',JSON.stringify(l?{pide:l.pide,calza:l.calza,n:l.categorias.length}:null));
   const r=paso?await delPaso(paso):null;if(r)return r;
  }
  // Something of theirs that the rules do not know for certain (temas.ts): the same reading as always, that may also choose one topic of a closed
  // list. It is not read again below: with no topic, late or an answer that cannot be used, the way of before goes on with what it said.
  // Never together with ahora.ts, which has its own reading.
  let temprana=false;
  if(conTemas()&&!decideAhora()&&decision&&decision.via!=='fija'&&!enFlujo&&!forzado&&!ficha&&!dicta&&!otraCosa&&!temaFijo(text)&&!cortesia(text)&&!pideAOtro(escrito,locale)&&!esCotizacionPropia(text)&&!cotizaASuCliente(text,anteriores)&&!BOTONES.some(k=>copia(k)===escrito)&&!sobreContratacr(text)&&!temaDeCuenta(text)&&!delSitio(text,anterior??'').temas.length&&!(memoria&&accionPorReglas(text,memoria))){
   const cerca=temasCercanos(escrito,history.filter(h=>h.role==='assistant').map(h=>h.content)),llenar=!memoria&&!objetivoDe(text,locale)&&necesitaLeerse(text,decision,memoria);
   if(cerca.length||llenar){
    const a=await leer({flujo:null,temas:temasQueCaben(cerca)}),r=a?.a==='tema'?respuestaDelTema(a.id,locale,{sesion:!!user,profesional:!!user?.isProfessional}):null;
    console.log('[asistente] propose',JSON.stringify({path:'tema',tema:a?.a==='tema'?a.id:null,surface:apertura.surface}));
    if(r)return Response.json({replies:[r],group:'general'},{headers});
    temprana=true;fallo=false;yaLeida=a;
   }
  }
  // «Un electricista en Alajuela y hacer una cotización»: each one is answered (dos-pedidos.ts).
  const dos=contexto==='publico'&&!enFlujo&&!forzado&&!temaFijo(text)?dosPedidos(text,locale):null;
  if(dos){
   const cuerpos=await Promise.all(dos.map(async t=>{const r=await atender(conSuReloj(req,new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({...raw,text:t,flujo:undefined,lista:undefined,history:[]})})),{...dicho});return r.ok?await r.json().catch(()=>({})) as {replies?:AsistenteReply[]}:{};}));
   const replies=cuerpos.flatMap(c=>(c.replies??[]).slice(0,1));
   console.log('[asistente] propose',JSON.stringify({path:'dos_pedidos',n:replies.length,surface:apertura.surface}));
   if(replies.length===2)return Response.json({replies,group:'buscar'},{headers});
  }
  // «¿Son de confianza?», after a list: how to tell, and what the badge means.
  if(decision&&memoria?.tool==='buscar_opciones'&&memoria.items.length&&!forzado&&!temaFijo(text)&&!sobreContratacr(text)&&preguntaConfianza(text))return Response.json({replies:[respuestaDelSitio('confianza',locale)],group:'general'},{headers});
  // About the site itself (sobre-el-sitio.ts): before a search or a form takes one of its words. One that already had its answer keeps it.
  const sitio=decision&&!forzado&&!temaFijo(text)&&!cortesia(text)?(x=>x.temas[0]!=='otro_aparato'&&(pideDocumento(text)||decision.via==='flujo'&&esDocumento(decision.flujo))?null:x)(((x,suya)=>suya&&!x.temas.length?{temas:[suya],resto:''}:x)(delSitio(text,completos.slice(-4)),deSuSolicitud(text,completos))):null,suyos=sitio?.temas.filter(x=>(x!=='no_contesta'||!memoria?.items.length)&&(x!=='negocio'||!esUnServicioPara(text))&&(sitio.temas.length>1||toca(`sitio:${x}`,text,completos)))??[];
  if(sitio&&suyos.length&&(suyos.length>1||!sobreContratacr(text)&&!temaDeCuenta(text)&&!pideCerrarSolicitud(text)||sitio.resto&&suyos[0]==='costo')){
   const fichas:AsistenteReply[]=await Promise.all(suyos.map(async x=>x==='negocio'?await proposeCall({tool:getTool('ayuda_registro')!,input:{tema:'registrar_negocio',negocio:''}},ctx) as AsistenteReply:((r):AsistenteReply=>x==='otro_aparato'&&history.findLast(h=>h.role==='assistant')?.content.slice(0,120)===r.text.slice(0,120)?/* «La hice desde el cel» says where, not that it was tried. */DESDE_DONDE.test(fold(text))?{...r,text:copia('mismaCuentaAlla')}:{kind:'answer',text:copia('yaLoHizo'),href:`${prefijoDeIdioma(locale)}/soporte`,ctaLabel:copia('irASoporte')}:r)(respuestaDelSitio(x,locale,x==='otro_aparato'?`${text}. ${anterior??''}`:text))));
   // «Necesito un jardinero en Escazú, ¿y cobran comisión?»: the search, and the answer below it.
   const pide=!otra&&suyos.length===1&&sitio.resto?decidir(sitio.resto,{pagina:locale,user,slug:apertura.slug,path:apertura.path}):null;
   console.log('[asistente] propose',JSON.stringify({path:'sitio',temas:suyos,busca:!!pide,surface:apertura.surface}));
   if(pide?.via==='herramienta'&&pide.tool==='buscar_opciones'&&pide.confianza==='alta'&&/\b(?:necesit|ocup|busc|quier|need|look|want)/i.test(sitio.resto)){
    const r=await atender(conSuReloj(req,new Request(req.url,{method:'POST',headers:req.headers,body:JSON.stringify({...raw,text:sitio.resto,flujo:undefined})})),{...dicho}),j=await r.json().catch(()=>({})) as {replies?:AsistenteReply[]},[uno,...mas]=j.replies??[];
    if(r.ok&&uno&&'text' in uno&&uno.text)return Response.json({...j,replies:[{...uno,text:`${fichas.map(x=>'text' in x?x.text:'').join('\n\n')}\n\n${uno.text}`},...mas]},{headers});
   }
   return Response.json({replies:[juntarDelSitio(fichas)],group:'general'},{headers});
  }
  if(cual&&decision&&!forzado&&(decision.via==='herramienta'&&!!decision.input.lugar||decision.via==='pregunta'&&!!decision.lugar)){
   console.log('[asistente] propose',JSON.stringify({path:'lugar',n:cual.sitios.length,surface:apertura.surface}));
   return Response.json({replies:[{kind:'question',text:copia('cualLugar',{lugar:cual.nombre}),chips:cual.sitios.slice(0,8).map(l=>({label:l.etiqueta,text:conLugar(text,cual.frase,l.etiqueta)}))}],group:'buscar'},{headers});
  }
  if(cual&&!cual.habitual&&decision?.via==='flujo'&&decision.datos?.zona){const {zona:_,...sin}=decision.datos;void _;decision={...decision,datos:sin};}
  // «Dele», after offering to post it: that is the request.
  const ultima=history.findLast(h=>h.role==='assistant')?.content??'';
  const loPide=!!decision&&memoria?.tool==='buscar_opciones'&&PUBLIQUELO.test(text.normalize('NFD').replace(/[\u0300-\u036f'’]/g,'').toLowerCase().replace(/[^a-z ]+/g,' ').replace(/\s+/g,' ').trim())||!!decision&&memoria?.tool==='buscar_opciones'&&asiente(text)&&/publica una solicitud|¿Preparamos la solicitud|precio final lo pone|ponerlo en una solicitud|put it in a request|post a (?:free )?request|final price|shall we prepare the request|copiar este mensaje|El mensaje con todo|copy this message|The message with everything|puede pegar esto|you can paste this/i.test(ultima);
  // «Volvamos a lo de mi abuela, publíquelo»: an earlier need, to be posted.
  const vuelta=!!decision&&!!memoria&&/\b(?:publi[a-zíqu]*|post it)\b/i.test(text)&&!!laDeAntes(text,history,true);
  // Still telling the document after its button: the button again, not a search with those words.
  const sigueDictando=!otra&&!forzado&&!temaFijo(text)&&vaALaHerramienta('hacer_cotizacion')&&!flujoDe(text)?sigueElDocumento(text,history.findLast(h=>h.role==='assistant'&&!esDelDocumento(h.content)&&!esDudaDelDocumento(h.content)&&!esTextoDeDocumento(h.content))?.content??'',ctx):null;
  if(sigueDictando){
   // The sum that is open goes on here too («el envío son 3000»).
   const suma=/ × .* = /.test(anteriores.length?limpiarHistorial(raw.history).filter(h=>h.role==='assistant').at(-1)?.content??'':'')?cuentaCorrida([...anteriores,String(raw.text??'')],locale):null;
   if(suma)return Response.json({replies:[{kind:'answer',text:suma}],group:'general'},{headers});
   console.log('[asistente] propose',JSON.stringify({path:'sigue_documento',surface:apertura.surface}));
   return Response.json({replies:[sigueDictando],group:'crear'},{headers});
  }
  // Whose quote is it (de-quien-la-cotizacion.ts): asked once, never guessed.
  if(decision&&!otra&&!forzado&&!temaFijo(text)&&(cotizacionesEnChat()||vaALaHerramienta('hacer_cotizacion'))&&!memoria&&!apertura.slug){
   const preguntada=history.findLast(h=>h.role==='assistant')?.content===copia('deQuienCotizacion');
   // What they had already dictated goes with the answer, also when it goes on about the quote without answering.
   const dictado=preguntada&&previo&&cotizacionSinDueno(previo)==='dictada'?previo:'';
   if(preguntada&&(respondeQueEsSuya(text)||dictado&&sigueCotizando(text))){
    console.log('[asistente] propose',JSON.stringify({path:'flujo',flujo:'hacer_cotizacion',via:'suya',signedIn:!!user,surface:apertura.surface}));
    return Response.json({replies:[enIdioma(await abrir(getFlujo('hacer_cotizacion')!,[dictado||'Cotización',text===copia('textoEsParaCliente')?'':text].filter(Boolean).join('. ').slice(0,FLUJO_TEXTO_MAX),ctx,{extraer:extraerConModelo(modeloDeFlujo(req),ctx.today,modelEnv)}),locale)],group:'crear'},{headers});
   }
   // Also after a greeting or a question about the site; once.
   const duda=!history.some(h=>h.role==='assistant'&&h.content===copia('deQuienCotizacion'))&&!cotizaASuCliente(text)?cotizacionSinDueno(text):null;
   if(duda&&(duda==='sola'||decision.via!=='flujo'&&decision.via!=='fija'&&decision.via!=='guiada')){
    console.log('[asistente] propose',JSON.stringify({path:'de_quien',duda,surface:apertura.surface}));
    return Response.json({replies:[{kind:'question',text:copia('deQuienCotizacion'),chips:[{label:copia('esParaCliente'),text:copia('textoEsParaCliente')},{label:copia('quieroQueCoticen'),text:copia('textoQueCoticen')}]}],group:'crear'},{headers});
   }
  }
  // «Una cotización para un cliente»: they make it. What was told just before goes with it.
  if(decision&&!otra&&!forzado&&!temaFijo(text)&&cotizaASuCliente(text,anteriores)){
   if(!cotizacionesEnChat())return Response.json({replies:[aCotizaciones()],group:'crear'},{headers});
   const antes=cotizaASuCliente(text)?'':previo??'';
   console.log('[asistente] propose',JSON.stringify({path:'flujo',flujo:'hacer_cotizacion',via:'inicio',signedIn:!!user,surface:apertura.surface}));
   return Response.json({replies:[enIdioma(await abrir(getFlujo('hacer_cotizacion')!,[antes,text].filter(Boolean).join('. ').slice(0,FLUJO_TEXTO_MAX),ctx,{extraer:extraerConModelo(modeloDeFlujo(req),ctx.today,modelEnv)}),locale)],group:'crear'},{headers});
  }
  // «Soy pintor», «quiero más clientes», and nothing else: how to be found here, and a button for whoever was looking for one.
  const ofrece=decision&&!otra&&!forzado&&!temaFijo(text)&&!ficha&&memoria?.tool!=='buscar_empleos'&&!history.some(h=>h.role==='user'&&(pideDocumento(h.content)||/\b(?:trabajo|empleo|job|curricul\w*|cv|resume)\b/i.test(h.content)))?seOfrece(text,locale):null;
  if(ofrece){
   const r=await proposeCall({tool:getTool('ayuda_registro')!,input:{tema:ofrece.tipo==='negocio'?'registrar_negocio':'registrarse_profesional',negocio:''}},ctx) as AsistenteReply,que=ofrece.tipo==='oficio'?(objetivoDe(ofrece.servicio,'es')?.etiqueta[locale]??'').toLowerCase():'';
   console.log('[asistente] propose',JSON.stringify({path:'se_ofrece',tipo:ofrece.tipo,surface:apertura.surface}));
   return Response.json({replies:[que&&r.kind==='answer'?{...r,followUps:[{label:copia('solicitudesDe',{que}),text:copia('solicitudesDe',{que})},{label:copia('buscarOtra',{que}),text:copia('buscoQue',{que})}]}:r],group:'general'},{headers});
  }
  // «Soy cajera»: to find work, or something else. Asked, never a list of banks.
  const puesto=decision&&!otra&&!forzado&&!ficha&&!ofrece&&decision.via!=='flujo'&&!temaFijo(text)&&memoria?.tool!=='buscar_empleos'&&!history.some(h=>/curr[ií]cul|\bcv\b|\bresume\b|hoja de vida/i.test(h.content))?puestoSolo(text):null;
  if(puesto)return Response.json({replies:[{kind:'question',text:copia('buscaEmpleoDe',{puesto}),chips:[{label:copia('siEmpleo'),text:copia('empleoDe',{puesto})},{label:copia('ofrecerServicios'),text:copia('textoOfrecerServicios')},{label:copia('otraCosa'),text:copia('otraCosa')}]}],group:'buscar'},{headers});
  if(loPide||vuelta)decision={via:'flujo',flujo:'crear_solicitud',texto:'',datos:{}} as typeof decision;
  if(decision&&!forzado&&!temaFijo(text)&&(!cortesia(text)||decision.via==='flujo')){
   let accion:Accion|null=loPide||vuelta?null:sobreContratacr(text)??sinZona(text,memoria)??preguntaDeTodos(text,memoria)??vuelveA(text,anteriores,memoria,locale)??queSeConserva(text,anteriores,memoria,locale)??sobreSuNegocio(text,history)??(memoria?laOfrecida(text,history)??precioDeOtra(text,history):null)??laDeAntes(text,history)??(memoria?null:nombradaSola(text,history))??accionPorReglas(text,memoria,!!fichaAbierta(apertura.path));
   if(!loPide&&!vuelta)accion=comprobar(accion,text,memoria,completos,false);
   if(!accion&&!loPide&&!vuelta&&preguntaPrecio(text,memoria,decision))accion={a:'precio'};
   /* «Mejor 60 sillas», with the rental of chairs open: how many, and never the upholsterer. */if(memoria?.tool==='buscar_opciones'&&(!accion||accion.a==='buscar'||accion.a==='entre'||accion.a==='duda')&&esOtraCuenta(text)&&conOtraCantidad(completos,text).cambio)accion={a:'dato'};
   const segunReglas=accion;
   // «Ocupo un técnico»: of what is the only question.
   if(!accion&&!loPide&&!vuelta&&!memoria&&TECNICO_SOLO.test(fold(text)))accion={a:'entre',cuales:['Reparación de electrodomésticos','Reparación de computadoras','Reparación de celulares','Aire acondicionado'],lugar:lugarEnFrase(text)?.lugar.etiqueta??''};
   // Read already inside the flow: not twice.
   const suelta=!accion&&!loPide&&!vuelta,confirmar=suelta&&faltaConfirmar(text,decision,memoria),/* «El mecánico me dejó el carro peor»: a trade is named and nobody is asked for. */duda=suelta&&dudaDeLoSuyo(text,locale);
   if(suelta&&necesitaLeerse(text,decision,memoria)||confirmar||duda){
    const leerla=duda||necesitaLeerse(text,decision,memoria),entera=loDiceTodo(text)&&certezaDe(text,locale)==='segura',varias=text.trim().split(/\s+/).length>=3;
    // The first message goes to both readers at once: most of the time the category is what is missing.
    const eleccion=(!yaLeida||temprana)&&varias&&!entera&&(!memoria||confirmar)?elegir():null;
    // «Also who can service the AC»: what that message asks for by itself, read at the same time.
    if(leerla&&!yaLeida&&memoria?.tool==='buscar_opciones'&&pareceOtra(text))otraSola=elegirSola();
    accion=yaLeida??(!leerla?null:temprana?(fallo=true,null):await leer({flujo:null}));
    const leida=accion;
    const deBusqueda=accion?.a==='buscar'&&!!accion.servicio;
    if(eleccion||deBusqueda&&!entera){
     const o=objetivoDe(text,locale);
     const r=resolverCategoria({texto:text,regla:o?{que:o.etiqueta[locale],segura:certezaSinLugar(text,locale)==='segura',dentroDe:x=>esUnaClaseDe(o,objetivoDe(x,'es'))}:null,accion:accion??undefined,eleccion:await (eleccion??elegir()),lugar:accion?.a==='buscar'&&accion.lugar||lugarEnFrase(text)?.lugar.etiqueta||'',
      pregunta:/\?\s*$|^\W*(?:que|qué|cu[aá]\w+|c[oó]mo|how|what|when|which|do i|can i|puedo|debo|tengo que)\b/i.test(text),mismo:x=>(objetivoDe(x,'es')??objetivoDe(x,locale))?.etiqueta[locale]??null,dentro:(uno,otro)=>{const g=objetivoDe(otro,'es');return !Object.keys(g?.vistas[0]?.filtro??{}).length&&esUnaClaseDe(objetivoDe(uno,locale),g);}});
     accion=r;
     // Read by both and it is nothing that is searched: said so, with the options, never a search with a loose word of it.
     if(r&&!memoria&&(r.a==='otra_cosa'||r.a==='no_claro')&&(decision.via==='herramienta'||decision.via==='pregunta'))return Response.json({replies:[noEntendido()],group:'buscar'},{headers});
    }
    // «Ya revisé en spam», after an answer about the account: still about that, not somebody to hire.
    if(!memoria&&anterior&&['no_claro','otra_cosa'].includes(leida?.a??'')&&!certezaDe(text,locale)&&toca('copia:yaLoHizo',text)&&(dichos.at(-1)===copia('yaLoHizo')||temaDeCuenta(anterior)||temaFijo(anterior)==='clave'||delSitio(anterior,completos.slice(-4,-1)).temas.some(x=>CON_SOPORTE.includes(x))))
     return Response.json({replies:[{kind:'answer',text:copia('yaLoHizo'),href:`${prefijoDeIdioma(locale)}/soporte`,ctaLabel:copia('irASoporte')}],group:'general'},{headers});
    // «¿Busca traducción?» was never answered and the model does not read this message: asked again, not searched as if they had said yes.
    if(!accion&&fallo&&sinContestar()&&certezaDe(text,locale)!=='segura'){
     const dichas=history.filter(h=>h.role==='assistant').slice(-2);
     if(dichas.length>1&&dichas.every(h=>/^(?:¿Busca |Are you looking for )/.test(h.content)))return Response.json({replies:[noEntendido()],group:'buscar'},{headers});
     accion={a:'duda',que:memoria!.input.que!};
    }
    if(leerla)accion??=deReserva(text,decision,memoria);
    // Not read and not known: whether that is what they look for is asked.
    if(!accion&&duda){const o=objetivoDe(text,locale);if(o)accion={a:'duda',que:o.etiqueta[locale]};}
    // The model did not answer: a question with buttons, never a guess nor «that cannot be done».
    if(!accion&&fallo&&!memoria&&decision.via==='herramienta'&&decision.tool==='buscar_opciones'){
     const o=objetivoDe(text,locale);
     // A category named for certain is searched, with a button to say it is something else.
     if(o&&!entera&&certezaSinLugar(text,locale)!=='segura')accion={a:'duda',que:o.etiqueta[locale]};
     // What came before already gives the need («and in Escazú?» after a leak): it is known.
     else if(!o&&!(decision.confianza==='alta'&&decision.plan?.objetivo&&(sabida(decision.plan.objetivo.etiqueta.es)||/* Its prices were just answered. *//(?:precios? publicados?|published prices?)/.test(history.findLast(h=>h.role==='assistant')?.content??'')))&&(/* «A surf shop in Jaco» names what it wants. */anteriores.length>0&&!/^(?:an?|un|una|unos|unas|busco|ocupo|necesito|quiero|i need|i want|looking for|find) /.test(fold(text))||(decision.input.que??'').split(' ').length>2))return Response.json({replies:[noEntendido()],group:'buscar'},{headers});
    }
    if(!accion&&fallo&&!memoria&&decision.via==='herramienta'&&decision.tool==='buscar_empleos'&&(decision.input.puesto??'').split(' ').length>3)decision={...decision,input:{...decision.input,puesto:'empleo'}};
   }
   // The price of a service named by one loose word: the category is confirmed before its figures are said.
   if(!accion&&!memoria&&decision.via==='herramienta'&&decision.tool==='ver_precios'&&certezaDe(text,locale)!=='segura'&&!todoEnLaGuia(text,decision.input.servicio??'')&&text.trim().split(/\s+/).length>=5){
    const e=await elegir(),suya=objetivoDe(decision.input.servicio??'','es')??objetivoDe(text,locale),leidas=(e?.categorias??[]).map(x=>objetivoDe(x,'es')).filter(x=>x?.servicio);
    if(leidas[0]&&leidas[0].servicio!==decision.input.servicio)accion=e!.segura?{a:'buscar',servicio:e!.categorias[0]!,lugar:decision.input.lugar??'',elegida:true}:{a:'entre',cuales:e!.categorias,lugar:decision.input.lugar??''};
    else if(suya&&!leidas.length&&(e||text.trim().split(/\s+/).length>14))accion={a:'duda',que:suya.etiqueta[locale]};
   }
   // «Me entra agua por el techo, ¿en cuánto me sale?»: what they asked is the price; who does it is its button.
   if(accion?.a==='buscar'&&accion.servicio&&!accion.documento&&!accion.tambien&&pidePrecio(text)){
    const o=objetivoDe(accion.servicio,locale)??objetivoDe(accion.servicio,'es');
    if(o?.servicio&&!o.pagina&&acceptsRequests(o.servicio))accion={a:'precio',servicio:o.etiqueta.es,lugar:accion.lugar,trabajo:text.slice(0,200)};
   }
   // «Trabajo de guarda, tengo portación al día»: the position as it was read, with the rest of what the rules found.
   if(accion?.a==='empleo'&&accion.puesto&&decision.via==='herramienta'&&decision.tool==='buscar_empleos'&&!memoria){decision={...decision,input:{...decision.input,puesto:accion.puesto}};accion=null;}
   // «We live in Uvita» and the model did not answer: the need of before, there; never a search of the loose words.
   if((!accion||accion.a==='otra_cosa')&&fallo&&memoria?.tool==='buscar_opciones'&&decision.via==='herramienta'&&decision.tool==='buscar_opciones'&&!objetivoDe(text,locale)){
    const alli=lugarEnFrase(text)?.lugar.etiqueta;accion=alli&&!pareceOtra(text)?{a:'buscar',servicio:'',lugar:alli}:{a:'no_claro'};
   }
   // What the model said is checked against the words too.
   if(!loPide&&!vuelta)accion=comprobar(accion,text,memoria,completos,true);
   // The model reads «Puerto Viejo» as the other one: the one of the chat stays, unless they said that canton.
   if(accion&&'lugar' in accion&&accion.lugar){const l=lugarDe(accion.lugar),deEl=(x:string)=>fold(x.split(',')[0]!),suyo=l?[...completos,text].map(x=>lugarEnFrase(x)?.lugar).findLast(x=>!!x&&deEl(x.etiqueta)===deEl(l.etiqueta)):null;if(l?.cantonId&&suyo?.cantonId&&suyo.cantonId!==l.cantonId&&![...completos,text].some(x=>fold(x).includes(fold(l.canton??l.etiqueta))))accion={...accion,lugar:suyo.etiqueta};}
   // And a category that nothing in the message nor in the open need names is not shown (evidencia.ts).
   const probada=loPide||vuelta||enFlujo||riesgo||accion&&accion===segunReglas&&accion.a!=='duda'&&accion.a!=='entre'?accion:conEvidencia(accion,memoria,text,completos,locale,!!temaAbierto(dichos)||!memoria&&esDeLoSuyo(dichos.at(-1)??''));
   if(probada==='nada'){console.log('[asistente] propose',JSON.stringify({path:'sin_evidencia',accion:accion?.a}));return Response.json({replies:[sinEvidencia()],group:'general'},{headers});}
   accion=probada;
   // «¿Hay otro?», after «nobody does that»: still nobody, not the nearest thing.
   if(trasNoHaber()&&(accion?.a==='buscar'||accion?.a==='entre'||accion?.a==='duda')&&!memoria&&!loNombrado(escrito).length&&!lugarEnFrase(escrito))return Response.json({replies:[nadie(zonaDeAntes)],group:'buscar'},{headers});
   // «En Coronado», after «¿psicología o fisioterapia?»: a place does not choose between them.
   const alli=dichos.at(-1)?.startsWith(copia('cualDeEstas'))&&!loNombrado(escrito).length&&(!accion||accion.a==='buscar'&&!accion.servicio)?lugarEnFrase(escrito)?.lugar.etiqueta:null;
   if(alli){
    const e=await elegir(),cuales=(e?.categorias??[]).filter(x=>nombraEso(x,text,completos,locale));
    if(cuales.length)accion=cuales.length>1&&!e!.segura?{a:'entre',cuales:cuales.slice(0,3),lugar:alli}:{a:'buscar',servicio:cuales[0]!,lugar:alli,elegida:true};
   }
   if(zonaDeAntes&&(accion?.a==='buscar'||accion?.a==='entre')&&!accion.lugar)accion={...accion,lugar:zonaDeAntes};
   if(accion&&memoria?.tool==='buscar_opciones'&&!(accion.a==='buscar'&&accion.mismo))accion=await enOtroTurno(accion,text,memoria,locale,()=>otraSola??elegirSola());
   if(accion?.a==='flujo'){
    // A letter is not a résumé: the one that was named wins over the reading of the model.
    const nombrado=esDocumento(accion.id)?documentoNombrado(text):null;if(nombrado)accion={...accion,id:nombrado};
    // «Ocupo una muchacha para la soda»: the form of that, with what the message already says.
    decision={idioma:decision.idioma,via:'flujo',flujo:accion.id,...(accion.id==='crear_solicitud'&&decision.via==='flujo'&&decision.datos?{datos:decision.datos}:{})};accion=null;
   }
   // About ContrataCR and with no fixed answer: the guided one, and if it has none, that is said.
   if(accion?.a==='fija'&&accion.tema==='guiada'){
    const r=await guiada(req,{message:text,locale,platform,pagePath:apertura.path,authenticated:!!user,history:[]},locale);
    return Response.json({replies:r?.understood&&!r.replies.some(x=>'items' in x&&x.items?.length||'text' in x&&/^(?:Todavía no identifiqué|No identifiqué|I have not identified)/.test(x.text??''))?r.replies:[respuestaFija('ccr_sin_dato',locale)],group:'general'},{headers});
   }
   // A question is not «I did not understand»: the profiles do not say it, or it is not ours to answer.
   if(accion?.a==='otra_cosa'&&memoria&&/\?\s*$/.test(text)&&decision.via==='pregunta')accion={a:'fija',tema:'ccr_sin_dato'};
   if((!accion||accion.a==='otra_cosa')&&mismaBusqueda(decision,memoria))accion={a:'dato'};
   // A guess and nothing before it: one question.
   if(accion?.a==='no_claro'&&!memoria&&decision.via==='herramienta'&&decision.tool==='buscar_opciones'&&objetivoDe(text,locale))accion={a:'duda',que:objetivoDe(text,locale)!.etiqueta[locale]};
   // Not a new need either: a loose word of an earlier message is not searched.
   // Neither a need nor a question about ContrataCR: it is about the list, never «what do you need?» again.
   if((!accion||accion.a==='otra_cosa')&&memoria&&decision.via==='pregunta'&&!decision.lugar)accion={a:'no_claro'};
   if(accion?.a==='otra_cosa'&&memoria&&decision.via==='herramienta'&&decision.tool==='buscar_opciones'&&certezaDe(text,locale)!=='segura')accion={a:'no_claro'};
   if(accion){
    const e:Entorno={ctx,copia:copia as Entorno['copia'],antes:anteriores,dichos:history.filter(h=>h.role==='assistant').map(h=>h.content),usar:async(name,input)=>{
     if(await limiteDeTableros(req,[name]))return {kind:'answer',text:copia('error')};
     return proponer(name,input);},cabe:hace,nadie};
    // «For a root canal», «how much»: the price of the job said just before.
    if(accion.a==='precio'&&!accion.trabajo&&!accion.servicio&&memoria){const dicho=anteriores.at(-1)??'',que=objetivoDe(memoria.input.que??'','es')?.servicio;if(dicho&&!lugarSolo(dicho,locale)&&!(que&&siNombraTrabajo(que,text)))accion={...accion,trabajo:dicho.slice(0,200)};}
    // A question is never noted as one more detail of the search: the whole chat is read first. With no reading, what follows (sinDesviar) has its turn.
    if(accion.a==='dato'&&contexto==='publico'&&process.env.ASISTENTE_CONSULTA?.trim()!=='off'&&/(?:^|[^a-z])(?:que|quien|como|cual|what|who|how|which|why|por que|a que)\b/.test(fold(text))&&esPregunta(text)&&!lugarEnFrase(text)&&!sinDesviar(text,{antes:anteriores,dichos,lista:null,l:locale})){
     const r=consultada?null:await laConsulta(true);if(r)return r;
    }
    const replies=(await continuar(accion,memoria,text,e))?.map(r=>conCondiciones(r,text,locale,lugarSolo(text,locale)&&!memoria?.items.length?anteriores.at(-1)??'':''))??null;
    console.log('[asistente] propose',JSON.stringify({path:'hilo',accion:accion.a,ok:!!replies,surface:apertura.surface}));
    if(replies)return Response.json({replies:replies.map(r=>r.kind==='question'?{...r,chips:r.chips??chipsParaPregunta(r.text,locale)}:r),group:'buscar'},{headers});
   }
   // «Medio tiempo» after «trabajo de cocinera en San José»: the same job search, with one thing more.
   if(memoria?.tool==='buscar_empleos'&&decision.via==='herramienta'&&decision.tool==='buscar_empleos'){
    const {excluir:_,...antes}=memoria.input as Record<string,string>,ahora=Object.fromEntries(Object.entries(decision.input as Record<string,string>).filter(([k,v])=>v&&!(k==='puesto'&&/^(?:empleos?|trabajos?|jobs?)$/i.test(v))));void _;
    decision={...decision,input:{...antes,...ahora}};
    // Nothing was found before: one thing more finds nothing either, and the same words again help nobody.
    if(!memoria.items.length&&!memoria.vistos.length&&(!ahora.puesto||ahora.puesto===antes.puesto)&&(!ahora.lugar||ahora.lugar===antes.lugar)){
     const nada=await continuar({a:'mas'},memoria,text,{ctx,copia:copia as Entorno['copia'],dichos:[],usar:async()=>({kind:'answer',text:''})});
     if(nada)return Response.json({replies:nada,group:'buscar'},{headers});
    }
   }
   // The zone already said goes on, unless the message names another.
   if((zonaDicha||zonaDeAntes)&&decision.via==='herramienta'&&decision.tool==='buscar_opciones'&&!decision.input.lugar&&!/\b(?:todo (?:el )?pais|all of costa rica|anywhere)\b/i.test(text))decision={...decision,input:{...decision.input,lugar:zonaDicha||zonaDeAntes}};
   // «Publicar una solicitud con esto» is about the service and the zone of the list.
   if(memoria?.tool==='buscar_opciones'&&decision.via==='flujo'&&decision.flujo==='crear_solicitud'&&(CON_ESTO.test(text)||!decision.datos?.servicio||!certezaDe(text,locale))){
    const otraVez=laDeAntes(text,history,true),que=otraVez?.a==='buscar'?otraVez.servicio:memoria.input.que??'';
    const o=objetivoDe(que,locale)??objetivoDe(que,'es'),l=memoria.input.lugar?lugarDe(memoria.input.lugar):null;
    const detalle=detallesDelChat(anteriores,otraVez?{...memoria,input:{...memoria.input,que}}:memoria),texto=[detalle,text].filter(Boolean).join('. ');
    decision={...decision,texto,datos:{...decision.datos,...(o?.servicio?{servicio:o.servicio}:{}),...(l?{zona:zonaDe(l)}:{}),...(detalle.length>12?{detalle:detalle.slice(0,300)}:{})}};
   }
  }
  // The document that was named, whoever chose the form.
  if(decision?.via==='flujo'&&esDocumento(decision.flujo)){const nombrado=documentoNombrado(text);if(nombrado&&nombrado!==decision.flujo)decision={...decision,flujo:nombrado};}
  // The open document is state: it is not guessed again. Only asking for the other one changes it.
  if(decision?.via==='flujo'&&!otra&&enFlujo&&esDocumento(enFlujo.flujo.id)&&esDocumento(decision.flujo)&&decision.flujo!==enFlujo.flujo.id&&!enFlujo.estado.hecho&&!pideDocumento(text)){
   const sigue=await turno(enFlujo.flujo,enFlujo.estado,'',ctx);
   if(sigue.via==='flujo')return Response.json({replies:[enIdioma(sigue.result,locale)],group:'crear'},{headers});
  }
  if(decision?.via==='flujo'&&!otra){
   // «Hágame la carta entonces», after looking for a job: for that position.
   if(['hacer_carta','hacer_cv'].includes(decision.flujo)&&memoria?.tool==='buscar_empleos'&&memoria.input.puesto&&!decision.datos?.puesto)decision={...decision,datos:{...decision.datos,puesto:memoria.input.puesto.charAt(0).toUpperCase()+memoria.input.puesto.slice(1)}};
   if(decision.flujo==='hacer_cotizacion'){
    if(!cotizacionesEnChat())return Response.json({replies:[aCotizaciones()],group:'crear'},{headers});
    // The work told just before asking for the quote is part of it.
    if(previo&&/\d/.test(previo)&&!history.some(h=>h.role==='assistant'&&/₡/.test(h.content)))decision={...decision,texto:`${text}. ${previo}`};
   }
   const flujo=getFlujo(decision.flujo)!;
   console.log('[asistente] propose',JSON.stringify({path:'flujo',flujo:flujo.id,via:'inicio',signedIn:!!user,surface:apertura.surface}));
   const result=await abrir(flujo,(decision.texto??(text===escrito?String(raw.text??'').trim():text)).slice(0,FLUJO_TEXTO_MAX),ctx,{datos:{...flujo.contexto?.({path:apertura.path,slug:apertura.slug}),...decision.datos},extraer:extraerConModelo(modeloDeFlujo(req),ctx.today,modelEnv)});
   return Response.json({replies:[enIdioma(result,locale)],group:'crear'},{headers});
  }
  const pregunta=(texto:string):AsistenteReply=>({kind:'question',text:texto,chips:chipsParaPregunta(texto,locale)});
  if(decision?.via==='fija'){
   /* It is not of the site, and somebody does answer it: Hacienda, the municipality. */if(decision.tema==='fuera'){const g=loQueNoSe(text);if(g.clave!=='genNoSe')return Response.json({replies:[{kind:'answer',text:copia(g.clave)}],group:'general'},{headers});}
   const precios=decision.producto?await directoryAssistantAnswer(text,locale,req).catch(()=>null):null;
   if(precios?.citations.length){
    console.log('[asistente] propose',JSON.stringify({path:'directorio',tool:precios.tool,surface:apertura.surface}));
    return Response.json({replies:[{kind:'answer',text:precios.answer,href:precios.href,ctaLabel:precios.ctaLabel}],group:'buscar'},{headers});
   }
   console.log('[asistente] propose',JSON.stringify({path:'fija',tema:decision.tema,surface:apertura.surface}));
   return Response.json({replies:[decision.tema==='limite-legal'&&esLaboral(text)?{...respuestaFija('limite-legal',locale),text:derechoLaboral(text,locale)} as AsistenteReply:respuestaFija(decision.producto?'precio_de_algo':decision.tema,locale)],group:'general'},{headers});
  }
  if(decision?.via==='pregunta'){
   // Not understood in the middle of a flow: only its question comes back, without «what do you need?».
   if(otra)return Response.json({replies:[],group:'buscar'},{headers});
   // Nothing in it was understood: the general options, with their buttons.
   if(!decision.que&&!decision.lugar)/* «No sé», again: a way out, not the same menu. A message that says something keeps the menu (round 107). */return Response.json({replies:[/^(?:no se|ni idea|no|nada|idk|i dont know|not sure|im not sure|nvm)$/.test(fold(text).replace(/[^a-z0-9 ]+/g,'').trim())&&history.some(h=>h.role==='assistant'&&(h.content===copia('queBuscaOtra')||h.content===copia('sinInsistir')))?{kind:'answer',text:copia('sinInsistir'),href:`${prefijoDeIdioma(locale)}/soporte`,ctaLabel:copia('irASoporte')}:noEntendido(history.some(h=>h.role==='assistant'&&h.content===copia('noEntendiOpciones'))?'queBuscaOtra':undefined)],group:'buscar'},{headers});
   const texto=decision.que?copia('enQueZona',{que:decision.que}):copia('queBuscaEn',{lugar:decision.lugar!.etiqueta});
   // Asked already and still not clear: another question, with something to tap.
   const repetida=history.some(h=>h.role==='assistant'&&h.content===texto);
   return Response.json({replies:[repetida?{kind:'question',text:copia('queBuscaOtra'),chips:chipsParaPregunta(copia('queBusca'),locale)}:pregunta(texto)],group:'buscar'},{headers});
  }
  if(decision?.via==='herramienta'&&decision.confianza==='alta'){
   const tool=getTool(decision.tool);
   if(tool&&tool.status==='live'){
    const tablero=await limiteDeTableros(req,[decision.tool]);if(tablero)return tablero;
    const suelto=await proponer(decision.tool,decision.input);
    let result=esBusqueda(decision.tool)?conBusqueda(suelto,busquedaDe(decision.tool,decision.input)):suelto;
    if(decision.tool==='buscar_opciones')result=conSegunda(result as AsistenteReply,segundaNecesidad(text,locale),decision.input.lugar??'',{ctx,copia:copia as Entorno['copia'],dichos:[],usar:async()=>result}) as ToolResult;
    if(fallo&&!memoria&&decision.tool==='buscar_opciones'&&result.kind==='answer'&&!loDiceTodo(text))result={...result,followUps:[...(result.followUps??[]).slice(0,2),{label:copia('otraCosa'),text:copia('otraCosa')}]};
    if(decision.tool==='buscar_opciones')result=conCondiciones(result as AsistenteReply,text,locale,!memoria&&lugarSolo(text,locale)?anteriores.at(-1)??'':'') as ToolResult;
    console.log('[asistente] propose',JSON.stringify({path:'plan',tool:decision.tool,kind:result.kind,surface:apertura.surface}));
    return Response.json({replies:[result.kind==='question'?{...result,chips:result.chips??chipsParaPregunta(result.text,locale)}:result],group:tool.group},{headers});
   }
  }
  const guiaPro=enPro&&!flujosDelChat(),clase=decision?null:classifyIntent(text,ctx),noEraDeNegocio=()=>Response.json({replies:[opcionesPro(locale,copia('noEntendiOpciones'))],group:'negocio'},{headers});
  // Inside Mi negocio: a service named for certain is searched, a question about ContrataCR has its answer, and the rest is the business.
  if(guiaPro&&clase==='general'){
   const r=await guiada(req,{message:text,locale,platform,pagePath:apertura.path,authenticated:true,history:[]},locale);
   if(r?.understood&&!r.replies.some(x=>'items' in x&&x.items?.length))return Response.json({replies:r.replies,group:clase},{headers});
  }
  const group=guiaPro?clase==='buscar'&&certezaDe(text,locale)==='segura'?'buscar':'negocio':decision?.via==='flujo'?'general':decision?.via==='modelo'?decision.grupo:decision?'buscar':clase!;
  // Mi negocio: la misma autorización de IA de Integraciones que pedía /api/pro/assistant antes de mandar texto al modelo.
  if(group==='negocio'&&user?.isAdminPro){
   const sinPermiso=await permisoDeIaPro(user.id,locale);
   if(sinPermiso)return Response.json({replies:[sinPermiso,...(flujosDelChat()?[]:[opcionesPro(locale,copia('noEntendiOpciones'))])],group},{headers});
  }
  const {deterministicFirst}=chooseModel(group,modelEnv);
  const herramientas=toolsFor(ctx,[group]).filter(tool=>tool.group!=='general');
  const legacyBody={message:text,locale,platform,pagePath:apertura.path,authenticated:!!user,history:history.map(item=>({role:item.role,content:item.content,serviceId:item.serviceId??null}))};

  // Questions about ContrataCR and every group without live tools: the guided answer, without a model.
  let fallback:Awaited<ReturnType<typeof guiada>>=null;
  // A need whose category the rules did not know («busco …»): the model may name it; without the model, the same search with
  // the person's words. The guided answers no longer search on their own.
  const busquedaLibre=decision?.via==='herramienta'?decision.input:null;
  const buscarLibre=async()=>{
   const tool=getTool('buscar_opciones')!,limite=await limiteDeTableros(req,['buscar_opciones']);if(limite)return limite;
   return Response.json({replies:[conCondiciones(conBusqueda(await proponer(tool.name,busquedaLibre!),busquedaDe('buscar_opciones',busquedaLibre!)) as AsistenteReply,text,locale)],group:'buscar'},{headers});
  };
  if(!busquedaLibre&&(decision?.via==='guiada'||deterministicFirst||!herramientas.length)){
   fallback=await guiada(req,legacyBody,locale);
   if(fallback&&(decision?.via==='guiada'||fallback.understood||!herramientas.length)){
    console.log('[asistente] propose',JSON.stringify({group,path:'guiada',replies:fallback.replies.length,surface:apertura.surface}));
    return Response.json({replies:fallback.replies,group},{headers});
   }
  }

  console.log('[asistente] model',JSON.stringify({path:'mensaje',group}));
  const binding=await workersAi();
  if(!binding||await topeDiarioAlcanzado()){
   if(busquedaLibre)return buscarLibre();
   if(fallback)return Response.json({replies:fallback.replies,group},{headers});
   if(guiaPro)return noEraDeNegocio();
   return falla(503,copia('noDisponible'),'unavailable');
  }
  // Presupuesto por petición: el texto ya viene recortado; aquí se fija el tope de salida pase lo que pase.
  const run:AiRunner=aTiempo((model,inputs)=>binding.run(model,{...inputs,max_tokens:Math.min(Number(inputs.max_tokens)||MAX_TOKENS_SALIDA,MAX_TOKENS_SALIDA)}),plazoDe(req));
  // Un texto que no aporta nada va solo: con lo anterior al lado, el modelo repetía la búsqueda ya respondida.
  const modelText=history.length&&text.length<60
   ?`${text}\n\n(Lo anterior que dijo la persona: ${history.filter(item=>item.role==='user').slice(-2).map(item=>item.content).join(' / ')})`
   :text;
  // «¿Hay otro?», after «nobody does that»: the loose reading would bring the nearest thing.
  if(contexto==='publico'&&!enFlujo&&trasNoHaber()&&!loNombrado(escrito).length)return Response.json({replies:[nadie(zonaDeAntes)],group:'buscar'},{headers});
  const outcome=await routeAndExtract(modelText,ctx,run,{group,env:modelEnv,tools:[...herramientas,...toolsFor(ctx,[group]).filter(tool=>tool.group==='general')]});
  console.log('[asistente] propose',JSON.stringify({group,path:'modelo',ok:outcome.ok,model:outcome.model,ms:outcome.durationMs,...(outcome.ok?{calls:outcome.calls.map(call=>call.tool.name),tokensIn:outcome.usage.inputTokens,tokensOut:outcome.usage.outputTokens,neurons:outcome.usage.neurons}:{reason:outcome.reason}),surface:apertura.surface}));
  if(!outcome.ok||!outcome.calls.length){
   if(busquedaLibre)return buscarLibre();
   if(guiaPro)return noEraDeNegocio();
   fallback??=await guiada(req,legacyBody,locale);
   if(fallback)return Response.json({replies:fallback.replies,group},{headers});
   return Response.json({replies:[noEntendido()]},{headers});
  }
  const tablero=await limiteDeTableros(req,outcome.calls.map(call=>call.tool.name));if(tablero)return tablero;
  const replies:AsistenteReply[]=[];
  for(const call of outcome.calls.slice(0,3)){
   const suelto=await proponer(call.tool.name,call.input as Record<string,unknown>),result=esBusqueda(call.tool.name)?conBusqueda(suelto,busquedaDe(call.tool.name,call.input)):suelto;
   replies.push(result.kind==='question'?{...result,chips:result.chips??chipsParaPregunta(result.text,locale)}:result);
  }
  return Response.json({replies,group},{headers});
  }
 }catch(error){
  console.error('[asistente]',error instanceof Error?error.name:'error');
  return falla(500,copia('error'));
 }
}
