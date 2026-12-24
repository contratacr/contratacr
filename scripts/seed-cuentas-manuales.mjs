#!/usr/bin/env node
// Cuentas MANUALES de prueba (2026-12-14): las cuentas con las que Isaac prueba a mano en test, una por papel, con datos
// realistas de ese papel y nada más. Las cuentas de regresión (Estudio Delta, Redes Bahía, e2e.*, cliente.pruebas@,
// publicidad@, demo-pro@) son del CI y no se tocan aquí. Ver docs/testing/cuentas.md.
//
//   * cliente.manual@contratacr.test     cliente: solicitudes, favorito, reseñas, mensajes
//   * profesional.manual@contratacr.test profesional individual (electricista): perfil público, servicios, zona, fotos,
//                                         solicitud y cotización recibidas del cliente
//   * negocio.manual@contratacr.test     dueño de UN lugar del directorio (restaurante con fotos), reclamo aprobado por
//                                         el administrador, menú y respuesta a la reseña del cliente
//   * admin.manual@contratacr.test       administrador; además, «Mi negocio» con la empresa ContrataCR
//                                         (seed-pro-demo.mjs en modo destino). El panel de administración pide TOTP.
//
// SOLO el proyecto de prueba (guardedTarget: host y llave exactos; producción se rechaza por nombre).
// Idempotente: ids derivados, upserts y recibos de acción de las RPC; repetirlo deja lo mismo.
// Contraseñas: las cuentas que ya existen conservan la suya salvo --reset-password. Las nuevas reciben una aleatoria que
// se escribe SOLO en ~/contratacr-archivo/cuentas-de-prueba.md (chmod 600, fuera del repositorio). Nunca se imprimen.
// Después de cada sync-production-to-test hay que volver a correrlo (el espejo reemplaza Auth y estas cuentas desaparecen).
//
// Uso: eval "$(grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=' …/.env.test)"
//      node scripts/seed-cuentas-manuales.mjs [--reset-password] [--sin-pro-demo] [--solo cliente.manual]
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';

process.env.TARGET_ENV ||= 'test';
const {guardedTarget,adminClient,fail,must}=await import('./pro/demo/lib.mjs');
const {findUser}=await import('./pro/demo/target.mjs');
guardedTarget('test');

const args=process.argv.slice(2);
const RESET=args.includes('--reset-password');
const SIN_PRO_DEMO=args.includes('--sin-pro-demo');
// --solo <correo o usuario>: SOLO cambia la contraseña de esa cuenta (sin sembrar nada) y reescribe su línea del archivo.
const SOLO=args.includes('--solo')?args[args.indexOf('--solo')+1]:null;
if(args.includes('--solo')&&!SOLO)fail('--solo necesita el correo o el usuario (por ejemplo cliente.manual)');
for(const a of args)if(!['--reset-password','--sin-pro-demo','--solo'].includes(a)&&a!==SOLO)fail(`argumento desconocido: ${a}`);

const ROOT=fileURLToPath(new URL('../',import.meta.url));
const ARCHIVO=path.join(os.homedir(),'contratacr-archivo','cuentas-de-prueba.md');
const URL_API=process.env.NEXT_PUBLIC_SUPABASE_URL.trim().replace(/\/+$/,'');
const KEY=process.env.SUPABASE_SERVICE_ROLE_KEY.trim();
const SITE='https://test.contratacr.com';
const db=adminClient();

const id=semilla=>{const h=crypto.createHash('sha256').update(`cuentas-manuales:v1:${semilla}`).digest('hex');
 return `${h.slice(0,8)}-${h.slice(8,12)}-4${h.slice(13,16)}-8${h.slice(17,20)}-${h.slice(20,32)}`;};
const iso=(dias=0)=>new Date(Date.now()+dias*86400000).toISOString();
const fecha=(dias=0)=>iso(dias).slice(0,10);
const log=(seccion,msg)=>console.log(`[${seccion}] ${msg}`);
const rpc=async(nombre,params)=>must(nombre,db.rpc(nombre,params));

const CUENTAS={
 cliente:{email:'cliente.manual@contratacr.test',nombre:'Lucía Méndez Arias',rol:'client',proveedor:false,telefono:'+506 7000 0061',
  titulo:'Cliente de prueba',uso:'Ver el sitio como alguien que solo contrata: solicitudes, favoritos, reseñas y mensajes. Tiene una solicitud y una conversación con «Profesional de prueba», y una reseña en el restaurante de «Dueño de negocio de prueba».'},
 profesional:{email:'profesional.manual@contratacr.test',nombre:'Andrés Quesada Mora',rol:'professional',proveedor:true,telefono:'+506 7000 0062',
  titulo:'Profesional de prueba',uso:'Profesional individual (electricista, Heredia): perfil público, servicios, zona de trabajo y fotos. Recibió una solicitud de «Cliente de prueba», le mandó una propuesta y una cotización, y tiene una reseña de ella.'},
 negocio:{email:'negocio.manual@contratacr.test',nombre:'Sofía Campos Rivera',rol:'client',proveedor:false,telefono:'+506 7000 0063',
  titulo:'Dueño de negocio de prueba',uso:'Dueña de UN restaurante del directorio (reclamo aprobado): herramientas del negocio en Mi panel, menú, fotos y respuesta a reseñas.'},
 admin:{email:'admin.manual@contratacr.test',nombre:'Admin ContrataCR',rol:'admin',proveedor:false,telefono:null,
  titulo:'Admin ContrataCR',uso:'Administrador. Su «Mi negocio» es la demostración con la empresa ContrataCR (datos de ejemplo). La primera vez que entre al panel de administración le pedirá activar la verificación en dos pasos (TOTP).'},
};

// ---------------------------------------------------------------- archivo local de contraseñas
function leerArchivo(){
 const out={};if(!fs.existsSync(ARCHIVO))return out;
 const txt=fs.readFileSync(ARCHIVO,'utf8');
 for(const bloque of txt.split(/^## /m).slice(1)){
  const correo=bloque.match(/^- Correo: (\S+)/m)?.[1],clave=bloque.match(/^- Contraseña: `([^`]+)`/m)?.[1];
  if(correo&&clave)out[correo.toLowerCase()]=clave;
 }
 return out;
}
function escribirArchivo(claves,lugar){
 fs.mkdirSync(path.dirname(ARCHIVO),{recursive:true,mode:0o700});
 const lineas=['# Cuentas de prueba manuales (test.contratacr.com)','',
  `Generado por scripts/seed-cuentas-manuales.mjs el ${new Date().toISOString().slice(0,16).replace('T',' ')} UTC. Solo el entorno de prueba.`,
  'Archivo privado: no lo copie al repositorio ni lo comparta. Después de cada sincronización de producción a test, vuelva a correr el script.',''];
 for(const c of Object.values(CUENTAS)){
  lineas.push(`## ${c.titulo}`,`- Rol: ${c.rol==='admin'?'administrador':c.rol==='professional'?'profesional':'cliente'}`,`- Correo: ${c.email}`,
   claves[c.email]?`- Contraseña: \`${claves[c.email]}\``:'- Contraseña: (desconocida: corra el script con --reset-password)',`- Para qué: ${c.uso}`);
  if(c===CUENTAS.negocio&&lugar)lineas.push(`- Negocio: ${lugar.name} — ${SITE}/negocios/${lugar.slug}`);
  lineas.push('');
 }
 fs.writeFileSync(ARCHIVO,lineas.join('\n'),{mode:0o600});
 fs.chmodSync(ARCHIVO,0o600);
}
const claveNueva=()=>`${crypto.randomBytes(18).toString('base64url')}-Cr7!`;

// ---------------------------------------------------------------- --solo: rotar UNA contraseña
if(SOLO){
 const c=Object.values(CUENTAS).find(x=>x.email===SOLO.toLowerCase()||x.email.split('@')[0]===SOLO.toLowerCase());
 if(!c)fail(`--solo: ${SOLO} no es una cuenta manual`);
 const user=await findUser(db,c.email);
 if(!user||user.user_metadata?.manual_test_account!=='cuentas-manuales')fail(`--solo: ${c.email} no existe o no la creó este script; corra el script completo.`);
 const nueva=claveNueva();
 const {error}=await db.auth.admin.updateUserById(user.id,{password:nueva});
 if(error)fail(`no se pudo cambiar la contraseña de ${c.email} (${error.status??''})`);
 // Solo la línea de esa cuenta: el resto del archivo (otras contraseñas, el negocio) queda igual.
 const txt=fs.existsSync(ARCHIVO)?fs.readFileSync(ARCHIVO,'utf8'):'';
 const partes=txt.split(/^(?=## )/m);
 const i=partes.findIndex(b=>b.includes(`- Correo: ${c.email}`));
 if(i<0){escribirArchivo({...leerArchivo(),[c.email]:nueva},null);}
 else{partes[i]=partes[i].replace(/^- Contraseña: .*$/m,`- Contraseña: \`${nueva}\``);fs.writeFileSync(ARCHIVO,partes.join(''),{mode:0o600});fs.chmodSync(ARCHIVO,0o600);}
 const res=await fetch(`${URL_API}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email:c.email,password:nueva})});
 const body=await res.json().catch(()=>({}));
 log('solo',`${c.titulo}: contraseña nueva guardada en ${ARCHIVO.replace(os.homedir(),'~')}; entrada ${res.ok&&body.access_token?'OK':`FALLÓ (${res.status})`}`);
 process.exit(res.ok&&body.access_token?0:1);
}

// ---------------------------------------------------------------- cuentas
const guardadas=leerArchivo(),claves={};
const ids={};
for(const [k,c] of Object.entries(CUENTAS)){
 const metadata={full_name:c.nombre,role:c.rol,is_provider:c.proveedor,onboarding_completed:true,professional_signup_started:false,manual_test_account:'cuentas-manuales'};
 let user=await findUser(db,c.email);
 if(user){
  if(user.user_metadata?.manual_test_account&&user.user_metadata.manual_test_account!=='cuentas-manuales')fail(`${c.email} existe y no la creó este script.`);
  const nueva=RESET?claveNueva():null;
  const {error}=await db.auth.admin.updateUserById(user.id,{...(nueva?{password:nueva}:{}),email_confirm:true,user_metadata:{...(user.user_metadata??{}),...metadata},ban_duration:'none'});
  if(error)fail(`no se pudo actualizar ${c.email} (${error.status??''})`);
  claves[c.email]=nueva??guardadas[c.email]??null;
  log('cuenta',`${c.titulo}: existe${nueva?', contraseña nueva':claves[c.email]?'':' (sin contraseña en el archivo local: use --reset-password)'}`);
 }else{
  const nueva=claveNueva();
  const {data,error}=await db.auth.admin.createUser({email:c.email,password:nueva,email_confirm:true,user_metadata:metadata});
  if(error||!data?.user)fail(`no se pudo crear ${c.email} (${error?.status??''} ${error?.code??''})`);
  user=data.user;claves[c.email]=nueva;log('cuenta',`${c.titulo}: creada`);
 }
 // Guardar en cuanto hay una contraseña nueva: si algo falla después, no se pierde.
 escribirArchivo({...guardadas,...claves},null);
 ids[k]=user.id;
 await must(`perfil ${k}`,db.from('profiles').upsert({id:user.id,email:c.email,full_name:c.nombre,phone:c.telefono,role:c.rol,is_provider:c.proveedor,
  onboarding_completed:true,is_disabled:false,client_identity_status:'verified',whatsapp_opt_in:false,
  avatar_url:k==='profesional'?`${SITE}/hero/slides/electricidad-p-640.webp`:null,
  created_app_environment:'cuentas-manuales',created_source_host:'test.contratacr.com'},{onConflict:'id'}));
}

// Solo el profesional tiene ficha profesional (el admin recibe una OCULTA del sembrado Pro).
for(const k of ['cliente','negocio']){
 const {data}=await db.from('professionals').select('id').eq('profile_id',ids[k]);
 if(data?.length)log('aviso',`${CUENTAS[k].titulo} tiene ficha profesional; no se borra (revísela a mano).`);
}

// ---------------------------------------------------------------- profesional
const PRO_ID=id('profesional');
const foto=nombre=>`${SITE}/hero/slides/${nombre}`;
const proRow={
 id:PRO_ID,profile_id:ids.profesional,slug:'electricidad-quesada-prueba',business_name:'Electricidad Quesada',public_business_name_only:false,
 account_type:'individual',category_id:'electricidad',professions:['electricidad'],
 bio:'Electricista con 12 años de experiencia en casas y locales comerciales de Heredia y San José. Instalaciones nuevas, revisión de tableros, cambio de cableado y reparación de fallas. Trabajo limpio, con garantía y factura electrónica.',
 whatsapp:CUENTAS.profesional.telefono,call_phone:CUENTAS.profesional.telefono,allow_phone_call:true,contact_email:CUENTAS.profesional.email,
 contact_preference:'ambas',years_experience:12,is_verified:true,verification_status:'verified',is_featured:false,is_available:true,is_banned:false,
 oculto_del_buscador:false,availability_public:true,service_type:'mobile',videoconsulta:false,languages:['es'],insurance_networks:[],
 provincia_id:'he',canton_id:'he-he',lat:9.9981,lng:-84.1166,coverage_country:false,coverage_provincias:['he'],
 workplaces:[
  {id:'cm_pro_he',name:'Toda la provincia de Heredia',level:'provincia',address:'',provinciaId:'he'},
  {id:'cm_pro_sj_sj',name:'San José, San José',level:'canton',address:'',cantonId:'sj-sj',provinciaId:'sj'},
  {id:'cm_pro_sj_mo',name:'Montes de Oca, San José',level:'canton',address:'',cantonId:'sj-mo',provinciaId:'sj'},
 ],
 services:[
  {id:'cm-svc-instalaciones',category:'electricidad',name:'Instalaciones eléctricas residenciales',active:true,price:'Desde ₡35 000',priceType:'por_proyecto',priceAmount:35000,
   modalities:['in_person'],startedAt:'2014-03',imageUrl:foto('electricidad-l-1280.webp'),description:'Tomacorrientes, apagadores, luminarias y circuitos nuevos, con materiales certificados.'},
  {id:'cm-svc-tablero',category:'electricidad',name:'Revisión y cambio de tablero',active:true,price:'Desde ₡60 000',priceType:'por_proyecto',priceAmount:60000,
   modalities:['in_person'],startedAt:'2014-03',description:'Diagnóstico de breakers, balance de cargas y cambio de tablero con su respectiva rotulación.'},
  {id:'cm-svc-fallas',category:'electricidad',name:'Atención de fallas eléctricas',active:true,price:'Visita ₡15 000',priceType:'por_hora',priceAmount:15000,
   modalities:['in_person'],startedAt:'2014-03',description:'Cortos, breakers que se disparan y tomacorrientes sin corriente. Visita el mismo día en Heredia.'},
 ],
 portfolio_urls:[foto('electricidad-l-1280.webp'),foto('remodelacion-l-1280.webp')],
 portfolio_items:[
  {id:'cm-caso-tablero',profession:'electricidad',title:'Cambio de tablero en casa de habitación',description:'Tablero de 12 espacios, rotulado y balance de cargas en una casa en San Pablo de Heredia.',recipient:'Familia en San Pablo',date:'2026',photos:[foto('electricidad-l-1280.webp')],likes:3},
  {id:'cm-caso-local',profession:'electricidad',title:'Iluminación de local comercial',description:'Luminarias LED y circuitos independientes para un local de 80 m² en Barva.',recipient:'Local comercial en Barva',date:'2025',photos:[foto('remodelacion-l-1280.webp')],likes:1},
 ],
 certifications:[{id:'cm-cert-cfia',name:'Técnico en Electricidad',institution:'INA',year:'2013',profession:'electricidad'}],
 social_links:{},created_app_environment:'cuentas-manuales',created_source_host:'test.contratacr.com',updated_at:iso(),
};
{
 const {data:previo}=await db.from('professionals').select('id').eq('profile_id',ids.profesional).maybeSingle();
 if(previo&&previo.id!==PRO_ID){const resto={...proRow};delete resto.id;await must('ficha profesional',db.from('professionals').update(resto).eq('id',previo.id));proRow.id=previo.id;}
 else await must('ficha profesional',db.from('professionals').upsert(proRow,{onConflict:'id'}));
 log('profesional',`ficha /profesional/${proRow.slug}`);
}
const proId=proRow.id;

// ---------------------------------------------------------------- cliente ↔ profesional
const cli=CUENTAS.cliente,pro=CUENTAS.profesional;
const snap={client_name_snapshot:cli.nombre,client_email_snapshot:cli.email,client_phone_snapshot:cli.telefono,client_identity_status:'verified'};
const origen={created_app_environment:'cuentas-manuales',created_source_host:'test.contratacr.com'};
const P={abierta:id('proyecto-abierto'),dirigida:id('proyecto-dirigido'),hecha:id('proyecto-finalizado')};
await must('proyectos',db.from('projects').upsert([
 {id:P.dirigida,client_id:ids.cliente,category_id:'electricidad',title:'Cambiar el tablero eléctrico de la casa',
  description:'El tablero es viejo y un breaker se dispara cuando uso la cocina y la lavadora a la vez. Casa de dos plantas en San Pablo de Heredia.',
  provincia_id:'he',canton_id:'he-sp',budget_min:60000,budget_max:150000,timeline:'Este mes',status:'open',contact_mode:'proposals',
  target_professional_id:proId,allow_direct_contact:false,accepted_professional_id:null,created_at:iso(-3),updated_at:iso(-1),...snap,...origen},
 {id:P.abierta,client_id:ids.cliente,category_id:'pintura',title:'Pintar la sala y el comedor',
  description:'Sala y comedor juntos, unos 40 m² de pared. Paredes en buen estado, solo hay que preparar y pintar.',
  provincia_id:'he',canton_id:'he-sp',budget_min:80000,budget_max:180000,timeline:'Próximo mes',status:'open',contact_mode:'proposals',
  allow_direct_contact:true,accepted_professional_id:null,created_at:iso(-2),updated_at:iso(-2),...snap,...origen},
 {id:P.hecha,client_id:ids.cliente,category_id:'electricidad',title:'Instalar tomacorrientes en la cocina',
  description:'Dos tomacorrientes dobles nuevos en la pared de la cocina, con su propio circuito.',
  provincia_id:'he',canton_id:'he-sp',budget_min:30000,budget_max:60000,timeline:'Esta semana',status:'completed',contact_mode:'proposals',
  allow_direct_contact:true,accepted_professional_id:proId,work_done_at:iso(-20),completed_at:iso(-19),created_at:iso(-30),updated_at:iso(-19),...snap,...origen},
],{onConflict:'id'}));
const PROP={dirigida:id('propuesta-dirigida'),hecha:id('propuesta-finalizada')};
const propSnap={professional_user_id_snapshot:ids.profesional,professional_name_snapshot:pro.nombre,professional_email_snapshot:pro.email,...origen};
await must('propuestas',db.from('proposals').upsert([
 {id:PROP.dirigida,project_id:P.dirigida,professional_id:proId,price:95000,price_max:120000,needs_visit:true,start_when:'this_week',status:'pending',
  message:'Buenas, doña Lucía. Puedo pasar a revisar el tablero el jueves. El cambio incluye tablero de 12 espacios, breakers nuevos y rotulación. Le dejo la cotización detallada.',created_at:iso(-2),...propSnap},
 {id:PROP.hecha,project_id:P.hecha,professional_id:proId,price:45000,price_max:null,needs_visit:false,start_when:'this_week',status:'accepted',message:'Le instalo los dos tomacorrientes con circuito independiente, materiales incluidos.',created_at:iso(-29),...propSnap},
],{onConflict:'id'}));
const COT=id('cotizacion');
{
 const items=[{description:'Tablero de 12 espacios con breakers',quantity:1,unit_price:65000},{description:'Mano de obra, rotulación y pruebas',quantity:1,unit_price:30000}];
 const total=95000,impuesto=Math.round(total-total/1.13);
 const {data:hay}=await db.from('quotes').select('id').eq('id',COT).maybeSingle();
 const fila={professional_id:proId,client_id:ids.cliente,project_id:P.dirigida,proposal_id:PROP.dirigida,title:'Cambio de tablero eléctrico',items,tax_mode:'incluido',
  subtotal:total,tax_amount:impuesto,total,notes:'Incluye materiales y garantía de 6 meses. Precio con IVA.',valid_until:fecha(20),status:'sent',
  client_name:cli.nombre,client_phone:cli.telefono,client_email:cli.email,deleted_at:null,...origen};
 if(hay)await must('cotización',db.from('quotes').update(fila).eq('id',COT));
 else{
  // Igual que /api/quotes: código público aleatorio de 12 caracteres y número correlativo del profesional.
  const ABC='abcdefghjkmnpqrstuvwxyz23456789',b=crypto.randomBytes(12);let codigo='';for(let i=0;i<12;i++)codigo+=ABC[b[i]%ABC.length];
  const ult=await db.from('quotes').select('quote_number').eq('professional_id',proId).order('quote_number',{ascending:false}).limit(1).maybeSingle();
  await must('cotización',db.from('quotes').insert({id:COT,public_code:codigo,quote_number:Number(ult.data?.quote_number??0)+1,...fila}));
 }
}
const CITA=id('cita-finalizada');
await must('cita',db.from('bookings').upsert({id:CITA,professional_id:proId,client_id:ids.cliente,category_id:'electricidad',
 service_description:'Instalar dos tomacorrientes dobles en la cocina',preferred_date:fecha(-22),preferred_date_text:'La semana pasada',scheduled_date:fecha(-21),scheduled_time:'09:00',
 status:'completed',client_name:cli.nombre,client_email:cli.email,client_phone:cli.telefono,work_done_at:iso(-20),completed_at:iso(-19),
 created_at:iso(-25),updated_at:iso(-19),...origen},{onConflict:'id'}));
await must('reseña al profesional',db.from('reviews').upsert({id:id('resena-profesional'),professional_id:proId,client_id:ids.cliente,booking_id:CITA,project_id:P.hecha,
 job_title:'Tomacorrientes en la cocina',rating:5,comment:'Llegó puntual, explicó todo y dejó la cocina limpia. Los tomacorrientes quedaron con su propio circuito. Muy recomendado.',
 client_name_snapshot:cli.nombre,client_email_snapshot:cli.email,created_at:iso(-18),...origen},{onConflict:'id'}));
await must('favorito',db.from('saved_professionals').upsert({client_id:ids.cliente,professional_id:proId,created_at:iso(-18),
 snapshot:{id:proId,slug:proRow.slug,fullName:proRow.business_name,avatarUrl:`${SITE}/hero/slides/electricidad-p-640.webp`,categoryIcon:'',categoryId:'electricidad',
  provinceName:'Heredia',cantonName:'Heredia',ratingAvg:5,reviewCount:1,isVerified:true}},{onConflict:'client_id,professional_id'}));
const CONV=id('conversacion');
await must('conversación previa',db.from('direct_conversations').delete().eq('client_id',ids.cliente).eq('professional_id',proId).neq('id',CONV));
const M=[
 {id:id('mensaje-1'),sender_id:ids.cliente,body:'Hola, don Andrés. Le mandé la solicitud del tablero. ¿Podría venir esta semana?',created_at:iso(-2.5),read_at:iso(-2.4)},
 {id:id('mensaje-2'),sender_id:ids.profesional,body:'Con gusto. Le dejé la propuesta y la cotización. ¿Le sirve el jueves a las 9 a. m.?',created_at:iso(-2),read_at:iso(-1.9)},
 {id:id('mensaje-3'),sender_id:ids.cliente,body:'Sí, el jueves está bien. Gracias.',created_at:iso(-1)},
];
await must('conversación',db.from('direct_conversations').upsert({id:CONV,client_id:ids.cliente,professional_id:proId,professional_profile_id:ids.profesional,
 project_id:P.dirigida,proposal_id:PROP.dirigida,subject:'Cambio de tablero eléctrico',status:'open',last_message:M[2].body,last_message_at:M[2].created_at,
 last_sender_id:ids.cliente,client_unread_count:0,professional_unread_count:1,created_at:M[0].created_at,updated_at:M[2].created_at},{onConflict:'id'}));
await must('mensajes',db.from('direct_messages').upsert(M.map(m=>({conversation_id:CONV,read_at:null,...m})),{onConflict:'id'}));
log('cliente',`3 solicitudes, 1 propuesta pendiente + cotización, 1 trabajo terminado con reseña, 1 favorito, 1 conversación`);

// ---------------------------------------------------------------- dueño de negocio
const PREFERIDO='andiamo-la-a94fd7';
let lugar=null;
{
 const propios=await must('lugares del dueño',db.from('dir_place_managers').select('place_id').eq('user_id',ids.negocio).eq('status','active').eq('role','owner'));
 if(propios.length)lugar=await must('lugar',db.from('dir_places').select('id,slug,name,vertical_id,claim_status').eq('id',propios[0].place_id).single());
 if(!lugar){
  const pref=await must('lugar preferido',db.from('dir_places').select('id,slug,name,vertical_id,claim_status').eq('slug',PREFERIDO).eq('status','published').maybeSingle());
  if(pref&&pref.claim_status==='unclaimed')lugar=pref;
 }
 if(!lugar){
  const cands=await must('restaurantes',db.from('dir_places').select('id,slug,name,vertical_id,claim_status').eq('vertical_id','restaurant').eq('status','published').eq('claim_status','unclaimed').limit(200));
  const fotos=await must('fotos',db.from('dir_place_media').select('place_id').in('place_id',cands.map(c=>c.id)).neq('status','removed'));
  const n={};for(const f of fotos)n[f.place_id]=(n[f.place_id]||0)+1;
  lugar=cands.sort((a,b)=>(n[b.id]||0)-(n[a.id]||0))[0]??null;
 }
 if(!lugar)fail('no hay un restaurante libre en la muestra del directorio.');
}
const esDueno=async()=>(await must('dueño',db.from('dir_place_managers').select('id').eq('place_id',lugar.id).eq('user_id',ids.negocio).eq('status','active'))).length>0;
if(!(await esDueno())){
 // Reclamo real: la dueña lo abre por revisión de documentos y el administrador lo aprueba (nunca la misma persona).
 let claim=(await must('reclamo abierto',db.from('dir_place_claims').select('id').eq('place_id',lugar.id).eq('claimant_id',ids.negocio).in('status',['open','code_sent']))).at(0)?.id;
 if(!claim){
  const previos=(await must('reclamos previos',db.from('dir_place_claims').select('id').eq('place_id',lugar.id).eq('claimant_id',ids.negocio))).length;
  claim=id(`reclamo:${lugar.id}:${previos}`);
  const pdf=Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
  const sha=crypto.createHash('sha256').update(pdf).digest('hex');
  const ruta=`dir-claims/${claim}/municipal_license-${sha.slice(0,16)}.pdf`;
  // Como /api/lugar/[slug]/reclamo/documentos: se registra el documento ANTES de abrir el reclamo y luego se sube.
  await rpc('dir_claim_upload_record',{p_actor:ids.negocio,p_input:{claimId:claim,path:ruta,kind:'municipal_license',mime:'application/pdf',size:pdf.length,sha256:sha}});
  const up=await db.storage.from('dir-claim-documents').upload(ruta,pdf,{contentType:'application/pdf',upsert:true});
  if(up.error)log('aviso',`documento del reclamo no subido: ${up.error.message}`);
  await rpc('dir_claim_open',{p_actor:ids.negocio,p_input:{actionId:id(`accion-reclamo:${claim}`),claimId:claim,slug:lugar.slug,method:'document_review',
   note:'Soy la dueña del restaurante. Adjunto la patente municipal (cuenta de prueba).',evidence:{documents:[{path:ruta,kind:'municipal_license'}]}}});
 }
 await rpc('dir_claim_review',{p_actor:ids.admin,p_input:{actionId:id(`accion-aprobar:${claim}`),claimId:claim,decision:'approve',reason:'Patente municipal revisada (cuenta de prueba).'}});
 if(!(await esDueno()))fail('el reclamo se aprobó pero la dueña no quedó como administradora del lugar.');
}
log('negocio',`dueña de «${lugar.name}» (/negocios/${lugar.slug})`);

if(['restaurant','cafe_bar'].includes(lugar.vertical_id)){
 const mut=(clave,input)=>rpc('pro_menu_mutate',{p_actor:ids.negocio,p_member:null,p_input:{actionId:id(`menu:${lugar.id}:${clave}`),placeId:lugar.id,...input}});
 const ajustes=await db.from('pro_menu_settings').select('revision').eq('place_id',lugar.id).maybeSingle();
 if(!ajustes.data||ajustes.data.revision===0)await mut('ajustes',{action:'settings',revision:0,pricesIncludeIva:true,pricesIncludeService:true,serviceCharge:true});
 const MENU=[
  {clave:'entradas',nameEs:'Entradas',items:[
   {nameEs:'Bruschetta de tomate y albahaca',descriptionEs:'Pan artesanal tostado, tomate fresco, albahaca y aceite de oliva.',priceMinor:450000,dietary:['vegetariano']},
   {nameEs:'Carpaccio de res',descriptionEs:'Láminas finas de lomo, rúcula, alcaparras y parmesano.',priceMinor:690000}]},
  {clave:'pastas',nameEs:'Pastas',items:[
   {nameEs:'Fettuccine Alfredo',descriptionEs:'Salsa cremosa de mantequilla y parmesano.',priceMinor:750000,dietary:['vegetariano']},
   {nameEs:'Lasaña de la casa',descriptionEs:'Carne molida, salsa de tomate, bechamel y mozzarella gratinada.',priceMinor:820000},
   {nameEs:'Penne arrabbiata',descriptionEs:'Salsa de tomate con chile y ajo.',priceMinor:690000,dietary:['vegetariano','vegano','picante']}]},
  {clave:'postres',nameEs:'Postres',items:[
   {nameEs:'Tiramisú',descriptionEs:'Bizcocho con café, mascarpone y cacao.',priceMinor:390000,dietary:['vegetariano']},
   {nameEs:'Panna cotta de maracuyá',descriptionEs:'Crema cocida con salsa de maracuyá.',priceMinor:350000,dietary:['vegetariano','sin_gluten']}]},
 ];
 let n=0;
 for(const s of MENU){
  const sid=id(`menu-seccion:${lugar.id}:${s.clave}`);
  const hay=await db.from('pro_menu_sections').select('id').eq('id',sid).maybeSingle();
  if(!hay.data)await mut(`seccion:${s.clave}`,{action:'section_create',sectionId:sid,section:{nameEs:s.nameEs}});
  for(const [i,item] of s.items.entries()){
   const iid=id(`menu-plato:${lugar.id}:${s.clave}:${i}`);
   const ya=await db.from('pro_menu_items').select('id').eq('id',iid).maybeSingle();
   if(!ya.data){await mut(`plato:${s.clave}:${i}`,{action:'item_create',itemId:iid,sectionId:sid,item:{...item,status:'published'}});n++;}
  }
 }
 log('negocio',`menú: 3 secciones, 7 platos${n?` (${n} nuevos)`:''}`);
}

// Reseña del cliente en el negocio y respuesta de la dueña.
{
 const RID=id(`resena-lugar:${lugar.id}`);
 let r=(await must('reseña del lugar',db.from('dir_reviews').select('id,moderation_status,owner_reply').eq('place_id',lugar.id).eq('author_id',ids.cliente))).at(0);
 if(!r){
  await rpc('dir_review_submit',{p_actor:ids.cliente,p_input:{actionId:id(`accion-resena:${RID}`),reviewId:RID,slug:lugar.slug,revision:0,rating:4.5,
   comment:'La lasaña estuvo muy buena y el servicio fue atento. Para ir en familia. Volvería por el tiramisú.',authorName:'Lucía M.'}});
  r=(await must('reseña del lugar',db.from('dir_reviews').select('id,moderation_status,owner_reply').eq('id',RID))).at(0);
 }
 if(r?.moderation_status==='published'&&!r.owner_reply){
  await rpc('dir_review_reply_write',{p_actor:ids.negocio,p_member:null,p_input:{actionId:id(`accion-respuesta:${r.id}`),reviewId:r.id,replyRevision:0,
   reply:'¡Muchas gracias por su visita, Lucía! Nos alegra que le gustara. La esperamos pronto.'}});
 }
 log('negocio','reseña del cliente con respuesta de la dueña');
}
escribirArchivo(claves,lugar);

// ---------------------------------------------------------------- admin: «Mi negocio» = ContrataCR
if(SIN_PRO_DEMO)log('admin','sembrado Pro omitido (--sin-pro-demo)');
else{
 log('admin','sembrando «Mi negocio» con la empresa ContrataCR (seed-pro-demo.mjs, modo destino; unos 20-25 minutos)…');
 // Los integrantes del equipo y el cliente del portal son cuentas ficticias de esta empresa: claves aleatorias que nadie usa.
 const equipo=Object.fromEntries(['gerencia','administracion','supervisor','diseno','lectura','cliente'].map(k=>[k,claveNueva()+claveNueva()]));
 const correr=extra=>{
  const r=spawnSync(process.execPath,['scripts/pro/demo/seed-pro-demo.mjs','test','--target-email-env','CUENTAS_MANUALES_ADMIN','--apply',...extra],{cwd:ROOT,stdio:['ignore','pipe','pipe'],
   env:{...process.env,TARGET_ENV:'test',CUENTAS_MANUALES_ADMIN:CUENTAS.admin.email,PRO_DEMO_TEST_PASSWORD:JSON.stringify(equipo)},encoding:'utf8',maxBuffer:64*1024*1024});
  const salida=`${r.stdout||''}${r.stderr||''}`,resumen=salida.slice(salida.lastIndexOf('{\n')).trim();
  const fallidas=[...resumen.matchAll(/"([a-z-]+)": "FAILED/g)].map(m=>m[1]);
  return {r,salida,resumen,fallidas};
 };
 let x=correr([]);
 // En la primera corrida algunas secciones (finanzas) dependen de filas que otras crean en la misma pasada: una segunda
 // pasada solo de lo que falló las completa (observado 2026-12-14).
 if(x.r.status!==0&&x.fallidas.length){log('admin',`segunda pasada de: ${x.fallidas.join(', ')}`);x=correr(['--only',x.fallidas.join(',')]);}
 for(const l of x.salida.split('\n'))if(/skipp|FAILED|ABORTED|error/i.test(l)&&!x.resumen.includes(l))console.log(`  ${l.slice(0,300)}`);
 console.log(x.resumen||x.salida.split('\n').slice(-20).join('\n'));
 if(x.r.status!==0)log('aviso',`seed-pro-demo terminó con código ${x.r.status}; revise la salida`);
}

// ---------------------------------------------------------------- verificación: entrar con la contraseña (sin navegador)
// Tras el sembrado Pro (minutos) la conexión HTTP/2 puede estar cerrada por el servidor (GOAWAY): se reintenta.
const pedir=async(url,init)=>{for(let i=0;;i++){try{return await fetch(url,init);}catch(e){if(i>=2)throw e;await new Promise(r=>setTimeout(r,1500));}}};
let fallas=0;
for(const [k,c] of Object.entries(CUENTAS)){
 const clave=claves[c.email];
 if(!clave){log('entrada',`${c.titulo}: sin contraseña conocida, no se verifica`);continue;}
 const res=await pedir(`${URL_API}/auth/v1/token?grant_type=password`,{method:'POST',headers:{apikey:KEY,'Content-Type':'application/json'},body:JSON.stringify({email:c.email,password:clave})});
 const body=await res.json().catch(()=>({}));
 if(!res.ok||!body.access_token){fallas++;log('entrada',`${c.titulo}: FALLÓ (${res.status})`);continue;}
 let extra='';
 if(k==='admin'){
  const m=await pedir(`${URL_API}/rest/v1/rpc/session_mfa_satisfied`,{method:'POST',headers:{apikey:KEY,Authorization:`Bearer ${body.access_token}`,'Content-Type':'application/json'},body:'{}'});
  const t=(await m.text()).slice(0,200);
  extra=m.ok?` · session_mfa_satisfied=${t} (false = el panel de admin pedirá activar TOTP)`:` · la API rechaza su sesión sin segundo paso (${m.status}: ${t})`;
 }
 log('entrada',`${c.titulo}: OK${extra}`);
}
console.log(`Listo. Contraseñas en ${ARCHIVO.replace(os.homedir(),'~')} (chmod 600).`);
if(fallas)process.exitCode=1;
