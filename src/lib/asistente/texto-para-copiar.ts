import {numerosDichos} from '@/lib/asistente/flujos/documentos/numeros';
import {cuentasDelLibro,enPlata,type Libro} from '@/lib/asistente/cuentas-claras';
/**
 * THE TEXT, WHEN THE TEXT IS WHAT THEY ASK FOR (26-Dec-2026, round 56). «Escríbame el resumen», «write me a text to send him»: they got the tool again, or a
 * list of whoever cleans houses. It is a draft to copy with ONLY what they told; what is missing goes in brackets, for them to fill in. Nothing is sent,
 * saved nor put in a document. Rules only, pure.
 */
type L='es'|'en';
const llano=(x:string)=>[...x].map(c=>{const y=c.normalize('NFD')[0]!.toLowerCase();return y.length===c.length?y:c;}).join('').replace(/’/g,"'");
const fold=(t:string)=>llano(t).replace(/['´`]/g,'').replace(/[^a-z0-9%]+/g,' ').trim();
const M=(x:string)=>x.charAt(0).toUpperCase()+x.slice(1),limpio=(x:string)=>x.replace(/["“”«»]/g,'').replace(/\s+/g,' ').replace(/^[\s,.;:]+|[\s,.;:]+$/g,'').trim();
/** Their phone, email, ID: never repeated in a text. */
const NO_ES_SUYO=/\b(?:aunque|en realidad|even though|although|actually|no es cierto|mentir\w*|alquiler|casero|landlord|rent|permiso|vacaciones|renunci\w*|resign\w*|cotizacion|cuesta|cobran)\b/;
const PRIVADO=/@|(?<!\d)[2-8]\d{3}[\s-]?\d{4}(?!\d)|\b\d-?\d{4}-?\d{4}\b/;
// The resume and the letter
const PIDE_ESCRIBIR=/\b(?:escrib(?:a|e|i|ir|ala|alo|ame\w*|eme\w*|irl[oa]|irmel[oa])|redact\w*|hag(?:a|ame|amel[oa]|al[oa])|haz(?:me\w*)|deme|dame|arm(?:e|eme|ame)\w*|prepar(?:e|eme|ame)\w*|write|draft|give me|make me|do it for me)\b/;
const PARTE_CV=/\b(?:resumen|perfil|summary|profile|intro\w*|about me|sobre mi)\b/,PARTE_CARTA=/\b(?:carta|letter|parrafo|paragraph|intro\w*|inicio|principio|texto|text)\b/;
export type DatosDePersona={oficio:string|null;tiempo:string|null;lugar:string|null;puesto:string|null;hacia:string|null};
const N_='(?:\\d{1,2}|un|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez|doce|quince|veinte|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty)(?: y medio)?',FIN_='(?=[,.;?!]|$| (?:y|and|con|with|de \\d|desde|for \\d|en un|en una|in a|at a|por|since|pero|but|tengo|i have|para|que|who)\\b)';
const D1_=new RegExp(`(?:^|\\b)(?:soy|trabajo como|trabaje (?:de|como)|i am an?|i'm an?|im an?|i work(?:ed)? as an?) ((?!(?:de|del|la|el|quien|yo|una? persona|not|new|looking)\\b)[a-z][a-z ]{2,34}?)${FIN_}`);
const D2_=new RegExp(`\\b(?:anos?|meses|years?|months?) (?:de|como|as an?) ((?!(?:experien|edad|labor|antig|carrera|garant)\\w*)[a-z][a-z ]{2,30}?)${FIN_}`);
const D3_=new RegExp(`\\b(${N_} (?:anos?|meses|years?|months?))(?! (?:de edad|old|tengo))\\b`);
/** What they told of themselves, in their own words. */
export function datosDePersona(mensajes:readonly string[],l:L):DatosDePersona{
 const d:DatosDePersona={oficio:null,tiempo:null,lugar:null,puesto:null,hacia:null};
 for(const m0 of mensajes){
  // What is not so, or is of somebody else, is not theirs to write.
  if(m0.length>260||NO_ES_SUYO.test(llano(m0)))continue;const m=m0.replace(/\S+@\S+|(?<!\d)[2-8]\d{3}[\s-]?\d{4}(?!\d)|\b\d-?\d{4}-?\d{4}\b/g,' ').replace(/\s+/g,' '),t=llano(m),corte=(i:number,x:string)=>limpio(m.slice(i,i+x.length));
  const saca=(r:RegExp)=>{const x=r.exec(t);if(!x)return null;const g=x[1]!,i=x.index+x[0].lastIndexOf(g);return corte(i,g);};
  const o=saca(D1_);if(o&&!/\p{Lu}/u.test(o)&&!/^(?:puntual|responsable|trabajador\w*|soltera?|casad[oa]|costarricense|nicaraguense|nuev[oa]|mayor|madre|mama|papa)\b/i.test(llano(o)))d.oficio=o;
  // «Ana Mora, electricista, 15 años»: a piece that is a trade by itself.
  if(!d.oficio){const x=m.split(/[,;.]/).map(limpio).find(x=>x.split(' ').length<=3&&!/[\p{Lu}\d]/u.test(x)&&/^(?:asistente|auxiliar|ayudante|tecnic[oa]|jef[ea]) \w|(?:ista|dor|dora|nero|nera|dero|dera|lero|lera|cero|cera|tero|tera|cico|nico|nica|iatra|enfermer[oa]|cociner[oa]|baker|waiter|waitress|driver|teacher|nurse|cashier|cleaner|cook|plumber|electrician)$/.test(llano(x))&&!/^(?:de|en|in|at|soltera?|bachiller\w*|enero|dinero|the) /.test(llano(x)));if(x)d.oficio=x;}
  {const x=saca(D2_);if(x&&!d.oficio&&!/\p{Lu}/u.test(x))d.oficio=x;}
  const y=saca(D3_);if(y&&!/\btengo \S+ anos\b(?! (?:de|en|trabaj))/.test(t))d.tiempo=y;
  const g=saca(/\b(?:anos?|meses|years?|months?|trabaje|worked|experiencia|experience)(?: (?:de experiencia|of experience|trabajando|working))? ((?:en|in|at) (?!ingles|english|casa$)[a-z0-9][^,.;?!]{2,48}?)(?=[,.;?!]|$| (?:y|and|pero|but|haciendo|doing|donde|where)\b)/)??(/* «10 años de cocinera en un hotel en Liberia». */d.oficio?saca(/\b(?:anos?|meses|years?|months?) (?:de|como|as an?) [a-z ]{3,30}? ((?:en|in|at) (?!ingles|english|casa$)[a-z0-9][^,.;?!]{2,48}?)(?=[,.;?!]|$| (?:y|and|pero|but|haciendo|doing|donde|where)\b)/):null);if(g)d.lugar=g;
  const p=saca(/\b(?:(?:es |it is |its |it's )?(?:para|for)(?: el| un| una| the| an?)? (?:puesto|vacante|empleo|job|position|role)(?: (?:de|of|as)(?: an?)?)? |(?:puesto|vacante|empleo) de |^(?:es |seria |its |it's )?para (?!(?:un |una |el |la )?(?:mi|me|un trabajo|trabajar|carta|curriculum|que|ver)\b)(?:ser |un |una )?)([a-z][a-z ]{2,34}?)(?=[,.;?!]|$| (?:en|in|at|de una|de un|para|y|and)\b)/)??saca(/\b(?:for (?:an?|the) )([a-z][a-z ]{2,30}?)(?= (?:position|job|role)\b)/);if(p&&!/^(?:job|position|trabajo|empleo|puesto|el|la)$/.test(llano(p)))d.puesto=p;
  const h=saca(/\b(?:yo |i )?((?:atendia|cocinaba|limpiaba|preparaba|manejaba|cuidaba|cobraba|vendia|hacia|served|cooked|cleaned|handled|prepared|sold|drove)\b[^.;?!]{3,70})/);if(h&&l)d.hacia=h;
 }
 return d;
}
const COPIE={cv:{es:'Puede copiar esto y pegarlo usted en la herramienta Currículum. Cambie lo que va entre corchetes, y deje solo lo que sea cierto:',en:'You can copy this and paste it yourself in the Resume tool. Change what is in brackets, and keep only what is true:'},carta:{es:'Puede copiar esto y pegarlo usted en la herramienta Carta de presentación. Cambie lo que va entre corchetes, y deje solo lo que sea cierto:',en:'You can copy this and paste it yourself in the Cover letter tool. Change what is in brackets, and keep only what is true:'}} satisfies Record<string,Record<L,string>>;
export const esTextoDeDocumento=(d:string)=>[COPIE.cv,COPIE.carta].some(x=>d.startsWith(x.es)||d.startsWith(x.en));
/** The summary of the resume or the first paragraph of the letter. null = that is not what they ask. */
/** To a landlord, to quit, to ask for days off: the tool is of letters for a job, and none of them has a resume in it. */
const DE_OTRA_CARTA=/\b(?:alquiler|casero|landlord|rent|permiso|vacaciones|renunci\w*|resign\w*|days off|vacation)\b/;
const OTRA_CARTA:Record<L,string>={es:'La herramienta de aquí es solo para cartas de empleo. Esta puede copiarla y completarla usted: "[Lugar y fecha]. Estimado(a) [nombre]: Le escribo para [lo que pide o avisa, en una frase]. El motivo es [explíquelo en dos o tres líneas]. Le agradezco responderme antes del [fecha]. Atentamente, [su nombre y teléfono]".',en:'The tool here is only for job letters. You can copy this one and fill it in yourself: "[Place and date]. Dear [name]: I am writing to [what you ask or announce, in one sentence]. The reason is [explain it in two or three lines]. Please reply before [date]. Sincerely, [your name and phone]".'};
export function textoDeDocumento(texto:string,o:{doc:'cv'|'carta';antes:readonly string[];dichos:readonly string[];l:L}):string|null{
 const t=fold(texto),n=t.split(' ').length,ultimo=o.dichos.at(-1)??'',sigue=esTextoDeDocumento(ultimo);if(n>16)return null;
 const corto=/\b(?:mas (?:cort\w*|breve|resumid\w*)|muy larg[oa]|shorter|too long|brief\w*|resumal[oa])\b/.test(t),otro=/\b(?:mas (?:formal|sencill\w*|simple|amable|profesional)|more (?:formal|professional|simple)|simpler|otra vez|de otra forma|otr[oa] (?:version|opcion)|cambiel[oa]|another (?:one|version)|again)\b/.test(t),dato=sigue&&!/[?¿]/.test(texto)&&(x=>!!(x.oficio||x.tiempo||x.puesto||x.hacia))(datosDePersona([texto],o.l));
 const otraCarta=o.doc==='carta'&&n<=16&&!/[?¿]/.test(texto)&&[texto,...(PIDE_ESCRIBIR.test(t)&&n<=6?o.antes.slice(-3):[])].some(x=>DE_OTRA_CARTA.test(fold(x)));
 if(otraCarta)return OTRA_CARTA[o.l];
 const pide=PIDE_ESCRIBIR.test(t)&&(o.doc==='cv'?PARTE_CV:PARTE_CARTA).test(t)&&!/\b(?:como|how|que pongo|puedo|tengo que)\b/.test(t)||sigue&&PIDE_ESCRIBIR.test(t)&&n<=6;
 const d=datosDePersona([...o.antes.slice(-8),texto],o.l),suyos=datosDePersona([texto],o.l),ajena=o.antes.slice(-6).concat(texto).some(x=>/\b(?:alquiler|casero|landlord|rent|permiso|vacaciones|renunci\w*|resign\w*|reclamo|incapacidad)\b/.test(fold(x))),dicta=!ajena&&!/[?¿]/.test(texto)&&(o.doc==='cv'||!!d.puesto||o.antes.some(x=>/\b(?:trabajo|empleo|puesto|vacante|aplicar|brete|job|position|apply\w*)\b/.test(fold(x))))&&!!suyos.tiempo&&!!(suyos.oficio||suyos.lugar)&&!/\b(?:busco|ocupo|necesito|aunque|pero|although|but|need|looking)\b/.test(t);
 if(ajena||!pide&&!dicta&&!(sigue&&(corto||otro||dato)))return null;
 const es=o.l==='es',en=(x:string,l=es?'en':'at')=>x.replace(/^(?:en|in|at) /i,'').replace(/^/,`${/^(?:in) /i.test(x)&&!es?'in':l} `);
 const faltan=es?'[lo que mejor hace, por ejemplo atender clientes o cumplir horarios]':'[what you do best, for example serving customers or being on time]';
 const oficio=d.oficio??(es?'[su oficio]':'[your job]'),tiempo=d.tiempo??(es?'[cuántos años]':'[how many years]'),lugar=d.lugar?en(d.lugar):es?'en [lugar]':'at [place]',puesto=d.puesto??(es?'[puesto]':'[job]');
 // Asked again to be shorter when it already is: the same one, with only its first sentence.
 const breve=corto;
 const cuerpo=o.doc==='cv'
  ?es?`${M(oficio)} con ${tiempo} de experiencia ${lugar}.${breve?'':` Se me da bien ${d.hacia?`el trabajo que ya hacía: ${d.hacia}`:faltan}. Busco un puesto de ${d.puesto??d.oficio??'[puesto]'}.`}`
     :`${M(oficio)} with ${tiempo} of experience ${lugar}.${breve?'':` I am good at ${d.hacia?`what I already did: ${d.hacia}`:faltan}. I am looking for a ${d.puesto??d.oficio??'[job]'} position.`}`
  :es?`Estimado equipo de [empresa]: Me interesa el puesto de ${puesto}. ${d.oficio?`Soy ${d.oficio}`:'Trabajé como [su puesto]'} y tengo ${tiempo} de experiencia ${lugar}.${breve?'':` ${d.hacia?`Ahí ${d.hacia}.`:'Ahí [lo que hacía y que sirve para este puesto].'} Me gustaría conversar con ustedes y contarles más. Gracias por su tiempo.`}`
     :`Dear [company] team: I am interested in the ${puesto} position. ${d.oficio?`I am a ${d.oficio}`:'I worked as [your job]'} and I have ${tiempo} of experience ${lugar}.${breve?'':` ${d.hacia?`There I ${d.hacia}.`:'There I [what you did that helps in this job].'} I would like to talk with you and tell you more. Thank you for your time.`}`;
 return `${COPIE[o.doc][o.l]}\n"${cuerpo.replace(/\s+/g,' ').replace(/\ban? \[/g,x=>x)}"`;
}
// A message for somebody
const YO:Record<L,string>={es:'Yo no envío mensajes. Puede copiar este y mandarlo usted:',en:'I do not send messages. You can copy this one and send it yourself:'};
export const esMensajeEscrito=(d:string)=>d.startsWith(YO.es)||d.startsWith(YO.en);
const PIDE_MENSAJE=/\b(?:(?:escrib\w*|redact\w*|hag\w*|haz\w*|arm\w*|prepar\w*|deme|dame|ayud\w*|necesito|ocupo|quiero|write|draft|make|give|need|help)\b(?: \w+){0,5} (?:mensaj\w*|texto|text|message|nota|note|whatsapp|correo|email))\b/,NO_ES=/\b(?:soporte|support|contratacr|resena|review|anuncio|publicacion|solicitud|request|carta de presentacion|cover letter|curriculum|invitacion|cumplean\w*)\b/;
const COBRO=/\b(?:cobr(?:ar\w*|o)|que me pague\w*|me debe\w*|collect|(?:to )?pay me|owes? me|get paid|payment)\b/,RECLAMO=/\b(?:reclam\w*|quej\w*|complain\w*|quedo mal|quedo (?:a medias|sin terminar)|devuelv\w*|devolucion|refund|money back|did (?:a )?bad)\b/;
const TIPO_DIGALE=/^(?:(?:por favor|porfa|please|ok|bueno|y|and|can you|could you|puede) )*(?:dig(?:a|ale|ales|an)|decirle|avis(?:e|ele|arle)|mandele a decir|tell|let) (?:a |al )?/;
/** Round 57: «redacte un mensaje para decirle al fontanero que no vuelva»: the order inside the request. */
const DENTRO=/(?<!\p{L})(?:(?:para |que (?:le )?|donde (?:le )?|to |and |telling |asking )?(?:decirles?|avisarles?|dig[aá](?:les?)?|dice|contarles?|pedirles?|tell|telling|let|ask|asking))(?!\p{L})[\s\S]*$/iu;
const MANDAR=/^(?!.*\b(?:como|how|donde|where)\b).*\b(?:mand\w*|envi\w*|send)\b(?: \w+){0,3} (?:mensaj\w*|texto|text|message|nota|note|whatsapp|correo|email)\b/;
const adentro=(x:string)=>{const m=PIDE_MENSAJE.test(fold(x))||MANDAR.test(fold(x))?DENTRO.exec(x)?.[0]:null;return m?m.replace(/^(?:para|que(?: le)?|donde(?: le)?|to|and) /i,'').replace(/^(?:avisarles?|dig[aá](?:les?)?|dice|contarles?|pedirles?)(?!\p{L})/iu,'decirle').replace(/^(?:telling|asking|ask) /i,'tell '):null;};
/** «Dígale a la muchacha que limpia que ya no venga» → who, and what. `Un`, `alguien`: somebody they are looking for. */
const digale=(x:string,l:L):string|null=>elDigale(x,l)??(y=>y?elDigale(y,l):null)(adentro(x));
function elDigale(texto:string,l:L):string|null{
 const t=llano(texto).replace(/[¿?¡!]/g,' '),f=TIPO_DIGALE.exec(t.trim());if(!f)return null;const m=texto.replace(/[¿?¡!]/g,' ').trim(),resto=t.trim().slice(f[0].length);
 if(!/^(?:el|la|los|las|mi|mis|l |senor|senora|don|dona|the|my|him|her|them|al )\b/.test(resto)&&!/\bal $/.test(f[0]))return null;
 // The last «que» opens what is said («la muchacha QUE limpia QUE ya no venga»).
 const ks=[...resto.matchAll(l==='es'?/ (que|si) /g:/ (that|not to|to|if|know|im|i'm|ill|i'll|we) /g)];if(!ks.length)return null;
 const persona=l==='es'&&ks.length>1&&ks[0]!.index<16?ks[1]!:ks[0]!,i=f[0].length+persona.index+1,k=persona[1]!,dice=limpio(m.slice(i+(/^(?:im|i'm|ill|i'll|we)$/.test(k)?0:k.length)));if(dice.split(' ').length<2&&!/^(?:venga|gracias)$/i.test(dice)||PRIVADO.test(dice))return null;
 if(l==='es')return k==='si'?`Le escribo para preguntarle si ${dice}.`:/^(?:ya )?(?:no )?(?:me |le |se |lo |la )?\w+(?:a|e|an|en)\b/.test(llano(dice))&&/^(?:ya )?no (?:venga|vengan|vuelva|haga|siga|traiga|llegue)|^(?:venga|traiga|haga|pase|llegue|llame|espere|mande|revise|termine|vuelva|me \w+[ae]\b)/.test(llano(dice))?`Le escribo para pedirle que ${dice}.`:`Le escribo para contarle que ${dice}.`;
 return k==='not to'||k==='to'?`I am writing to ask you ${k==='not to'?'not ':''}to ${dice}.`:k==='if'?`I am writing to ask if ${dice}.`:`I am writing to tell you that ${dice.replace(/^that /i,'').replace(/^im /i,'I am ').replace(/^i /,'I ')}.`;
}
/** What happened, told to whoever did it: «he charged me» → «you charged me». In Spanish «me cobró» is already of «usted». */
const alOtro=(x:string,l:L)=>M(l==='es'?limpio(x).replace(/^(?:es que|y|pero|porque) /i,'').replace(/^que me devuelva\b/i,'Le pido que me devuelva').replace(/^me cobro\b/i,'Me cobró').replace(/^((?:me |nos )?)(dejo|quedo|llego|quebro|mancho|daño|cobro|cambio|rompio|perdio)\b/i,(_x,me:string,v:string)=>M(me+v.slice(0,-1)+'ó')):limpio(x).replace(/^(?:and|but|because|so) /i,'').replace(/\b(?:he|she|they) (?=\w)/gi,'you ').replace(/^i want /i,'I would like ').replace(/\bi\b/g,'I'));
const CAMBIA=/\b(?:(?:sin que |que no )(?:suene|parezca|se (?:oiga|lea|escuche|vea)) (?:tan |muy )?(?:groser\w*|feo|mal|agresiv\w*|enojad\w*|rud\w*|pesad\w*)|(?:not|without) (?:sound\w*|be(?:ing)?|too|to sound)(?: so| too)? (?:rude|mean|harsh|angry|aggressive)|(?:que )?no (?:sea|suene) (?:tan )?(?:groser\w*|dur\w*)|mas (?:amable|cort\w*|formal|educad\w*|directo|serio|firme|suave)|(?:que )?sea (?:amable|cort\w*|formal|educad\w*)|sin (?:ofender|pelear)|nicer|kinder|polite\w*|friendlier|shorter|more (?:formal|polite|direct)|softer|firmer)\b/;
/** A message to somebody who is not in a list: to charge, to complain, or to tell them something. */
export function mensajeParaAlguien(texto:string,o:{antes:readonly string[];dichos:readonly string[];/** There is a list on screen: «write the message» is for them. */lista:boolean;/** The amounts of the chat (libroDelChat). */libro:()=>Libro|null|false;l:L}):string|null{
 const l=o.l,es=l==='es',t=fold(texto),n=t.split(' ').length;if(NO_ES.test(t)||n>45)return null;
 const sigue=esMensajeEscrito(o.dichos.at(-1)??''),abre=(x:string)=>{const f=fold(x);return !NO_ES.test(f)&&(!!digale(x,l)||PIDE_MENSAJE.test(f)&&(COBRO.test(f)||RECLAMO.test(f)));},pide=PIDE_MENSAJE.test(t)||/^(?:(?:ok|y|and|please) )*(?:escrib\w*|redact\w*|write)(?: it|l[oa]|me|mel[oa])?$/.test(t);
 const hoy=o.antes.slice(-8),i=hoy.findLastIndex(abre),dinero=!o.lista&&hoy.some(x=>/\b(?:le (?:cobr|hice|vendi)|me (?:debe|adelant|abon|dieron|pago)|cobro|trabaje|i (?:charge|did)|owes?|paid me)\w*/.test(fold(x))&&numerosDichos(x).length);
 const nuevo=abre(texto),propio=nuevo||pide&&(i>=0||dinero);
 const dato=sigue&&i>=0&&!/[?¿]/.test(texto)&&n>=2&&n<=22&&!/\b(?:busco|ocupo|necesito|quiero (?:un|contratar|hacer|buscar)|looking for|i need|gracias|thanks|thank you|ok|perfecto|listo)\b/.test(t);
 if(!propio&&!(sigue&&(CAMBIA.test(t)||dato)))return null;
 const base=nuevo?texto:i>=0?hoy[i]!:texto,fb=fold(base),desde=nuevo?[]:i>=0?hoy.slice(i+1):hoy,hechos=[...desde,...(nuevo?[]:[texto])].filter(x=>{const f=fold(x);return !CAMBIA.test(f)&&!PIDE_MENSAJE.test(f)&&!PRIVADO.test(x)&&!/[?¿]/.test(x)&&f.split(' ').length>=2&&!/^(?:escrib\w*|write|ok|si|gracias|thanks)\b/.test(f);});
 const tono=[...desde,texto].map(fold).filter(x=>CAMBIA.test(x)).join(' '),amable=/\b(?:amable|educad\w*|suave|ofender|pelear|nicer|kinder|polite\w*|friendlier|softer|groser\w*|feo|mal|agresiv\w*|enojad\w*|rud\w*|pesad\w*|dur\w*|rude|mean|harsh|angry|aggressive)\b/.test(tono),corto=/\b(?:cort\w*|shorter)\b/.test(tono);
 const hola=es?amable?'Hola, espero que esté bien.':'Hola.':amable?'Hello, I hope you are well.':'Hello.',fin=corto?'':es?amable?' Muchas gracias por todo.':' Gracias.':amable?' Thank you very much for everything.':' Thank you.';
 let cuerpo:string|null=null;const dicho=digale(base,l),despide=!!dicho&&(/\bno (?:venga|vengan|vuelva|vuelvan|siga|sigan)\b|\bnot to (?:come|return)\b/.test(fold(dicho))||hechos.some(x=>/\b(?:devuelv\w*|refund|back|danad\w*|broke|a medias|mal)\b/.test(fold(x))));
 if(dicho)cuerpo=[dicho,...hechos.map(x=>`${alOtro(x,l)}.`)].join(' ');
 else if(RECLAMO.test(fb)||RECLAMO.test(t)&&!COBRO.test(fb)){
  const cola=/(?<!\p{L})(?:porque|because|que|that)\s+([\s\S]{6,140})$/iu.exec(base)?.[1],xs=[...(cola&&!/^(?:me|le) (?:ayud|escrib)/i.test(cola)?[cola]:[]),...hechos],plata=xs.some(x=>/\b(?:devuelv\w*|devolucion|refund|money back|give me back)\b/.test(fold(x)))||/\b(?:devuelv\w*|refund|money back)\b/.test(fb);
  const cuentan=xs.map(x=>`${alOtro(x,l)}.`).join(' ')||(es?'[Qué quedó mal].':'[What went wrong].');
  cuerpo=es?`Le escribo por el trabajo que me hizo. ${cuentan}${corto?'':plata?/devuelv/i.test(cuentan)?' ¿Cuándo puede hacerlo?':' Le pido que me devuelva el dinero. ¿Cuándo puede hacerlo?':' ¿Qué día puede venir a revisarlo y corregirlo?'}`:`I am writing about the work you did for me. ${cuentan}${corto?'':plata?' I would like my money back. When can you return it?':' What day can you come to check it and fix it?'}`;
 }else{
  // To charge: with the figures only if they add up with certainty.
  const b=o.libro();
  if(b&&!b.ajena){const c=cuentasDelLibro(b),m=enPlata(b,l);cuerpo=c.queda>0?es?`Le escribo por el pago del trabajo. El total es ${m(c.total)}${c.pagado&&!b.yaPagado?`, con un adelanto de ${m(c.pagado)}`:c.pagado?`, ya recibí ${m(c.pagado)} y quedan pendientes ${m(c.queda)}`:''}.${corto?'':' ¿Qué día me lo puede pagar?'}`:`I am writing about the payment for the job. The total is ${m(c.total)}${c.pagado&&!b.yaPagado?`, with ${m(c.pagado)} up front`:c.pagado?`; I have received ${m(c.pagado)} and ${m(c.queda)} is still pending`:''}.${corto?'':' What day can you pay me?'}`:null;}
  if(!cuerpo&&(COBRO.test(fb)||COBRO.test(t)))cuerpo=es?`Le escribo por el pago del trabajo de [qué hizo]. Quedan pendientes [monto].${corto?'':' ¿Qué día me lo puede pagar?'}`:`I am writing about the payment for [what you did]. [Amount] is still pending.${corto?'':' What day can you pay me?'}`;
 }
 return cuerpo?`${YO[l]}\n"${hola} ${cuerpo.replace(/\s+/g,' ').replace(/\.\./g,'.')}${despide&&amable&&fin?es?' Gracias por su comprensión.':' Thank you for understanding.':fin}"`:null;
}
