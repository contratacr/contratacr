// Selections (project p1, Gabriela Rojas Vargas): allowances (open, decided over/equal, reopened), selection areas,
// items, options (one from the catalogue), recommendation, publication, room budget, internal cost per option,
// per-item visibility and order tracking. Same writers as /api/pro/allowances, /selections, /selection-boards,
// /selections-visibility and /selections-tracking. The customer's decisions (approve / request changes), the
// resulting orders and the allowance defined from the approved option are written by client-side.mjs, as the
// linked client, after it turns on the «Selecciones» section of her view. Nothing here notifies anyone.
import {uuid,tid,must,crDate,appModules} from '../lib.mjs';
import {createHash} from 'node:crypto';

const C=colones=>Math.round(colones*100);
const WORK=tid('p1');
const h=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex').slice(0,16);
// Invented local businesses (no real chains).
const SUP={sup:'Superficies y Mármoles del Oeste',mue:'Muebles y Diseño Santa Ana',fer:'Ferretería Los Ángeles de Escazú',cer:'Acabados Cerámicos Guachipelín',ilu:'Iluminación Técnica Escazú'};
export const ALLOWANCES=[
 {key:'muebles',name:'Muebles de cocina',category:'Cocina',planned:1850000,due:5,notes:'Incluye bisagras de cierre suave y jaladeras.'},
 {key:'sobre',name:'Sobre de cocina',category:'Cocina',planned:980000,due:-12,notes:'3,2 m lineales con salpicadero de 10 cm.',
  decide:{choiceDescription:'Cuarzo blanco nube 3,2 m con salpicadero',supplier:SUP.sup,quantity:1,actual:1045000}},
 {key:'iluminacion',name:'Iluminación bajo gabinetes',category:'Cocina',planned:180000,due:-20,notes:'Tira LED de 4000 K con sensor.',
  decide:{choiceDescription:'Tira LED 4000 K, 4,5 m con sensor de movimiento',supplier:SUP.ilu,quantity:1,actual:180000}},
 {key:'enchape',name:'Enchape de baño principal',category:'Baño',planned:396000,due:10,notes:'18 m² de paredes y piso de ducha.'},
 {key:'griferia',name:'Grifería de baño',category:'Baño',planned:250000,due:12,notes:null},
 {key:'mampara',name:'Mampara de ducha',category:'Baño',planned:320000,due:15,notes:'La clienta pidió revisar vidrio templado sin marco.',
  decide:{choiceDescription:'Mampara corrediza con marco de aluminio',supplier:SUP.fer,quantity:1,actual:295000},reopen:true},
];
export const AREAS=[
 {key:'cocina',name:'Cocina',budget:3300000,assignee:'Valeria Mora Céspedes',items:[
  {key:'sobre',name:'Sobre de cocina',allowance:'sobre',due:-12,publish:true,recommend:0,notes:'Confirmar medidas finales con el taller antes del corte.',options:[
   ['Cuarzo blanco nube',SUP.sup,1,1045000,'Recomendado por su resistencia a manchas y su fácil limpieza.'],
   ['Granito gris perla',SUP.sup,1,890000,'Requiere sellado una vez al año.'],
   ['Porcelánico de gran formato',SUP.cer,1,760000,null]]},
  {key:'muebles',name:'Muebles de cocina',allowance:'muebles',due:5,publish:true,recommend:0,notes:null,options:[
   ['Melamina roble claro',SUP.mue,1,1850000,'Puertas con cierre suave incluidas.'],
   ['Melamina blanco mate',SUP.mue,1,1720000,'Acabado mate, combina con el cuarzo claro.']]},
  {key:'piso',name:'Piso de cocina',allowance:null,due:9,publish:true,recommend:null,notes:'Mismo piso que la sala para dar continuidad.',catalog:{product:'prod-porcelanato',quantity:16},options:[
   ['Porcelanato tipo madera 20×120',SUP.cer,16,23500,'Más cálido; requiere nivelación cuidadosa.']]},
  {key:'fregadero',name:'Fregadero',allowance:null,due:8,publish:false,recommend:null,notes:'Pendiente de revisar con la clienta antes de publicarlo.',hidePrice:true,options:[
   ['Fregadero doble de acero inoxidable',SUP.fer,1,145000,null],
   ['Fregadero de granito negro',SUP.cer,1,235000,null]]},
 ]},
 {key:'bano',name:'Baño principal',budget:1200000,assignee:'Valeria Mora Céspedes',items:[
  {key:'enchape',name:'Enchape de paredes',allowance:'enchape',due:10,publish:true,recommend:0,notes:'Cantidad calculada con 10 % de desperdicio.',options:[
   ['Porcelanato 30×60 blanco',SUP.cer,18,22000,'Superficie mate, antideslizante en el piso de la ducha.'],
   ['Cerámica 25×40 gris claro',SUP.fer,18,14500,null],
   ['Porcelanato tipo mármol 60×120',SUP.cer,18,31000,'Requiere menos juntas; instalación más lenta.']]},
  {key:'griferia',name:'Grifería de lavamanos y ducha',allowance:'griferia',due:12,publish:true,recommend:null,notes:null,options:[
   ['Juego monomando cromado',SUP.fer,1,168000,null],
   ['Juego monomando negro mate',SUP.cer,1,214000,'Combina con los accesorios negros que usted eligió.']]},
 ]},
];
export const k=(...p)=>uuid(['selections','p1',...p].join(':'));

export async function seed(ctx){
 const {db,apply,anchor,owner,log}=ctx,S='selections';
 const items=AREAS.flatMap(a=>a.items),options=items.flatMap(i=>i.options);
 if(!apply){
  Object.assign(ctx.counts,{selection_allowances:ALLOWANCES.length,selection_areas:AREAS.length,selection_items:items.length,
   selection_options:options.length+items.filter(i=>i.catalog).length,selection_catalog_options:items.filter(i=>i.catalog).length,selection_published:items.filter(i=>i.publish).length,selection_room_meta:AREAS.length,
   selection_option_costs:options.length,selection_tracking:items.filter(i=>i.publish).length,selection_visibility:items.filter(i=>i.hidePrice).length});
  log(S,'dry run: would seed allowances, 2 areas, items, options, costs, visibility and tracking for p1');return;
 }
 const app=appModules("export {selectionMutationSchema} from './src/lib/pro/selections';export {allowanceMutationSchema} from './src/lib/pro/allowances';export {roomMetaMutationSchema} from './src/lib/pro/selection-boards';export {selectionTrackingInputSchema} from './src/lib/pro/round10';export {selectionVisibilityInputSchema} from './src/lib/pro/round11';");
 const row=(table,id,key='id')=>must(table,db.from(table).select('*').eq('owner_id',owner).eq(key,id).maybeSingle());
 const sel=input=>must(`selections ${input.action}`,db.rpc('pro_work_selections_mutate',{p_actor:owner,p_input:app.selectionMutationSchema.parse(input)}));
 const allow=input=>must(`allowances ${input.action}`,db.rpc('pro_work_allowances_mutate',{p_actor:owner,p_input:app.allowanceMutationSchema.parse(input)}));
 const track=input=>must(`tracking ${input.action}`,db.rpc('pro_work_selection_tracking_mutate',{p_owner:owner,p_input:app.selectionTrackingInputSchema.parse(input)}));
 let writes=0;
 // 1. Allowances (an item links to its allowance, so these go first). Text drift from an earlier seed is realigned.
 for(const a of ALLOWANCES){
  const id=k('allowance',a.key);let cur=await row('pro_work_allowances',id);
  const details={name:a.name,category:a.category,plannedCents:C(a.planned),dueDate:crDate(anchor,a.due),notes:a.notes};
  if(!cur){await allow({action:'create',actionId:k('allowance',a.key,'create'),workId:WORK,id,...details});writes++;cur=await row('pro_work_allowances',id);}
  else if(cur.status!=='decided'&&(cur.name!==a.name||cur.notes!==a.notes)){await allow({action:'update',actionId:k('allowance',a.key,'update',h(details)),workId:WORK,id,revision:cur.revision,...details});writes++;cur=await row('pro_work_allowances',id);}
  if(!a.decide)continue;
  const decided=await must('allowance decided',db.from('pro_work_allowance_history').select('action_id').eq('owner_id',owner).eq('allowance_id',id).eq('action','decide').limit(1));
  if(cur.status!=='decided'&&!(a.reopen&&decided.length)){await allow({action:'decide',actionId:k('allowance',a.key,'decide',a.decide.supplier),workId:WORK,id,revision:cur.revision,choiceDescription:a.decide.choiceDescription,supplier:a.decide.supplier,quantity:a.decide.quantity,actualCents:C(a.decide.actual)});writes++;cur=await row('pro_work_allowances',id);}
  if(a.reopen&&cur.status==='decided'){await allow({action:'reopen',actionId:k('allowance',a.key,'reopen'),workId:WORK,id,revision:cur.revision});writes++;}
 }
 // 2. Areas, items, options, recommendation and publication (the linked client sees published items).
 for(const area of AREAS){
  const areaId=k('area',area.key);let ar=await row('pro_work_selection_areas',areaId);
  if(!ar){await sel({action:'area_create',actionId:k('area',area.key,'create'),workId:WORK,id:areaId,name:area.name});writes++;}
  else if(ar.name!==area.name){await sel({action:'area_update',actionId:k('area',area.key,'update',area.name),workId:WORK,id:areaId,revision:ar.revision,name:area.name});writes++;}
  for(const it of area.items){
   const id=k('item',it.key),fields={areaId,name:it.name,dueDate:crDate(anchor,it.due),notes:it.notes,allowanceId:it.allowance?k('allowance',it.allowance):null};
   let cur=await row('pro_work_selection_items',id);
   if(!cur){await sel({action:'item_create',actionId:k('item',it.key,'create'),workId:WORK,id,...fields});writes++;}
   else if(cur.name!==it.name||cur.notes!==it.notes){await sel({action:'item_update',actionId:k('item',it.key,'update',h(fields)),workId:WORK,id,revision:cur.revision,...fields});writes++;}
   for(const [n,[name,brand,quantity,unit,clientNotes]] of it.options.entries()){
    const optionId=k('item',it.key,'option',n),opt={optionId,name,brand,url:null,quantity,unitCents:C(unit),clientNotes,imageFileId:null};
    const existing=await row('pro_work_selection_options',optionId);cur=await row('pro_work_selection_items',id);
    if(!existing){await sel({action:'option_add',actionId:k('item',it.key,'option',n,'add'),workId:WORK,id,revision:cur.revision,...opt});writes++;}
    else if(cur.status!=='approved'&&(existing.name!==name||existing.brand!==brand||existing.client_notes!==clientNotes)){await sel({action:'option_update',actionId:k('item',it.key,'option',n,'update',name,brand,clientNotes??''),workId:WORK,id,revision:cur.revision,...opt});writes++;}
   }
   // Option from the catalogue (Mis artículos): the route's two steps, prepare then add (the product has no image).
   if(it.catalog){
    const aid=k('item',it.key,'catalog',it.catalog.product);
    if(!await row('pro_work_selection_option_sources',aid,'option_id')){
     cur=await row('pro_work_selection_items',id);
     await must('catalog prepare',db.rpc('pro_work_selection_catalog_prepare',{p_actor:owner,p_work:WORK,p_product:tid(it.catalog.product),p_option:aid}));
     await must('catalog option',db.rpc('pro_work_selection_option_from_catalog',{p_actor:owner,p_input:{actionId:aid,workId:WORK,id,revision:cur.revision,productId:tid(it.catalog.product),quantity:it.catalog.quantity,image:null}}));writes++;
    }
   }
   cur=await row('pro_work_selection_items',id);
   if(it.recommend!==null&&!cur.recommended_option_id&&cur.status!=='approved'){await sel({action:'recommend',actionId:k('item',it.key,'recommend'),workId:WORK,id,revision:cur.revision,optionId:k('item',it.key,'option',it.recommend)});writes++;cur=await row('pro_work_selection_items',id);}
   if(it.publish&&!cur.published){await sel({action:'publish',actionId:k('item',it.key,'publish'),workId:WORK,id,revision:cur.revision});writes++;}
  }
  // 3. Room budget and assignee (selection boards).
  const meta=await row('pro_work_selection_area_meta',areaId,'area_id');
  if(!meta||meta.assignee!==area.assignee||Number(meta.budget_cents)!==C(area.budget)){
   await must('room meta',db.rpc('pro_work_selection_meta_set',{p_owner:owner,p_input:app.roomMetaMutationSchema.parse({areaId,revision:meta?.revision??0,budgetCents:C(area.budget),assignee:area.assignee})}));writes++;
  }
 }
 // 4. Internal cost per option (about 78 % of the price), price hidden from the client on one item, supplier reference.
 for(const it of items){
  const id=k('item',it.key);
  for(const [n,[, ,,unit]] of it.options.entries()){
   const optionId=k('item',it.key,'option',n);if(await row('pro_work_selection_option_costs',optionId,'option_id'))continue;
   await track({action:'cost_set',actionId:k('item',it.key,'option',n,'cost'),workId:WORK,optionId,revision:0,unitCostCents:C(Math.round(unit*0.78/100)*100)});writes++;
  }
  if(it.hidePrice&&!(await row('pro_work_selection_item_visibility',id,'item_id'))?.hide_price){
   const v=await row('pro_work_selection_item_visibility',id,'item_id');
   await must('visibility',db.rpc('pro_work_selection_visibility_mutate',{p_owner:owner,p_input:app.selectionVisibilityInputSchema.parse({action:'visibility_set',actionId:k('item',it.key,'visibility',v?.revision??0),workId:WORK,items:[{itemId:id,revision:v?.revision??0,hidePrice:true,hideLink:false}]})}));writes++;
  }
  const ref=`Cotización ${it.key.toUpperCase().slice(0,3)}-2611`;
  const t=it.publish?await row('pro_work_selection_tracking',id,'item_id'):null;
  if(it.publish&&(!t||(t.status==='not_ordered'&&t.supplier_ref!==ref))){
   await track({action:'tracking_set',actionId:k('item',it.key,'tracking',t?.revision??0),workId:WORK,itemId:id,revision:t?.revision??0,status:'not_ordered',orderedOn:null,deliveredOn:null,supplierRef:ref});writes++;
  }
 }
 const count=async(table,extra=q=>q)=>{const {count:n,error}=await extra(db.from(table).select('*',{count:'exact',head:true}).eq('owner_id',owner));if(error)throw new Error(`${table}: ${error.message}`);return n;};
 const w=q=>q.eq('work_id',WORK);
 Object.assign(ctx.counts,{selection_allowances:await count('pro_work_allowances',w),
  selection_areas:await count('pro_work_selection_areas',w),selection_items:await count('pro_work_selection_items',w),selection_options:await count('pro_work_selection_options',w),
  selection_catalog_options:await count('pro_work_selection_option_sources'),selection_published:await count('pro_work_selection_items',q=>w(q).eq('published',true)),selection_room_meta:await count('pro_work_selection_area_meta'),
  selection_option_costs:await count('pro_work_selection_option_costs'),selection_tracking:await count('pro_work_selection_tracking',w),selection_visibility:await count('pro_work_selection_item_visibility',q=>w(q).eq('hide_price',true))});
 log(S,`${writes} writes`);
}
