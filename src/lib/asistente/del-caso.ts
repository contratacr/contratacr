import {fold} from '@/lib/asistente/flujos/leer';
import {lugarEnFrase} from '@/lib/asistente/tools/buscar/entender';
import {certezaDe,objetivoDe} from '@/lib/asistente/objetivo';

/** ROUND 62. Five matters that took the wrong way because one word of theirs is also a trade: damp on a wall, something to study, a worker who
 *  broke something, how whoever offers gets found, and «now find me one». Each lasts while they keep asking about it. Rules only; never a price,
 *  a length or a date that nobody gave. */
type L='es'|'en';
type Contexto={antes:readonly string[];dichos:readonly string[];lista:{que:string;hay:boolean}|null;documento:boolean;/** The place said in this message, and its words. */lugar:string;frase:string;ofrece:boolean;l:L};
type Respuesta={caso:string;texto?:string;que?:string;lugar?:string;/** Search it now. */lista?:boolean;/** The id of a checked answer. */verificada?:string;copia?:'zonaDeQuienOfrece';registro?:boolean;herramienta?:string};
export type DelCaso=Respuesta|{caso:string;di:string};
const f=(x:string)=>fold(x).replace(/['’]/g,'').replace(/[^a-z0-9ñ ]+/g,' ').replace(/\s+/g,' ').trim();

// ---- Damp. The facts are of the guide of the EPA (epa.gov/mold, read on 2026-12-26).
const MOHO=/\b(?:moho|mold|mould|mildew)\b|\b(?:hongos?|humedad|manchas? negras?|damp|black (?:spots?|stains?))\b(?=.*\b(?:pared\w*|techo|cielo|cuarto|bano|closet|casa|sala|cocina|esquina|walls?|ceiling|bath\w*|bedroom|room|closet|basement|house|shower)\b)/;
const NO_MOHO=/\b(?:(?:las|mis|sus|de) unas|pies?|piel|comida|pan|queso|perr[oa]|gat[oa]|carro|toenails?|nails?|skin|foot|feet|food|bread|cheese|dog|cat|car|quien|who|busco|necesito|ocupo|i need|looking for|cuanto|how much|empresa|company|remov\w*|limpieza de|impermeabiliz\w*)\b/;
const PELIGRO=/\b(?:peligros\w*|dangerous|danger|harmful|toxic\w*|hace dano|dan(?:a|ino)|enferm\w*|sick|alergi\w*|allerg\w*|(?:is it|es) (?:bad|safe|malo)|asma|asthma)\b/,CLORO=/\b(?:cloro|bleach|vinagre|vinegar|como (?:se |lo |la )?(?:quit\w*|limpi\w*)|se quita|how (?:do|can) i (?:clean|remove|get rid)|clean it)\b/,VUELVE=/\b(?:vuelve\w*|sale otra vez|siempre sale|comes? back|came back|keeps? coming|returns?)\b/,CAUSA=/\b(?:sera|es por|huele|smells?|is it (?:from|the)|por que|why|que lo causa|what causes)\b/;
const SI=/^(?:si|yes|yeah|sure|claro|dale|ok|okay|por favor|please)(?: (?:si|please|por favor|gracias|thanks|busquelo|busqueme|claro|dale))*$/;
const QUIEN=/\b(?:quien|who|a quien|alguien|someone|busqueme|consigame|find me)\b/;
const DE_MOHO:Record<'abre'|'peligro'|'cloro'|'vuelve'|'causa',Record<L,string>>={
 abre:{es:'Suele salir por humedad: una fuga, una filtración o poca ventilación. Si la mancha mide menos de un metro cuadrado, por lo general la puede limpiar usted con agua y detergente, y secar bien. Lo importante es corregir la humedad; si no, vuelve a salir. ¿Quiere que le busque quién la revise?',en:'It usually comes from damp: a leak, water getting in or poor ventilation. If it covers less than about 10 square feet, you can usually clean it yourself with detergent and water, and dry it well. What matters is fixing the damp, or it comes back. Do you want me to find someone to check it?'},
 peligro:{es:'Puede dar alergias y empeorar el asma, así que no lo deje avanzar. Mantenga ventilado, no lo raspe en seco y use guantes y mascarilla al limpiarlo. Si alguien en la casa tiene síntomas, consulte a un médico. ¿Quiere que le busque quién revise la humedad?',en:'It can cause allergies and make asthma worse, so do not let it spread. Keep the room ventilated, do not scrape it dry, and wear gloves and a mask to clean it. If someone at home has symptoms, ask a doctor. Do you want me to find someone to check the damp?'},
 cloro:{es:'No hace falta cloro: en superficies duras sirven el agua y el detergente, y secar bien. Use guantes y mascarilla. Si usa cloro, nunca lo mezcle con amoníaco ni con otros limpiadores, porque suelta gases tóxicos. Y si no se corrige la humedad, vuelve a salir.',en:'Bleach is not needed: on hard surfaces, detergent and water work, and then dry it well. Wear gloves and a mask. If you use bleach, never mix it with ammonia or other cleaners, because it gives off toxic fumes. And if the damp is not fixed, it comes back.'},
 vuelve:{es:'Si vuelve, la humedad sigue ahí: limpiar solo quita la mancha. Hay que encontrar de dónde viene el agua, por ejemplo un tubo, el techo o la pared de afuera. ¿Quiere que le busque quién lo revise?',en:'If it comes back, the damp is still there: cleaning only takes the stain away. The source of the water has to be found, for example a pipe, the roof or the outside wall. Do you want me to find someone to check it?'},
 causa:{es:'Lo más común es que sea humedad, pero lo confirma quien lo revise. Fíjese si hay un tubo, un baño o una pared exterior de ese lado, y si empeora cuando llueve. ¿Quiere que le busque quién lo revise?',en:'Damp is the most common reason, but whoever checks it has to confirm it. See whether there is a pipe, a bathroom or an outside wall on that side, and whether it gets worse when it rains. Do you want me to find someone to check it?'},
};

// ---- Something to study: not the professionals of that trade.
const PARIENTE='(?:mi|my) (?:\\w+ )?(?:hij[oa]|sobrin[oa]|niet[oa]|herman[oa]|espos[oa]|novi[oa]|son|daughter|nephew|niece|grandson|granddaughter|brother|sister|kid|wife|husband)';
const ESTUDIA=new RegExp(`\\b(?:(?:quiere|quiero|quisiera|le gustaria|me gustaria|piensa|va a|wants? to|would like to|id like to) (?:estudiar|sacar la carrera de|study|major in)|${PARIENTE} (?:\\w+ )?(?:quiere ser|wants to (?:be|become)))\\b(?! (?:ingles|frances|idiomas|matematicas?|guitarra|piano|para|with|con|for|mas|better|english|spanish|math|un examen))`);
const DURA=/\b(?:cuanto (?:tiempo )?(?:dura|es|tarda)|cuantos anos|how long|how many years)\b/,PAGA=/\b(?:becas?|scholarships?|financial aid|no (?:puede|puedo|podemos|tiene|tengo) (?:para )?(?:pagar\w*|plata|dinero|con que)|(?:cant|cannot|couldnt) (?:afford|pay)|cuanto (?:cuesta|cobran|vale)|how much)\b/,DONDE=/\b(?:donde|adonde|where|(?:hay|is there|are there|any) (?:\w+ )?(?:escuelas?|universidad\w*|schools?|colleges?|universit\w*|centros?)|schools?|universidad\w*)\b/;
const DE_ESTUDIO:Record<'abre'|'dura'|'paga',Record<L,string>>={
 abre:{es:'Puedo mostrarle centros educativos. Llame y pregunte si dan esa carrera, si está autorizada, cuánto dura y qué piden para entrar. ¿En qué provincia o cantón?',en:'I can show you schools. Call and ask whether they teach that, whether the program is authorized, how long it takes and what they ask for to get in. In which province or canton?'},
 dura:{es:'Depende del centro y del título, así que no le doy un número que no es. Pregunte cuánto dura con las prácticas incluidas y si hay horario de noche. ¿En qué provincia o cantón le muestro centros educativos?',en:'It depends on the school and on the degree or license, so I do not want to give you a wrong number. Ask how long it takes with the practice included, and whether there are evening classes. In which province or canton should I show you schools?'},
 paga:{es:'Pregunte en cada centro por becas y por pagos en partes. La Universidad de Costa Rica, por ejemplo, tiene una beca según la situación económica de la familia, y CONAPE da préstamos para estudiar. Los requisitos cambian, así que confírmelos con ellos.',en:'Ask each school about scholarships and paying in installments. The University of Costa Rica, for example, has a scholarship based on family income, and CONAPE gives loans to study. The requirements change, so confirm them there.'},
};

// ---- Put out of the home they rent. What the law says is for a lawyer; what to keep and who to call is not.
const CASERO='(?:landlord|landlady|casero|casera|duen[oa](?: de (?:la casa|la casa donde alquilo|el apartamento|del apartamento))?|arrendador|arrendadora)';
const SACAN=new RegExp(`\\b${CASERO}\\b.*\\b(?:wants? (?:me|us) out|kick\\w* (?:me|us) out|evict\\w*|(?:told|asked|telling|asking) (?:me|us) to (?:leave|move out)|(?:me|nos) (?:quiere|esta|va a) (?:sacar|sacando|echar|echando|desalojar)|(?:me|nos) (?:saca|echa|desaloja|pidio (?:la casa|el apartamento|que (?:me vaya|desocupe|salga)))|quiere que (?:me vaya|nos vayamos|desocupe|salga))\\b|\\b(?:im being evicted|me (?:quieren|van a|estan) (?:desalojar|desalojando|sacar de la casa|sacando de la casa))\\b`);
const PERMITE=/\b(?:(?:is (?:that|it|this)|es|eso es) (?:allowed|legal|permitido)|(?:can|could) (?:he|she|they) (?:do|legally)|(?:lo |eso )?(?:puede|pueden) hacer(?:lo)?|tiene derecho|se puede)\b/,SIN_PAPEL=/\b(?:(?:never|didnt|did not|no|nunca) (?:\w+ ){0,2}(?:sign\w*|firm\w*)|(?:no|sin|without|dont have) (?:\w+ ){0,3}(?:contrato|contract|lease))\b/,LLEVAR=/\b(?:(?:what|que|cuales) (?:\w+ ){0,4}(?:bring|take|llevo|llevar\w*|papeles|documents))\b/;
const DE_DESALOJO:Record<'abre'|'permite'|'papel',Record<L,string>>={
 abre:{es:'Si se puede o no, y con cuánto plazo, se lo tiene que decir un abogado: depende de su caso. Mientras tanto no firme nada que no entienda, pida por escrito lo que le están diciendo y guarde los recibos de pago y los mensajes. ¿En qué provincia o cantón le busco un abogado?',en:'Whether that is allowed, and with how much notice, is for a lawyer to say: it depends on your case. In the meantime do not sign anything you do not understand, ask for what they are telling you in writing, and keep the payment receipts and the messages. In which province or canton should I look for a lawyer?'},
 permite:{es:'Eso se lo tiene que confirmar un abogado con los detalles de su caso; yo no se lo puedo asegurar. No se vaya ni firme nada solo porque se lo pidieron, y consulte hoy mismo. ¿En qué provincia o cantón le busco uno?',en:'A lawyer has to confirm that with the details of your case; I cannot say for sure. Do not leave or sign anything only because they asked, and get advice today. In which province or canton should I look for one?'},
 papel:{es:'Dígaselo así al abogado. Aunque no haya contrato firmado, junte lo que muestre que usted alquila ahí: recibos, transferencias, mensajes y desde cuándo vive ahí. Él le dice qué vale en su caso.',en:'Tell the lawyer just that. Even with no signed contract, gather what shows that you rent there: receipts, transfers, messages and since when you live there. The lawyer will tell you what counts in your case.'},
};

// ---- A worker who broke something at home.
const TRABAJA='(?:cleaner|cleaning lady|housekeeper|maid|nanny|babysitter|gardener|plumber|painter|electrician|contractor|handyman|movers?|muchacha|empleada|senora que limpia|ninera|jardinero|fontanero|plomero|pintor|electricista|albanil|contratista|los de la mudanza)';
const ROMPIO=new RegExp(`\\b${TRABAJA}\\b(?: \\w+){0,3} (?:broke|damaged|scratched|cracked|stained|ruined|rompio|quebro|dano|rayo|mancho|rompieron|quebraron|danaron)\\b|\\b(?:rompio|quebro|dano|mancho) .*\\b${TRABAJA}\\b`),OTRA_COSA=/\b(?:escrib\w*|mensaje|write|message|text|busco|busque\w*|otr[oa]|another|someone else|reparar|arregl\w*|repair|fix|resena|review)\b/;
const DEBE_PAGAR=/\b(?:should (?:she|he|they)|(?:does|do) (?:she|he|they) have to|who pays|(?:tiene|tienen|deberia|debe) que? ?pagar\w*|debe pagar\w*|quien paga|le cobro|se lo cobro|charge (?:her|him|them))\b/,COMO_DECIR=/\b(?:how (?:do|should|can) i (?:bring it up|tell|say|talk|ask)|what (?:do|should) i (?:say|tell)|como (?:se )?(?:lo |le )?(?:digo|hablo|menciono|toco)|que le digo)\b/;
const DE_DANO:Record<'abre'|'paga'|'decir',Record<L,string>>={
 abre:{es:'Qué pena. Tome una foto hoy y pregúntele con calma qué pasó, antes de hablar de plata. Si trabaja con una empresa, avise también ahí: puede que respondan por los daños.',en:'I am sorry. Take a photo today and ask calmly what happened, before talking about money. If they work for a company, tell the company too: it may cover damage.'},
 paga:{es:'Eso no lo puedo decidir yo: depende de cómo pasó y de lo que hayan acordado. Un accidente pequeño a veces se deja pasar o se divide; si valía bastante, muestre cuánto cuesta reponerlo y pónganse de acuerdo. No se lo rebaje del pago sin hablarlo antes.',en:'I cannot decide that: it depends on how it happened and on what you agreed. A small accident is sometimes let go or split; if it was worth a lot, show what it costs to replace and agree on it together. Do not take it out of their pay without talking first.'},
 decir:{es:'En privado y sin acusar. Puede decirle:\n"Vi que se rompió algo y quería preguntarle qué pasó. ¿Cómo lo podemos resolver?"\nDespués escuche, y dejen por mensaje lo que acuerden.',en:'In private and without accusing. You can say:\n"I saw that something got broken and I wanted to ask you what happened. How can we sort it out?"\nThen listen, and leave what you agree on in a message.'},
};

// ---- The noise of a neighbour: not the vet of that dog.
const RUIDO=/\b(?:vecin[oa]s?|neighbou?rs?|inquilin[oa]s?|tenants?|roommates?|(?:los|the people|people) (?:de arriba|upstairs))\b.*\b(?:ladra\w*|bark\w*|ruido|noise|noisy|musica|music|bulla|fiestas?|parties|loud)\b|\b(?:ladra\w*|bark\w*|ruido|noise|musica|music|bulla|loud)\b.*\b(?:vecin[oa]s?|neighbou?rs?|inquilin[oa]s?|tenants?)\b/,QUE_HAGO=/\b(?:que (?:puedo |debo )?(?:hacer|hago)|what (?:can|should|do) i do|a quien (?:llamo|le digo)|who (?:do|can) i (?:call|tell)|denunci\w*|report)\b/,ESCRIBO=/\b(?:(?:le|les) escribo|escribo algo|mensaje|write (?:them|him|her|something)|message|que le digo|what do i say)\b/;
const DE_RUIDO:Record<'abre'|'decir',Record<L,string>>={
 abre:{es:'Empiece por hablarlo con calma: puede que no sepan que se oye. Anote los días y las horas. Si sigue, la denuncia por ruido se pone en el Ministerio de Salud. ¿Le armo un mensaje?',en:'Start by talking about it calmly: they may not know it can be heard. Write down the days and times. If it goes on, noise complaints are filed with the Ministry of Health. Shall I write a message?'},
 decir:{es:'Puede copiar este y mandarlo usted:\n"Hola. Le escribo por el ruido de las noches, que se oye hasta mi casa y no me deja dormir. ¿Me ayuda a buscar una solución? Muchas gracias."',en:'You can copy this one and send it yourself:\n"Hello. I am writing about the noise at night: it can be heard in my house and I cannot sleep. Could you help me find a solution? Thank you very much."'},
};

// ---- Whoever offers: how they get work here.
const LLEGAN=/\b(?:(?:me|nos) (?:lleguen|llegan|salgan|salen|encuentr\w*|contact\w*|llamen|contrat\w*|busquen)|(?:conseguir|consigo|tener|encontrar|encuentro|buscar) (?:mas )?(?:client\w*|trabajos|camarones)|(?:people|clients?|customers?) (?:find|contact|hire|reach|call) me|find me here|get (?:more )?(?:clients?|customers?|jobs|work))\b/,CUESTA=/^(?:(?:y|and|ok|but|pero) )*(?:eso |esto |it |that |is it |does (?:it|that) )?(?:cuesta|cost|cobran|free|es gratis|tiene costo|cuanto (?:cuesta|vale|cobran)|how much (?:is it|does (?:it|that) cost))(?: algo| anything| money)?$/,CEDULA=/\b(?:cedula|dimex|identificacion|id card|passport|pasaporte|my id)\b/,FOTO=/\b(?:que|cual|what|which)\b.*\b(?:fotos?|photos?|pictures?)\b/,SOLO_EN=/\b(?:(?:solo |solamente |nada mas |only |just )(?:trabajo|work|cubro|atiendo|cover)|(?:trabajo|work|atiendo|cubro) (?:solo|solamente|nada mas|only|just))\b/;
const DE_OFRECER:Record<'llegan'|'foto',Record<L,string>>={
 llegan:{es:'Cree su perfil gratis, elija su servicio y marque las zonas donde trabaja: así le encuentran quienes buscan ahí. También puede ver las solicitudes de clientes y mandarles su propuesta. Las fotos reales de sus trabajos y las reseñas ayudan a que le escojan.',en:'Create your free profile, choose your service and mark the areas you work in: that is how people searching there find you. You can also see client requests and send them your proposal. Real photos of your work and reviews help them choose you.'},
 foto:{es:'De perfil, una suya de frente, reciente y con buena luz, o el logo de su negocio. Aparte, agregue fotos reales de trabajos que usted haya hecho; no use fotos de internet.',en:'For the profile, a recent one of you facing the camera in good light, or the logo of your business. Then add real photos of jobs you have done; do not use photos from the internet.'},
};

// ---- «Now find me one in Santa Ana»: the last trade they named, when no list was shown.
const UNO=/^(?:(?:ok|okay|bueno|entonces|y|and|so|now|ahora(?: si)?|ya|listo|then|please|por favor|can you|could you|me puede) )*(?:busque(?:me)?|ocupo|necesito|quiero|busco|i need|i want|looking for|consiga(?:me)?|encuentre(?:me)?|muestre(?:me)?|recomiende(?:me)?|find(?: me)?|get me|show me|recommend(?: me)?) (?:a )?(?:un[oa]s?|alguien|one|someone|some)\b(?! (?:que|para|who|to|for)\b)/;
const PIENSA=/\b(?:thinking (?:about|of) (?:hiring|getting)|pensando en (?:contratar|buscar)|quiza contrate|might hire|considering hiring)\b/;
const PIENSA_TEXTO:Record<L,string>={es:'Vaya con calma. Puedo decirle qué preguntar antes de contratar, o buscarle a alguien cuando esté listo. ¿Para qué trabajo es y en qué zona?',en:'No rush. I can tell you what to ask before hiring, or find you someone when you are ready. What is the job, and in which area?'};
const BUENO=/^(?:(?:ah|ok|ya) )*bueno$/,COBRO_DESPUES=/\b(?:(?:me|nos) (?:va a |van a |vaya a )?(?:lleg\w*|cobr\w*|sal\w*)(?: \w+){0,3} (?:cobro|cargo|despues|luego)|(?:charged?|bill(?:ed)?|fee) (?:me )?(?:later|after\w*)|surprise (?:charge|bill|fee))\b/,PUBLICO=/^(?:(?:ok|bueno|entonces|y|then|so|and|listo) )*(?:(?:ya )?(?:publico|voy a publicar|quiero publicar|mejor publico)|(?:ill|i will|let me|i want to) post) (?:lo|el trabajo|la solicitud|the|my|it|a)\b(?!.*\b(?:empleo|vacante|puesto|promocion|job opening|vacancy|promotion|resena|review)\b)/;
const HABLA_DE_COSTO=/\b(?:comision|gratis|cobr\w*|cuesta|plata|commission|free|fee|charge\w*|cost)\b/;

/** Somebody already hired, a neighbour, the owner of the home: it has its checked answer here. */
export const tieneSuCaso=(x:string):boolean=>{const t=f(x);return RUIDO.test(t)||SACAN.test(t)||MOHO.test(t)&&!NO_MOHO.test(t)||ROMPIO.test(t)&&!OTRA_COSA.test(t);};
export function delCaso(texto:string,o:Contexto):DelCaso|null{
 if(texto.length>220)return null;
 const t=f(texto),l=o.l,a=o.antes.slice(-6).map(f),en=l==='es'?'en':'in';
 const lugar=o.lugar||'',dichoAntes=o.antes.slice(-5).map(x=>lugarEnFrase(x)?.lugar.etiqueta).findLast(Boolean)??'';
 const ofrece=o.ofrece||o.dichos.slice(-3).some(d=>Object.values(DE_OFRECER).some(x=>x[l]===d));
 /** They already said where: it is not asked again. */
 const sinZona=(x:string)=>lugar||dichoAntes?x.replace(/ (?:¿En qué|In which) [^?]*\?$/,''):x;
 // The matter that is open: the last one of theirs that began one.
 const abre=(x:string):'moho'|'estudio'|'dano'|'desalojo'|'ruido'|null=>RUIDO.test(x)&&!/\b(?:busco|ocupo|necesito|i need|looking for|entrenador\w*|trainer|escrib\w*|mensaje|write|message|redact\w*)\b/.test(x)?'ruido':SACAN.test(x)?'desalojo':MOHO.test(x)&&!NO_MOHO.test(x)?'moho':ESTUDIA.test(x)?'estudio':ROMPIO.test(x)&&!OTRA_COSA.test(x)?'dano':null;
 const ahora=o.documento?null:abre(t),i=a.findLastIndex(x=>!!abre(x)),tema=ahora??(i>=0&&!o.documento?abre(a[i]!):null);
 const corto=t.split(' ').length<=14;
 if(tema==='moho'&&corto&&(!o.lista?.hay||ahora)){
  const ultima=Object.values(DE_MOHO).some(x=>x[l]===o.dichos.at(-1)&&/\?$/.test(x[l]));
  if(!ahora&&(QUIEN.test(t)||ultima&&(SI.test(t)||!!lugar))){const z=lugar||dichoAntes;return {caso:'moho_quien',di:`${l==='es'?'impermeabilización':'waterproofing'}${z?` ${en} ${z}`:''}`};}
  const que=PELIGRO.test(t)?'peligro':CLORO.test(t)?'cloro':VUELVE.test(t)?'vuelve':!ahora&&(CAUSA.test(t)||/\b(?:humedad|damp)\b/.test(t)||ultima&&/\b(?:pared|patio|techo|tubo|bano|llueve|lluvia|afuera|wall|roof|pipe|bathroom|rains?|outside)\b/.test(t))?'causa':ahora?'abre':null;
  if(que)return {caso:`moho_${que}`,texto:DE_MOHO[que][l]};
 }
 if(tema==='estudio'&&corto){
  const donde=lugar||(DONDE.test(t)?dichoAntes:''),que='centros educativos';
  if(DURA.test(t))return {caso:'estudio_dura',texto:sinZona(DE_ESTUDIO.dura[l]),que};
  if(PAGA.test(t)&&!ahora)return {caso:'estudio_paga',texto:DE_ESTUDIO.paga[l],que};
  if(donde&&(ahora||DONDE.test(t)||!o.lista?.hay))return {caso:'estudio_donde',que,lugar:donde,lista:true};
  if(ahora||DONDE.test(t)&&!o.lista?.hay)return {caso:'estudio',texto:DE_ESTUDIO.abre[l],que};
 }
 if(tema==='ruido'&&corto){
  if(!ahora&&(ESCRIBO.test(t)||(SI.test(t)||QUE_HAGO.test(t))&&o.dichos.at(-1)===DE_RUIDO.abre[l]))return {caso:'ruido_decir',texto:DE_RUIDO.decir[l]};
  if(ahora||QUE_HAGO.test(t))return {caso:'ruido',texto:DE_RUIDO.abre[l]};
 }
 if(tema==='desalojo'&&t.split(' ').length<=24){
  if(!ahora&&LLEVAR.test(t))return {caso:'desalojo_llevar',verificada:'tra_llevar'};
  if(!ahora&&(QUIEN.test(t)||/\b(?:abogad[oa]s?|lawyers?)\b/.test(t)||!!lugar&&t.split(' ').length<=4)){const z=lugar||dichoAntes;return {caso:'desalojo_quien',di:`${l==='es'?'abogado':'lawyer'}${z?` ${en} ${z}`:''}`};}
  if(SIN_PAPEL.test(t))return {caso:'desalojo_papel',texto:DE_DESALOJO.papel[l]};
  if(ahora||PERMITE.test(t))return {caso:'desalojo',texto:sinZona(DE_DESALOJO[ahora?'abre':'permite'][l])};
 }
 if(tema==='dano'&&corto){
  if(ahora&&!DEBE_PAGAR.test(t)&&!COMO_DECIR.test(t))return {caso:'dano',texto:DE_DANO.abre[l]};
  if(DEBE_PAGAR.test(t))return {caso:'dano_paga',texto:DE_DANO.paga[l]};
  if(COMO_DECIR.test(t))return {caso:'dano_decir',texto:DE_DANO.decir[l]};
 }
 if(ofrece&&!o.documento){
  if(LLEGAN.test(t))return {caso:'ofrece_llegan',texto:DE_OFRECER.llegan[l],registro:true};
  if(CUESTA.test(t))return {caso:'ofrece_cuesta',verificada:'sit_gratis'};
  if(CEDULA.test(t)&&/\b(?:tengo|hay|piden|poner|dar|have|need|put|ask|show)\b/.test(t))return {caso:'ofrece_cedula',verificada:'cta_cedula'};
  if(FOTO.test(t))return {caso:'ofrece_foto',texto:DE_OFRECER.foto[l],registro:true};
  if(lugar&&SOLO_EN.test(t))return {caso:'ofrece_zona',copia:'zonaDeQuienOfrece',registro:true};
 }
 if(UNO.test(t)&&!o.lista?.hay){
  // What the assistant itself searched does not count: only what they said.
  for(const x of [...o.antes.slice(-6)].reverse()){if(certezaDe(x,l)!=='segura'&&!/\b(?:como (?:escojo|elijo|se (?:si|cual))|how (?:do|can|should) i (?:choose|pick|know|find))\b/.test(f(x)))continue;const que=objetivoDe(x,l)?.etiqueta[l];if(que)return {caso:'uno',di:`${que}${lugar?` ${en} ${lugar}`:''}`};}
 }
 if(PIENSA.test(t)&&!lugar)return {caso:'piensa',texto:PIENSA_TEXTO[l]};
 if(!o.documento&&COBRO_DESPUES.test(t)&&[...a.slice(-3)].some(x=>HABLA_DE_COSTO.test(x)))return {caso:'sin_cobro',texto:l==='es'?'No. ContrataCR no le cobra por buscar, publicar ni contratar, ni ahora ni después. Lo único que paga es el trabajo, directamente a quien lo hace.':'No. ContrataCR does not charge you for searching, posting or hiring, now or later. The only thing you pay is the job, directly to whoever does it.'};
 if(BUENO.test(t)&&o.dichos.length&&!/[?¿]\s*$/.test(o.dichos.at(-1)!.trim())&&!o.documento)return {caso:'bueno',texto:l==='es'?'Con gusto. Si necesita algo más, aquí estoy.':'You are welcome. If you need anything else, I am here.'};
 if(!o.documento&&PUBLICO.test(t))return {caso:'publico',herramienta:'crear_solicitud'};
 return null;
}
