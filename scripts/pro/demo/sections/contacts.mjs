// Contacts (Clientes, Empresa › Contactos/Proveedores, Plantillas › Descuentos): client custom fields and values,
// extra e-mail channels (@contratacr.test only, no phones), client tags, a CSV client import (history in «Importar y
// organizar»), company subcontractors and specialty suppliers (Collaborators › Vendors over the Expenses suppliers;
// the hardware stores, materials yards, tile and electrical suppliers and the electrical, plumbing and metalwork
// subcontractors belong to purchasing.mjs and finance.mjs, so none of their trades is repeated here) and saved quote discounts (row 36; service packages are in templates.mjs).
// Same RPCs and zod schemas as /api/pro/client-contacts(/fields), /api/pro/company-vendors and
// /api/pro/discount-presets; deterministic action ids, skipped when their receipt exists. None of these writers
// enqueues notifications or e-mail.
import {uuid,tid,must,crDate,appModules} from '../lib.mjs';

const S='contacts';
const FIELDS=[
 ['como','Cómo nos conoció','select',['Recomendación','Redes sociales','Sitio web','Feria','Rótulo en obra']],
 ['presupuesto','Presupuesto estimado en colones','number',[]],
 ['inicio','Fecha preferida de inicio','date',[]],
 ['horario','Horario preferido para visitas','text',[]],
];
const mail=(c,label)=>`${label}.${c}.cliente.demo@contratacr.test`;
// client: [como,presupuesto,inicio day,horario,extra e-mail label|null,tags]
const VALUES={
 c1:['Recomendación','6500000',-45,'Entre semana de 8 a. m. a 11 a. m.',['facturacion','Facturación'],['Residencial','Cliente recurrente','Portal del cliente']],
 c2:['Redes sociales','2000000',-20,'Sábados por la mañana',null,['Residencial','Referido']],
 c3:['Sitio web','4700000',6,'Después de las 6 p. m.',['administracion','Administración'],['Comercial','Fuera de horario']],
 c4:['Feria','12000000',-150,'Coordinar con la administración',['junta','Junta directiva'],['Condominios','Contrato anual']],
 c5:['Rótulo en obra','65000000',-120,'Cualquier día',null,['Residencial','Obra nueva','Crédito bancario']],
 c6:['Sitio web','3200000',12,'Martes y jueves por la tarde',null,['Residencial']],
 c7:['Recomendación','5500000',25,'Lunes antes de abrir la clínica',['gerencia','Gerencia'],['Comercial','Salud']],
 c9:['Recomendación','6000000',-170,'Entre semana después de las 5 p. m.',['contabilidad','Contabilidad'],['Comercial','Cliente frecuente']],
 c10:['Recomendación','1200000',-95,'Fines de semana',null,['Residencial']],
 c11:['Sitio web','3700000',45,'Después de las 4 p. m.',null,['Residencial']],
 c12:['Redes sociales','10000000',60,'Por la mañana, antes de abrir',null,['Comercial','Restaurante']],
};
// Subcontractors and specialty suppliers (invented names; no phone).
const VENDORS=[
 ['gypsum','Cielos y Divisiones Ramírez','subcontractor','Cielos y divisiones','Esteban Ramírez Vindas','Alajuela centro','Equipo de 4 personas; disponible fines de semana para locales comerciales.'],
 ['impermeabilizacion','Impermeabilizaciones del Valle Central','subcontractor','Impermeabilización','Andrea Navarro León','Tres Ríos, La Unión, Cartago','Membranas asfálticas y acrílicas; garantía por escrito de cinco años.'],
 ['topografia','Topografía y Trazos Vargas','subcontractor','Topografía','Felipe Vargas Monge','Grecia, Alajuela','Levantamientos, curvas de nivel y trazo de obra.'],
 ['vidrios','Vidrios y Aluminios La Sabana','supplier','Vidrio y aluminio','Sofía Herrera Calvo','Sabana Sur, San José','Ventanería, divisiones de baño y espejos a la medida. Instalación incluida.'],
 ['maderas','Maderas Tratadas Zona Norte','supplier','Madera','Paola Méndez Rojas','Ciudad Quesada, San Carlos, Alajuela','Madera de teca y pino tratado; pedidos con 8 días de anticipación.'],
];
// Saved discounts for quotes (Plantillas › Descuentos guardados).
const DISCOUNTS=[
 ['recurrente','Cliente recurrente','Cliente con un proyecto anterior terminado.','percent','5'],
 ['pronto-pago','Pago de contado','Pago total por adelantado al firmar.','percent','3'],
 ['visita','Visita técnica incluida','Se descuenta la visita técnica cuando se aprueba la obra.','amount','25000'],
];
// Contacts imported from a spreadsheet of referrals (Clientes › Importar y organizar).
const IMPORT_ROWS=[
 {name:'Esteban Rodríguez Castillo',email:'esteban.rodriguez.demo@contratacr.test',group:'Residencial',address:'Moravia, San José',notes:'Referido por Herrera Contadores. Interesado en remodelar la cocina.',tags:['Referido']},
 {name:'Inversiones Monteverde del Este S.A.',tradeName:'Monteverde del Este',email:'compras.monteverde.demo@contratacr.test',group:'Comercial',address:'Curridabat, San José',notes:'Administra tres locales; pidió precios de mantenimiento anual.',tags:['Comercial','Mantenimiento']},
];

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const app=appModules(`export {contactFieldsInputSchema} from './src/lib/pro/contact-fields';export {contactsInputSchema} from './src/lib/pro/round10';
export {companyVendorMutationSchema} from './src/lib/pro/company-vendors';export {discountPresetMutationSchema} from './src/lib/pro/discount-presets';`);
 const rpc=async(name,args)=>{for(let i=0;;i++){const {data,error}=await db.rpc(name,args);if(!error)return data;if(!['40001','PT409'].includes(error.code)||i>=4)throw new Error(`${name}: ${error.message}${error.details?` (${error.details})`:''}`);await new Promise(r=>setTimeout(r,300*(i+1)));}};
 const has=async(table,aid)=>!!(await must(table,db.from(table).select('action_id').eq('owner_id',owner).eq('action_id',aid).limit(1))).length;
 let made=0,kept=0;
 const c={contactFields:0,contactFieldValues:0,contactChannels:0,contactTags:0,contactImports:0,contactVendors:0,contactDiscounts:0};
 const once=async(done,run)=>{if(await done()){kept++;return;}if(apply){await run();made++;}};

 // 1. Custom field definitions (each save bumps the field catalogue revision, read fresh before every write).
 for(const [key,label,kind,options] of FIELDS){const aid=uuid(`contacts:field:${key}`);
  await once(()=>has('pro_contact_field_actions',aid),async()=>{const {revision}=await rpc('pro_contact_fields_read',{p_owner:owner});
   await rpc('pro_contact_fields_mutate',{p_owner:owner,p_input:app.contactFieldsInputSchema.parse({action:'field_save',actionId:aid,revision,id:uuid(`contacts:field:${key}:id`),label,kind,options}),p_member:null});});
  c.contactFields++;}
 // 2. Values and extra e-mail per client, then the client's tags.
 for(const [client,[como,presupuesto,day,horario,extra,tags]] of Object.entries(VALUES)){
  const clientId=tid(client),values={[uuid('contacts:field:como:id')]:como,[uuid('contacts:field:presupuesto:id')]:presupuesto,[uuid('contacts:field:inicio:id')]:crDate(anchor,day),[uuid('contacts:field:horario:id')]:horario};
  const aid=uuid(`contacts:extras:${client}`);
  await once(()=>has('pro_contact_field_actions',aid),async()=>{const {revision}=await rpc('pro_contact_extras_read',{p_owner:owner,p_client:clientId});
   await rpc('pro_contact_fields_mutate',{p_owner:owner,p_input:app.contactFieldsInputSchema.parse({action:'extras_save',actionId:aid,revision,clientId,values,channels:extra?[{kind:'email',value:mail(client,extra[0]),label:extra[1]}]:[]}),p_member:null});});
  c.contactFieldValues+=Object.keys(values).length;if(extra)c.contactChannels++;
  const tagAid=uuid(`contacts:tags:${client}`);
  await once(()=>has('pro_contact_actions',tagAid),()=>rpc('pro_contacts_mutate',{p_owner:owner,p_input:app.contactsInputSchema.parse({action:'tags',actionId:tagAid,clientId,tags})}));
  c.contactTags+=tags.length;
 }
 // 3. CSV import of referred contacts (preview first: no row may already exist or fail).
 const importAid=uuid('contacts:import:referidos');
 await once(()=>has('pro_contact_actions',importAid),async()=>{
  const preview=await rpc('pro_contacts_preview',{p_owner:owner,p_rows:IMPORT_ROWS});
  const bad=(preview.rows??[]).filter(r=>r.status&&r.status!=='new');if(bad.length)throw new Error(`contacts import preview: ${JSON.stringify(bad)}`);
  const {revision}=await rpc('pro_contacts_read',{p_owner:owner});
  await rpc('pro_contacts_mutate',{p_owner:owner,p_input:app.contactsInputSchema.parse({action:'import',actionId:importAid,revision,fileName:'referidos-noviembre.csv',format:'csv',rows:IMPORT_ROWS})});});
 c.contactImports+=IMPORT_ROWS.length;
 // 4. Company subcontractors and specialty suppliers.
 for(const [key,name,kind,trade,contactName,address,notes] of VENDORS){const aid=uuid(`contacts:vendor:${key}`);
  await once(()=>has('pro_company_vendor_actions',aid),()=>rpc('pro_company_vendors_mutate',{p_actor:owner,p_input:app.companyVendorMutationSchema.parse({action:'create',actionId:aid,id:uuid(`contacts:vendor:${key}:id`),
   name,kind,trade,contactName,email:`${key}.proveedor.demo@contratacr.test`,phone:'',identification:'',notes,address})}));
  c.contactVendors++;}
 // 5. Saved quote discounts (the writer's own revision; a saved preset is found by id).
 for(const [key,name,reason,method,value] of DISCOUNTS){const id=uuid(`contacts:discount:${key}`);
  await once(async()=>!!(await must('discount',db.from('pro_discount_presets').select('id').eq('user_id',owner).eq('id',id).maybeSingle())),async()=>{
   const rev=(await must('discount revision',db.from('pro_discount_preset_revisions').select('revision').eq('user_id',owner).maybeSingle()))?.revision??0;
   const input=app.discountPresetMutationSchema.parse({action:'save',id,revision:rev,preset:{name,reason,method,value}});
   await rpc('pro_mutate_discount_preset',{p_user:owner,p_action:input.action,p_id:input.id,p_preset:input.preset??null,p_revision:input.revision});});
  c.contactDiscounts++;}
 Object.assign(ctx.counts,c);
 log(S,apply?`${made} writes, ${kept} already present`:`dry run: ${kept} steps already present, the rest would be written`);
}
