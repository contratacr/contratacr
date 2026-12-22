// Accept/reject rules of the local photo screener (2026-12-22), over the signals of filtro.swift. Pure functions, no I/O.
// In doubt the answer is no. Calibrated by looking at contact sheets; a stricter rule only needs «node filtro.mjs decidir»;
// a looser one also needs its old entries taken out of rechazadas.json, which is permanent.
export const RULES_VERSION=5;
const fold=t=>String(t??'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
// Places where a face is never shown, whatever its size. School words come first: there not even bodies are.
const SCHOOL=/\b(escuela|colegio|liceo|kinder\w*|jardin de ninos|guarderia|preescolar|maternal|cen ?cinai|cinai|cecudi|instituto educativo|centro educativo|centro infantil|daycare|school|montessori|academia|universidad|campus|ctp|telesecundaria|biblioteca infantil|hogar|albergue|orfanato|pani|scout\w*)\b/;
const FAITH_HEALTH=/\b(iglesia|parroquia|templo|capilla|catedral|basilica|ermita|santuario|church|chapel|temple|salon del reino|asamblea de dios|ministerio|evangelic\w*|cristian\w*|clinica|clinic|hospital|ebais|consultorio|medic\w*|dental|dentista|odontolog\w*|pediatr\w*|terapia|fisioterapia|psicolog\w*|laboratorio|rehabilitacion|salud|health|funeraria|cementerio|carcel|penal)\b/;
export function contextOf(rec,slug,kind='photo'){
 const name=fold(`${rec?.name??''} ${rec?.match?.googleName??''} ${String(slug??'').replace(/-/g,' ')}`),v=rec?.vertical??null;
 return {kind,vertical:v,school:v==='education'||SCHOOL.test(name),private:v==='health'||FAITH_HEALTH.test(name)};
}
const BANK=['transferencia','transferencias','comprobante','saldo','iban','monto','movimientos','beneficiario','retiro','cuenta','cuentas','exitosa','exitoso','realizada'];
const IDDOC=['cedula','identidad','identificacion','pasaporte','passport','licencia','nacimiento','vencimiento','nacionalidad','expediente','paciente','diagnostico','dictamen','incapacidad','certificado','certificacion','constancia','titulo','diploma','otorga','acta','firma','curriculum','alumno','alumnos'];
const INVOICE=['factura','tiquete','subtotal','consecutivo','receptor','emisor','contrato','recibo','proforma','cotizacion','cajero'];
const CHAT=['mensaje','mensajes','escribe','escribir','chat','linea','ayer','hoy','enviar','enviado','responder','reenviado','llamada','publicacion','publicaciones','seguidores','seguidos','seguir','comentar','comentarios','compartir','gusta','messenger','perfil','historia','historias','buscar','inicio','resenas','indicaciones','guardar','opiniones','ajustes','configuracion','notificaciones'];
const NO_FOOD=new Set(['hardware','pharmacy','banking','government','health','education','auto_services','car_wash','parking','beauty','fitness','fuel','transport','vet_pets']);
const ANIMALS_OK=new Set(['vet_pets','attraction','tours','lodging']);
const NATURE_OK=new Set(['attraction','tours','lodging','restaurant','cafe_bar']);
const count=(have,list)=>list.reduce((n,w)=>n+(have.has(w)?1:0),0);

/** Reasons that hold for the picture itself: the same bytes are rejected under any other name or business. */
export const PICTURE_REASONS=new Set(['posible-menor','cara-visible','persona-en-primer-plano','captura-de-pantalla','documento']);
/** Not a verdict: it is looked at again on the next run and never goes to the permanent list. */
export const PENDING='no-se-pudo-revisar';
/** Pictures with any sign of people, and every picture of a school, church or clinic, need the second face pass. */
export const needsFaces2=(r,ctx={})=>!r.err&&(ctx.school||ctx.private||(r.labels?.people??0)>=.03||(r.bodies??[]).length>0);
/** Biggest face: its larger side over the long side of the picture. */
export const faceSize=(r,faces=r.faces)=>{const L=Math.max(r.w,r.h);return Math.max(0,...(faces??[]).map(f=>Math.max(f[2]*r.w,f[3]*r.h)/L));};
/** → {ok:true} or {ok:false,reason}. A picture with any missing signal is a reject. */
export function decide(r,ctx={}){
 const no=reason=>({ok:false,reason});
 if(!r||r.err||!r.sha||!r.w||!r.h||!Array.isArray(r.faces)||!r.labels||!r.text||typeof r.person!=='number')return no(PENDING);
 const L=k=>r.labels[k]??0,people=L('people'),face=faceSize(r),body=Math.max(0,...(r.bodies??[]).map(b=>b[3])),upper=Math.max(0,...(r.upper??[]).map(b=>b[3]));
 const t=r.text,v=new Set(t.vocab??[]);
 // Without the second face pass nothing is accepted, but a reject for another reason below is already final.
 const wait=needsFaces2(r,ctx)&&!Array.isArray(r.faces2),yes=()=>wait?no(PENDING):{ok:true};
 // 1 · minors
 if(L('baby')>=.05||L('child')>=.1||L('teen')>=.1||(L('child')>=.05&&people>=.4)||L('graduation')>=.2)return no('posible-menor');
 // 2 · schools, churches, clinics
 if(ctx.school&&(r.faces.length||people>=.2||(body>0&&people>=.1)))return no('persona-en-lugar-sensible');
 if(ctx.school&&ctx.kind!=='logo'&&people>=.02)return no('persona-en-lugar-sensible');// small or distant pupils: no face or body is found, only this label moves
 if(ctx.private&&(r.faces.length||people>=.6||(people>=.3&&body>=.25)))return no('persona-en-lugar-sensible');
 if(ctx.private&&ctx.kind!=='logo'&&people>=.1)return no('persona-en-lugar-sensible');// staff behind a counter, a queue of patients
 // 3 · a person who can be recognised or who is the subject
 if(face>=.025)return no('cara-visible');
 if(people>=.3&&(body>=.36||upper>=.3||r.person>=.08))return no('persona-en-primer-plano');
 if(people>=.8&&r.person>=.05)return no('persona-en-primer-plano');
 if(ctx.kind==='logo')return yes();// a logo is mostly text by nature
 // 3b · smaller faces, seen only by the pass over crops. A printed face with no people around (the KFC logo) stays.
 if(needsFaces2(r,ctx)&&!wait){
  if((ctx.school||ctx.private)&&r.faces2.length)return no('persona-en-lugar-sensible');
  const small=faceSize(r,r.faces2);
  if(small>=.06||(small>=.02&&people>=.1))return no('cara-visible');
 }
 // 4 · a scene that does not belong to that kind of business (weak: only the clear cases, a plate of food or an animal)
 if(NO_FOOD.has(ctx.vertical)&&L('food')>=.5)return no('no-corresponde');
 if(ctx.vertical&&!ANIMALS_OK.has(ctx.vertical)&&Math.max(L('animal'),L('dog'),L('cat'))>=.4)return no('no-corresponde');
 if(ctx.vertical&&!NATURE_OK.has(ctx.vertical)&&L('outdoor')>=.4&&Math.max(L('building'),L('structure'),L('interior_room'),L('storefront'),L('vehicle'),L('sign'),L('machine'))<.3&&t.chars<4)return no('no-corresponde');// a landscape
 // 5 · screenshots, papers, chats
 const doc=Math.max(L('document'),L('printed_page'),L('receipt'));
 if(t.clock||L('screenshot')>=.25)return no('captura-de-pantalla');
 if(doc>=.3&&t.top>=1&&t.lines<=2&&t.chars<40&&L('sign')<.2)return no('captura-de-pantalla');// an app header over a picture
 const strong=count(v,BANK)+count(v,IDDOC)+count(v,INVOICE);
 if(t.iban>0||L('receipt')>=.1||L('passport')>=.05||L('credit_card')>=.1||L('checkbook')>=.05||L('currency')>=.2)return no('documento');
 if(strong>=2||(strong===1&&(doc>=.1||t.chars>=400)))return no('documento');
 if(count(v,CHAT)>=3||(count(v,CHAT)>=2&&doc>=.2))return no('captura-de-pantalla');
 if(L('handwriting')>=.3&&doc>=.3&&t.price<4)return no('documento');
 if(doc>=.4&&t.chars>=180&&t.price<5)return no('documento');// a sheet of text that is not a price list
 return yes();
}
