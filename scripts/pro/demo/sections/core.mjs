// Core: the demo company's accounts (owner, five team members, one linked client: all fictitious, @contratacr.test),
// the owner's active Pro grant, a hidden professionals row, and the workspace document (clients, projects/work,
// catalogue, quotes, inventory movements, availability). Dates spread over the last 6 months and the next 3.
import {createClient} from '@supabase/supabase-js';
import {ACCOUNTS,DEMO_NAME,DEMO_MARKER,COMPANY_TAGLINE,TARGET,demoPasswords,must,tid,crTime,crDate,appModules} from '../lib.mjs';

/** Short address of the demo profile, kept as an alias of the real slug (test only). */
export const DEMO_PROFILE_LINK='sanchez-monge-construccion';

// Client email: fictitious, reserved .test domain (never deliverable). No phone numbers anywhere in the demo.
const mail=key=>`${key}.cliente.demo@contratacr.test`;
export const CLIENTS=[
 {key:'c1',name:'Gabriela Rojas Vargas',group:'Residencial',address:'Barrio Los Ángeles, San Rafael de Escazú, San José',notes:'Remodelación de cocina y baño principal. Prefiere visitas entre 8 y 11 a. m. Tiene acceso al portal del cliente.',email:'gabriela.rojas.demo@contratacr.test'},
 {key:'c2',name:'Mariana Solís Chaves',group:'Residencial',address:'Lomas de Ayarco, Curridabat, San José',notes:'Terraza techada en el patio trasero. Dos perros en la propiedad.'},
 {key:'c3',name:'Café La Montaña de Heredia S.A.',tradeName:'Café La Montaña',group:'Comercial',address:'Avenida Central, calle 4, Heredia centro',notes:'Local comercial de 85 m². Los trabajos se hacen después de las 6 p. m.'},
 {key:'c4',name:'Condominio Vista Real',group:'Condominios',address:'Pozos, Santa Ana, San José',notes:'Mantenimiento anual de áreas comunes. Coordinar con la administración del condominio.'},
 {key:'c5',name:'Andrés Mora Jiménez',group:'Residencial',address:'San Isidro, Grecia, Alajuela',notes:'Casa nueva de 140 m² en lote propio. Financiamiento del banco por desembolsos.'},
 {key:'c6',name:'Laura Quesada Brenes',group:'Residencial',address:'Villas de Ayarco, Tres Ríos, La Unión, Cartago',notes:'Cambio de pisos en sala, comedor y dos dormitorios; pintura interior.'},
 {key:'c7',name:'Clínica Dental Sonrisa Moravia',tradeName:'Clínica Sonrisa',group:'Comercial',address:'Frente a Plaza Lincoln, San Vicente, Moravia, San José',notes:'Adecuación de un segundo consultorio. Requiere permiso del Ministerio de Salud.'},
 {key:'c8',name:'Roberto Alfaro Ureña',group:'Residencial',address:'Barrio Mercedes, Atenas, Alajuela',notes:'Rechazó la propuesta del muro de contención por presupuesto.',archived:true},
 {key:'c9',name:'Herrera Contadores Asociados',tradeName:'Herrera Contadores',group:'Comercial',address:'Sabana Norte, San José',notes:'Remodelación de oficinas terminada en junio. Cliente frecuente.'},
 {key:'c10',name:'Sofía Campos Arias',group:'Residencial',address:'Concepción, San Rafael, Heredia',notes:'Baño de visitas terminado. Pidió presupuesto para la cochera.'},
 {key:'c11',name:'Jorge Villalobos Mena',group:'Residencial',address:'Guácima Abajo, Alajuela',notes:'Cochera techada y portón eléctrico.'},
 {key:'c12',name:'Restaurante El Fogón de Doña Rosa',tradeName:'El Fogón',group:'Comercial',address:'Carretera a Poás, Alajuela',notes:'Consulta por ampliación de cocina industrial.'},
];
// Projects (workspace «work» rows): the Projects hub, agenda and each project's sections key on these ids.
// The work row is the project's appointment (start visit, no overlaps allowed); phases and tasks carry the long dates.
// day = offset from the anchor; len = planned duration in days (used by the schedule section).
export const PROJECTS=[
 {key:'p1',client:'c1',service:'Remodelación de cocina y baño principal',stage:'scheduled',day:-45,len:75,quote:'q1'},
 {key:'p2',client:'c2',service:'Terraza techada de 32 m²',stage:'scheduled',day:-20,len:40,quote:'q2'},
 {key:'p3',client:'c3',service:'Adecuación de local comercial',stage:'quoting',day:6,len:30},
 {key:'p4',client:'c4',service:'Mantenimiento de áreas comunes 2026',stage:'completed',day:-150,len:30,quote:'q4'},
 {key:'p5',client:'c5',service:'Construcción de casa de 140 m²',stage:'scheduled',day:-120,len:210,quote:'q5'},
 {key:'p6',client:'c6',service:'Pisos de porcelanato y pintura interior',stage:'new',day:12,len:15},
 {key:'p7',client:'c7',service:'Adecuación de consultorio dental',stage:'quoting',day:25,len:35},
 {key:'p8',client:'c9',service:'Remodelación de oficinas contables',stage:'completed',day:-170,len:45,quote:'q8'},
 {key:'p9',client:'c10',service:'Baño de visitas',stage:'completed',day:-95,len:20,quote:'q9'},
 {key:'p10',client:'c11',service:'Cochera techada y portón eléctrico',stage:'scheduled',day:45,len:25,quote:'q10'},
 // Earlier, finished job of the linked client (final delivery report she acknowledged).
 {key:'p11',client:'c1',service:'Pintura exterior y sellado de techo',stage:'completed',day:-140,len:12,quote:'q12'},
];
const QUOTES=[
 {key:'q1',client:'c1',title:'Remodelación de cocina y baño principal',status:'accepted',day:-55,lines:[['Demolición y desecho de escombros',1,350000],['Muebles de cocina en melamina con herrajes de cierre suave',1,1850000],['Sobre de cuarzo blanco 3,2 m',1,980000],['Enchape de baño en porcelanato 60×60',18,22000],['Fontanería: cambio de tuberías y grifería',1,420000],['Instalación eléctrica de cocina',1,365000]]},
 {key:'q2',client:'c2',title:'Terraza techada de 32 m²',status:'accepted',day:-30,lines:[['Estructura metálica galvanizada',32,38000],['Cubierta de policarbonato de 8 mm',32,21000],['Piso de concreto lujado',32,15500],['Iluminación LED con interruptor exterior',6,28000]]},
 {key:'q3',client:'c3',title:'Adecuación de local comercial',status:'draft',day:-3,lines:[['Cielo raso en gypsum',60,14500],['Pintura interior',180,3200],['Instalación eléctrica comercial',1,1250000],['Barra de atención en madera de teca',1,890000]]},
 {key:'q4',client:'c4',title:'Mantenimiento anual de áreas comunes',status:'accepted',day:-160,lines:[['Pintura de fachadas',420,2900],['Limpieza y sellado de canoas',1,180000],['Revisión de bombas de agua',1,95000],['Reparación de aceras',24,18500]]},
 {key:'q5',client:'c5',title:'Casa de 140 m² llave en mano',status:'accepted',day:-135,lines:[['Obra gris',140,265000],['Acabados',140,155000],['Sistema eléctrico y fontanería',1,6800000],['Techo con estructura metálica y teja',160,24500]]},
 {key:'q6',client:'c6',title:'Pisos y pintura interior',status:'draft',day:5,lines:[['Porcelanato 60×60 instalado',85,24500],['Pintura interior a dos manos',260,3100],['Rodapié de porcelanato',62,4800]]},
 {key:'q7',client:'c8',title:'Muro de contención en bloque',status:'declined',day:-80,lines:[['Muro en bloque relleno, 1,8 m de alto',24,68000],['Drenaje con tubo perforado',24,9500]]},
 {key:'q8',client:'c9',title:'Remodelación de oficinas',status:'accepted',day:-180,lines:[['Divisiones livianas en gypsum',48,19500],['Cielo suspendido',110,12800],['Piso vinílico',110,16500],['Cableado de red categoría 6',14,38000]]},
 {key:'q9',client:'c10',title:'Baño de visitas',status:'accepted',day:-105,lines:[['Enchape de paredes y piso',22,21000],['Inodoro, lavatorio y grifería',1,385000],['Mueble flotante con espejo',1,240000]]},
 {key:'q10',client:'c11',title:'Cochera techada y portón eléctrico',status:'accepted',day:-10,lines:[['Estructura y techo de cochera',36,42000],['Portón corredizo con motor',1,1450000],['Piso de adoquín',36,17800]]},
 {key:'q12',client:'c1',title:'Pintura exterior y sellado de techo',status:'accepted',day:-150,lines:[['Lavado a presión de fachadas',1,85000],['Pintura elastomérica exterior',210,3400],['Sellado de techo con membrana líquida',95,6800]]},
 {key:'q11',client:'c7',title:'Consultorio dental: propuesta inicial',status:'draft',day:-2,lines:[['Divisiones con aislamiento acústico',26,24500],['Instalaciones de aire comprimido y succión',1,980000],['Piso vinílico clínico',28,22500]]},
];
const PRODUCTS=[
 ['cemento','CEM-50','Cemento gris uso general 50 kg','Materiales','saco',120,30,5600,7200],
 ['varilla','VAR-38','Varilla corrugada #3 grado 40','Materiales','unidad',300,60,2650,3400],
 ['block','BLK-15','Block de concreto 15×20×40','Materiales','unidad',900,200,520,690],
 ['porcelanato','POR-6060','Porcelanato 60×60 beige mate','Acabados','m²',140,40,14500,19800],
 ['pintura','PIN-GAL','Pintura acrílica blanca, galón','Acabados','galón',48,12,11800,15900],
 ['tubo','PVC-12','Tubo PVC 1/2" SDR 13,5','Fontanería','unidad',75,20,1450,2100],
 ['cable','CAB-12','Cable THHN #12, rollo de 100 m','Electricidad','rollo',18,5,32500,41000],
 ['luminaria','LED-18','Panel LED 18 W empotrable','Electricidad','unidad',36,10,6900,9800],
 ['gypsum','GYP-12','Lámina de gypsum 1/2" regular','Materiales','lámina',60,15,6200,8100],
 ['adoquin','ADQ-08','Adoquín de concreto 8 cm','Materiales','m²',40,10,9800,12900],
];
const SERVICES=[
 ['srv-visita','SRV-VIS','Visita técnica y levantamiento','Servicios','visita',25000],
 ['srv-diseno','SRV-DIS','Diseño y planos constructivos','Servicios','proyecto',450000],
 ['srv-hora','SRV-HORA','Hora de maestro de obras','Mano de obra','hora',6500],
 ['srv-peon','SRV-PEON','Hora de ayudante','Mano de obra','hora',3800],
];

export async function findUser(db,email){
 for(let page=1;page<=50;page++){
  const {data,error}=await db.auth.admin.listUsers({page,perPage:1000});if(error)throw error;
  const u=data.users.find(x=>x.email?.toLowerCase()===email);if(u)return u;if(data.users.length<1000)return null;
 }
 return null;
}

export async function seed(ctx){
 const {db,apply,anchor,log}=ctx;
 const passwords=demoPasswords();
 ctx.accounts={};
 // 1. Accounts. Confirmed through the admin API (email_confirm), so Supabase sends no confirmation mail.
 for(const a of ACCOUNTS){
  let user=await findUser(db,a.email);
  // Target mode: the owner is the EXISTING account; it is never created, and its password, profile and metadata are
  // never changed.
  if(a.existing){
   if(!user)throw new Error('target account not found');
   ctx.accounts[a.key]={id:user.id,email:a.email,name:a.name,role:null};log('account',`${a.key}: target account ${user.id.slice(0,8)}…`);continue;
  }
  if(!apply){ctx.accounts[a.key]=user?{id:user.id,email:a.email,name:a.name,role:a.role??null}:null;log('account',`${a.key}: ${user?'exists':'would be created'}`);continue;}
  const password=String(passwords[a.key]||'').trim();
  if(password.length<16)throw new Error(`PRO_DEMO_TEST_PASSWORD needs a 16+ character password for "${a.key}".`);
  const owner=a.kind==='owner';
  const metadata={role:owner?'professional':'client',full_name:a.name,onboarding_completed:true,is_provider:owner,manual_test_account:TARGET?'pro-demo-target':'pro-demo'};
  // Target mode: only fictitious accounts this seed created itself can be updated (marker in their metadata).
  if(TARGET&&user&&user.user_metadata?.manual_test_account!=='pro-demo-target')throw new Error(`account ${a.key}: ${a.email} exists and was not created by this seed`);
  const isNew=!user;
  const res=user?await db.auth.admin.updateUserById(user.id,{password,email_confirm:true,user_metadata:metadata,ban_duration:'none'})
   :await db.auth.admin.createUser({email:a.email,password,email_confirm:true,user_metadata:metadata});
  if(res.error||!res.data.user)throw new Error(`account ${a.key}: ${res.error?.message}`);
  user=res.data.user;
  if(isNew&&TARGET)ctx.created.accounts.add(user.id);
  await must(`profile ${a.key}`,db.from('profiles').upsert({id:user.id,email:a.email,full_name:a.name,phone:null,role:owner?'professional':'client',is_provider:owner,onboarding_completed:true,
   is_disabled:false,whatsapp_opt_in:false,created_app_environment:TARGET?'pro-demo-target':'pro-demo',created_source_host:'test.contratacr.com'},{onConflict:'id'}));
  ctx.accounts[a.key]={id:user.id,email:a.email,name:a.name,role:a.role??null};
  log('account',`${a.key}: ${user.id}`);
 }
 ctx.owner=ctx.accounts.owner?.id||null;
 if(!ctx.owner)return;
 if(apply&&TARGET){
  // Target mode: an active Pro grant and a HIDDEN professionals row only when the account has none; an existing grant or
  // professional profile (its public page) is never changed. What is created here is recorded for the removal.
  const grant=await must('pro grant read',db.from('pro_memberships').select('user_id').eq('user_id',ctx.owner).maybeSingle());
  if(!grant){await must('pro grant',db.from('pro_memberships').insert({user_id:ctx.owner,status:'active',expires_at:null,updated_at:new Date().toISOString()}));ctx.created.singletons.add('pro_memberships:user_id');}
  const pro=await must('professional',db.from('professionals').select('id').eq('profile_id',ctx.owner).maybeSingle());
  if(!pro){
   await must('professional insert',db.from('professionals').insert({profile_id:ctx.owner,slug:`contratacr-ejemplo-${TARGET.short}`,whatsapp:'',business_name:DEMO_NAME,account_type:'empresa',
    bio:`${COMPANY_TAGLINE}. ${DEMO_MARKER}`,oculto_del_buscador:true,is_available:false,availability_public:false,verification_status:'pending',category_id:'construccion',created_app_environment:'pro-demo-target'}));
   ctx.created.singletons.add('professionals:profile_id');
  }
  log('profile',pro?'existing professional profile kept as is':'hidden professional profile created');
 }else if(apply){
  await must('pro grant',db.from('pro_memberships').upsert({user_id:ctx.owner,status:'active',expires_at:null,updated_at:new Date().toISOString()},{onConflict:'user_id'}));
  // Lead and appointment writers require a professionals row (pro_appointment_enabled). It is HIDDEN: out of search,
  // unavailable, availability private, verification pending without a reason (no admin attention row), no phone.
  const bio=`Construcción, remodelación y mantenimiento en el Valle Central desde 2012. ${DEMO_MARKER}`;
  const pro=await must('professional',db.from('professionals').select('id').eq('profile_id',ctx.owner).maybeSingle());
  if(!pro)await must('professional insert',db.from('professionals').upsert({profile_id:ctx.owner,slug:'sanchez-monge-construccion',whatsapp:'',
   business_name:DEMO_NAME,account_type:'empresa',bio,oculto_del_buscador:true,is_available:false,availability_public:false,
   verification_status:'pending',created_app_environment:'pro-demo'},{onConflict:'profile_id',ignoreDuplicates:true}));
  else await must('professional hidden',db.from('professionals').update({business_name:DEMO_NAME,bio,oculto_del_buscador:true,is_available:false,availability_public:false}).eq('profile_id',ctx.owner));
  // Direct link on test (Isaac, 2026-12-01): the profile stays out of search and the map, but opens by link so «Solicitar
  // cotización» and «Ver perfil» on a proposal can be reviewed. The database rewrites the slug from the trade name
  // («sanchez-monge-construccion-y-remodelacion-<10 characters of the id>», migration 256), so the short address
  // never existed and gave «Perfil no encontrado». It is kept as an alias (the profile query resolves aliases).
  const row=await must('professional slug',db.from('professionals').select('id,slug,is_banned,category_id').eq('profile_id',ctx.owner).maybeSingle());
  if(row){
   const alias=await must('profile alias read',db.from('professional_slug_aliases').select('professional_id').eq('slug',DEMO_PROFILE_LINK).maybeSingle());
   if(alias&&alias.professional_id!==row.id)throw new Error(`the address /profesionales/${DEMO_PROFILE_LINK} belongs to another professional`);
   if(!alias)await must('profile alias',db.from('professional_slug_aliases').insert({slug:DEMO_PROFILE_LINK,professional_id:row.id}));
   if(row.is_banned)await must('profile not banned',db.from('professionals').update({is_banned:false}).eq('id',row.id));
   // «Solicitar cotización» needs the profile's category (professional-schedule.tsx); without one the profile showed only
   // WhatsApp. Set only when empty, so a category chosen in the app is kept.
   if(!row.category_id)await must('profile category',db.from('professionals').update({category_id:'construccion'}).eq('id',row.id).is('category_id',null));
   log('profile',`/profesionales/${DEMO_PROFILE_LINK} -> /profesionales/${row.slug}${alias?'':' (alias added)'}`);
   // What a visitor gets (anon key, same read as the profile page). Logged so a failure is not mistaken for the page.
   const anonKey=(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY||'').trim();
   if(anonKey){
    const visitor=createClient(process.env.NEXT_PUBLIC_SUPABASE_URL.trim(),anonKey,{auth:{autoRefreshToken:false,persistSession:false}});
    const seen=await visitor.from('professionals').select('id').eq('slug',row.slug).maybeSingle();
    log('profile',`public read: ${seen.error?`error ${seen.error.code||''} ${seen.error.message}`:seen.data?'visible':'not visible'}`);
   }
  }
 }
 // 2. Workspace document, validated with the same schema and transition rules as PUT /api/pro/workspace.
 const app=appModules("export {businessSchema,emptyBusiness} from './src/lib/pro/business';export {validateWorkspaceTransition} from './src/lib/pro/validate-transition';");
 const stored=await must('workspace',db.from('pro_workspaces').select('document,revision').eq('user_id',ctx.owner).maybeSingle());
 const previous=stored?app.businessSchema.parse({...stored.document,social:[]}):app.emptyBusiness();
 const next=structuredClone(previous);
 const put=(key,row)=>{const i=next[key].findIndex(r=>r.id===row.id);if(i<0)next[key].push(row);else if(key!=='movements'&&!(key==='quotes'&&next[key][i].status!=='draft'))next[key][i]={...next[key][i],...row};};
 for(const c of CLIENTS)put('clients',{id:tid(c.key),name:c.name,email:c.email||mail(c.key),phone:'',notes:c.notes,archived:!!c.archived,group:c.group,address:c.address,...(c.tradeName?{tradeName:c.tradeName}:{})});
 // Quotes are written as drafts first, then resolved, mirroring the app (a resolved quote cannot change).
 for(const q of QUOTES)put('quotes',{id:tid(q.key),clientId:tid(q.client),title:q.title,status:q.status,validUntil:crDate(anchor,q.day+30),lines:q.lines.map(([description,quantity,price])=>({description,quantity,price,tax:13}))});
 for(const p of PROJECTS){
  const start=crTime(anchor,p.day,'08:00'),end=crTime(anchor,p.day,'10:00');
  put('work',{id:tid(p.key),clientId:tid(p.client),client:CLIENTS.find(c=>c.key===p.client).name,service:p.service,stage:p.stage,start,end,cancelled:false,...(p.quote?{quoteId:tid(p.quote)}:{})});
 }
 const moves=[];
 for(const [key,sku,name,category,unit,stock,minimum,cost,price] of PRODUCTS){
  const id=tid(`prod-${key}`);
  if(!next.products.some(r=>r.id===id))next.products.push({id,sku,name,category,unit,stock:0,minimum,cost,price,archived:false,itemType:'product'});
  else next.products=next.products.map(r=>r.id===id?{...r,sku,name,category,unit,minimum,cost,price}:r);
  moves.push([`mov-${key}-in`,id,stock,'Compra inicial de inventario',-170]);
 }
 moves.push(['mov-cemento-out',tid('prod-cemento'),-35,'Salida a obra: casa de 140 m² en Grecia',-100],['mov-varilla-out',tid('prod-varilla'),-120,'Salida a obra: casa de 140 m² en Grecia',-98],
  ['mov-porcelanato-out',tid('prod-porcelanato'),-24,'Salida a obra: baño de visitas en San Rafael',-90],['mov-gypsum-out',tid('prod-gypsum'),-40,'Salida a obra: oficinas en Sabana Norte',-165],
  ['mov-cemento-in2',tid('prod-cemento'),60,'Reposición: compra a la ferretería',-40],['mov-pintura-out',tid('prod-pintura'),-14,'Salida a obra: mantenimiento del condominio',-145]);
 for(const [k,productId,delta,reason,day] of moves){const mid=tid(k);if(next.movements.some(m=>m.id===mid))continue;
  next.products=next.products.map(r=>r.id===productId?{...r,stock:Math.round((r.stock+delta)*1000)/1000}:r);next.movements.push({id:mid,productId,delta,reason,at:`${crDate(anchor,day)}T15:00:00Z`});}
 for(const [key,sku,name,category,unit,price] of SERVICES)put('products',{id:tid(key),sku,name,category,unit,stock:0,minimum:0,cost:0,price,archived:false,itemType:'service'});
 const slots=[];for(let d=1;d<=21;d++){const start=crTime(anchor,d,'14:00');const wd=new Date(Date.parse(start)-6*3600000).getUTCDay();if(wd===0||wd===6)continue;slots.push({start,end:crTime(anchor,d,'16:00')});}
 for(const s of slots)if(!next.availability.some(a=>a.start.slice(0,16)===s.start.slice(0,16))){next.availability.push(s);if(TARGET)ctx.created.availability.add(s.start);}
 const document=app.validateWorkspaceTransition(previous,next);
 Object.assign(ctx.counts,{accounts:Object.values(ctx.accounts).filter(Boolean).length,clients:document.clients.length,projects:document.work.length,quotes:document.quotes.length,catalog:document.products.length,movements:document.movements.length});
 if(!apply){log('workspace',`would hold ${document.clients.length} clients, ${document.work.length} projects, ${document.quotes.length} quotes, ${document.products.length} items`);return;}
 if(stored&&JSON.stringify(app.businessSchema.parse({...stored.document,social:[]}))===JSON.stringify(document)){log('workspace','unchanged');return;}
 // Target mode: the account's own social requests stay in its document (the seed compares and validates without them).
 const saved=TARGET&&Array.isArray(stored?.document?.social)?{...document,social:stored.document.social}:document;
 await must('save workspace',db.rpc('pro_save_workspace',{p_user:ctx.owner,p_document:saved,p_revision:stored?.revision??0}));
 log('workspace',`saved: ${document.clients.length} clients, ${document.work.length} projects, ${document.quotes.length} quotes, ${document.products.length} items`);
}
