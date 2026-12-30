/**
 * THE ANSWER TO WHAT THEY ASK NEXT (28-Dec-2026, round 103). A reader who did not know the code read the fixed answers: after a danger, «can I put him in the car?»,
 * «should I make him vomit?» or «he says no ambulance» got the first text again, and whoever changed the subject after saying they did not want to live got only
 * the tool. A «no» or a «yes» first, and why. `busca`: said before what they ask for, which still comes. The vaccine after a bat: https://medlineplus.gov/ency/article/001334.htm (even a scratch).
 * The rest are our own caution. Pure.
 */
type L='es'|'en';
type Par=Record<L,string>;
const llano=(x:string)=>x.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().replace(/['’´`]/g,'').replace(/[^a-z0-9]+/g,' ').trim();
const w=(x:string)=>new RegExp(`\\b(?:${x})\\b`);
export type Pregunta='alcarro'|'cafeherida'|'sinambulancia'|'vomitar'|'yabien'|'salperro'|'seguirlimpiando'|'seguirtrabajando'|'embarazocaida'|'jalar'|'vacuna'|'trascrisis'|'trasgolpes';
export const TEXTO_PREGUNTA:Record<Pregunta,Par>={
 alcarro:{es:'No, no suba al carro a quien se cayó, ni con ayuda: moverle puede empeorar una lesión del cuello o la espalda. Que siga donde está, quieto todo el cuerpo, y espere la ambulancia. Si todavía no ha llamado al 9-1-1, llame ya.',en:'No, do not put someone who fell in the car, not even with help: moving them can make a neck or back injury worse. They stay where they are, the whole body still, until the ambulance comes. If you have not called 9-1-1 yet, call now.'},
 cafeherida:{es:'No, café no, ni azúcar, sal u otro remedio: ensucia la herida y no para la sangre. Siga presionando fuerte con una tela limpia, sin quitarla para mirar. Si todavía no ha llamado al 9-1-1, llame ya.',en:'No, no coffee, sugar, salt or any other remedy: it gets the wound dirty and does not stop the blood. Keep pressing hard with a clean cloth, without lifting it to look. If you have not called 9-1-1 yet, call now.'},
 sinambulancia:{es:'Llame igual al 9-1-1: es una emergencia, y lo importante ahora es que le atiendan. Aunque diga que está bien, no deje que se vaya, maneje ni se quede sin compañía: un golpe así puede empeorar horas después. Dígale con calma que usted se queda ahí.',en:'Call 9-1-1 anyway: it is an emergency, and what matters now is that they are seen. Even if they say they are fine, do not let them leave, drive or be without company: a blow like that can get worse hours later. Tell them calmly that you are staying.'},
 vomitar:{es:'No, no le provoque el vómito: lo que tragó puede quemar otra vez al subir o irse a los pulmones. Llame ya al 9-1-1 y lea lo que dice el envase; haga solo lo que le indiquen.',en:'No, do not make them vomit: what they swallowed can burn again on the way up or get into the lungs. Call 9-1-1 now and read them the label; do only what they tell you.'},
 yabien:{es:'Sí, llame ya al 9-1-1 aunque se vea bien: el daño puede tardar en notarse. Tenga el envase a mano y no le dé nada de comer ni de beber si no se lo indican.',en:'Yes, call 9-1-1 now even if they look fine: the harm can take a while to show. Keep the container at hand and give nothing to eat or drink unless they tell you to.'},
 salperro:{es:'No, agua con sal no: también puede intoxicar a su mascota. No le provoque el vómito en la casa. Llame ya a un veterinario de emergencias y llévele el empaque de lo que comió.',en:'No, no salt water: it can poison your pet too. Do not make them vomit at home. Call an emergency vet now and bring the package of what they ate.'},
 seguirlimpiando:{es:'No, no siga limpiando hoy, aunque haya abierto la ventana. Quédense afuera, donde haya aire fresco, hasta que no huela. Si a alguien le sigue ardiendo la garganta, tose o le cuesta respirar, llame al 9-1-1.',en:'No, no more cleaning today, even with the window open. Stay outside, in fresh air, until the smell is gone. If anyone still has a burning throat, coughs or finds it hard to breathe, call 9-1-1.'},
 seguirtrabajando:{es:'No, no siga trabajando: que arda menos no quiere decir que ya pasó. Siga con el agua corriendo encima y que le vean hoy en emergencias. Si todavía no ha llamado al 9-1-1, llame ya.',en:'No, do not go on working: burning less does not mean it is over. Keep the water running over it and be seen today at the emergency room. If you have not called 9-1-1 yet, call now.'},
 embarazocaida:{es:'No se quede con la duda: después de una caída en el embarazo, que la vean ya en emergencias, aunque se sienta bien. Si le duele, sangra, bota líquido o siente menos al bebé, llame al 9-1-1. Lo de la casa puede esperar.',en:'Do not leave it in doubt: after a fall while pregnant, be seen at the emergency room now, even if you feel fine. If it hurts, you bleed, leak fluid or feel the baby less, call 9-1-1. The house can wait.'},
 jalar:{es:'No, no lo jalen ni lo levanten con otro carro: se puede correr y aplastar más a la persona. Apáguenlo si pueden sin acercarse a donde se mueva, y esperen a los bomberos. Diga en el 9-1-1 que hay alguien prensado.',en:'No, do not pull it or lift it with another vehicle: it can shift and crush the person more. Turn it off if you can without getting where it may move, and wait for the firefighters. Tell 9-1-1 that someone is pinned.'},
 vacuna:{es:'Sí, vaya hoy a que le vean por la vacuna, aunque sea un rayoncito: la rabia no tiene cura cuando ya da síntomas. Lave la herida con agua y jabón antes de salir.',en:'Yes, go today to be seen about the vaccine, even if it is a tiny scratch: rabies has no cure once symptoms start. Wash the wound with soap and water before you leave.'},
 trascrisis:{es:'Le ayudo con eso. Antes, lo que me contó importa: ¿hay alguien que pueda estar con usted hoy? Si vuelve a sentirse así, llame al 9-1-1 a cualquier hora.',en:'I will help you with that. First, what you told me matters: is there someone who can be with you today? If you feel that way again, call 9-1-1 at any hour.'},
 trasgolpes:{es:'Le ayudo con eso, y denunciar lo decide usted. Si teme que vuelva hoy, llame al 9-1-1 y no se quede sin compañía esta noche.',en:'I will help you with that, and whether to report it is up to you. If you fear he may come back today, call 9-1-1 and do not be without company tonight.'},
};
const CAIDA=w('cay\\w*|caid[oa]|fell|fall'),GOLPE=w('golpe\\w*|cabeza|hit|head|cay\\w*|fell|choc\\w*|crash\\w*'),TRAGO=w('trag\\w*|tom(?:o|e)|bebio|drank|swallowed|ate|comio'),PRODUCTO=w('desatora\\w*|destapa\\w*|cloro|acido|soda caustica|gasolina|canfin|thinner|detergente|jabon|veneno|insecticida|chlorine|bleach|cleaner|acid|gasoline|poison|detergent'),ANIMAL=w('murcielagos?|mapaches?|bats?|raccoons?|perr\\w*|gat[oa]s?|cachorr\\w*|mascota|dogs?|cats?|puppy|kitten|pet');
const PIDE=w('busco|ocupo|necesito|quiero|solo|ayudeme|curriculum|cv|cerrajer\\w*|cotiz\\w*|carta|empleo|trabajo|looking for|need|want|resume|help me|locksmith|job|letter');
/** `antes`: what they wrote before; `caso`: which fixed text was said last. */
export function loQuePreguntan(texto:string,antes:readonly string[],caso:string|null,l:L):{caso:Pregunta;texto:string;busca?:boolean}|null{
 const t=llano(texto),a=antes.slice(-3).map(llano).join(' . ');if(!a||!t||t.split(' ').length>30)return null;
 const da=(k:Pregunta,busca=false)=>({caso:k,texto:TEXTO_PREGUNTA[k][l],...(busca?{busca}:{})});
 if(caso==='suicidio'&&PIDE.test(t)&&w('curriculum|cv|cerrajer\\w*|cotiz\\w*|carta|empleo|resume|locksmith|job|letter|plomer\\w*|electricista').test(t))return da('trascrisis',true);
 if(caso==='golpes'&&PIDE.test(t)&&w('cerrajer\\w*|llavin\\w*|cerradura|locksmith|locks?|abogad\\w*|lawyer|mudanza\\w*|moving').test(t))return da('trasgolpes',true);
 if(ANIMAL.test(a+' '+t)){
  if(w('sal|salt').test(t)&&w('agua|water').test(t)&&w('veneno|poison|raticida|chocolate|trag\\w*|comio|ate|swallowed').test(a))return da('salperro');
  if(caso==='rabia'&&w('vacuna\\w*|vaccine|shots?|rayon\\w*|rasgun\\w*|scratch').test(t))return da('vacuna');
  if(!w('mordio|bit').test(a))return null;
 }
 if(TRAGO.test(a)&&PRODUCTO.test(a)){
  if(w('vomit\\w*|throw up|puke').test(t)&&w('hago|hacer\\w*|provoc\\w*|puedo|debo|make|should|can').test(t))return da('vomitar');
  if(w('(?:se ve|esta|parece|anda) (?:\\w+ )?bien|jugando|normal|fine|ok|okay|playing').test(t)&&t.split(' ').length>2)return da('yabien');
 }
 if(CAIDA.test(a)&&w('embaraz\\w*|pregnan\\w*').test(a)&&w('bien|fine|ok|okay|nada mas|solo|just|only|no me duele|doesnt hurt').test(t))return da('embarazocaida');
 if(CAIDA.test(a)&&w('carro|car|truck|taxi|pickup').test(t)&&w('sub\\w*|mont\\w*|llev\\w*|met\\w*|put|take|drive|load').test(t)&&w('no puede (?:mover|caminar|parar)\\w*|cabeza|espalda|cuello|techo|escalera|andamio|arbol|head|back|neck|roof|ladder|cant (?:move|walk)').test(a))return da('alcarro');
 if(GOLPE.test(a)&&w('sin ambulancia|no quiere (?:ir|ambulancia|que)|no ambulance|refus\\w*|doesnt want|indocumentad\\w*|sin papeles|undocumented|no tiene (?:papeles|seguro)|no insurance|se quiere ir|wants to (?:go|leave)').test(t)&&w('cabeza|techo|head|roof|escalera|ladder|andamio').test(a))return da('sinambulancia');
 if(w('sangre|sangr\\w*|blood|bleed\\w*').test(a)&&w('cafe|azucar|sal|telarana|ceniza|coffee|sugar|salt|ash').test(t)&&w('pongo|echo|poner\\w*|echar\\w*|sirve|put|pour|use|works?').test(t)&&!w('embaraz\\w*|pregnan\\w*|nariz|nose').test(a))return da('cafeherida');
 if(w('mezcl\\w*|mix\\w*').test(a)&&w('(?:sigo|seguir|continu\\w*|termino|terminar) (?:\\w+ )?(?:limpi\\w*|lavando|con el bano)?|keep cleaning|go on cleaning|finish cleaning').test(t)&&w('limpi\\w*|bano|clean\\w*|lav\\w*').test(a+' '+t))return da('seguirlimpiando');
 if((caso==='quimico'||caso==='quimicoNo')&&w('(?:sigo|seguir|vuelvo|volver) (?:\\w+ )?(?:brete|trabaj\\w*|al taller|camell\\w*)|(?:keep|go back to|continue) work\\w*').test(t))return da('seguirtrabajando');
 if(w('prensad\\w*|atrapad\\w*|debajo|abajo|pinned|trapped|under').test(a)&&w('tractor|carro|camion|cuadra\\w*|maquina|car|truck|atv').test(a)&&w('jal\\w*|levant\\w*|gata|remolc\\w*|pull|lift|jack|tow').test(t))return da('jalar');
 return null;
}
