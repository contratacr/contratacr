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
