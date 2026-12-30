import {unaVezPorTexto} from '@/lib/asistente/una-vez';
import {palabras} from '@/lib/asistente/plegar';
import {certezaDe} from '@/lib/asistente/objetivo';
import {laHerramienta} from '@/lib/asistente/a-la-herramienta';
import {respuestaFija,type TemaDeCharla,type TemaFijo} from '@/lib/asistente/limites';
import {respuestaDelSitio,type TemaDelSitio} from '@/lib/asistente/sobre-el-sitio';
import {delDocumento,lo,TEMAS,type Clave,type DelDocumento,type Documento,type Quien} from '@/lib/asistente/temas';
import type {Accion} from '@/lib/asistente/interpretar';
import type {Memoria} from '@/lib/asistente/memoria';
import type {AsistenteReply} from '@/lib/asistente/respuesta';
import type {ToolContext} from '@/lib/asistente/types';

/**
 * IS THE QUESTION ABOUT THAT (25-Dec-2026, round 46). What cabe.ts does for a list, for the answers with a fixed text: whoever chose one (the rules,
 * the thread of the chat or the model), the words of the question have to be about its topic, and not about something else that has a better one.
 * A rule that does not pass says nothing and the model reads the message; what the model chose is looked at the same way (comprobar.ts).
 *   - EVIDENCIA: one line for EVERY fixed answer, with what has to be there and what must not;
 *   - `mejorTema`: the few questions that were being answered with the text of another one, read by their parts.
 * Danger, passwords, rules, private data and health have their own detectors (temaFijo): those are never dropped here. Pure.
 */
const fold=unaVezPorTexto((t:string)=>palabras(t).replace(/\bq\b/g,'que'),200);
type Prueba={/** Beginnings of words: one has to be there. */de:RegExp;/** And one of these too. */y?:RegExp;/** With one of these it is something else. */no?:RegExp};
const w=(x:string)=>new RegExp(`\\b(?:${x})`);
const RESENA=w('resen|review|calific|estrell|stars?\\b|rating|rate\\b|opinion|comentari|comment|feedback|puntu|recomend|recommend|notas?\\b|grade');
const CODIGO=/\b(?:codigos?|codes?|claves?|contrasen(?:a|ia)s?|passwords?|pin|otp|token)\b/,SECRETO=/\b(?:codigos?|codes?|claves?|contrasen(?:a|ia)s?|passwords?|pin|otp|token|(?:numero|datos|foto) de (?:mi |la )?(?:tarjeta|cedula)|card (?:number|details)|id number|sinpe|plata|dinero|money|deposit\w*|transfer\w*)\b/;
const PIDE_CODIGO=/\b(?:pid\w*|exig\w*|solicit\w*|insist\w*|ask(?:s|ed|ing)?|want(?:s|ed)?|request\w*|need(?:s|ed)?|se lo di|le di|les di|(?:gave|sent|told) (?:it|them|him|her|the))\b/;
const TRABAJOS=/\b(?:trabajos|empleos?|vacantes?|bretes?|puestos|jobs?)\b/;
const APARATO_MALO=/\b(?:pantalla|screen|bateria|battery|repar\w*|arregl\w*|repair|fix)\b/;
const CLAVE=w('clave|contrasen|password|entr[aeo]|ingres|acced|acceso|log ?(?:in|ged)|sign|sesion|cuenta|account|recuper|reset|correo|e ?mail|google|apple|link|enlace|codigo|code|lleg|came|arriv|nada|nothing|igual|still|vieja|actual|old|current|cambi|chang|olvid|forgot|acuerd|recuerd|remember');
const DE_CUENTA=w('estar\\b|cuenta|account|perfil|profile|usuario|user|datos|data|todo|everything|borr|elimin|delet|recuper|volv|vuelv|arrepient|undo|back|resen|review|comentari|foto|photo|mensaj|messag|pasa|happen|pierd|lose|entrar|log');
const PLATA=w('pag|paid|pay|plata|dinero|money|deposit|adelant|anticip|sinpe|cobr|estaf|scam|rob|stole|steal|devuel|devolv|refund|reembols|timar|engan|llev|charg|ripped|ran off|took|kept|mitad|half|reales');
const NADIE_AUN=w('nadie|ningun|nada|no\\b|not\\b|nobody|nothing|crickets|havent|hasnt|zero|esper|wait|still|sigue|ayer|hoy|hace|dias?\\b|semana|yesterday|today|ago|days?\\b|week|lunes|martes|miercoles|jueves|viernes|sabado|domingo|hago|hacer|puedo|do\\b|now what|entonces');
const DOC_NO=new RegExp(`${TRABAJOS.source}|\\b(?:quien|alguien|someone|who)\\b`);
const LEYES=w('ley(?:es)?\\b|legal|ilegal|law|permis|permit|impuest|tax|iva\\b|vat\\b|tramit|paperwork|licenci|licen[sc]e|municipal|hacienda|ccss|caja\\b|seguro social|social security|ins\\b|registro|registry|registrar|inscrib|notari|notary|escritura|deed|title|titulo|visa|residenc|migra|immigra|pasaport|passport|cedula|dimex|multa|fined?\\b|contrato|contract\\b|pension|aguinaldo|liquidacion|cesant|vacaciones|despid|despedi|fired|demand|sue\\b|court|juicio|juzgado|denunci|herenc|inherit|testament|divorc|custod|aduan|customs|marchamo|riteve|rtv|dekra|inspeccion|inspection|patente|setena|minae|uso de suelo|planos?\\b|catastro|firma|sign the|autoriz|authoriz|allowed|obligat|obligad|mandatory|derechos?\\b|rights?\\b|requisit|require|document|papeles|ciudadan|citizen|factura electronica|declar|traspas|transfer|prestacion|incapacidad|salario|minimum wage|abogad|lawyer|contador|accountant|gobierno|government|embajad|embassy|(?:puedo|can i) (?:construir|build|manejar|drive|importar|import)|poder\\b|sociedad|corporation|s a\\b|srl');

/** One line for each fixed answer. `fija:` limites.ts, `sitio:` sobre-el-sitio.ts, `lo:` temas.ts, `doc:` the documents, `copia:` messages. */
const CONTACTA=w('llam|escrib|contact|avis|contest|respond|notif|habl|busc|call|reach|write|text|messag|whatsapp|mail|know|tell|hear|find|entero|cuenta'),SALE=w('dur|tard|cuando|when|long|soon|aparec|aparez|sal[eg]|sale|show|see|find|encuentr|hall|ver|veo|donde|where|public|live|up\\b|list'),CORRIGE=w('mal|equivoc|ekivoc|puse|era|es\\b|correg|corrij|corrig|edit|cambi|modific|wrong|typo|mis|chang|fix|incorrect|al reves|confund');
const HECHO_SUYO=w('negocio|local|perfil|profile|business|shop|store|cafe\\b|signed|registr|inscrib|contact|escrib|salg|sal[eg]|aparec|primer|first|top\\b|rank|busc|mal\\b|wrong|falta|missing|puse|complete|fill'),HECHO_FOTO=w('foto|photo|pic|imagen|image|logo|portada|cover|nueva|new\\b|varias|several|sub|upload|dej'),HECHO_ENTRAR=w('google|apple|entrar|entr|sign|log|cuenta|account|favorit|mensaj|message|pierd|lose|perd|ayud|help|same|mism|nada|nothing|sal[eg]|correo|e ?mail|intent|tri'),HECHO_PEDIDO=w('escog|elig|elij|eleg|choos|chose|pick|propuest|proposal|otr[oa]s|others|rest|solicitud|request|borr|cerr|quit|delet|clos|escrib|writ|dos\\b|two\\b|dem[a]s|person|people');
const EVIDENCIA:Record<string,Prueba>={
 'fija:ccr_costo':{de:w('gratis|gratuit|free|cobr|cost|cuest|cuanto (?:es|seria|hay que)|pag[ao]|pay|charg|fee|comision|commission|precio|price|cut\\b|percent|porcent|mensual|membres|subscri|suscri|plata|money|vale|sale\\b|how much|catch|ganan|dejan|earn|make')},
 'fija:ccr_contacto':{de:w('contact|llam|escrib|avis|habl|call|writ|wrote|messag|notif|tell|text|reach|talk|comunic|mensaj|dicen|coordin')},
 'fija:ccr_resenas':{de:RESENA},'fija:ccr_dejar_resena':{de:new RegExp(`${RESENA.source}|\\b(?:agradec|thank|experien|quedo|hizo|did|trabaj|work|quej|complain)`)},
 'fija:ccr_factura':{de:w('factur|recibo|invoice|receipt|comprobante|bill\\b')},
 'fija:ccr_garantia':{de:w('garant|guarant|warrant|respons|respond|segur|safe|trust|confi|fiar|legit|estaf|scam|mal\\b|mal[oa]\\b|wrong|bad\\b|badly|rob|steal|stole|queda|proble|reclam|asegur|insur|vouch|vet\\b|cumpl|si pasa|que pasa|what if|happen|devuel|devolv|refund|fraud|protec|riesg|risk|accident|dan[oa]|damage|mess|botch|finish|termin'),no:w('antecedent|background|criminal')},
 // Where it is seen; sending one's own details to somebody is another thing.
 'fija:ccr_datos':{de:w('telefono|celular|numero|whatsapp|correo|direccion|datos|informacion|cedula|identificacion|privad|privacidad|phone|number|e ?mail|address|data\\b|info|private|privacy|personal|anonym|anonim|quien (?:me )?ve|who (?:can )?sees?'),no:/\b(?:como|donde|a quien|how|where) (?:\w+ ){0,3}(?:mand|envi|doy|entreg|dej|send|submit|give)\w*|\b(?:aplic|postul|apply|curricul|cv|resume)\w*\b|\b(?:quit|borr|elimin|delet|remov|hide|ocult|cambi|chang)\w*\b/},
 'fija:ccr_sin_dato':{de:/./},
 'fija:tramite':{de:LEYES,no:w('contratacr|esta pagina|esta app|this site')},
 'fija:telefono':{de:w('telefono|numero|whatsapp|cel|phone|number'),no:APARATO_MALO},
 'fija:cuenta_correo':{de:w('correo|e ?mail|mail')},'fija:cuenta_clave':{de:w('clave|contrasen|password'),no:w('wi ?fi|banco|bank|alarma')},
 'fija:cedula':{de:w('cedula|dimex|identifica|id\\b|documento')},'fija:sin_respuesta':{de:w('nadie|ningun|nobody|no one|no\\b|not\\b|havent|nada|nothing|crickets|silence|waiting|esperando|zero')},
 'fija:hacer_factura':{de:w('factur|recibo|invoice|receipt|comprobante|bill\\b'),no:w('luz\\b|agua\\b|ustedes|me dan|me (?:puede|pueden|podria) (?:dar|hacer)|electric')},
 'fija:salario_minimo':{de:w('salario|sueldo|wage|salary|minimum pay')},
 'fija:robot':{de:w('robot|bot\\b|ia\\b|ai\\b|persona|person|human|maquina|machine|real|quien (?:es|eres|sos|me)|who|asistente|assistant|chatgpt|gpt|automatic|programa|what are you|alguien|someone|somebody')},
 'fija:tarjeta':{de:w('tarjeta|card')},'fija:idioma':{de:w('ingles|espanol|english|spanish|idioma|language')},
 'fija:gracias':{de:w('graci|thank|thx|cheers|bye|adios|chao|luego|later|list[oa]|ok|vale\\b|dale|perfect|great|good|nice|pura vida|tuanis|bien|bueno|excelent|genial|ya\\b|voy|vamos|ill\\b|i will|gonna|going to|let me|try|prueb|prob|amable|nada mas|eso es todo|thats all|done|nos vemos|see you|encontr|found|resolv|consegui|entendid|understood|got it|call|llam|escrib|appreciat|bendiga|saludos|feliz|buenas|later|cool|awesome|despues|esper|wait|think|pens')},
 'fija:cierre':{de:w('forget|never ?mind|olvid|dej|no\\b|ya\\b|solo|just|nada|cancel|dont|gracias|thanks|sol[ao]')},'fija:uso':{de:w('funciona|works?\\b|us[aoe]|entiend|understand|lost|confus|perdid|sabe|se\\b|how|como|know')},'fija:queja':{de:w('sirv|ayud|funcion|help|work|useless|terrible|garbage|basura|porqueria|mal[oa]?\\b|pesim|inutil|bad|worst|sucks|entiend|understand|tont|estupid|idiot|stupid|dumb|mierda|shit|fuck|crap|trash|burr|brut|imbecil|tarad|babos')},
 'fija:sin_ficha':{de:w('telefono|numero|whatsapp|direccion|horario|abr[ei]|abiert|cierr|cerr|cuant|preci|cobr|donde|menu|resen|fotos?|parque|contact|llam|phone|number|address|hours|open|clos|price|much|charge|where|review|photo|call|esta\\b|est[ea]\\b|this|tiene|acept|servicios|services|ofrece|offer|atiend|informacion|info|cita|book|reserv')},'fija:varios':{de:w('handy|mil ?usos|todero|arreglos|odd jobs')},'fija:precios':{de:w('cuant|preci|cobr|cost|cuest|car[oa]|charg|price|much|sale|vale|como\\b|expensive|anda|barat|cheap')},'fija:precio_de_algo':{de:w('cuant|preci|cobr|cost|cuest|car[oa]|charg|price|much|sale|vale|como\\b|expensive|anda|barat|cheap|kilo|venden')},
 'fija:fuera':{de:/./,no:w('contratacr|mi cuenta|my account|mi perfil|my profile|solicitud|busco|ocupo|necesito (?:un|una|alguien|a)\\b|i need (?:a|an|someone)\\b|looking for|plomer|electricist|pintor|plumber|painter|curricul|resume|factura|cotiza|quote|empleo|codigo|code\\b')},
 'sitio:compartir_cuenta':{de:w('cuenta|account')},
 'sitio:como_funciona':{de:w('contratacr|contrata cr|ustedes|you\\b|pagina|app|aplicacion|sitio|site|web|platform|plataforma|funciona|works?\\b|esto|this|sirve|hacen|about|aqui|here|envian|mandan|send'),no:w('antecedent|background|codigo|code\\b|clave|password|motor|cocina|lavadora|calentador|heater')},
 'sitio:sin_costo_oculto':{de:w('gan[ae]|mak|earn|money|plata|dinero|truco|trampa|catch|viven|mantien|financ|escondid|hidden|fund')},
 'sitio:entrar':{de:w('entr|registr|cuenta|account|sign|log|google|apple|facebook|ingres|sesion|correo|e ?mail|join|crear|create|inscri|perfil|profile|usuario|user'),no:/\b(?:(?:borr|elimin|delet|cerrar|close|cierro)\w*|(?:log|sign) ?(?:me )?out)\b/},
 // It does not arrive. Somebody asking for it is another thing, and a dangerous one.
 'sitio:codigo':{de:w('codigo|code|correo|e ?mail|enlace|link|sms|mensaje|message|verific|confirm'),y:w('no\\b|nunca|never|not\\b|doesnt|didnt|hasnt|havent|isnt|nada|nothing|still|esper|wait|sin\\b|tarda|taking|llega\\b|arrive'),no:PIDE_CODIGO},
 'sitio:correo_olvidado':{de:w('correo|e ?mail|cuenta|account|gmail|hotmail'),y:w('olvid|forgot|acuerd|recuerd|remember|recall|se\\b|know|cual|which|what|que\\b')},
 'sitio:eliminar_cuenta':{de:w('cuenta|account|perfil|profile|usuario|user|datos|data|registr|todo|everything|salir|irme|leave|quit\\b|baja|estar\\b|contratacr|foto'),y:/\b(?:borr|elimin|cerr|cierr|quit|delet|remov|clos|desactiv|deactiv|deshabil|disabl|baja|salir|salgo|irme|leave|cancel|eras|wip|get rid|no quiero)\w*/,no:/\b(?:(?:mi|my|el|the) )?(?:numero|telefono|celular|whatsapp|phone|number|foto|photo|picture|resena|review|solicitud|request|post)\b(?!.*\b(?:cuenta|account)\b)/},
 'sitio:menos_correos':{de:w('correo|e ?mail|mails?\\b|notific|newsletter|boletin|avisos|spam|mensajes|messages'),y:w('no\\b|dej|stop|less|fewer|quit|par[ao]r?\\b|unsub|much|many|menos|cancel|desus|desactiv|turn off|apagar|tantos|not\\b|dont'),no:w('codigo|code\\b|olvid|forgot|no me lleg|nunca|never|cambi|change')},
 'sitio:cerrar':{de:/\b(?:cerr|cierr|quit|borr|elimin|baj|cancel|remov|delet|clos|tak|pull|withdr|termin|finaliz|ocult|desactiv|dar|doy|ya no|no longer|dont|do not|no )\w*/,no:w('cuenta|account|resena|review|foto|photo|cita\\b|mesa|curricul|carta')},
 'sitio:republicar':{de:w('otra vez|nuevo|again|volv|vuelv|re ?open|re ?post|reabr|republic|back|despues|later|luego|ocup|necesit|need|arrepient')},
 'sitio:editar_solicitud':{de:/\b(?:edit|cambi|correg|corrij|corrig|modific|chang|fix|add|agreg|falt|equivo|wrong|mistak|actualiz|updat|olvid|forgot|mal|pon|ampli|otra|mas|widen|arregl)\w*/,no:w('clave|contrasen|password|resena|review|curricul|carta|cotizacion|mi correo|my email')},
 'sitio:duracion':{de:w('dura|tiempo|cuant|dias|hasta|how long|long\\b|when|cuando|venc|expir|caduc|days|queda|permanec')},'sitio:cuantas_propuestas':{de:w('cuant|how many|many')},
 'sitio:quien_la_ve':{de:w('ven?\\b|ver\\b|vean?\\b|see|show|public|privad|private|visible|recib|gets?\\b|le llega')},'sitio:avisar_demas':{de:w('avis|dig[ao]|deci|dic|tell|notif|let\\b|demas|otros|others|rest')},
 'sitio:elegir':{de:w('elij|eleg|escoj|escog|acept|choos|chose|pick|accept|select|propuest|proposal|ofert|offer|quote')},
 'sitio:no_contesta':{de:w('contest|respond|respuest|escrib|answer|repl|ghost|visto|aparec|text|call|llam|vino|venir|llego|show|plant|back|qued|never|nunca|nada|stood|esperando|waiting|devuelv')},
 'sitio:no_llego_y_cobro':{de:PLATA},'sitio:sin_espanol':{de:w('ingles|english|espanol|spanish|idioma|language')},
 'sitio:mensajes':{de:w('mensaj|messag|chat|conversa|escrib|contest|wrote|writ|repl|inbox|bandeja|text|respond|answer|talk'),no:w('codigo|code\\b|clave|password|sinpe')},
 'sitio:favoritos':{de:w('favorit|favourit|guard|sav|corazon|heart|gust|like|bookmark|marque|marcar|marc[oa]|list'),no:w('curricul|cotizacion|solicitud|resume')},
 'sitio:otro_aparato':{de:w('cel|telefono|compu|laptop|tablet|phone|computer|device|aparato|dispositiv|ipad|iphone|otr[oa]|other|another|guard|sav|hice|made|perd|lost|desaparec|sesion|borr|aparec|show|encuentr|find|sale|browser|navegador|cuenta|account|correo|email|empece|started|sign|both|ambos|los dos'),no:APARATO_MALO},
 'sitio:pago':{de:w('pag|pay|paid|plata|dinero|money|sinpe|tarjet|card|efectivo|cash|cobr|guard|hold'),no:w('cuanto|how much')},'sitio:cobro_visita':{de:w('cobr|charg|pay|pag|gratis|free|cost|cuest')},
 'sitio:confianza':{de:w('confi|fiar|trust|verific|verif|real|legit|seri|estaf|scam|segur|safe|fraud|reliab|honest|honrad|saber|se\\b|know|tell|buen|good|sello|badge|certific|fake|fals|vet|check|revis'),no:w('antecedent|background|criminal|codigo|code\\b')},
 'sitio:licencias':{de:w('licenc|licen[sc]|certific|titul|insur|segur|asegur|incorpor|colegiad|matricul|qualif')},
 'sitio:reportar':{de:w('report|denunci|quej|complain|reclam|fals|fake|estaf|scam|sospech|suspic|acos|harass|abus|insult|amenaz|threat|rob|engan|fraud|rude|groser')},
 'sitio:usa_lo_mio':{de:w('foto|photo|pic|imagen|image|logo|nombre|name|pasar por|pretend|imperson|posing|trabajos|my work')},
 'sitio:resena_nombre':{de:w('nombre|name|anonim|anonym|quien|who|ven\\b|see')},'sitio:resena_editar':{de:RESENA},
 'lo:sin_avance':{de:NADIE_AUN},'lo:escribales':{de:NADIE_AUN},'lo:solo_uno':{de:w('un[oa]?\\b|sol[oa]|only|just|one|single|poc[oa]s|few|mas\\b|more|apenas')},
 'lo:ver_solicitud':{de:w('solicitud|request|public|publiq|puse|pedi|post|ver\\b|veo|donde|where|see|find|hice|subi|si\\b|yes|ok|dale|encuentr|aparec|esta\\b|quedo|status|check|revis')},
 'lo:ya_consegui':{de:w('consegui|encontr|contrat|resolv|halle|found|hired|got|hicieron|arreglaron|already|ya\\b|done|did')},
 'lo:clave':{de:CLAVE},'lo:no_llega':{de:CLAVE},'lo:a_soporte':{de:CLAVE},'lo:con_google':{de:w('google|apple|facebook')},'lo:no_recuerda':{de:CLAVE},
 'lo:que_se_borra':{de:DE_CUENTA},'lo:resenas_al_borrar':{de:RESENA},'lo:resenas_mias':{de:RESENA},'lo:sin_vuelta':{de:DE_CUENTA},'lo:sin_entrar':{de:CLAVE},
 'lo:reclamo_quien':{de:w('report|denunci|quej|complain|estaf|scam|rob|stole|engan|timar|plata|dinero|money|deposit|adelant|pag|paid|llev|kept|tengo|have|fue|was|contrat|hired|si\\b|yes|hago|hacer|do\\b'),no:w('codigo|code\\b')},'lo:adelantado':{de:PLATA},'lo:garantia':{de:w('garant|guarant|warrant|respond|respons|mal\\b|mala\\b|wrong|bad|falla|fails?|dan[ae]|break|breaks|proble|cubr|cover')},
 'lo:seguro':{de:w('segur|insur|asegur|accident|lastim|hurt|injur|golpe|cae\\b|quiebr')},'lo:contrato':{de:w('contrat|contract|firm|sign|acuerdo|agreement|escrit|writ')},'lo:de_cual':{de:w('si\\b|yes|ok|dale|claro|sure|yeah|por favor|please|bueno')},
 'lo:aparato_nuevo':{de:w('cel|telefono|numero|aparato|compu|phone|number|device|computer'),no:APARATO_MALO},'lo:cambiar_datos':{de:w('nombre|apellido|correo|telefono|numero|foto|datos|name|e ?mail|phone|photo|picture|perfil|profile|info')},
 'lo:mal_trabajo':{de:w('mal\\b|mal[oa]\\b|peor|fe[oa]\\b|horribl|desastr|medias|termin|volvio|dej[oa]|hizo|qued|wrong|bad|worse|awful|terribl|mess|finish|half|back|left|did|crook|leak|dispar|torcid|goter|desprend|levant')},
 'lo:resena_en_mi_perfil':{de:RESENA},'lo:negocio_mio':{de:w('negocio|local|tienda|soda|restaurant|business|shop|store|salon|taller|hotel|mi\\b|nuestr|my\\b|our\\b|horario|hours')},'lo:negocio_ajeno':{de:w('cerr|cierr|serr|clos|existe|exist|equivoc|mal\\b|wrong|numero|direccion|address|horario|hours|datos|ya no|anymore|abre')},
 'lo:moneda':{de:w('dolar|dollar|colon|moneda|currency|usd|gringo|euro')},'lo:revisamos':{de:w('antecedent|background|criminal|investig|revis|verific|verif|vet|check|screen|confi|trust|segur|safe|ladron|quien|who')},
 'lo:no_se_vende':{de:w('vend|venta|sell|sale\\b|anunci|list')},'lo:empleo_sin_postulantes':{de:w('empleo|puesto|vacante|job|opening|vacancy|position|postul|aplic|appl')},
 'lo:codigo_pedido':{de:PIDE_CODIGO,y:SECRETO},'lo:codigo_dado':{de:/\b(?:di|mande|pase|dije|envie|dimos|dicte|lei|gave|sent|told|read|shared)\b/},'lo:codigo_no_dado':{de:/\b(?:no|nunca|didnt|did not|havent|never|dont)\b/},'lo:codigo_sin_pedir':{de:CODIGO},'lo:salir':{de:w('sesion|log|sign|salir|salgo')},'lo:otra_cuenta':{de:w('cuenta|account|perfil|profile')},'lo:resena_borrar':{de:RESENA},'lo:cv_privado':{de:w('curricul|cv\\b|resume|hoja de vida')},'lo:codigo_ayuda':{de:w('que\\b|como|ahora|codigo|clave|what|how|now|code|password|di\\b|mande|gave|told|sent')},'lo:quitar_telefono':{de:w('telefono|numero|whatsapp|cel|phone|number')},'lo:siguen_escribiendo':{de:w('escrib|contact|llam|mensaj|messag|call|text|reach|writ')},'lo:cuenta_sigue':{de:w('cuenta|account|perfil|profile')},
 'doc:mandar':{de:w('mand|envi|compart|whatsapp|lleg|send|sent|share|e ?mail|correo|recib|gets?\\b|entreg')},'doc:descargar':{de:w('pdf|descarg|baj|imprim|download|print|word|sac|archivo|file|termin|finish')},
 // What is asked about has to be the document: «¿dónde veo trabajos?» after making the résumé is about the jobs.
 'doc:guardada':{de:w('qued|guard|encuentr|hall|sav|find|stor|ver\\b|veo|esta|donde|where|go\\b|apare'),no:DOC_NO},'doc:cambiar':{de:/\b(?:cambi|edit|correg|corrij|corrig|modific|actualiz|chang|fix|updat|mal|equivoc|falt|olvid|wrong|mistak|forgot|donde|where|qued|guard|sav)\w*/,no:DOC_NO},
 'doc:gratis':{de:w('gratis|gratuit|free|cuest|cost|vale|cobr|pag|pay')},'doc:cuenta':{de:w('cuenta|registr|account|sign|log|perfil|profile')},'doc:abrir':{de:w('hago|hac|llen|us[oa]|empiez|abr|start|use|fill|open|works?|do\\b|si\\b|yes|ok|dale|claro'),no:DOC_NO},
 // The tools that are opened empty: these words ask about something already made.
 'guia:crear_solicitud':{de:/./,no:/\b(?:expir\w*|vencio|caduc\w*|(?:ya )?(?:la |lo )?(?:vieron|han visto|leyeron)|(?:propuestas?|ofertas?|cotizaciones|proposals?|offers?|quotes?) (?:que |i |they )?(?:me |they |have )?(?:mand\w*|lleg\w*|envi\w*|hicieron|got|sent|received)|(?:donde|where) .{0,12}(?:veo|ver|estan?|see|are|is) .{0,12}(?:propuestas?|proposals?|mis?|my) ?(?:solicitud\w*|requests?)?)\b/},
 'guia:hacer_cv':{de:/./,no:/\b(?:no quiero|dont want|quien (?:lo )?ve|who (?:can )?sees?|privad\w*|private|que (?:nadie|mi jefe)|(?:my|mi) (?:boss|jef[ea]))\b/},
 'copia:yaLoHizo':{de:w('ya\\b|already|tried|intent|prob|revis|check|sigue|igual|nada|still|nothing|same|tampoco|either|no me\\b|no sirv|no funcion|no deja|no aparec|no sale|no esta|not (?:there|working)|doesnt|didnt|cant|wont|yeah|yes\\b|yep|si\\b|both|hice|hecho|did\\b|done'),no:w('antecedent|background|codigo|code\\b|cuant|how much|quien|who\\b')},
 // Of the open topic (tema-abierto.ts), which already says it is theirs: here, what each one answers.
 'lo:estafa_no_contestar':{de:w('real|true|cierto|verdad|scam|estaf|fraud|fals|fake|legit|contest|respond|answer|reply|ustedes|you\\b|normal|safe|legal|llam|escrib|call|contact')},
 'lo:estafa_pasos':{de:/\b(?:que (?:hago|hacemos|puedo|se puede|sigue)|ahora|entonces|what|now)\b/},'lo:sin_devolver':{de:PLATA},
 'lo:empleo_contacto':{de:CONTACTA},'lo:postulacion_contacto':{de:w('llam|escrib|contact|avis|contest|respond|notif|call|reach|write|text|messag|know|tell|hear|find|veo|aparec|withdraw|quit|retir|cancel|entero|cuenta')},'lo:negocio_contacto':{de:CONTACTA},'lo:solicitud_contacto':{de:CONTACTA},
 'lo:empleo_aparece':{de:SALE},'lo:negocio_aparece':{de:SALE},'lo:solicitud_aparece':{de:SALE},'lo:publicado_donde':{de:SALE},
 'lo:empleo_quitar':{de:w('quit|borr|elimin|cerr|cierr|baj|sac|cancel|take|remov|delet|clos')},'lo:empleo_editar':{de:CORRIGE},'lo:negocio_corregir':{de:CORRIGE},'lo:correo_mal_escrito':{de:CORRIGE},
 'lo:negocio_zonas':{de:w('solo|only|just|nada mas|unicamente|zona|area|cover|cubr')},'lo:correo_en_uso':{de:w('uso|usad|use|taken|registr|ocupad|existe|exist|account|already')},
 'lo:cambiar_correo':{de:w('correo|e ?mail')},'lo:codigo_no_llega':{de:w('correo|e ?mail|codigo|code|link|enlace')},'lo:cuenta_no_mia':{de:w('cuenta|account|registr|sign|cree|made|creat|nunca|never|quien|who|hago|do\\b')},'lo:suplantacion':{de:w('contratacr|ustedes|cuenta|account|you\\b|perfil|profile')},'lo:solicitud_editar':{de:CORRIGE},'lo:postulacion_quitar':{de:w('quit|retir|cancel|borr|elimin|withdraw|remov|delet|take|arrepent')},'lo:cuenta_bloqueada':{de:w('cuenta|account|bloque|suspend|block|disabl|deshabilit|quien|who|hago|do\\b')},'lo:empleo_pide_plata':{de:PLATA},'lo:verificacion_dura':{de:w('verific|verif|revis|review|dura|tard|long|cedula|id\\b|aprueb|approv|cuando|when')},'lo:pasar_profesional':{de:w('profesional|professional|cliente|client|pro\\b|volver|pierd|lose|back')},'lo:registro_oficio':{de:/\b(?:soy|somos|im|i am|we are|hago|i do)\b/},'lo:aviso_respuesta':{de:CONTACTA},'lo:aviso_correo':{de:w('correo|e ?mail|avis|notif')},
 'lo:robo':{de:w('rob|asalt|hurt|stole|robbed|burgl|denunci|report|hago|do\\b')},'lo:reclamo_dura':{de:w('dur|tard|cuando|when|long|foto|photo|pic|nombre|name|mi[oa]?s?\\b|my\\b')},'lo:cotizacion_pedida':{de:w('cotiz|quote|precio|price|solicitud|request|ver\\b|veo|see|find|donde|where|contest|answer|repl')},
 // Said by who already did it (ya-lo-hizo.ts).
 'lo:negocio_sin_contactos':{de:HECHO_SUYO},
 'lo:perfil_no_sale':{de:HECHO_SUYO},
 'lo:salir_primero':{de:w('primer|first|top\\b|arriba|rank|higher|order|orden')},
 'lo:categoria_cambiar':{de:w('categor|puse|era|picked|wrong|mal\\b|equivoc|seccion|section')},
 'lo:categoria_no_borra':{de:w('borr|pierd|perd|delet|lose|elimin|cambi|chang|resena|review')},
 'lo:foto_dura':{de:HECHO_FOTO},
 'lo:foto_varias':{de:HECHO_FOTO},
 'lo:foto_falla':{de:HECHO_FOTO},
 'lo:fotos_perfil':{de:HECHO_FOTO},
 'lo:propuesta_estado':{de:w('propuest|proposal|cliente|client|contest|repl|read|le(?:y|i)|vi(?:o|sto)\\b')},
 'lo:propuesta_cambiar':{de:w('propuest|proposal|cambi|chang|edit|correg|equivoq')},
 'lo:cuenta_ya':{de:w('cuenta|account')},
 'lo:google_otra':{de:HECHO_ENTRAR},
 'lo:perfil_ya':{de:HECHO_SUYO},
 'lo:precios_servicio':{de:w('preci|tarif|price|rate')},
 'lo:negocio_viejo':{de:HECHO_SUYO},'lo:negocio_ubicacion':{de:w('sale|dice|aparec|muestra|show|say|list|puse|put')},'lo:negocio_lugar':{de:w('en|in|es|esta|queda|is|are|were|at')},'lo:negocio_traspaso':{de:w('entr|manej|administr|pas(?:ar|amos)|pierd|registr|inscrib|puse|transfer|manage|log|lose|add|list|set')},
 'lo:cv_corregir':{de:w('curricul|cv\\b|resume|cambi|corrig|corrij|equivoc|vi(?:o|eron)\\b|ven\\b|nuev|chang|fix|wrong|new\\b|see')},'lo:postulacion_otra':{de:w('otra|again|another|twice|nuevo|dos')},'lo:mensaje_visto':{de:w('vi(?:o|eron|sto)\\b|vist|abri|ley|see\\b|saw|seen|read\\b|open')},'lo:mensaje_sin_respuesta':{de:w('mensaj|messag|escrib|wrote|contest|respond|repl|answer|dij|dich')},
 'lo:codigo_invalido':{de:w('codig|code')},
 'lo:plan_pago':{de:w('plan|pag|paid|pay|premium|membres|suscri|subscri|gratis|free|cobr|cost|cuest')},'lo:que_ayuda':{de:w('ayud|help|cuent|count|sirv|matter|import|foto|photo|pic|resen|review|verific|horario|hours')},'lo:solicitud_propuestas':{de:w('propuest|ofert|proposal|offer|cotiz|quote|respuest|repl')},'lo:postulacion_retirada':{de:w('empresa|emplead|patron|jefe|ellos|company|employer|they|cuenta|enter|sabe|avis|notif|know|told|notice|find out')},'lo:direccion_publica':{de:w('direcci|address')},
 'lo:codigo_otro':{de:w('otr|nuevo|again|another|new\\b|reenvi|resend|codigo|code')},'lo:codigo_espera':{de:w('esper|long|wait|minut|tard|dur')},'lo:cobro_profesional':{de:w('pag|pay|paid|cobr|charg|gratis|free|comisi|commission|fee|cuest|cost')},'lo:cobro_cliente':{de:w('pag|pay|paid|cobr|charg|gratis|free|cliente|client|customer|yo\\b|me\\b')},'lo:solicitud_borrada':{de:w('solicitud|request|escrib|escriban|contact|message|mensaj|numero|telefono|number|phone|chat')},'lo:solicitud_numero':{de:w('numero|telefono|whatsapp|celular|number|phone')},'lo:perfil_resenas':{de:w('resen|review')},'lo:perfil_reactivar':{de:w('activ|vuelv|volv|regres|prend|back|on\\b|undo|enable')},'lo:perfil_chats':{de:w('chat|mensaj|message|conversa|escrib|contact|write')},'lo:perfil_plazo':{de:w('cuant|long|tiempo|time|plazo|limit')},'lo:dato_cambiado':{de:w('borr|pierd|perd|lose|lost|delet|keep|qued|sigue|conserv|foto|photo|picture|resen|review|mensaj|message|chat')},'lo:dato_fotos':{de:w('foto|photo|picture|resen|review')},'lo:dato_chats':{de:w('chat|mensaj|message|conversa')},'lo:cobro_financia':{de:w('pag|pay|paid|financ|fund|mantien')},'lo:cobro_porcentaje':{de:w('porcent|percent|cut\\b|comisi|commission|taj|fee')},'lo:perfil_oculto':{de:w('perfil|profile|cuenta|account|resen|review|client|activ|vuelv|back|on\\b')},'lo:perfil_falso':{de:w('perfil|profile|cuenta|account|pagina|page|report|denunci|fals|fake')},'lo:reporte_confidencial':{de:w('avis|sab|enter|cuenta|know|told|tell|see|confiden|anonim|anonym|quien|who')},'lo:reporte_plazo':{de:w('tiempo|cuando|when|long|soon|dur|tard')},'lo:resena_mia_donde':{de:RESENA},'lo:resena_sin_nombre':{de:w('nombre|llam|acuerd|recuerd|olvid|name|remember|forgot|recall|who')},'lo:resenas_del_negocio':{de:w('negocio|local|business|shop|place')},
 'lo:negocio_resenas':{de:w('resena|review|estrella|star|calific|rating')},'lo:correo_privado':{de:w('correo|e ?mail')},'lo:codigo_pasos':{de:/\b(?:que (?:hago|hacemos|puedo|se puede|sigue)|ahora|entonces|what|now)\b/},'lo:resena_mia_editar':{de:w('edit|cambi|chang|correg|corrij|fix|find|encuentr|donde|where|veo|see')},
 'lo:foto_cuantas':{de:w('cuant|many|limit|maxim')},'lo:foto_quitar':{de:w('quit|borr|elimin|sac|remov|delet|take')},'lo:precio_visita':{de:w('visit|venir|vengan|come|revis|look|check|see\\b|ver(?:l[oa]s?)?\\b|chequ|diagnos|llegar')},
 'lo:resena_llego':{de:w('resena|review|estrella|star|contest|respond|repl|answer')},
 'lo:perfil_hecho':{de:HECHO_SUYO},
 'lo:negocio_pendiente':{de:HECHO_SUYO},
 'lo:negocio_fotos':{de:HECHO_FOTO},
 'lo:negocio_cambio':{de:w('cambi|corrig|corregi|actuali|chang|updat|fix')},
 'lo:solicitud_quien':{de:w('ven?|veran|see|sees|look|gente|people')},
 'lo:postulacion_fija':{de:w('cambi|corrig|corregi|edit|equivoc|mal|viej|chang|fix|wrong|old')},
 'lo:solicitud_fotos':{de:HECHO_FOTO},
 'lo:postulacion_enviada':{de:w('aplic|appl|postul|curricul|cv\\b|resume|mand|sent|envi')},
 'lo:categoria_elija':{de:w('categor|puse|era|es\\b|picked|wrong|mal\\b|equivoc')},
 'lo:foto_vieja':{de:HECHO_FOTO},
 'lo:postulacion_vista':{de:w('vi(?:o|eron|sto)\\b|vist|abri|ley|see\\b|saw|seen|read\\b|look|open|view')},
 'lo:empleo_reciente':{de:w('empleo|puesto|vacante|job|hoy|ayer|today|yesterday|hace|ago|aparec|sal[eg]|show')},
 'lo:solicitud_elegir':{de:HECHO_PEDIDO},
 'lo:solicitud_otros':{de:HECHO_PEDIDO},
 'lo:solicitud_ya_cerrada':{de:HECHO_PEDIDO},
 'lo:solicitud_siguen':{de:HECHO_PEDIDO},
 'lo:cuenta_misma':{de:w('cuenta|account|otr[oa]\\b|another|new one|misma|same')},
 'lo:google_falla':{de:HECHO_ENTRAR},
 'lo:favoritos_siguen':{de:HECHO_ENTRAR},
 'lo:escriba_soporte':{de:HECHO_ENTRAR},
 'lo:resena_publica':{de:w('contest|respond|respuest|answer|repl')},
 'lo:a_varios':{de:w('vari[oa]s|several|multiple|more than|mas de|tod[oa]s|otr[oa]s|other|esper|wait')},'lo:menos_avisos':{de:w('notific|alert|avis')},
};
// The same answer under two names.
for(const [a,b] of [['costo','ccr_costo'],['mi_telefono','ccr_datos'],['resena_dejar','ccr_dejar_resena'],['resena_falsa','ccr_resenas'],['sin_movimiento','sin_respuesta']])EVIDENCIA[`sitio:${a}`]=EVIDENCIA[`fija:${b}`]!;
/** Their own detector (temaFijo) decides: never silenced here. */
export const CON_DETECTOR:readonly TemaFijo[]=['emergencia','clave','reglas','ilegal','privado','limite-salud','limite-legal'];
for(const x of CON_DETECTOR)EVIDENCIA[`fija:${x}`]={de:/./};
export const CLAVES_FIJAS=Object.keys(EVIDENCIA);
/** Short and pointing back: what it is about was said just before. */
const APUNTA=/\b(?:ya|sigue|igual|still|already|tampoco|eso|esa|ese|esto|lo|la|los|las|le|les|it|that|them|this|those|y|and|entonces|then|tambien|also|si|yes)\b/;
/** Whether the question is about that topic. `hilo`: the thread of the chat already says so, and only what rules it out counts. */
export function toca(clave:string,text:string,antes:readonly string[]=[],hilo=false):boolean{
 const p=EVIDENCIA[clave],t=fold(text);if(!p)return true;
 if(p.no?.test(t))return false;
 const si=(x:string)=>p.de.test(x)&&(!p.y||p.y.test(x));
 return hilo||si(t)||t.split(' ').length<=9&&APUNTA.test(t)&&antes.slice(-2).some(x=>si(fold(x)));
}

const QUIENES:readonly Quien[]=[{sesion:false,profesional:false},{sesion:true,profesional:false},{sesion:true,profesional:true}],DOCS:readonly Documento[]=['cotizacion','cv','carta'];
let porTexto:Map<string,string[]>|null=null;
const inicio=(t:string)=>t.slice(0,70);
/** Which fixed answers a text is, by how it starts. Several keys may share one. */
export function clavesDe(r:AsistenteReply):string[]{
 if(!porTexto){
  porTexto=new Map();
  const pon=(clave:string,x:AsistenteReply)=>{if('text' in x&&x.text){const l=porTexto!.get(inicio(x.text))??[];if(!l.includes(clave))porTexto!.set(inicio(x.text),[...l,clave]);}};
  for(const clave of CLAVES_FIJAS){
   const [de,id]=[clave.slice(0,clave.indexOf(':')),clave.slice(clave.indexOf(':')+1)];
   for(const l of ['es','en'] as const){
    if(de==='fija')pon(clave,respuestaFija(id as TemaFijo|TemaDeCharla,l));
    if(de==='sitio')pon(clave,respuestaDelSitio(id as Exclude<TemaDelSitio,'negocio'>,l));
    for(const q of QUIENES){if(de==='lo')pon(clave,lo(id as Clave,l,q));if(de==='doc')for(const d of DOCS)pon(clave,delDocumento(d,id as DelDocumento,l,q));}
   }
  }
 }
 return 'text' in r&&r.text?porTexto.get(inicio(r.text))??[]:[];
}
/** The same, for an answer already made. One that is not fixed always passes. */
export const tocaRespuesta=(r:AsistenteReply,text:string,antes:readonly string[]=[],hilo=false):boolean=>{const c=clavesDe(r);return !c.length||c.some(x=>toca(x,text,antes,hilo));};
/** The fixed answer an action would give, by its key. null = it gives none. */
export function claveDeAccion(a:Accion):string|null{
 if(a.a==='fija')return a.tema==='guiada'?null:`fija:${a.tema}`;
 if(a.a==='sitio')return `sitio:${a.tema}`;
 if(a.a!=='tema')return null;
 const de=TEMAS.find(t=>t.id===a.id)?.de;return !de?null:'lo' in de?`lo:${de.lo}`:'sitio' in de?`sitio:${de.sitio}`:'doc' in de?`doc:${de.que}`:null;
}

// ---- Practical advice: neither a law nor something the profiles say
const TRATO='(?:arregl|repar|restaur|salv|fix|repair|restor|sav)\\w*',CAMBIO='(?:cambi|reempl|compr|bot[ao]|renov|sustitu|replac|buy|chang|swap|toss|throw|scrap|nuev|new|otr[oa]|another)\\w*';
const ARREGLO_O_CAMBIO=new RegExp(`\\b(?:${TRATO}|${CAMBIO})`),/** That is looking for a shop. */SE_COMPRA=/\b(?:(?:donde|quien|where|who) (?:\w+ ){0,3}(?:vend\w*|compr\w*|consig\w*|sell\w*|buy))\b/;
const CUAL_CONVIENE=new RegExp(`\\b${TRATO}\\b.{0,40}\\b(?:o|u|or|que|than|vs)\\b.{0,30}\\b${CAMBIO}|\\b${CAMBIO}\\b.{0,40}\\b(?:o|u|or|que|than|vs)\\b.{0,30}\\b${TRATO}`),CONVIENE=/\b(?:(?:me |le |nos )?(?:conviene|convendria|sale mejor|sirve mas)|vale la pena|worth (?:it|fix\w*|repair\w*|sav\w*)|mejor (?:compro|comprar|cambi\w*)|better (?:to|off) (?:buy\w*|replac\w*|fix\w*|repair\w*)|should (?:i|we) (?:just )?(?:replace|repair|fix|buy)|(?:hay que|toca|tengo que) cambiar(?:l[oa]s?)?|do (?:i|we) (?:have|need) to replace)\b/;
const TIENE_ARREGLO=/\b(?:tiene (?:arreglo|remedio|solucion)|se puede (?:arreglar|reparar|salvar|recuperar|rescatar)|(?:lo|la|los|las) (?:podran|pueden|puede) (?:arreglar|reparar|salvar)|can (?:it|they|this|that) (?:still |even )?be (?:fixed|repaired|saved|restored)|is (?:it|this) (?:fixable|repairable|salvageable)|beyond repair)\b/;
const YO_MISMO=/\b(?:(?:puedo|podria|podemos|se puede|sera que) .{0,30}\b(?:yo(?: mism[oa])?|uno mismo|nosotros mismos|por mi cuenta)|(?:hacer|limpiar|arreglar|cambiar|pintar|instalar)l[oa]s? yo|como l[oa]s? (?:hago|arreglo|limpio|cambio|pinto|instalo) yo|(?:can|could|should) (?:i|we) (?:just |simply |also |maybe )?(?:\w+ ){1,5}(?:myself|ourselves|on my own)|do it myself|diy)\b/;
const GRAVE=/\b(?:es (?:muy |algo )?(?:grave|peligros[oa]|serio)(?! (?:el|la|ese|esa|este|esta|en) (?:barrio|zona|lugar|calle|canton|residencial|pueblo)\b)|(?:puede|puedo|podemos|podra) esperar|(?:lo|la|los|las) (?:puedo|podemos) dejar asi|can (?:i|we) leave (?:it|them)|is (?:it|this|that) (?:serious|dangerous|bad)|can (?:it|this|i) wait|(?:is it|its) safe to (?:use|leave|keep)|(?:lo|la) puedo (?:seguir )?usa(?:r|ndo))\b/;
/** Health, animals, law and children are not «who does that work looks at it». */
const NO_ES_DE_ESO=/medic|salud|clinic|hospital|dent|odont|psic|psiq|terap|fisio|nutri|veterin|enferm|farmac|legal|abogad|notari|contab|cuido|ninera|kinder/i;
export type Consejo='cambiar'|'yo'|'grave';
/** «¿Lo cambio o se arregla?», «can I just clean it myself?». */
export function pideConsejo(text:string,que=''):Consejo|null{
 const t=fold(text),n=t.split(' ').length;if(n>18||NO_ES_DE_ESO.test(que)||/\b(?:contratacr|cuenta|account|perfil|profile|solicitud|request|resena|review|curricul\w*|cotizacion|registr\w*)\b/.test(t))return null;
 if(!SE_COMPRA.test(t)&&(CONVIENE.test(t)&&(n<=5||ARREGLO_O_CAMBIO.test(t))||TIENE_ARREGLO.test(t))||!SE_COMPRA.test(t)&&CUAL_CONVIENE.test(t)&&(/\?\s*$/.test(text)||/^(?:(?:y|and|pero|but|ok) )*(?:l[oa]s?|se|es|la|el|it|do|should|is|can)\b/.test(t)))return 'cambiar';
 return YO_MISMO.test(t)&&!/\b(?:busco|ocupo|necesito|quien|who|need)\b/.test(t)?'yo':(GRAVE.test(t)||/\?\s*$/.test(text)&&/\b(?:es|sigue siendo) (?:muy )?urgente\b|\bis (?:it|this) (?:still )?urgent\b/.test(t))&&!/\bcita\b/.test(t)?'grave':null;
}

// ---- Somebody asks for a code
const LO_PIDEN=/\b(?:(?:quiere|quieren|queria|ocupa|ocupan|necesita|necesitan) (?:\w+ ){0,4}(?:codigo|clave|contrasen\w*|pin)|(?:me|nos|le|les) (?:\w+ ){0,2}(?:pid(?:e|en|io|ieron)|pidiendo\w*|solicit\w+|exig\w+)|pidiendo(?:me|nos|le)|(?:quiere|quieren|que|q) (?:que |q )?(?:le|les) (?:de|pase|mande|envie|diga|lea|confirme)|(?:pide|piden|pidio|pidieron) (?:un |el |mi |ese |los )?(?:codigo|clave|contrasen\w*|pin)|(?:ask(?:s|ed|ing)|want(?:s|ed|ing)?|request(?:s|ed|ing)|need(?:s|ed)|telling|told|says?) (?:\w+ ){0,5}(?:code|password|pin|otp|token)|(?:send|give|read|share) (?:them|him|her|you) (?:the|my|a) (?:code|password|pin))\b/;
const DE_ALGUIEN=/\b(?:alguien|un[oa]? (?:tip[oa]|mae|senora?|muchach[oa]|numero|mensaje|perfil|persona|profesional|hombre|mujer|q|que)|dic\w+ (?:q |que )?(?:ser|es|son|era|trabaj\w*)|se hace pasar|de parte de|supuest\w*|me (?:llamaron|llamo|escribi\w*|lleg\w* un|mandaron|mando|contact\w*)|por (?:whatsapp|telefono|llamada|mensaje|sinpe|facebook)|whatsapp|wasap|sinpe|llamada|someone|somebody|some (?:guy|person|number)|a (?:guy|man|woman|person|message|text|call|pro|profile)|claim\w*|pretend\w*|says? (?:he|she|they|its|it is|hes|shes|theyre)|saying|called me|texted me|messaged me|got a|from (?:you|contratacr|your)|they|he|she|the (?:plumber|electrician|painter|guy|professional|pro|worker))\b/;
/** Nobody named, and nothing of signing up: «me están pidiendo un código». */
const ME_PIDEN=/\bme (?:estan )?(?:piden|pidieron|pidiendo|exigen)\b/;
/** The site itself asks for it when signing up, or it did not arrive. */
const DEL_REGISTRO=/\b(?:(?:la|esta) (?:pagina|app|pantalla)|el sitio|the (?:site|app|page|screen)|al (?:registr\w*|entrar|crear)|para (?:registr\w*|entrar|crear|verificar)|to (?:sign|log|register|verify)|when i (?:sign|log|register)|no me (?:ha )?lleg\w*|nunca (?:me )?lleg\w*|(?:didnt|doesnt|hasnt|never) (?:come|came|arriv\w*|get|got)|wi ?fi|porton|alarma|gate|descuento|discount|promo\w*|postal|zip|qr|barras|area|error|dress|building)\b/;
const LO_DIO=/\b(?:(?:ya |yo )?(?:se lo|se la|le|les) (?:di|mande|pase|dije|envie|dimos|dicte|lei)|(?:di|mande|pase|envie|dicte) (?:el|mi|la|ese) (?:codigo|clave|contrasen\w*|pin)|(?:i )?(?:already )?(?:gave|sent|told|read|shared) (?:it|them|him|her|the|my)\b(?: (?:it|the|my|code|password|pin|to|them|him|her))*)/;
const NO_LO_DIO=/\b(?:no|nunca|didnt|did not|havent|never|dont) (?:se l[oa]s? |les? )?(?:di\b|mande|pase|dije|envie|give|gave|given|send|sent|tell|told|share)/;
const USTEDES_PIDEN=/\b(?:ustedes|contratacr|contrata cr|you(?: guys)?) (?:me |le |les |nos |would |will |ever |do )*(?:pid\w*|solicit\w*|ask|asks|need|send|mandan?|envian?)\b/;
const estafaDicha=(d:string)=>/^(?:Puede ser una estafa|This may be a scam|Cambie ya su contraseña|Change your password now)/.test(d);
export function codigoPedido(text:string,antes:readonly string[],dichos:readonly string[]):'codigo_pedido'|'codigo_dado'|'codigo_no_dado'|'codigo_ayuda'|'codigo_sin_pedir'|null{
 const t=fold(text);if(t.split(' ').length>45)return null;
 const sigue=estafaDicha(dichos.findLast(d=>!/^(?:Con mucho gusto|You are welcome)/.test(d))??''),venia=sigue||antes.slice(-2).some(x=>CODIGO.test(fold(x))&&LO_PIDEN.test(fold(x)));
 if(NO_LO_DIO.test(t))return sigue||CODIGO.test(t)&&venia?'codigo_no_dado':null;
 if(LO_DIO.test(t)&&sigue&&!antes.slice(-2).some(x=>CODIGO.test(fold(x)))&&!CODIGO.test(t))return 'codigo_ayuda';
 if(LO_DIO.test(t)&&(venia||CODIGO.test(t)&&!DEL_REGISTRO.test(t)&&!/\b(?:wi ?fi|puerta|door)\b/.test(t)))return 'codigo_dado';
 if(/\b(?:codigos?|codes?)\b/.test(t)&&/\b(?:lleg\w*|recib\w*|got|received|getting|sent)\b/.test(t)&&/\b(?:(?:yo )?(?:no|nunca) (?:lo |los )?(?:pedi|solicite|he pedido)|sin (?:pedirlo|haberlo pedido)|(?:never|didnt|did not) (?:\w+ )?(?:ask\w*|request\w*))\b/.test(t))return 'codigo_sin_pedir';
 if(CODIGO.test(t)&&!DEL_REGISTRO.test(t)&&(LO_PIDEN.test(t)&&(DE_ALGUIEN.test(t)||ME_PIDEN.test(t)&&!antes.slice(-2).some(x=>/\b(?:registr|entrar|crear|sign|log|regist)/.test(fold(x))))||USTEDES_PIDEN.test(t)&&/\b(?:llam\w*|whatsapp|mensaj\w*|telefono|call|text|message|phone|cierto|verdad|normal|true|real|ever)\b/.test(t)))return 'codigo_pedido';
 // «Dice que es de ContrataCR y me pide un depósito»: whatever is asked for in our name.
 if(SECRETO.test(t)&&LO_PIDEN.test(t)&&/\b(?:dic\w+ (?:q |que )?(?:ser|es|son|era|trabaj\w*|viene\w*)|se hace\w* pasar|de parte de|says? (?:he|she|they|its|it is|hes|shes|theyre)|claim\w*|pretend\w*)\b.{0,24}\b(?:ustedes|contratacr|contrata cr|la pagina|you|your|the site|the app|soporte|support)\b|\b(?:alguien|un[oa]?(?: \w+)?|someone|somebody|a (?:guy|man|woman|person)) (?:de|from|with) (?:ustedes|contratacr|contrata cr|la pagina|soporte|la app|the site|the app|support|here)\b/.test(t))return 'codigo_pedido';
 return null;
}

/** [the question, what was answered just before (null = any), what makes it another thing, its answer; `?` = only with no list on screen]. */
const BUSCA=/\b(?:busco|ocupo (?:un|una|alguien|quien)|necesito (?:un|una|alguien|quien)|looking for|i need (?:a|an|someone))\b/;
const PROPIAS:readonly [RegExp,RegExp|null,RegExp|null,string][]=[
 [/\b(?:costos?|cobros?|cargos?|costs?|fees?|charges?) (?:\w+ )?(?:escondid\w*|ocult\w*|hidden|extra\w*)|\bhidden (?:costs?|fees?|charges?)\b|\bletra (?:pequena|chiquita|menuda)\b|\bfine print\b|\b(?:is there a|whats the) catch\b|\bcual es (?:el truco|la trampa)\b/,null,BUSCA,'?sitio:sin_costo_oculto'],
 [/\b(?:pag\w*|pay\w*|cobr\w*|charged?|gratis|free)\b.*\b(?:nada|nothing|tampoco|either|tambien|too|also|igual)\b/,/^(?:No hay costos escondidos|There are no hidden|Buscar, contactar, publicar|Searching, contacting)/,null,'fija:ccr_costo'],
 [/\b(?:solicitud|request)\b.{0,20}\b(?:expir\w*|vencio|se vencio|caduc\w*|se cerro sola|closed (?:by itself|on its own))\b/,null,/\b(?:cuanto|how long|cuando|when)\b/,'sitio:duracion'],
 [/^(?:y |and )?(?:por que|why)$/,/30 días sin movimiento|30 days with no activity/,null,'sitio:duracion'],
 [/\b(?:donde|como|where|how) (?:\w+ ){0,3}(?:veo|ver|estan|salen|se si|miro|see|are|find|know if) .{0,14}\b(?:propuestas?|ofertas|proposals?|(?:vieron|leyeron|han visto|saw|seen) (?:mi|la|my) (?:solicitud|request))\b|\b(?:vieron|leyeron|han visto|has seen) (?:mi|my) (?:solicitud|request)\b/,null,/\b(?:mando|envio|hago|send|make)\b/,'lo:ver_solicitud'],
 [/^(?:(?:y|and|ok) )*(?:como|how) (?:do i |can i )?(?:escojo|elijo|acepto|escoger|elegir|choose|pick|accept) (?:un[oa]?|la|al?|one|it|the)\b/,/Mis solicitudes|My requests/,null,'sitio:elegir'],
 [/\b(?:los|las|the) (?:otros|otras|demas|others|other ones|rest)\b.{0,16}\b(?:dig\w*|avis\w*|aviso|tell|say)\b|\b(?:tell|say to|let) (?:the )?(?:others|other ones|rest)\b/,/Mis solicitudes|My requests/,null,'sitio:avisar_demas'],
 [/^(?:y |and )?(?:cuanto (?:cuesta|vale|cobran|es)|cuesta algo|es gratis|tiene costo|cobran|is it free|does it cost\b.*|how much(?: is it| does it cost)?)$/,/^(?:Los empleos se publican|Jobs are posted|Publique una solicitud: usted|Post a request: you|Las promociones se publican|Promotions are posted|El currículum se hace|Resumes are made)/,null,'fija:ccr_costo'],
 [/\b(?:curricul\w*|cv|resume|hoja de vida)\b/,null,/\b(?:hac\w+|haga|make|write|mand\w*|send|descarg\w*|download)\b|^(?!.*(?:\b(?:quien|who) (?:lo |la |can |puede )*(?:ve|ver|see|sees)\b|\bno quiero que\b|\bdont want\b|\b(?:es|is) (?:privad\w*|private|public\w*)\b))/,'lo:cv_privado'],
 [/^(?:(?:y|and) )?(?:mi|my|el|the) (?:numero|telefono|celular|whatsapp|nombre|foto|phone(?: number)?|number|name|photo|picture)$/,/Cambiar correo|Change email|Cuenta y seguridad|Account (?:&|and) security|Datos básicos/,null,'lo:cambiar_datos'],
 [/\b(?:me )?(?:trat(?:o|aron)|hablo|contesto) (?:\w+ )?(?:mal|feo|horrible)\b|\b(?:fue|was|were) (?:muy |very |super |so |really )?(?:groser[oa]|irrespetuos[oa]|rude|disrespectful|insulting)\b|\bme (?:insulto|falto el respeto|grito)\b/,null,/\b(?:restaurante|medico|abogad\w*|jef[ea]|boss)\b/,'?sitio:reportar'],
 [/^(?:(?:y|and|ok) )*(?:donde|como|where|how) (?:\w+ )?(?:lo |la )?(?:digo|reporto|pongo|denuncio|report|say)(?: (?:it|that|them))?$/,/"Reportar"|"Report"/,null,'lo:reclamo_quien'],
 [/\b(?:se (?:da cuenta|entera|dara cuenta|enteraria)|(?:sabe|sabra|saben) quien|(?:will|would|do|does|can) (?:he|she|they|the \w+) (?:know|find out|be told))\b/,/"Reportar"|"Report"/,null,'sitio:reportar'],
 [/\b(?:delete|remove|borr\w*|elimin\w*|quit\w*)\b.{0,14}\b(?:reviews?|resenas?)\b.{0,12}\b(?:i (?:wrote|left|made|posted)|(?:que )?(?:le )?(?:escribi|deje|puse|hice))\b/,null,null,'lo:resena_borrar'],
 [/\b(?:edit\w*|chang\w*|cambi\w*)\b.{0,14}\b(?:reviews?|resenas?)\b.{0,12}\b(?:i (?:wrote|left|made|posted)|(?:que )?(?:escribi|deje|puse|hice))\b/,null,null,'sitio:resena_editar'],
 [/\b(?:see|know|saben?|ven?|sale|show\w*)\b.{0,14}\b(?:it was me|its me|que fui yo|mi nombre|my name|quien fue)\b/,/Reseñas|[Rr]eviews|reseñas/,null,'sitio:resena_nombre'],
 [/\b(?:log|sign) ?out\b|\b(?:cerrar|cierro|cerrarla|salir de|salgo de) (?:la |mi )?sesion\b/,null,/\b(?:borr\w*|elimin\w*|delete)\b/,'lo:salir'],
 [/\b(?:dos|2|varias|two|several|duplicad\w*|duplicate) (?:cuentas|perfiles|accounts|profiles)\b|\b(?:cuenta|perfil|account|profile)\b.{0,24}\b(?:fallecio|murio|difunt\w*|passed away|died|deceased)\b/,null,/\b(?:puedo|can i|contador\w*|facebook|instagram)\b/,'lo:otra_cuenta'],
 [/\b(?:pid\w*|quier\w*|exig\w*|cobr\w*|(?:me|nos) dic\w*|asks?|asking|asked|wants?|wanted|says?|demand\w*)\b.{0,24}\b(?:pag\w*|pay\w*|adelant\w*|deposit\w*|plata|money)\b.{0,20}\b(?:antes|adelantad\w*|por adelantado|todo|before|up ?front|in advance|first)\b/,null,BUSCA,'?lo:adelantado'],
 [/^(?:(?:y|and|but) )*(?:es|is (?:that|it|this)|eso es) (?:normal|comun|correcto|legit|ok|okay|usual)\b/,/^(?:Eso lo acuerda directamente con quien|You agree that directly)/,null,'lo:adelantado'],
 [/\b(?:solicitud|request)\b.{0,16}\b(?:la ve\w*|la puede ver|es public\w*|(?:is it |be )?(?:public|private|visible|seen))\b|\b(?:quien|cualquiera|todos|who|anyone|everyone) .{0,14}(?:ve|ver|see) (?:la|mi|my|the) (?:solicitud|request)\b/,null,/\b(?:nadie|ningun\w*|no one|nobody|no (?:la|se) ve)\b/,'sitio:quien_la_ve'],
 [/\b(?:cuanto|costo|precio|how much|cost|price)\b.{0,20}\b(?:anunci\w*|advertis\w*|publicar\w*|registrar\w*|listing|list my|inscribir\w*)\b.{0,24}\b(?:aqui|here|contratacr|esta pagina|este sitio|this (?:site|app)|mi (?:negocio|empresa|perfil))\b/,null,null,'fija:ccr_costo'],
 [/^(?:y |and )?(?:cuanto (?:dura|tiempo)|hasta cuando|how long)\b/,/^(?:Los empleos se publican|Jobs are posted|Buscar, contactar, publicar|Searching, contacting)/,null,'?fija:ccr_sin_dato'],
 [/\bse me (?:fue|perdio|borro) (?:la |mi )?(?:clave|contrasen\w*)\b/,null,/\b(?:wi ?fi|banco|alarma|caja fuerte|porton|celular|telefono|compu\w*|instagram|facebook|gmail|lleg\w*)\b/,'lo:clave'],
 [/^(?:y |and |but |pero )*(?:si |if |what if )?(?:nadie|ninguno|no one|nobody|none) (?:me |de ellos |of them )?(?:respond\w*|contest\w*|escrib\w*|ofert\w*|answers?|replies|reply|responds?|writes?)\b/,/solicitud|request|^Queda publicada|^It stays up/,null,'?fija:sin_respuesta'],
 [/\b(?:(?:puedo|podria|se puede) volver a (?:poner|subir|publicar|abrir|activar)(?:la|lo)?|la (?:puedo )?(?:volver|vuelvo) a (?:poner|subir|publicar|abrir|activar)|put it back|post it again|bring it back|reopen it)\b.*$/,/solicitud|request|^Queda publicada|^It stays up/,/\b(?:foto|photo|resena|review|empleo|job|otra|another|vari[oa]s)\b/,'sitio:republicar'],
 [/^(?:y |and |ok |entonces |so |then )*(?:ahora )?(?:que (?:hago|puedo hacer)|what (?:do|can|should) i do)(?: (?:ahora|now|entonces|then))?$/,/OIJ/,null,'lo:reclamo_quien'],
 [/^(?:(?:y|and) )?(?:se )?(?:puedo|puede|can i|could i|do i|aceptan|do they take|do you take) (?:pagar(?:les?)?|pay)?(?: them)? ?(?:con |with |by |en |in |using )?(?:una |a |la |my )?(?:tarjeta|card|credit card|sinpe|efectivo|cash|dolares|dollars|usd|colones)\b/,null,/\b(?:quien|donde|restaurante\w*|hotel\w*|soda|where|who)\b/,'?sitio:pago'],
 [/^(?:do (?:they|the (?:pros?|professionals|workers|people)|you(?: guys)?) speak|hablan|alguien habla|does anyone speak) (?:english|ingles)\b/,null,null,'?sitio:sin_espanol'],
 [/\b(?:mi|nuestro|my|our) (?:negocio|local|empresa|tienda|taller|restaurante|soda|business|shop|store)\b.{0,30}\b(?:horario|telefono|direccion|nombre|datos|fotos?|hours|phone|address|name|info)\b.{0,16}\b(?:mal[oa]?s?|equivocad\w*|viej\w*|incorrect\w*|wrong|outdated|old)\b/,null,null,'lo:negocio_mio'],
 [/\bno (?:soy|es) (?:el |la |mi )?(?:duen[oa]|negocio|local)\b.*\b(?:avisar|decir\w*|reportar|corregir|quiero)\b|\b(?:im |i am )?not the owner\b/,/Mi negocio|My business|Sugerir un cambio|Suggest an edit|reclamar|claim/,null,'lo:negocio_ajeno'],
 [/\b(?:pas(?:ar|o)|mover|transferir|move|transfer|switch)\b.{0,12}\b(?:cuenta|account)\b.{0,24}\b(?:telefono|cel\w*|phone|aparato|device|compu\w*)\b/,null,null,'lo:aparato_nuevo'],
 [/\b(?:seguro|confiable|safe|ok|necesario|obligatorio)\b.{0,16}\b(?:meter|poner|subir|dar|escribir|give|upload|enter|put|share|giving)\b.{0,16}\b(?:cedula|dimex|identificacion|pasaporte|id|passport)\b/,null,/\b(?:alguien|un[oa]? (?:mae|tip[oa]|senor)|me pid\w*|someone|they|he|she)\b/,'?fija:ccr_datos'],
 [/^(?:y |and )?(?:me )?(?:piden|exigen|ocupo|necesito|do i need|do you (?:ask for|require)|se ocupa) (?:algun |un |una |el |tener |a |any )*(?:titulos?|licencias?|certificad\w*|diplomas?|degrees?|licen[cs]e|certificat\w*)\b/,/Ofrezco servicios|I offer services|registrar su negocio|listing your business/,null,'lo:revisamos'],
 [/^(?:y |and )?(?:ustedes |do you |you )?(?:revisan|verifican|comprueban|investigan|check|verify|vet|screen) (?:bien )?(?:quien(?:es)?|la identidad|a (?:la gente|las personas|los)|who|the (?:people|pros?|professionals|workers)|people|them|identity)\b/,null,null,'lo:revisamos'],
 [/^(?:and |but )?can i (?:use|open|see) (?:this|it|contratacr|the (?:site|app))\b.{0,12}\b(?:on|from|in) (?:my |a |another )?(?:laptop|computer|phone|tablet|ipad|pc|mac)\b|^(?:y )?(?:lo |la |esto )?(?:puedo|se puede) (?:usar(?:lo|la)?|abrir(?:lo|la)?|ver(?:lo|la)?) (?:esto )?(?:en|desde) (?:mi |la |el |una |otr[oa] )*(?:compu\w*|laptop|tablet|telefono|cel\w*)\b/,null,null,'?sitio:otro_aparato'],
];
/** What has a better answer than the one its loose words would get. Read before the rules. null = nothing of this. */
export function mejorTema(text:string,o:{dichos:readonly string[];antes:readonly string[];memoria:Memoria|null;quien:Quien;ctx:Pick<ToolContext,'locale'|'user'>;path?:string}):AsistenteReply|null{
 const {dichos,antes,memoria,quien,ctx}=o,l=ctx.locale,t=fold(text),n=t.split(' ').length,ultima=dichos.at(-1)??'';if(!t)return null;
 const da=(c:Clave)=>lo(c,l,quien),de=(x:string):AsistenteReply=>{const [a,b]=x.split(':') as [string,string];return a==='fija'?respuestaFija(b as TemaFijo|TemaDeCharla,l):a==='sitio'?respuestaDelSitio(b as Exclude<TemaDelSitio,'negocio'>,l):da(b as Clave);},codigo=codigoPedido(text,antes,dichos);
 if(codigo){const r=da(codigo);return ultima===r.text?da('codigo_ayuda'):r;}
 if(estafaDicha(ultima)&&n<=9&&/\b(?:que (?:hago|puedo hacer)|y (?:ahora|si ya)|what (?:do|should|can) i(?: do)?|what now|now what)\b/.test(t))return da(/^(?:Puede|This)/.test(ultima)&&/\bya\b|\balready\b/.test(t)?'codigo_dado':ultima.startsWith(da('codigo_dado').text.slice(0,20))?'codigo_ayuda':'codigo_dado');
 if(n>18)return null;
 // Whoever looks for one who does it is searching.
 const busca=/\b(?:busco|ocupo|necesito|quien (?:hace|haga)|alguien que|looking for|need (?:a|an|someone)|find me|i want someone)\b/.test(t);
 if(!busca&&/\b(?:antecedentes|hoja de delincuencia|background[ -]?check\w*|criminal records?)\b/.test(t)&&/\b(?:ustedes|contratacr|you|revis\w*|verific\w*|pid\w*|do|does|are|tienen?|check|estos|ellos|they|people|gente|profesional\w*|pros?)\b/.test(t)&&!/\b(?:donde saco|sacar|tramit\w*|my own|mi hoja)\b/.test(t))return da('revisamos');
 // Said another way, or said back: each one by its parts. The thread of the site has priority over a search with the same words.
 for(const [r,tras,no,que] of PROPIAS){if(n<=16&&r.test(t)&&(!tras||tras.test(ultima))&&!no?.test(t)&&!(memoria?.items.length&&que.startsWith('?')))return de(que.replace('?',''));}
 const NUMERO='(?:telefono|numero|cel(?:ular)?|whatsapp|phone(?: number)?|number)',QUITO='(?:quit\\w*|borr\\w*|elimin\\w*|sac(?:ar|o|en)|ocult\\w*|escond\\w*|delet\\w*|remov\\w*|hide|hiding|erase|take)';
 if(!busca&&new RegExp(`\\b${QUITO} (?:\\w+ ){0,3}${NUMERO}\\b|\\b${NUMERO}\\b.{0,24}\\b(?:no (?:salga|aparezca|se vea)|not (?:show|appear)|${QUITO})\\b`).test(t)&&/\b(?:mi|my)\b/.test(t)&&/\b(?:perfil|profile|pagina|page|publico|public|aqui|here|contratacr|app|sitio|site|cuenta|account)\b/.test(t)&&!/\b(?:otra persona|google|facebook|instagram)\b/.test(t))return da('quitar_telefono');
 if(ultima&&ultima===da('quitar_telefono').text&&toca('lo:siguen_escribiendo',text)&&/\b(?:me|podran|pueden|able|still|igual|sigue\w*|people|gente|clientes?|clients?|customers?)\b/.test(t))return da('siguen_escribiendo');
 // «Pero mi cuenta sigue, ¿verdad?», after taking the request down.
 if(n<=12&&/\b(?:cuenta|account|perfil|profile)\b/.test(t)&&/\b(?:sigue|queda|mantiene|conserv\w*|no se borra|se borra|pierdo|still|stays?|keep|lose|deleted?)\b/.test(t)&&/Cerrar solicitud"|Close request"/.test(ultima)&&!/\b(?:quiero|want|como|how)\b/.test(t))return da('cuenta_sigue');
 // Posted already, and with something wrong in it.
 if(n<=18&&!busca&&/\b(?:(?:ya )?(?:publique|puse|subi|hice)|(?:i )?(?:already )?(?:posted|published|submitted))\b/.test(t)&&/\b(?:me equivoque|equivocad[oa]|mal (?:la|el)|(?:puse|escogi|elegi) mal|wrong|by mistake|made a mistake|typo|se me olvido|me falto|forgot)\b/.test(t)&&/\b(?:solicitud|request|post|algo|something|publique|posted)\b/.test(t)&&!/\b(?:empleo|vacante|job|promocion|promotion|resena|review|cotizacion|quote|curricul\w*|resume|carta|letter|numero|telefono|phone|correo|e ?mail|facebook|marketplace)\b/.test(t))return respuestaDelSitio('editar_solicitud',l);
 // «No me salen», after where they are kept.
 if(n<=10&&/\b(?:(?:otr[oa]|other|another) (?:telefono|cel\w*|compu\w*|aparato|dispositivo|phone|computer|device|laptop)|no (?:me |los |las )?(?:sale[n]?|aparece[n]?|esta[n]?|veo|encuentro)|not (?:there|showing)|(?:cant|dont) (?:see|find)|empty|vacio)\b/.test(t)&&/Mis favoritos|My favou?rites|Saved/.test(ultima)&&!busca)return respuestaDelSitio('otro_aparato',l);
 // «¿Cómo mando mis datos?», with jobs on screen: to one of them.
 if(memoria?.tool==='buscar_empleos'&&n<=14&&/\b(?:como|donde|a quien|a donde|puedo|how|where|who|can i|do i)\b/.test(t)&&/\b(?:mand\w*|envi\w*|aplic\w*|apunt\w*|postul\w*|inscrib\w*|apply|applying|send|submit)\b/.test(t)&&!/\b(?:pdf|hacer|haga|make|write|escribir|still|todavia|aunque|without|sin|if|dont|no tengo)\b/.test(t))return laHerramienta('postularme',ctx,{},o.path??'');
 return null;
}
/** «¿Quién arregla sombrillas?», «who sharpens knives»: work for somebody, listed here or not. */
export const pideOficio=(text:string)=>/\b(?:quien(?:es)?|alguien que|donde) (?:\w+ ){0,2}?(?:arregl|repar|afil|hac(?:e|en)\b|hag|instal|limpi|pint|mont|cort|cos[ea]|lav|restaur|sold|tapiz|afin)\w*|\b(?:who|anyone|someone|somebody|where) (?:\w+ ){0,3}?(?:sharpen|fix|repair|make|build|clean|install|restor|weld|sew|tune|paint)\w*/.test(fold(text));
/** «¿Dónde veo trabajos de bodega?»: the openings, and of what. '' = any. null = it is not that. */
export function pideEmpleos(text:string):string|null{
 const t=fold(text),m=/^(?:(?:y|despues|luego|entonces|ok|hola) )*(?:(?:donde|como) (?:\w+ ){0,2}?(?:veo|ver|busco|buscar|hay|encuentro|encontrar|salen|estan|aparecen|miro|consigo)(?: (?:mas|los|las|unos|otros))? (?:trabajos?|empleos?|vacantes?|bretes?)|(?:empleos?|vacantes?|bretes?))(?: (?:de|como|para) ([a-z ]{3,40}))?$/.exec(t);
 if(!m||/\b(?:mis?|publi\w*|pon\w*|anteriores|hechos|fotos?|quien\w*|ustedes|solicitud\w*)\b/.test(t))return null;
 return (m[1]??'').trim();
}
/** «¿El primero es bueno?», «is the second one any good?». */
export const preguntaSiEsBueno=(text:string)=>{const t=fold(text);return t.split(' ').length<=12&&/\b(?:es|son|sera|is|are|que tan|how) (?:\w+ ){0,5}?(?:buen[oa]s?|good|confiables?|reliable|recomendad[oa]s?|recommended|de confianza|trustworthy|legit)\b/.test(t)&&!certezaDe(text);};
