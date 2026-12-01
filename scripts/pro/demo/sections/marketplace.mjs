// Marketplace side of the demo (2026-12-01, visual review): the screens that live outside the Pro hub but that the
// demo company uses every day, so they can be looked at with realistic data instead of an empty state.
//   * Two job posts by the demo company: one with applications (the «Postulantes» panel in «Mis empleos»), one still
//     open for the demo client to apply to (the application page with the CV picker and screening questions).
//   * Applications by two demo accounts with a CV from the CV builder (cv_documents, tipo 'cv').
//   * Two guided requests from the demo client sent ONLY to the demo company («Solicitar cotización»): one already
//     has the company's proposal (client view with proposals), the other has none yet (the pro's «Enviar propuesta»).
// Private by construction: the requests carry target_professional_id, so only the client and the demo company read
// them (migration 650 policies); the jobs belong to the hidden demo professional. Database triggers add in-app
// notices between demo accounts only (job application, new proposal). No e-mail, push token or phone exists.
// Deterministic ids and upserts: a rerun leaves the same rows.
import {must,uuid} from '../lib.mjs';

const S='marketplace';
const day=(anchor,offset)=>new Date(new Date(`${anchor}T15:00:00Z`).getTime()+offset*86400000).toISOString();

const JOBS=[
 {key:'job1',title:'Maestro de obra para remodelaciones residenciales',employment_type:'full_time',workplace_type:'onsite',
  location_label:'Grecia, Alajuela',provincia_id:'al',canton_id:'al-gr',salary_min:650000,salary_max:850000,openings:1,day:-9,
  description:'Buscamos un maestro de obra con experiencia en remodelación de cocinas, baños y ampliaciones de vivienda en el Valle Central. Coordinará cuadrillas de 3 a 5 personas, revisará materiales con la supervisión y mantendrá la bitácora diaria de cada obra.',
  responsibilities:['Coordinar la cuadrilla y el avance diario','Revisar planos y medidas antes de cada etapa','Registrar la bitácora y las fotos de avance'],
  requirements:['Cinco años de experiencia en obra residencial','Lectura de planos','Licencia B1 (deseable)'],
  benefits:['Seguro y aguinaldo de ley','Herramienta de la empresa','Capacitación en seguridad'],
  screening_questions:[
   {id:'experiencia',tipo:'opciones',texto:'¿Cuántos años de experiencia tiene como maestro de obra?',opciones:['Menos de 3','De 3 a 5','Más de 5'],obligatoria:true},
   {id:'licencia',tipo:'si_no',texto:'¿Tiene licencia de conducir B1 al día?',obligatoria:false},
  ]},
 {key:'job2',title:'Asistente administrativa de proyectos',employment_type:'part_time',workplace_type:'hybrid',
  location_label:'San José',provincia_id:'sj',canton_id:'sj-sj',salary_min:420000,salary_max:520000,openings:1,day:-3,
  description:'Apoyo administrativo para cotizaciones, facturas y seguimiento de clientes de la empresa. Trabajo híbrido: tres días en la oficina de San José y dos desde casa, con horario de medio tiempo por la mañana.',
  responsibilities:['Preparar cotizaciones y facturas','Dar seguimiento a pagos y citas de clientes','Ordenar los archivos de cada proyecto'],
  requirements:['Manejo de hojas de cálculo','Buena redacción','Experiencia en servicio al cliente'],
  benefits:['Horario de medio tiempo','Trabajo híbrido'],
  screening_questions:[
   {id:'horario',tipo:'si_no',texto:'¿Puede trabajar de lunes a viernes por la mañana?',obligatoria:true},
   {id:'herramientas',tipo:'texto',texto:'¿Qué programas de facturación ha usado?',obligatoria:false},
  ]},
];

// Applicants (demo accounts) to job1 only; job2 stays open so the demo client can open its application page.
const APPLICANTS=[
 {account:'cliente',status:'shortlisted',day:-6,note:'Puedo empezar la próxima semana y tengo disponibilidad para trabajar fuera de San José.',
  answers:[{id:'experiencia',respuesta:'Más de 5'},{id:'licencia',respuesta:'si'}],
  cv:{titular:'Maestra de obra',ubicacion:'Heredia, Costa Rica',resumen:'Maestra de obra con ocho años en remodelación residencial y acabados. Coordino cuadrillas pequeñas y entrego cada etapa con su bitácora y fotos de avance.',
   experiencia:[{title:'Maestra de obra',organization:'Constructora Las Brisas',period:'03/2019 – Actualidad',description:'Coordiné 25 remodelaciones de cocina y baño\nReduje los reprocesos con una lista de revisión por etapa'},
    {title:'Encargada de acabados',organization:'Acabados del Valle',period:'01/2016 – 02/2019',description:'Pisos, enchapes y cielos en viviendas y locales'}],
   educacion:[{title:'Técnico en Construcción Civil',organization:'INA',period:'2015',description:''}],
   habilidades:['Lectura de planos','Coordinación de cuadrillas','Acabados','Enchapes','Bitácora de obra','Seguridad en obra'],
   idiomas:['Español'],certificaciones:['Trabajo en alturas · INS · 2024']}},
 {account:'lectura',status:'submitted',day:-2,note:'Tengo experiencia en obra gris y acabados.',
  answers:[{id:'experiencia',respuesta:'De 3 a 5'},{id:'licencia',respuesta:'no'}],
  cv:{titular:'Encargado de obra',ubicacion:'Alajuela, Costa Rica',resumen:'Encargado de obra con cuatro años en vivienda unifamiliar. Ordenado con materiales y tiempos.',
   experiencia:[{title:'Encargado de obra',organization:'Construcciones Ulate',period:'02/2021 – Actualidad',description:'Obra gris y acabados de 12 viviendas'}],
   educacion:[{title:'Bachillerato en Educación Media',organization:'Liceo de Alajuela',period:'2016',description:''}],
   habilidades:['Obra gris','Acabados','Control de materiales','Lectura de planos','Trabajo en equipo','Puntualidad'],
   idiomas:['Español','Inglés básico'],certificaciones:[]}},
];

// Guided requests from the demo client to the demo company only (contact_mode 'proposals', target professional).
const REQUESTS=[
 {key:'req1',category_id:'pintura',title:'Pintura interior de sala y dos cuartos',day:-4,provincia_id:'he',canton_id:'he-he',
  description:'Necesito pintar la sala y dos cuartos de la casa. Las paredes tienen algunas manchas de humedad cerca de las ventanas.',
  guided_answers:{scope:'interior',size:'several',paint:'pro',when:'this_month'},
  proposal:{price:185000,price_max:240000,needs_visit:false,start_when:'next_week',
   message:'Con gusto le ayudamos. El precio incluye pintura lavable, sellador para las manchas de humedad y protección de pisos y muebles. Lo hacemos en dos días.'}},
 {key:'req2',category_id:'plomeria',title:'Fuga de agua en el baño principal',day:-1,provincia_id:'he',canton_id:'he-he',
  description:'Hay una fuga pequeña debajo del lavamanos del baño principal y el piso se moja todos los días.',
  guided_answers:{issue:'leak',area:'bathroom',when:'this_week'}},
];

export async function seed(ctx){
 const {db,apply,owner,anchor,log}=ctx;
 const accounts=ctx.accounts||{};
 const client=accounts.cliente;
 const pro=await must('professional',db.from('professionals').select('id,business_name').eq('profile_id',owner).maybeSingle());
 if(!pro)throw new Error('the demo professional row is missing (run core first).');
 let writes=0;
 const profileName=async id=>(await must('profile',db.from('profiles').select('full_name').eq('id',id).maybeSingle()))?.full_name||'';

 // Jobs
 const jobIds={};
 for(const j of JOBS){
  const id=uuid(`${S}:${j.key}`);jobIds[j.key]=id;
  const {key,day:offset,...fields}=j;
  const row={id,employer_id:pro.id,...fields,salary_period:'monthly',currency:'CRC',show_salary:true,status:'published',
   application_deadline:day(anchor,offset+60).slice(0,10),created_at:day(anchor,offset)};
  writes++;if(!apply)continue;
  await must(`job ${key}`,db.from('job_posts').upsert(row,{onConflict:'id'}));
 }

 // CVs and applications
 for(const a of APPLICANTS){
  const who=accounts[a.account];if(!who){log(S,`skipped applicant ${a.account}: account missing`);continue;}
  const name=await profileName(who.id)||who.name||'';
  const datos={cv:{idioma:'es',plantilla:'clasica',nombre:name,correo:'',telefono:'',enlace:'',sugeridas:[],...a.cv}};
  const cvId=uuid(`${S}:cv:${a.account}`),applicationId=uuid(`${S}:application:job1:${a.account}`);
  writes+=2;if(!apply)continue;
  await must(`cv ${a.account}`,db.from('cv_documents').upsert({id:cvId,user_id:who.id,tipo:'cv',titulo:`Currículum de ${name}`.slice(0,120),datos},{onConflict:'id'}));
  const job=JOBS.find(j=>j.key==='job1');
  const answers=a.answers.map(r=>{const q=job.screening_questions.find(x=>x.id===r.id);return {id:r.id,pregunta:q.texto,tipo:q.tipo,respuesta:r.respuesta};});
  const existing=await must('application',db.from('job_applications').select('id,status').eq('job_id',jobIds.job1).eq('applicant_id',who.id).maybeSingle());
  const fields={note:a.note,answers,cover_letter:null,letter_source:'none',cv_source:'builder',cv_document_id:cvId,cv_snapshot:datos};
  if(!existing)await must(`application ${a.account}`,db.from('job_applications').insert({id:applicationId,job_id:jobIds.job1,applicant_id:who.id,status:'submitted',created_at:day(anchor,a.day),...fields}));
  else await must(`application ${a.account} refresh`,db.from('job_applications').update(fields).eq('id',existing.id));
  // The status moves once (it fires the applicant's in-app notice, like the employer's button does).
  if(a.status!=='submitted'&&(!existing||existing.status==='submitted'))await must(`application ${a.account} status`,db.from('job_applications').update({status:a.status}).eq('job_id',jobIds.job1).eq('applicant_id',who.id));
 }

 // Guided requests and the company's proposal
 if(!client){log(S,'skipped requests: demo client missing');}
 else{
  const clientName=await profileName(client.id)||client.name||'Cliente';
  for(const r of REQUESTS){
   const id=uuid(`${S}:${r.key}`);
   const row={id,client_id:client.id,category_id:r.category_id,title:r.title,description:r.description,provincia_id:r.provincia_id,canton_id:r.canton_id,
    status:'open',allow_direct_contact:false,contact_mode:'proposals',target_professional_id:pro.id,guided_answers:r.guided_answers,photo_urls:[],
    client_identity_status:'unverified',client_name_snapshot:clientName,client_email_snapshot:null,client_phone_snapshot:null,created_at:day(anchor,r.day)};
   writes++;if(!apply)continue;
   await must(`request ${r.key}`,db.from('projects').upsert(row,{onConflict:'id'}));
   if(!r.proposal)continue;
   writes++;
   const prev=await must('proposal',db.from('proposals').select('id').eq('project_id',id).eq('professional_id',pro.id).maybeSingle());
   const fields={...r.proposal,updated_at:day(anchor,r.day+1)};
   if(prev)await must(`proposal ${r.key} refresh`,db.from('proposals').update(fields).eq('id',prev.id));
   else await must(`proposal ${r.key}`,db.from('proposals').insert({id:uuid(`${S}:proposal:${r.key}`),project_id:id,professional_id:pro.id,status:'pending',
    professional_user_id_snapshot:owner,professional_name_snapshot:pro.business_name||'',created_at:day(anchor,r.day+1),...fields}));
  }
 }
 ctx.counts.marketplace={jobs:JOBS.length,applications:APPLICANTS.length,requests:REQUESTS.length,proposals:REQUESTS.filter(r=>r.proposal).length};
 ctx.marketplace={jobs:jobIds,requests:Object.fromEntries(REQUESTS.map(r=>[r.key,uuid(`${S}:${r.key}`)]))};
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}

/** Ids the visual review opens (deterministic, the same the seed writes). */
export const MARKETPLACE_IDS={job1:uuid(`${S}:job1`),job2:uuid(`${S}:job2`),req1:uuid(`${S}:req1`),req2:uuid(`${S}:req2`)};
