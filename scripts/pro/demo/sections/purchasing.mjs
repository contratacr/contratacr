// Purchasing: company vendors (suppliers and subcontractors; finance reuses them for expenses and payables), catalogue
// extras (preferred vendor, specifications, price book), product categories, the job budgets by cost code of p1/p5
// (so purchase orders and bids carry a code and the budget shows committed vs actual), purchase orders made from the
// accepted quote lines (create → issue → receive → pay, delivery terms, shipment tracking) and bid packages
// (invite → offers → compare → award → draft orders). Same writers as /api/pro/{company-vendors,catalog-details,
// catalog-specs,catalog-pricing,catalog-organizations,work-budget,purchase-orders,purchase-order-tracking,
// purchase-order-tools,bids}. Nothing is sent to any vendor: no portal links (bid-portal-links is never called), no e-mail.
// Row 59 «catalogue columns»: the list column choice («Mostrar en cada artículo») is a per-browser preference
// (localStorage), not server data, so it cannot be seeded; every item has cost and price so the margin column has values.
import {must,uuid,tid,crDate,appModules} from '../lib.mjs';

const S='purchasing';
// Invented vendors (no real businesses). E-mails use the reserved .test domain; no phone numbers.
export const VENDORS=[
 {key:'v1',name:'Ferretería Los Ángeles de Escazú',kind:'supplier',trade:'Ferretería, Pinturas',contactName:'Luis Campos Rodríguez',address:'San Rafael de Escazú, San José'},
 {key:'v2',name:'Materiales y Agregados Río Segundo',kind:'supplier',trade:'Materiales de construcción, Agregados',contactName:'Ana Lucía Méndez Porras',address:'Río Segundo, Alajuela'},
 {key:'v3',name:'Cerámicas y Acabados del Este',kind:'supplier',trade:'Pisos y enchapes',contactName:'Carlos Arias Fallas',address:'Curridabat, San José'},
 {key:'v4',name:'Suministros Eléctricos Barva',kind:'supplier',trade:'Electricidad',contactName:'Gabriela Mora Salas',address:'Barva, Heredia'},
 {key:'v5',name:'Fontanería Solano e Hijos',kind:'subcontractor',trade:'Fontanería',contactName:'José Solano Mata',address:'Tres Ríos, La Unión, Cartago'},
 {key:'v6',name:'Ebanistería Hermanos Quirós',kind:'subcontractor',trade:'Ebanistería, Muebles de cocina',contactName:'Mauricio Quirós Leiva',address:'San Antonio de Desamparados, San José'},
 {key:'v7',name:'Estructuras Metálicas Coto',kind:'subcontractor',trade:'Estructuras metálicas, Portones',contactName:'Rafael Coto Brenes',address:'Taras, Cartago'},
 {key:'v8',name:'Alquiler de Equipo y Andamios del Valle',kind:'supplier',trade:'Alquiler de equipo',contactName:'Silvia Ramírez Chacón',address:'La Uruca, San José'},
 {key:'v9',name:'Electromecánica Brenes y Asociados',kind:'subcontractor',trade:'Electricidad',contactName:'Óscar Brenes Ulloa',address:'Santo Domingo, Heredia'},
 {key:'v10',name:'Muebles y Diseño Arce',kind:'subcontractor',trade:'Ebanistería',contactName:'Patricia Arce Núñez',address:'Santa Ana, San José'},
 {key:'v11',name:'Instalaciones Hidráulicas Montero',kind:'subcontractor',trade:'Fontanería',contactName:'Alonso Montero Vindas',address:'Naranjo, Alajuela'},
 {key:'v12',name:'Herrería y Portones Zamora',kind:'subcontractor',trade:'Herrería, Portones',contactName:'Wálter Zamora Pérez',address:'Guácima, Alajuela'},
 {key:'v13',name:'Concretera del Poás',kind:'supplier',trade:'Concreto premezclado',contactName:'Daniel Alpízar Rojas',address:'San Pedro de Poás, Alajuela'},
 {key:'v14',name:'Mármoles y Cuarzos de Lindora',kind:'supplier',trade:'Sobres de cocina, Cuarzo',contactName:'Natalia Gutiérrez Mora',address:'Lindora, Santa Ana, San José'},
 {key:'v15',name:'Servicentro El Cruce de Pozos',kind:'supplier',trade:'Combustible',contactName:'Administración',address:'Pozos, Santa Ana, San José'},
];
export const vendorId=k=>uuid(`${S}:vendor:${k}`);
// product key -> [vendor, cost type, msrp (colones), favorite]
const PRICING={cemento:['v2','material',7900,true],varilla:['v2','material',3700,false],block:['v2','material',750,false],porcelanato:['v3','material',21500,true],
 pintura:['v1','material',16900,false],tubo:['v1','material',2300,false],cable:['v4','material',44500,false],luminaria:['v4','material',10900,true],
 gypsum:['v1','material',8900,false],adoquin:['v2','material',13900,false],
 'srv-visita':[null,'labor',null,false],'srv-diseno':[null,'labor',null,false],'srv-hora':[null,'labor',null,true],'srv-peon':[null,'labor',null,false]};
const SPECS={
 porcelanato:{brand:'Importado, línea del proveedor',model:'Beige mate 60',finish:'Mate',color:'Beige',material:'Porcelanato rectificado',dimensions:'60 × 60 cm, 9 mm de espesor',warranty:'10 años contra defectos de fábrica'},
 pintura:{brand:'Nacional, línea profesional',model:'Acrílica interior lavable',finish:'Mate',color:'Blanco hueso',material:'Acrílica base agua',dimensions:'Galón de 3,78 L',warranty:'5 años en interiores'},
 luminaria:{brand:'Importado, línea del proveedor',model:'Panel redondo 18 W',finish:'Aluminio blanco',color:'Luz fría 6500 K',material:'Aluminio y policarbonato',dimensions:'22,5 cm de diámetro',warranty:'2 años'},
 cable:{brand:'Nacional',model:'THHN #12 AWG',finish:null,color:'Negro',material:'Cobre',dimensions:'Rollo de 100 m',warranty:null},
 cemento:{brand:'Nacional',model:'Uso general (UG)',finish:null,color:'Gris',material:'Cemento hidráulico',dimensions:'Saco de 50 kg',warranty:null},
 varilla:{brand:'Nacional',model:'#3 grado 40',finish:'Corrugada',color:null,material:'Acero de refuerzo',dimensions:'9,5 mm × 6 m',warranty:null},
 block:{brand:'Nacional',model:'Clase A',finish:null,color:'Gris',material:'Concreto',dimensions:'15 × 20 × 40 cm',warranty:null},
 tubo:{brand:'Nacional',model:'SDR 13,5',finish:null,color:'Blanco',material:'PVC',dimensions:'1/2" × 6 m',warranty:null},
 gypsum:{brand:'Importado',model:'Regular 1/2"',finish:'Papel liso',color:'Blanco',material:'Yeso con papel',dimensions:'1,22 × 2,44 m',warranty:null},
 adoquin:{brand:'Nacional',model:'Tipo holandés',finish:'Natural',color:'Gris',material:'Concreto vibrocomprimido',dimensions:'10 × 20 cm, 8 cm de espesor',warranty:null},
};
const CATEGORIES=['Materiales','Acabados','Fontanería','Electricidad','Servicios','Mano de obra'];
const pid=key=>tid(key.startsWith('srv-')?key:`prod-${key}`);
// Job budgets by cost code (Proyecto › Presupuesto; Previsión): groups and items with the planned internal cost.
export const BUDGETS={
 p1:[['G01','Demolición y obra gris',[['01.01','Demolición y desecho de escombros',220000]]],
  ['G02','Carpintería y sobres',[['02.01','Muebles de cocina',1300000],['02.02','Sobre de cuarzo',690000]]],
  ['G03','Acabados',[['03.01','Enchape de baño',420000],['03.02','Grifería y accesorios',300000]]],
  ['G04','Instalaciones',[['04.01','Fontanería',300000],['04.02','Electricidad de cocina',230000]]]],
 p5:[['G01','Obra gris',[['01.01','Fundaciones',7500000],['01.02','Paredes y columnas',12000000],['01.03','Losa y contrapiso',5800000]]],
  ['G02','Techo',[['02.01','Estructura y cubierta',3100000]]],
  ['G03','Instalaciones',[['03.01','Instalación eléctrica',2900000],['03.02','Fontanería y sanitarios',2300000]]],
  ['G04','Acabados',[['04.01','Pisos y enchapes',6200000],['04.02','Pintura',2400000],['04.03','Carpintería',4300000]]],
  ['G05','Equipo',[['05.01','Alquiler de equipo y andamios',600000]]]],
};
export const budgetCodeId=(work,code)=>uuid(`${S}:budget:${work}:${code}`);
const line=(po,n,description,quantity,unit,colones,code)=>({id:uuid(`${S}:po:${po}:line:${n}`),description,quantity,unit,unitCents:colones*100,taxRate:13,budgetCodeId:code,selectionOptionId:null,allowanceId:null});
// Orders start from the accepted quote lines (Órdenes de compra › Nueva › «Desde la cotización»), at the internal cost.
const ORDERS=(a,past)=>{const b=budgetCodeId,ref=(day,n)=>`TRF-${past(day).replaceAll('-','')}-${n}`;return [
 {key:'po1',work:'p1',vendor:'v3',title:'Porcelanato y materiales del baño principal',issue:past(-30),expected:past(-26),notes:'Según la línea "Enchape de baño en porcelanato 60×60" de la cotización aceptada. Entregar en obra entre 8:00 y 15:00.',
  lines:[line('po1',1,'Porcelanato 60×60 beige mate','20','m²',14500,b('p1','03.01')),line('po1',2,'Pegamento para porcelanato, saco 20 kg','8','saco',6900,b('p1','03.01')),line('po1',3,'Fragua sin arena, bolsa 2 kg','4','bolsa',3200,b('p1','03.01'))],
  terms:{deliveryAddress:'Barrio Los Ángeles, San Rafael de Escazú. Preguntar por el maestro de obras.',paymentTerms:'Contado contra entrega.'},
  steps:['issue',{receive:'all',on:past(-26),note:'Recibido completo en obra; cajas en buen estado.'},{pay:'all',on:past(-25),method:'transfer',reference:ref(-25,'0412')}]},
 {key:'po4',work:'p1',vendor:'v6',title:'Muebles de cocina en melamina',issue:past(-38),expected:past(-18),notes:'Según la línea "Muebles de cocina en melamina con herrajes de cierre suave" de la cotización aceptada. Incluye instalación.',
  lines:[line('po4',1,'Mueble bajo con sobre preparado, melamina blanca','3.2','m',185000,b('p1','02.01')),line('po4',2,'Mueble alto con puertas de cierre suave','2.8','m',150000,b('p1','02.01')),line('po4',3,'Instalación y ajuste de herrajes','1','servicio',95000,b('p1','02.01'))],
  terms:{deliveryAddress:'Barrio Los Ángeles, San Rafael de Escazú.',paymentTerms:'50 % al pedido y 50 % al instalar.'},
  steps:['issue',{pay:'half',on:past(-37),method:'transfer',reference:ref(-37,'0388')},{receive:'all',on:past(-17),note:'Muebles instalados y revisados con la clienta.'},{pay:'rest',on:past(-16),method:'transfer',reference:ref(-16,'0457')}]},
 {key:'po2',work:'p5',vendor:'v2',title:'Materiales de obra gris, etapa 2',issue:past(-12),expected:crDate(a,4),notes:'Según la línea "Obra gris" de la cotización aceptada. Entrega en dos viajes.',
  lines:[line('po2',1,'Cemento gris 50 kg','80','saco',5600,b('p5','01.02')),line('po2',2,'Varilla corrugada #3','150','unidad',2650,b('p5','01.02')),line('po2',3,'Block de concreto 15 cm','600','unidad',520,b('p5','01.02'))],
  terms:{deliveryAddress:'San Isidro de Grecia, 300 m al norte de la plaza. Lote con portón verde.',paymentTerms:'Crédito a 30 días.'},
  steps:['issue',{receive:[[1,'40'],[2,'150']],on:past(-8),note:'Primer viaje: 40 sacos de cemento y toda la varilla.'},{pay:'half',on:past(-7),method:'sinpe',reference:'SINPE-88452013'}],
  tracking:{carrier:'Camión del proveedor',trackingNumber:'GUIA-2045',shippedOn:past(-8),etaOn:crDate(a,3),installOn:null,note:'Segundo viaje programado; confirmar acceso del camión por la calle de lastre.'}},
 {key:'po3',work:'p5',vendor:'v4',title:'Material eléctrico para la casa',issue:past(-6),expected:crDate(a,10),notes:'Borrador: revisar cantidades con el electricista antes de emitir.',
  lines:[line('po3',1,'Cable THHN #12, rollo de 100 m','6','rollo',32500,b('p5','03.01')),line('po3',2,'Panel LED 18 W empotrable','14','unidad',6900,b('p5','03.01'))],steps:[]},
];};
// Offers cannot predate the package (created when the seed runs), so they are dated today in Costa Rica.
const TODAY=()=>new Date(Date.now()-6*3600000).toISOString().slice(0,10);
const BIDS=a=>[
 {key:'b1',work:'p5',title:'Suministro de materiales, etapa 3',scope:'Materiales de obra gris para la tercera etapa de la casa (paredes del segundo cuerpo). Precios sin transporte.',due:crDate(a,7),
  lines:[['Cemento gris 50 kg','100','saco','01.02'],['Varilla corrugada #3','200','unidad','01.02'],['Block de concreto 15 cm','800','unidad','01.02']],invite:['v1','v2'],
  responses:[{vendor:'v1',on:TODAY(),lead:5,valid:crDate(a,20),notes:'Incluye descarga en obra.',prices:[5900,2750,560]},
   {vendor:'v2',on:TODAY(),lead:3,valid:crDate(a,25),notes:'Precio especial por volumen.',prices:[5550,2690,540]}],close:true,award:'v2',orders:true},
 {key:'b2',work:'p5',title:'Fontanería y sanitarios de la casa',scope:'Tubería de agua potable y aguas negras, instalación de sanitarios y grifería de dos baños y la pila. Mano de obra y materiales menores.',due:crDate(a,10),
  lines:[['Tubería de agua potable y aguas negras','1','global','03.02'],['Instalación de sanitarios y grifería','2','baño','03.02'],['Pila y salida de lavadora','1','global','03.02']],invite:['v5','v11'],
  responses:[{vendor:'v5',on:TODAY(),lead:10,valid:crDate(a,30),notes:'Trabajamos con cuadrilla de dos personas.',prices:[1450000,240000,180000]},
   {vendor:'v11',on:TODAY(),lead:14,valid:crDate(a,30),notes:'No incluye grifería; solo instalación.',prices:[1320000,275000,160000]}]},
 {key:'b3',work:'p10',title:'Portón corredizo con motor',scope:'Portón corredizo de 4,5 m en tubo industrial con lámina, motor con dos controles y fotocelda. Instalación incluida.',due:crDate(a,20),
  lines:[['Portón corredizo de 4,5 × 2,1 m','1','unidad',null],['Motor con controles y fotocelda','1','juego',null]],invite:['v7','v12'],responses:[]},
];

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx;
 const app=appModules(`export {companyVendorMutationSchema} from './src/lib/pro/company-vendors';export {productDetailMutationSchema} from './src/lib/pro/catalog-details';
export {productSpecsMutationSchema} from './src/lib/pro/catalog-specs';export {productPricingMutationSchema} from './src/lib/pro/catalog-pricing';
export {organizationMutationSchema} from './src/lib/pro/catalog-organizations';export {purchaseOrderMutationSchema,purchaseOrderToolsMutationSchema} from './src/lib/pro/purchase-orders';
export {bidMutationSchema} from './src/lib/pro/bids';export {workBudgetMutationSchema} from './src/lib/pro/work-budget';`);
 const today=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Costa_Rica'}).format(new Date());
 const past=offset=>{const d=crDate(anchor,offset);return d>today?today:d;};
 const one=async(table,filters)=>{let q=db.from(table).select('*');for(const [k,v] of Object.entries(filters))q=q.eq(k,v);return must(table,q.maybeSingle());};
 const count=async(table,col,key,list,intended=list.length)=>{if(!apply)return intended;const {count:n,error}=await db.from(table).select('*',{count:'exact',head:true}).eq(col,owner).in(key,list);if(error)throw new Error(`${table}: ${error.message}`);return n;};
 const done=async(table,aid)=>!!await one(table,{actor_id:owner,action_id:aid});
 let writes=0;
 // Other agents write to the same account concurrently: a revision conflict (40001) re-reads and retries.
 const rpc=async(fn,args,build)=>{for(let i=0;;i++){const input=build?await build():null;const {data,error}=await db.rpc(fn,build?{...args,p_input:input}:args);
  if(!error){writes++;return data;}if(['40001','PT409'].includes(error.code)&&build&&i<4)continue;throw new Error(`${fn}: ${error.message}${error.details?` (${error.details})`:''}`);}};
 const ids=Object.keys(PRICING);

 // 1. Company vendors (Empresa › Proveedores; also the expense, PO and bid supplier list).
 for(const v of VENDORS){
  const id=vendorId(v.key);if(await one('pro_expense_suppliers',{user_id:owner,id}))continue;if(!apply){writes++;continue;}
  await rpc('pro_company_vendors_mutate',{p_actor:owner,p_input:app.companyVendorMutationSchema.parse({action:'create',actionId:uuid(`${S}:vendor:${v.key}:create`),id,name:v.name,kind:v.kind,trade:v.trade,
   contactName:v.contactName,email:`${v.key}.proveedor.demo@contratacr.test`,phone:'',identification:'',notes:v.kind==='subcontractor'?'Subcontratista con quien trabajamos desde hace varios años.':'Proveedor habitual; entrega en obra.',address:v.address})});
 }
 // 2. Catalogue extras: preferred vendor, specifications and price book (cost type, MSRP, favorite).
 for(const key of ids){
  const productId=pid(key),[vendor,costType,msrp,favorite]=PRICING[key];
  if(vendor){const row=await one('pro_product_details',{user_id:owner,product_id:productId});
   if(row?.preferred_vendor_id!==vendorId(vendor)){if(apply)await rpc('pro_product_details_mutate',{p_user:owner,p_input:app.productDetailMutationSchema.parse({action:'set_vendor',actionId:uuid(`${S}:detail:${key}`),productId,revision:row?.revision??0,vendorId:vendorId(vendor)})});else writes++;}}
  if(SPECS[key]&&!await one('pro_product_specs',{owner_id:owner,product_id:productId})){if(apply)await rpc('pro_product_specs_set',{p_actor:owner,p_input:app.productSpecsMutationSchema.parse({productId,revision:0,...SPECS[key]})});else writes++;}
  if(!await one('pro_product_pricing',{owner_id:owner,product_id:productId})){if(apply)await rpc('pro_product_pricing_set',{p_actor:owner,p_input:app.productPricingMutationSchema.parse({productId,revision:0,costType,msrpCents:msrp===null?null:msrp*100,url:null,favorite})});else writes++;}
 }
 // 3. Product categories (catalog organizations, kind product_category) matching core's item categories.
 for(const name of CATEGORIES){
  const id=uuid(`${S}:category:${name}`);
  if(await one('pro_catalog_organizations',{user_id:owner,kind:'product_category',id}))continue;
  const {data:alias}=await db.from('pro_catalog_organization_aliases').select('organization_id').eq('user_id',owner).eq('kind','product_category').ilike('name',name).limit(1);
  if(alias?.length)continue;if(!apply){writes++;continue;}
  const rev=(await one('pro_catalog_organization_revisions',{user_id:owner,kind:'product_category'}))?.revision??0;
  const body=app.organizationMutationSchema.parse({kind:'product_category',action:'create',id,revision:rev,name});
  await rpc('pro_mutate_catalog_organization',{p_user:owner,p_kind:body.kind,p_action:body.action,p_id:body.id,p_name:body.name,p_revision:body.revision});
 }
 // 4. Job budgets by cost code (pro_work_budget_mutate, the /api/pro/work-budget writer): groups first, then items.
 for(const [work,groups] of Object.entries(BUDGETS)){
  const workId=tid(work),clientId=tid({p1:'c1',p5:'c5'}[work]);
  const save=async(input)=>{const cur=await one('pro_work_budget_codes',{owner_id:owner,work_id:workId,id:input.id});
   if(cur&&cur.title===input.title&&(input.plannedCents===undefined||Number(cur.planned_cents)===input.plannedCents))return;if(!apply){writes++;return;}
   await rpc('pro_work_budget_mutate',{p_actor:owner},async()=>{const o=await must('budget',db.rpc('pro_work_budget_read',{p_actor:owner,p_work:workId,p_view:'overview',p_status:'all',p_query:'',p_code:null,p_kind:null,p_after:null,p_revision:null,p_fingerprint:null}));
    return app.workBudgetMutationSchema.parse({...input,workId,clientId,revision:o.revision});});};
  for(const [gcode,gtitle,items] of groups){
   const gid=budgetCodeId(work,gcode);
   await save({action:'save_group',actionId:uuid(`${S}:budget:${work}:${gcode}:save`),id:gid,code:gcode,title:gtitle});
   for(const [code,title,planned] of items)await save({action:'save_item',actionId:uuid(`${S}:budget:${work}:${code}:save:${planned}`),id:budgetCodeId(work,code),code,title,parentId:gid,plannedCents:planned*100});
  }
 }
 // 5. Purchase orders: create → terms → issue → receive → pay (manual records) and shipment tracking. Never sent.
 for(const o of ORDERS(anchor,past)){
  const id=uuid(`${S}:po:${o.key}`),base={workId:tid(o.work),id};
  const order=()=>one('pro_purchase_orders',{owner_id:owner,id});
  const total=o.lines.reduce((t,l)=>{const sub=Math.round(Number(l.quantity)*l.unitCents);return t+sub+Math.round(sub*0.13);},0);
  const step=async(name,build,fn='pro_purchase_orders_mutate',schema=app.purchaseOrderMutationSchema)=>{const aid=uuid(`${S}:po:${o.key}:${name}`);if(await done('pro_purchase_order_actions',aid))return;if(!apply){writes++;return;}
   await rpc(fn,{p_actor:owner},async()=>schema.parse({...build(await order()),actionId:aid,...base}));};
  await step('create',()=>({action:'create',supplierId:vendorId(o.vendor),supplierName:null,supplierContact:null,title:o.title,issueDate:o.issue,expectedDate:o.expected,notes:o.notes,
   lines:o.lines.map(l=>({...l,quantity:Number(l.quantity)}))}));
  // Terms can change until the order is fully received (an older run may have received it already).
  if(o.terms&&!await one('pro_purchase_order_terms',{owner_id:owner,order_id:id})&&['draft','issued','partial'].includes((await order())?.status??'draft')){
   if(!apply)writes++;else await rpc('pro_purchase_order_terms_set',{p_actor:owner},async()=>{const {action:_a,...terms}=app.purchaseOrderToolsMutationSchema.parse({action:'terms',workId:tid(o.work),id,revision:0,...o.terms});return terms;});
  }
  if(!apply&&!await order())continue;
  for(const s of o.steps){
   if(s==='issue')await step('issue',cur=>({action:'issue',revision:cur.revision}));
   else if(s.receive)await step('receive',cur=>({action:'receive',revision:cur.revision,receivedOn:s.on,note:s.note,
    entries:s.receive==='all'?o.lines.map(l=>({lineId:l.id,quantity:Number(l.quantity)})):s.receive.map(([n,q])=>({lineId:o.lines[n-1].id,quantity:Number(q)}))}));
   else if(s.pay)await step(`pay:${s.pay}`,cur=>({action:'pay',revision:cur.revision,amountCents:s.pay==='all'?total:s.pay==='half'?Math.round(total/2):total-Math.round(total/2),paidOn:s.on,method:s.method,reference:s.reference,note:'Pago registrado manualmente.'}));
  }
  if(o.tracking&&!await one('pro_purchase_order_tracking',{owner_id:owner,order_id:id})){
   if(!apply){writes++;continue;}
   await rpc('pro_purchase_order_tracking_set',{p_actor:owner,p_input:{...base,revision:0,...o.tracking,lineStates:{}}});
  }
 }
 // 6. Bid packages: create → invite (directory record only: no e-mail, no portal link) → open → offers typed in by hand
 //    → close → award → draft orders for the awarded vendor (generate_orders).
 for(const b of BIDS(anchor)){
  const id=uuid(`${S}:bid:${b.key}`),lineIds=b.lines.map((_,i)=>uuid(`${S}:bid:${b.key}:line:${i+1}`));
  const step=async(name,build)=>{const aid=uuid(`${S}:bid:${b.key}:${name}`);if(await done('pro_bid_actions',aid))return;if(!apply){writes++;return;}
   await rpc('pro_bids_mutate',{p_actor:owner},async()=>{const cur=await one('pro_bid_packages',{owner_id:owner,id});return app.bidMutationSchema.parse({...build(cur),actionId:aid,workId:tid(b.work),id,...(cur?{revision:cur.revision}:{})});});};
  await step('create',()=>({action:'create',title:b.title,scope:b.scope,dueDate:b.due,lines:b.lines.map(([description,q,unit,code],i)=>({id:lineIds[i],description,quantity:Number(q.replace(',','.')),unit,budgetCodeId:code?budgetCodeId(b.work,code):null}))}));
  if(!apply&&!await one('pro_bid_packages',{owner_id:owner,id}))continue;
  await step('invite',()=>({action:'invite',supplierIds:b.invite.map(vendorId)}));
  await step('open',()=>({action:'open'}));
  for(const r of b.responses)await step(`response:${r.vendor}`,()=>({action:'record_response',supplierId:vendorId(r.vendor),receivedOn:r.on,leadDays:r.lead,validUntil:r.valid,notes:r.notes,
   prices:r.prices.map((p,i)=>({lineId:lineIds[i],unitCents:p*100}))}));
  if(b.close)await step('close',()=>({action:'close'}));
  if(b.award)await step('award',()=>({action:'award',awards:lineIds.map(lineId=>({lineId,supplierId:vendorId(b.award)}))}));
  if(b.orders)await step('orders',()=>({action:'generate_orders',locale:'es'}));
 }
 const c=ctx.counts,products=ids.map(pid),orders=ORDERS(anchor,past).map(o=>uuid(`${S}:po:${o.key}`)),bids=BIDS(anchor).map(b=>uuid(`${S}:bid:${b.key}`));
 const codes=Object.entries(BUDGETS).flatMap(([w,g])=>g.flatMap(([gc,,items])=>[budgetCodeId(w,gc),...items.map(([code])=>budgetCodeId(w,code))]));
 c[`${S}.vendors`]=await count('pro_expense_suppliers','user_id','id',VENDORS.map(v=>vendorId(v.key)));c[`${S}.productDetails`]=await count('pro_product_details','user_id','product_id',products,ids.filter(k=>PRICING[k][0]).length);
 c[`${S}.productSpecs`]=await count('pro_product_specs','owner_id','product_id',products,Object.keys(SPECS).length);c[`${S}.productPricing`]=await count('pro_product_pricing','owner_id','product_id',products);
 c[`${S}.productCategories`]=await count('pro_catalog_organizations','user_id','id',CATEGORIES.map(n=>uuid(`${S}:category:${n}`)));
 c[`${S}.budgetCodes`]=await count('pro_work_budget_codes','owner_id','id',codes);
 c[`${S}.purchaseOrders`]=await count('pro_purchase_orders','owner_id','id',orders);c[`${S}.poTracking`]=await count('pro_purchase_order_tracking','owner_id','order_id',orders,ORDERS(anchor,past).filter(o=>o.tracking).length);
 c[`${S}.bidPackages`]=await count('pro_bid_packages','owner_id','id',bids);c[`${S}.bidResponses`]=await count('pro_bid_responses','owner_id','package_id',bids,BIDS(anchor).reduce((t,b)=>t+b.responses.length,0));
 log(S,apply?`${writes} writes`:`dry run: ${writes} writes pending`);
}
