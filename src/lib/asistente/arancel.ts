/**
 * WHAT AN OFFICIAL PAPER COSTS (round 117). «Cuánto cuesta sacar la licencia de moto» gave the price of driving lessons or a list of agencies, a passport
 * gave whoever processes it, and a residency card was taken for somebody's private data. The fee is set by the institution and there is no verified
 * figure here: it is said, with who sets it, and nobody is offered. Asking who does it, a course or a lawyer is not this. Pure.
 */
type L='es'|'en';
const llano=(x:string)=>x.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const CUESTA=/\b(?:cuanto (?:(?:me )?(?:cuesta|vale|sale|cobran)|hay que pagar|se paga|es)|(?:que )?(?:precio|costo) (?:tiene|de|del)|how much|cost (?:of|to)|fee for)\b/;
const OTRA=/\b(?:quien|gestor\w*|tramitador\w*|gestion\w*|curso|clases?|lessons?|course|escuela|school|abogad\w*|lawyer|notari\w*|foto\w*|photos?|traduc\w*|translat\w*|apostil\w*|multa\w*|fine|seguro|insurance|maternidad|paternidad|comercial|patente|cobro|charge)\b/;
const PAPELES:readonly {re:RegExp;es:[string,string];en:[string,string];manejo?:true}[]=[
 {re:/\b(?:licencia de (?:conducir|manejo|manejar|moto\w*|carro)|licencia (?:de |para )(?:manejar )?(?:moto\w*|carro|camion|bus|taxi)|(?:drivers?|driving|motorcycle|motorbike) licen[sc]e)\b/,es:['la licencia de conducir','la Dirección General de Educación Vial, del MOPT'],en:['a driver\'s license','the Road Education Office of the Ministry of Transport (MOPT)'],manejo:true},
 {re:/\b(?:pasaporte|passport)\b/,es:['el pasaporte','la Dirección General de Migración y Extranjería'],en:['a passport','the Immigration Office (Migración y Extranjería)']},
 {re:/\b(?:dimex|(?:cedula|carne) de residencia|residency card|residence card)\b/,es:['el documento de residencia (DIMEX)','la Dirección General de Migración y Extranjería'],en:['the residency card (DIMEX)','the Immigration Office (Migración y Extranjería)']},
 {re:/\b(?:hoja de delincuencia|certificacion de antecedentes|criminal record)\b/,es:['la hoja de delincuencia','el Poder Judicial'],en:['a criminal record certificate','the Judicial Branch (Poder Judicial)']},
 {re:/\b(?:(?:certificacion|constancia|acta) de (?:nacimiento|matrimonio|defuncion)|(?:birth|marriage|death) certificate)\b/,es:['esa certificación','el Registro Civil'],en:['that certificate','the Civil Registry (Registro Civil)']},
 {re:/\b(?:(?:sacar|renovar|reponer) (?:la |mi )?cedula(?! (?:de residencia|juridica))|cedula de identidad|national id card)\b/,es:['la cédula de identidad','el Registro Civil, del Tribunal Supremo de Elecciones'],en:['the national ID card','the Civil Registry (Tribunal Supremo de Elecciones)']},
];
export function arancel(text:string,l:L):{texto:string;manejo:boolean}|null{
 const t=llano(text);if(t.length>120||!CUESTA.test(t)||OTRA.test(t))return null;
 const xs=PAPELES.filter(p=>p.re.test(t));if(xs.length!==1)return null;const p=xs[0]!,[que,donde]=p[l];
 return {texto:l==='es'?`El monto ${/^el /.test(que)?`del ${que.slice(3)}`:`de ${que}`} lo fija ${donde}, y aquí no tengo uno verificado para darle. Confírmelo ahí antes de ir, y pregunte qué requisitos piden.${p.manejo?' Las clases de manejo, si las ocupa, se pagan aparte.':''}`
  :`The fee for ${que} is set by ${donde}, and I do not have a verified amount to give you. Confirm it there before you go, and ask what they require.${p.manejo?' Driving lessons, if you need them, are paid separately.':''}`,manejo:!!p.manejo};
}
/** Round 118: what they need for the driver's license, before asking the price. «Licencia» alone may be of a trade or of a shop. */
const QUE_PIDEN=/\b(?:what (?:do i|does (?:a|an) \w+) need|requirements?|requisitos?|que (?:ocupo|necesito|piden|papeles|documentos)|how (?:do|can|would) i (?:get|renew|exchange|convert|apply)|como (?:hago para )?(?:saco|sacar|renuevo|renovar|cambio|cambiar|homologo|homologar)|can i (?:drive|exchange|convert|use)|puedo (?:manejar|conducir|cambiar|usar))\b/;
const LICENCIA=/\b(?:(?:drivers?|driving|motorcycle|motorbike|(?:us|american|canadian|foreign|european)(?: drivers?)?) licen[sc]e|licencia (?:de (?:conducir|manejo|manejar|moto\w*|carro|otro pais|mi pais|estados unidos)|extranjera|gringa))\b|\b(?:my|mi) (?:licen[sc]e|licencia)\b.*\b(?:drive|manejar|conducir)\b|\b(?:drive|manejar|conducir)\b.*\b(?:my|mi) (?:licen[sc]e|licencia)\b/;
/** What they add to it: they are from another country, their license is, or a paper they may be asked for. */
const DE_FUERA=/\b(?:(?:i ?m|i am|im|as) (?:an? )?(?:foreigner|expat|tourist|visitor|resident|american|canadian|european|immigrant)|(?:soy|como|siendo) (?:un |una )?(?:extranjer[oa]|turista|residente|inmigrante|nicaraguense|colombian[oa]|venezolan[oa])|(?:us|american|foreign|canadian) (?:drivers? )?licen[sc]e|licencia (?:extranjera|de (?:otro|mi) pais)|dimex|residency|residencia|with my passport|con (?:el |mi )?pasaporte)\b/;
const PAPEL_QUE_PIDEN=/\b(?:medical (?:exam|certificate|test)|dictamen(?: medico)?|examen (?:medico|teorico|practico)|(?:written|theory|road|driving) (?:test|exam)|blood type|tipo de sangre|appointment|cita|requirements?|requisitos?|what do i need|que (?:ocupo|necesito|piden|papeles|documentos|llevo))\b/;
const YA_DICHO=/(?:aquí no tengo (?:uno|los requisitos) verificad|I do not have (?:a verified amount|the requirements verified))/;
const BUSCA=/\b(?:quien|busco|looking for|find me|gestor\w*|tramitador\w*|abogad\w*|lawyer|curso|clases?|lessons?|escuela|school|curriculum|cv|resume|carta|cotiza\w*|quote)\b/;
/** The requirements are of the same office. Nothing of them is verified here, so they are asked and never stated. `ultima`: what was answered just before. */
export function requisitos(text:string,ultima:string,l:L):{texto:string;manejo:boolean}|null{
 const t=llano(text);if(!t||t.split(' ').length>18||BUSCA.test(t))return null;
 const abre=LICENCIA.test(t)&&(QUE_PIDEN.test(t)||DE_FUERA.test(t)&&/[?¿]/.test(text)),sigue=YA_DICHO.test(ultima)&&(DE_FUERA.test(t)||PAPEL_QUE_PIDEN.test(t));if(!abre&&!sigue)return null;
 const p=sigue?PAPELES.find(x=>ultima.includes(x.es[1])||ultima.includes(x.en[1])):PAPELES[0];if(!p)return null;
 const [que,donde]=p[l],fuera=DE_FUERA.test(t),es=l==='es';/* A passport or an ID of another country is not given here. */if(fuera&&!p.manejo&&!/DIMEX/.test(p.es[0]))return null;
 /* The list of what to ask is on screen already. */if(sigue&&!fuera&&/requisitos verificad|requirements verified/.test(ultima))return {manejo:!!p.manejo,texto:es?`Eso tampoco lo tengo verificado. Lo define ${donde}: pregúntelo ahí antes de ir.`:`I do not have that verified either. It is up to ${donde}: ask there before you go.`};
 const cambia=p.manejo&&(fuera||DE_FUERA.test(llano(ultima)));
 return {manejo:!!p.manejo,texto:es
  ?`Los requisitos ${/^el /.test(que)?`del ${que.slice(3)}`:`de ${que}`} los pone ${donde}, y aquí no tengo los requisitos verificados para darle${fuera?'; para una persona extranjera pueden ser otros':''}. Pregunte ahí antes de ir: qué documentos lleva${fuera?' y cuál identificación migratoria le aceptan':''}${cambia?', si puede usar o cambiar la licencia de su país':''}${p.manejo?', si le piden examen o dictamen médico':''}, si ocupa cita y cuánto se paga.`
  :`The requirements for ${que} are set by ${donde}, and I do not have the requirements verified here${fuera?'; for a foreigner they may be different':''}. Ask there before you go: which documents to bring${fuera?' and which immigration document they accept':''}${cambia?', whether you can use or exchange the license from your country':''}${p.manejo?', whether they ask for a test or a medical exam':''}, whether you need an appointment, and how much it costs.`};
}
