// Marketing and company tools: received mail linked to projects (row 10), website builder + published version, custom
// domain request (69), contact form + public submissions that become clients and leads (69/06), tracking campaigns with
// costs and lead attribution, ad builder plans (70), e-mail marketing consents, lists, templates, DRAFT campaigns and
// DISABLED automations (71), meeting types, scheduled video meetings and a PAUSED webhook (72), training progress (74)
// and meeting notes with a written transcript (76). Same RPCs as the /api/pro routes, payloads parsed with their schemas.
// Nothing is sent: no test_send/send_now/schedule/run_due/scan, marketing consent recorded by the owner (no opt-in mail),
// site/contact-form submissions without marketing consent, no webhook event emitted (pro_webhook_deliveries stays empty),
// mailbox items stored in mock mode (no OAuth, no network). Not seeded, by design:
// · row 46 (AI documents): results exist only as pro_ai_suggestions written by the AI service; a seeded row would be
//   fabricated AI output, and calling a provider is not allowed.
// · row 68 (portfolio publication): the writer requires 1 to 5 photos and the demo uses no photos; profile metrics are
//   computed from the real leads/jobs seeded elsewhere.
// · row 74 support ticket: pro_support_create opens a real platform case in the admin panel (admin attention row, SLA).
// · row 76 audio: no recording is uploaded (no real audio); notes are typed by the team, not AI-generated.
import crypto from 'node:crypto';
import {must,uuid,tid,seedKey,crDate,crTime,appModules,TARGET,DEMO_NAME,COMPANY_TAGLINE,ownerFirstName} from '../lib.mjs';

const S='marketing';
const mail=local=>`${local}@contratacr.test`;
// Target mode: the website of the target company gets its own address (site slugs are unique).
const SITE_SLUG=TARGET?`contratacr-ejemplo-${TARGET.short}`:'sanchez-monge-construccion';
const SERVICES=[
 ['Remodelación de cocinas','Diseño, demolición, muebles a la medida, sobres de cuarzo o granito e instalaciones eléctricas y de fontanería.'],
 ['Remodelación de baños','Enchapes, grifería, duchas sin marco y muebles flotantes, con impermeabilización garantizada.'],
 ['Construcción de vivienda','Casas de una y dos plantas llave en mano, con planos, permisos y seguimiento por etapas.'],
 ['Terrazas y techos','Estructura metálica, cubiertas de policarbonato o teja y canoas.'],
 ['Mantenimiento de condominios y locales','Pintura de fachadas, sellado de techos, aceras y revisiones programadas.'],
];
// Received mail (mock mailbox): [key,day,from local,from name,subject,snippet,project|null]
const INBOX=[
 ['i1',-12,'c5.cliente.demo','Andrés Mora Jiménez','Desembolso del banco para la etapa de techos',`Buenas tardes, don ${ownerFirstName()}: el banco aprobó el tercer desembolso. Les confirmo para coordinar la compra de la estructura.`,'p5'],
 ['i2',-9,'gabriela.rojas.demo','Gabriela Rojas Vargas','Duda sobre el color del sobre de cuarzo','Buenos días. Vi la muestra del cuarzo blanco y quisiera comparar con el gris claro antes de confirmar.','p1'],
 ['i3',-6,'c2.cliente.demo','Mariana Solís Chaves','Horario para el colado del piso de la terraza','Hola, el sábado no estaremos en la casa. ¿Pueden hacer el colado el viernes por la tarde?','p2'],
 ['i4',-4,'ventas.ferreteria.losangeles','Ferretería Los Ángeles de Escazú','Cotización de grifería para baño principal','Adjuntamos la cotización de la grifería monomando y los accesorios de baño solicitados.','p1'],
 ['i5',-2,'c11.cliente.demo','Jorge Villalobos Mena','Medidas del portón de la cochera','Les envío las medidas que tomé del portón actual para que las revisen antes de la visita.','p10'],
 ['i6',-1,'administracion.c7.demo','Clínica Dental Sonrisa Moravia','Requisitos del Ministerio de Salud','Le comparto la lista de requisitos para el permiso del segundo consultorio, para incluirlos en la propuesta.',null],
];
// Tracking campaigns: [key,name,channel,landing,utm source,medium,campaign,costs [[day,colones,note]]]
const ADS=[
 ['meta','Remodelaciones Escazú y Santa Ana','meta','site','facebook','paid_social','remodelaciones_oeste',[[-80,45000,'Pauta de setiembre'],[-50,45000,'Pauta de octubre'],[-20,60000,'Pauta de noviembre']]],
 ['google','Búsqueda: construcción de casas','google','site','google','cpc','casas_valle_central',[[-60,75000,'Clics de octubre'],[-25,82000,'Clics de noviembre']]],
 ['volante','Volante en ferias del agricultor','print','profile','volante','print','feria_heredia',[[-40,38000,'Impresión de 1000 volantes']]],
];
// Site/contact-form leads (people writing in; e-mails on the reserved .test domain, no phones).
const SITE_SUBMISSIONS=[
 ['s1','Melissa Granados Rojas','melissa.granados.demo','Queremos remodelar la cocina completa: cambiar muebles, sobre y el piso. La cocina mide unos 12 m².','Remodelación de cocinas','Santa Ana, San José','meta'],
 ['s2','Fernando Ugalde Porras','fernando.ugalde.demo','Tenemos un lote en Atenas y buscamos construir una casa de dos dormitorios. Ya contamos con planos preliminares.','Construcción de vivienda','Atenas, Alajuela','google'],
];
const FORM_SUBMISSIONS=[
 ['f1','Diego Salazar Murillo','diego.salazar.demo','El techo de la casa tiene filtraciones en la sala y en un dormitorio. Necesito una revisión antes de que lleguen más lluvias.','Moravia, San José','Techo o canoas','Lo antes posible'],
 ['f2','Natalia Esquivel Vindas','natalia.esquivel.demo','Quiero cambiar la ducha por una sin bordillo y poner enchape nuevo en el baño principal.','Santo Domingo, Heredia','Baño','En 1 a 3 meses'],
];
const MEETING_TYPES=[
 ['visita','Visita técnica al sitio',60,'project_address',null,'Revisión del área, medidas y fotos para preparar la cotización.'],
 ['video','Revisión de propuesta por video',30,'video','meet','Repasamos juntos la cotización y las opciones de acabados.'],
 ['llamada','Llamada de seguimiento',15,'phone',null,'Llamada corta para resolver dudas sobre el avance de la obra.'],
];
const MEETINGS=[
 ['m1','Revisión de acabados de cocina con Gabriela Rojas','meet','p1',3,'10:00',30],
 ['m2','Avance de obra y desembolso con Andrés Mora','teams','p5',6,'16:00',45],
 ['m3','Propuesta del consultorio con la Clínica Sonrisa','zoom','p7',10,'17:30',30],
];
const LIST_NAME='Clientes residenciales';
const LESSONS=['l_company_setup','l_first_quote','l_project','l_billing'];

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const app=appModules(`export {siteContentSchema,siteSubmitSchema,siteSlugSchema} from './src/lib/pro/site';export {contactFormConfigSchema,contactFormMutationSchema,contactFormReadableAnswers} from './src/lib/pro/contact-form';
export {adMutationSchema} from './src/lib/pro/ads-tracking';export {adBuildMutationSchema} from './src/lib/pro/ad-builder';export {adPublisherFor} from './src/lib/pro/integrations/ads/publisher';
export {marketingMutationSchema,marketingListMutationSchema} from './src/lib/pro/marketing';export {meetingTypeMutationSchema} from './src/lib/pro/meeting-types';
export {webhookMutationSchema,meetingMutationSchema} from './src/lib/pro/integrations/webhooks/api';export {trainingLessons} from './src/lib/pro/help-content';`);
 const rpc=(fn,args)=>must(fn,db.rpc(fn,args));
 const one=(table,filters)=>{let q=db.from(table).select('*');for(const [k,v] of Object.entries(filters))q=q.eq(k,v);return must(table,q.limit(1).maybeSingle());};
 let writes=0;
 const c={marketingInbox:0,marketingInboxLinked:0,marketingSiteVersions:0,marketingSiteDomain:0,marketingContactForm:0,marketingSiteLeads:0,marketingFormLeads:0,marketingAdCampaigns:0,marketingAdCosts:0,
  marketingAdAttributions:0,marketingAdBuilds:0,marketingConsents:0,marketingLists:0,marketingTemplates:0,marketingCampaignDrafts:0,marketingAutomations:0,marketingMeetingTypes:0,marketingMeetings:0,
  marketingWebhooks:0,marketingTraining:0,marketingMeetingNotes:0};
 // Runs fn when `missing` is true (counts a pending write; writes only with --apply).
 const step=async(key,missing,fn)=>{c[key]++;if(!missing)return;writes++;if(apply)await fn();};

 // 1. Row 10: received mail (mock mailbox, same store the inbox sync uses) linked to its project.
 const messages=INBOX.map(([k,day,from,name,subject,snippet])=>({remoteId:`demo-${k}`,fromEmail:mail(from),fromName:name,subject,snippet,receivedAt:new Date(crTime(anchor,day,'09:40')).toISOString()}));
 const stored=new Map((await must('inbox',db.from('pro_inbox_messages').select('remote_id,work_id').eq('owner_id',owner).eq('provider','google'))).map(r=>[r.remote_id,r.work_id]));
 const fresh=messages.filter(m=>!stored.has(m.remoteId));
 c.marketingInbox=messages.length;if(fresh.length){writes++;if(apply)await rpc('pro_inbox_store',{p_actor:owner,p_provider:'google',p_mode:'mock',p_messages:fresh});}
 for(const [k,,,,,,project] of INBOX)if(project)await step('marketingInboxLinked',stored.get(`demo-${k}`)!==tid(project),()=>rpc('pro_inbox_link',{p_actor:owner,p_provider:'google',p_remote:`demo-${k}`,p_work:tid(project)}));

 // 2. Row 70: tracking campaigns (UTM + code), recorded spend and attribution of the ad-origin manual leads.
 const adId=k=>uuid(`${S}:ad:${k}`);
 for(const [k,name,channel,landing,src,med,camp,costs] of ADS){
  const row=await one('pro_ad_campaigns',{owner_id:owner,id:adId(k)});
  await step('marketingAdCampaigns',!row,()=>rpc('pro_ad_mutate',{p_actor:owner,p_input:app.adMutationSchema.parse({action:'campaign_save',actionId:uuid(`${S}:ad:${k}:save`),id:adId(k),revision:0,name,channel,landing,utmSource:src,utmMedium:med,utmCampaign:camp,utmContent:''})}));
  for(const [i,[day,amount,note]] of costs.entries()){const id=uuid(`${S}:ad:${k}:cost:${i}`);
   await step('marketingAdCosts',!await one('pro_ad_costs',{owner_id:owner,id}),()=>rpc('pro_ad_mutate',{p_actor:owner,p_input:app.adMutationSchema.parse({action:'cost_add',actionId:uuid(`${S}:ad:${k}:cost:${i}:add`),id,campaignId:adId(k),spentOn:crDate(anchor,day),amountCents:amount*100,note})}));}
 }
 // Manual leads from leads.mjs that came from the Meta ads (fogon: social ad; p2: the terrace, Facebook page).
 for(const [lead,ad] of [['fogon','meta'],['p2','meta']]){const leadId=uuid(`leads:${lead}`);
  if(!await one('pro_lead_center_records',{owner_id:owner,kind:'manual',id:leadId}))continue;
  await step('marketingAdAttributions',!await one('pro_lead_attributions',{owner_id:owner,lead_id:leadId}),()=>rpc('pro_ad_mutate',{p_actor:owner,p_input:app.adMutationSchema.parse({action:'attribute',actionId:uuid(`${S}:attr:${lead}`),id:uuid(`${S}:attr:${lead}:id`),leadId,campaignId:adId(ad)})}));
 }
 // Ad builder (sandbox only): a Meta plan published to the mock adapter and a Google plan kept as draft.
 const builds=[
  {key:'meta',name:'Cocinas y baños: Escazú, Santa Ana y Belén',platform:'meta',objective:'leads',province:'San José',canton:'Escazú',service:'Remodelación de cocinas',daily:8000,total:240000,start:-20,end:10,
   headline:'Remodele su cocina con un presupuesto claro',body:'Visita técnica, diseño y obra con un solo equipo. Pida su cotización sin compromiso.',flow:['submit','publish_sandbox']},
  {key:'google',name:'Construcción de casas en Alajuela y Heredia',platform:'google',objective:'leads',province:'Alajuela',canton:'',service:'Construcción de vivienda',daily:12000,total:360000,start:15,end:45,
   headline:'Construimos su casa llave en mano',body:'Planos, permisos y obra por etapas con seguimiento semanal.',flow:[]},
 ];
 const adb=await rpc('pro_adb_read',{p_actor:owner});
 for(const b of builds){
  const id=uuid(`${S}:build:${b.key}`);let cur=adb.builds.find(x=>x.id===id);
  await step('marketingAdBuilds',!cur,async()=>{cur=(await rpc('pro_adb_mutate',{p_actor:owner,p_input:app.adBuildMutationSchema.parse({action:'save',id,revision:0,name:b.name,platform:b.platform,objective:b.objective,province:b.province,canton:b.canton,service:b.service,
   dailyBudgetCents:b.daily*100,totalBudgetCents:b.total*100,startOn:crDate(anchor,b.start),endOn:crDate(anchor,b.end),headline:b.headline,body:b.body,imageUrl:'',trackingCampaignId:adId(b.key)})})).build;});
  const order=['draft','review','sandbox_published'],target=order[b.flow.length];
  if(cur&&order.indexOf(cur.status)<order.indexOf(target)||(!cur&&b.flow.length)){writes++;
   if(apply)for(const action of b.flow){const now=(await rpc('pro_adb_read',{p_actor:owner})).builds.find(x=>x.id===id);
    if(order.indexOf(now.status)>=order.indexOf(action==='submit'?'review':'sandbox_published'))continue;
    let input=app.adBuildMutationSchema.parse({action,id,revision:now.revision});
    if(action==='publish_sandbox')input={...input,platformRef:(await app.adPublisherFor(now.platform,'mock').publish(now)).platformRef};
    await rpc('pro_adb_mutate',{p_actor:owner,p_input:input});}}
 }

 // 3. Row 69: website (draft → published version), custom domain request (mock: stored, not verified).
 const siteRead=await rpc('pro_site_read',{p_actor:owner});
 const content=app.siteContentSchema.parse({title:DEMO_NAME,description:TARGET?`${COMPANY_TAGLINE}. Cotizaciones claras y seguimiento semanal de cada trabajo.`:'Construcción, remodelación y mantenimiento en el Valle Central desde 2012. Cotizaciones claras y seguimiento semanal de su obra.',language:'es',sections:[
  {type:'hero',enabled:true,heading:'Construimos y remodelamos con orden y a tiempo',subheading:'Cocinas, baños, terrazas y casas llave en mano en el Valle Central, con un presupuesto claro desde el inicio.',cta:'Pedir cotización'},
  {type:'services',enabled:true,heading:'Servicios',items:SERVICES.map(([name,description])=>({name,description}))},
  {type:'portfolio',enabled:false,heading:'Trabajos realizados',photos:[]},
  {type:'reviews',enabled:false,heading:'Lo que dicen los clientes',max:6},
  {type:'area',enabled:true,heading:'Zona de servicio',text:'Trabajamos en San José, Heredia, Alajuela y Cartago. Para obras fuera del Valle Central, consúltenos.'},
  {type:'contact',enabled:true,heading:'Cuéntenos su proyecto',text:'Le respondemos en un día hábil con una propuesta de visita o una cotización preliminar.'}]});
 let site=siteRead.site;
 await step('marketingSiteVersions',!site,async()=>{site=(await rpc('pro_site_mutate',{p_actor:owner,p_input:{action:'save',actionId:uuid(`${S}:site:save`),revision:0,slug:app.siteSlugSchema.parse(SITE_SLUG),theme:'contratacr',content}})).site??(await rpc('pro_site_read',{p_actor:owner})).site;});
 if(!siteRead.versions?.length){writes++;if(apply){const s=(await rpc('pro_site_read',{p_actor:owner})).site;await rpc('pro_site_mutate',{p_actor:owner,p_input:{action:'publish',actionId:uuid(`${S}:site:publish`),revision:s.revision}});}}
 const domain=await rpc('pro_site_domain_read',{p_actor:owner});
 // Target mode: no custom domain request (hostnames are unique and the company is real).
 await step('marketingSiteDomain',!domain.domain&&!TARGET,()=>rpc('pro_site_domain_mutate',{p_actor:owner,p_input:{action:'register',hostname:'www.sanchezmonge-construccion.cr',cnameTarget:'sitios.contratacr.com',
  token:crypto.createHash('sha256').update(seedKey(`${S}:domain-token`)).digest('hex').slice(0,32)}}));
 // Site form submissions (same payload the public route builds; no marketing consent, so no confirmation mail).
 const codes=Object.fromEntries((await must('codes',db.from('pro_ad_campaigns').select('id,code').eq('owner_id',owner))).map(r=>[r.id,r.code]));
 for(const [k,name,local,message,service,area,ad] of SITE_SUBMISSIONS){const submissionId=uuid(`${S}:site-submit:${k}`);
  await step('marketingSiteLeads',!await one('pro_site_submissions',{owner_id:owner,submission_id:submissionId}),async()=>{
   const v=app.siteSubmitSchema.parse({submissionId,name,email:mail(local),phone:'',message,service,area,marketingConsent:false,language:'es',code:codes[adId(ad)]??null,
    utm:{source:ADS.find(a=>a[0]===ad)[4],medium:ADS.find(a=>a[0]===ad)[5],campaign:ADS.find(a=>a[0]===ad)[6]},website:''});
   await rpc('pro_site_submit',{p_slug:SITE_SLUG,p_input:{submissionId,name:v.name,email:v.email,phone:v.phone,message:v.message,service:v.service,area:v.area,marketingConsent:false,consentText:null,code:v.code,utm:v.utm}});});
 }
 // Contact form (Solicitudes › Formulario de contacto): saved, published, two submissions.
 const q1=uuid(`${S}:form:q:tipo`),q2=uuid(`${S}:form:q:plazo`);
 const config=app.contactFormConfigSchema.parse({labels:{name:'Nombre completo',email:'Correo electrónico',phone:'Teléfono',zip:'Código postal',address:'Lugar del proyecto',message:'Describa su proyecto'},
  zip:{show:false,required:false},address:{show:true,required:true},
  questions:[{id:q1,label:'Tipo de trabajo',type:'single',required:true,options:['Cocina','Baño','Techo o canoas','Ampliación','Casa nueva','Otro']},
   {id:q2,label:'¿Para cuándo necesita el trabajo?',type:'single',required:false,options:['Lo antes posible','En 1 a 3 meses','Más adelante']}],
  order:['name','email','phone','address',q1,q2,'message','zip'],confirmation:'Gracias por escribirnos. Revisaremos su solicitud y le responderemos en un día hábil.'});
 let form=(await rpc('pro_contact_form_read',{p_owner:owner})).form;
 await step('marketingContactForm',!form,async()=>{form=(await rpc('pro_contact_form_mutate',{p_owner:owner,p_input:app.contactFormMutationSchema.parse({action:'save',revision:0,config})})).form;});
 if(form?.status!=='published'){writes++;if(apply){form=(await rpc('pro_contact_form_read',{p_owner:owner})).form;form=(await rpc('pro_contact_form_mutate',{p_owner:owner,p_input:app.contactFormMutationSchema.parse({action:'publish',revision:form.revision})})).form;}}
 for(const [k,name,local,message,address,tipo,plazo] of FORM_SUBMISSIONS){const submissionId=uuid(`${S}:form-submit:${k}`);
  await step('marketingFormLeads',!await one('pro_contact_form_submissions',{owner_id:owner,id:submissionId}),async()=>{
   // Same row and readable answers the public route builds. The phone field is left empty: the demo holds no phone numbers.
   const values={name,email:mail(local),address,[q1]:tipo,[q2]:plazo,message},readable=app.contactFormReadableAnswers(form.config,values,'es');
   const stamp=new Intl.DateTimeFormat('es-CR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZone:'America/Costa_Rica'}).format(new Date());
   const row={name,email:mail(local),phone:'',service:('Formulario de contacto: '+name+' · '+stamp).slice(0,160),projectType:'',channel:'',address,description:readable.map(r=>r.label+': '+r.value).join('\n').slice(0,2000)};
   await rpc('pro_contact_form_submit',{p_public:form.publicId,p_submission:submissionId,p_row:row,p_answers:readable});});
 }

 // 4. Row 71: consents recorded by the owner (written evidence), a custom list, a template, DRAFT campaigns, DISABLED automations.
 const consentText=`Acepto recibir novedades, consejos de mantenimiento y ofertas de ${DEMO_NAME} por correo. Puedo darme de baja cuando quiera.`;
 const consents=[['c2','Mariana Solís Chaves',-60],['c4','Condominio Vista Real',-140],['c9','Herrera Contadores Asociados',-160],['c10','Sofía Campos Arias',-85],['c5','Andrés Mora Jiménez',-115]];
 const contacts=await must('mkt contacts',db.from('pro_mkt_contacts').select('id,email,client_id').eq('owner_id',owner));
 for(const [cl,name,day] of consents){const email=`${cl}.cliente.demo@contratacr.test`;
  await step('marketingConsents',!contacts.some(x=>x.email===email),()=>rpc('pro_mkt_mutate',{p_actor:owner,p_mode:'mock',p_base:null,p_input:app.marketingMutationSchema.parse({action:'contact_consent',actionId:uuid(`${S}:consent:${cl}`),email,name,clientId:tid(cl),consentText,evidence:'written',
   note:`Autorización firmada en el contrato del ${crDate(anchor,day)}.`})}));}
 const listId=uuid(`${S}:list:residencial`);
 const lists=await rpc('pro_mkt_lists_read',{p_actor:owner});
 const members=lists.contacts.filter(x=>['c2','c5','c10'].some(cl=>x.email===`${cl}.cliente.demo@contratacr.test`)).map(x=>x.id);
 const list=lists.lists.find(l=>l.id===listId);
 await step('marketingLists',!list,()=>rpc('pro_mkt_lists_mutate',{p_actor:owner,p_input:app.marketingListMutationSchema.parse({action:'create',id:listId,name:LIST_NAME})}));
 if(list&&list.name!==LIST_NAME){writes++;if(apply)await rpc('pro_mkt_lists_mutate',{p_actor:owner,p_input:app.marketingListMutationSchema.parse({action:'rename',id:listId,name:LIST_NAME})});}
 if(apply&&members.length&&(list?.contactIds.length??0)!==members.length){writes++;await rpc('pro_mkt_lists_mutate',{p_actor:owner,p_input:app.marketingListMutationSchema.parse({action:'set_members',id:listId,contactIds:members})});}
 const mkt=await rpc('pro_mkt_read',{p_actor:owner});
 const tplId=uuid(`${S}:mkt-template:temporada`);
 await step('marketingTemplates',!mkt.templates.some(t=>t.id===tplId),()=>rpc('pro_mkt_mutate',{p_actor:owner,p_mode:'mock',p_base:null,p_input:app.marketingMutationSchema.parse({action:'template_save',actionId:uuid(`${S}:mkt-template:temporada:save`),id:tplId,revision:0,
  name:'Boletín de temporada',subject:'Novedades de {{negocio}}',body:'Hola, {{nombre}}:\n\nLe compartimos algunas recomendaciones para cuidar su casa en esta temporada y los trabajos que estamos realizando.\n\nSaludos cordiales,\n{{negocio}}\n\nSi no desea recibir más correos: {{enlace}}'})}));
 const campaigns=[['lluvias','Revisión de techos antes de las lluvias','¿Su techo está listo para las lluvias?','Hola, {{nombre}}:\n\nAntes de la época lluviosa conviene revisar canoas, bajantes y sellos del techo. Este mes ofrecemos la visita técnica sin costo para clientes de {{negocio}}.\n\nSaludos cordiales,\n{{negocio}}\n\nPara darse de baja: {{enlace}}','clients'],
  ['cocinas',"Ideas para remodelar cocinas en 2027",'Ideas para renovar su cocina','Hola, {{nombre}}:\n\nPreparamos una guía con materiales, plazos y costos aproximados para remodelar una cocina. Si le interesa, responda este correo y coordinamos una visita.\n\nSaludos cordiales,\n{{negocio}}\n\nPara darse de baja: {{enlace}}',`list:${listId}`]];
 for(const [k,name,subject,body,segment] of campaigns){const id=uuid(`${S}:campaign:${k}`);
  await step('marketingCampaignDrafts',!mkt.campaigns.some(x=>x.id===id),()=>rpc('pro_mkt_mutate',{p_actor:owner,p_mode:'mock',p_base:null,p_input:app.marketingMutationSchema.parse({action:'campaign_save',actionId:uuid(`${S}:campaign:${k}:save`),id,revision:0,name,subject,body,segment})}));}
 const autos=[['quote_followup',3,'Seguimiento de su cotización','Hola, {{nombre}}:\n\nQueríamos saber si tuvo oportunidad de revisar la cotización. Con gusto le aclaramos cualquier duda.\n\n{{negocio}}\n\nPara darse de baja: {{enlace}}'],
  ['review_request',7,'¿Cómo le pareció nuestro trabajo?','Hola, {{nombre}}:\n\nGracias por confiar en {{negocio}}. Su opinión nos ayuda a mejorar: ¿nos deja un comentario sobre la obra?\n\nPara darse de baja: {{enlace}}']];
 const autoRows=await must('automations',db.from('pro_mkt_automations').select('kind').eq('owner_id',owner));
 for(const [kind,delayDays,subject,body] of autos)
  await step('marketingAutomations',!autoRows.some(r=>r.kind===kind),()=>rpc('pro_mkt_mutate',{p_actor:owner,p_mode:'mock',p_base:null,p_input:app.marketingMutationSchema.parse({action:'automation_save',actionId:uuid(`${S}:automation:${kind}`),kind,revision:0,enabled:false,delayDays,subject,body})}));

 // 5. Row 72: meeting types, scheduled video meetings (mock link, ".invalid" host) and a paused webhook (never delivered).
 const types=(await rpc('pro_meeting_types_read',{p_actor:owner})).types;
 for(const [k,name,minutes,locationKind,videoApp,description] of MEETING_TYPES){const id=uuid(`${S}:meeting-type:${k}`);
  await step('marketingMeetingTypes',!types.some(t=>t.id===id),()=>rpc('pro_meeting_types_mutate',{p_actor:owner,p_input:app.meetingTypeMutationSchema.parse({action:'save',id,revision:0,name,minutes,locationKind,videoApp,description})}));}
 for(const [k,title,provider,project,day,time,durationMinutes] of MEETINGS){const id=uuid(`${S}:meeting:${k}`);
  await step('marketingMeetings',!await one('pro_meetings',{owner_id:owner,id}),async()=>{const input=app.meetingMutationSchema.parse({action:'create',id,title,provider,workId:tid(project),startsAt:crTime(anchor,day,time),durationMinutes});
   const link=crypto.createHash('sha256').update(seedKey(`${S}:meeting-link:${k}`)).digest().subarray(0,9).toString('base64url');
   await rpc('pro_meeting_set',{p_actor:owner,p_input:{...input,joinUrl:`https://${provider}.contratacr.invalid/m/${link}`}});});}
 const hookId=uuid(`${S}:webhook:hoja`);let hook=await one('pro_webhook_endpoints',{owner_id:owner,id:hookId});
 await step('marketingWebhooks',!hook,async()=>{const input=app.webhookMutationSchema.parse({action:'create',name:'Hoja de control de ventas',url:'https://automatizacion.sanchezmonge.invalid/contratacr',events:['quote.accepted','invoice.paid']});
  // Sealed the way newWebhookSecret does without a vault key ('mock' box); the secret is never shown or used.
  const {secretBox,secretHint}=appModules("export {newWebhookSecret} from './src/lib/pro/integrations/webhooks/service';").newWebhookSecret({});
  hook=await rpc('pro_webhook_endpoint_set',{p_actor:owner,p_input:{action:'create',id:hookId,name:input.name,url:input.url,events:input.events,secretBox,secretHint}});});
 hook=await one('pro_webhook_endpoints',{owner_id:owner,id:hookId});
 if(hook&&hook.status==='active'){writes++;if(apply)await rpc('pro_webhook_endpoint_set',{p_actor:owner,p_input:{action:'pause',id:hookId,revision:hook.revision}});}
 else if(!hook)writes++;

 // 6. Row 74: training progress of the owner (four of six lessons).
 const keys=new Set(app.trainingLessons.map(l=>l.key)),done=new Set((await rpc('pro_training_read',{p_actor:owner})).completed.map(x=>x.key));
 for(const lessonKey of LESSONS.filter(k=>keys.has(k)))await step('marketingTraining',!done.has(lessonKey),()=>rpc('pro_training_set',{p_actor:owner,p_input:{lessonKey,completed:true}}));

 // 7. Row 76: meeting notes typed by the team (transcript, summary, action items, decisions); not AI-generated, no audio.
 const NOTES=[
  {k:'n1',project:'p5',title:'Reunión de avance: etapa de techos',transcript:`${ownerFirstName()}: Terminamos las paredes de block y la viga corona. La próxima semana empezamos la estructura de techo.\n${ownerFirstName()}: El banco ya aprobó el tercer desembolso.\n${ownerFirstName()}: Perfecto, con eso compramos la estructura y la teja. Esteban coordina la entrega en obra.\n${ownerFirstName()}: ¿Se mantiene la fecha de casa techada?\n${ownerFirstName()}: Sí, si el clima ayuda, en unas tres semanas.`,
   summary:'Paredes y viga corona terminadas. El tercer desembolso del banco está aprobado; se compra la estructura de techo y la teja. La meta de casa techada se mantiene en unas tres semanas.',
   items:[['Comprar estructura metálica y teja',2],['Coordinar la entrega de materiales en obra',4]],decisions:['Se mantiene la teja de barro acordada en la cotización.']},
  {k:'n2',project:'p1',title:'Revisión de acabados de cocina',transcript:'Valeria: Le traje las muestras del cuarzo blanco y del gris claro.\nGabriela: Me gusta el gris claro, se ensucia menos.\nValeria: El gris claro no cambia el precio. Lo dejamos anotado.\nGabriela: Y para el salpicadero, ¿podemos usar el mismo porcelanato del piso?\nValeria: Sí, quedaría bien. Le enviamos la propuesta actualizada.',
   summary:'La clienta eligió el cuarzo gris claro para el sobre (mismo precio) y el porcelanato del piso para el salpicadero.',items:[['Actualizar la selección del sobre a cuarzo gris claro',1],['Enviar la propuesta de salpicadero',3]],decisions:['Sobre de cuarzo gris claro.','Salpicadero con el mismo porcelanato del piso.']},
 ];
 for(const n of NOTES){const id=uuid(`${S}:meeting-notes:${n.k}`);
  await step('marketingMeetingNotes',!await one('pro_ai_meeting_notes',{owner_id:owner,id}),()=>rpc('pro_ai_meeting_save',{p_actor:owner,p_input:{action:'create',actionId:uuid(`${S}:meeting-notes:${n.k}:create`),id,workId:tid(n.project),recordingId:null,suggestionId:null,
   title:n.title,transcript:n.transcript,summary:n.summary,actionItems:n.items.map(([text,day],i)=>({id:uuid(`${S}:meeting-notes:${n.k}:item:${i}`),text,dueDate:crDate(anchor,day),taskId:null})),decisions:n.decisions}}));}

 Object.assign(ctx.counts,c);
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}
