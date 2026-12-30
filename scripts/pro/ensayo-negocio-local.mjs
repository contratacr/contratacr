// Run: node scripts/pro/ensayo-negocio-local.mjs --local [http://127.0.0.1:54321]
// The whole rehearsal of "Administrar mi negocio" in objects (docs/infra/negocio-en-objetos.md, section 8), with the database of this computer and an object of this
// computer: two disposable businesses with a day of work by the routes of the site, and somebody who works in both. One goes to its object and the other stays, each one where its
// mark says (section 5): compared, the same screens, more work in the two, back, compared, and everything that it made is erased. It refuses any other address. It sends nothing and it touches nothing of any other account.
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {CONTAINER, conversation, onlyHere, onlyThisDocker, reader} from './ensayo-negocio-lib.mjs';

const [flag,address='http://127.0.0.1:54321']=process.argv.slice(2);
if (flag!=='--local') { console.error('Diga --local: escribe (y borra) una cuenta desechable en la base de esta computadora.'); process.exit(2); }
const where=onlyHere(process.env.ENSAYO_URL??address); onlyThisDocker();
const {worker}=await import('../../tests/pro-core/_comparador.mjs'), {site}=await import('../../tests/pro-core/_sitio.mjs'), {make}=await import('../../tests/pro-core/_indice.mjs'), {handsOf}=await import('../../tests/pro-core/_rutas.mjs'), {APART,crowd,nothingLost}=await import('../../tests/pro-core/_simultaneos.mjs');

const talk=conversation(); await talk.first; const {q,run}=talk, w=await worker([],{index:true}), owner=uid(), stays=uid(), member=uid(), other=uid(), MAIL=id=>`ensayo-${id}@contratacr.test`;
await make(w.datos); const on=yes=>{ if (yes) process.env.PRO_NEGOCIO_DO='1'; else delete process.env.PRO_NEGOCIO_DO; };
const step=(text)=>console.log(`- ${text}`), day=n=>new Date(Date.now()-6*3_600_000+n*86_400_000).toISOString().slice(0,10);
const facts=id=>({id,role:'professional',disabled:false,provider:true,banned:false,grant:{status:'active',expires_at:null},name:'Persona Propietaria',businessName:'Negocio de Prueba',professional:{id,slug:`ensayo-${id}`}});
const session=(person,of)=>({person:person&&{...facts(person),email:MAIL(person)},owner:facts(of),hours:null,readAt:Date.now(),paywall:false});
/** Every table with a column of an id where this account is still written. */
const LEFT=`create or replace function pg_temp.quedan(p uuid) returns table(t text,n bigint) language plpgsql as $f$ declare c record; begin
 for c in select k.table_schema s,k.table_name t,k.column_name k from information_schema.columns k join information_schema.tables b using(table_schema,table_name) where b.table_type='BASE TABLE' and k.udt_name='uuid' and k.table_schema in('public','auth','storage') loop
  execute format('select count(*) from %I.%I where %I=$1',c.s,c.t,c.k) into n using p; if n>0 then t:=c.s||'.'||c.t||'.'||c.k; return next; end if; end loop; end $f$`;
const remains=async id=>(await q('select t lugar,n cuantas from pg_temp.quedan($1::uuid)',[id])).map(r=>`${r.lugar} ${r.cuantas}`);

async function account(id) {
 await run(`insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values('${id}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','${MAIL(id)}','',now(),'{"provider":"email"}','{"role":"professional","full_name":"Persona Propietaria"}',now(),now())`);
 await run(`update public.profiles set is_provider=true where id='${id}'`);
 await run(`insert into public.professionals(id,profile_id,business_name,slug,whatsapp,is_available) values('${id}','${id}','Negocio de Prueba','ensayo-${id}','',false)`);
 await run(`insert into public.pro_memberships(user_id,status) values('${id}','active') on conflict(user_id) do update set status='active'`);
}
/** Its marks for the copy of the contacts go too: that copy never saw this account. */
async function erase(id) { await run(`delete from auth.users where id='${id}' and email='${MAIL(id)}'`); await run(`delete from public.contact_copy_marks where item='${id}'`); }

const ROUTES=['catalog','client-fiscal','agenda','projects','work-tasks','project-notes','work-costs','expenses','expense-meta','expense-receipts','client-contacts','client-contacts/fields','client-operations','client-balance','client-pending','invoice-drafts','invoice-payments','invoice-delivery','notifications','notification-channels','task-center','client-dashboard','reports','getting-started','field-flow','work-invoices','payment-overview','work-files','work-file-organizer','work-delivery','work-messages','payment-plan','payment-plan-reminders','project-planning','work-budget','work-budget-forecast','work-budget-sync','lead-private-core','lead-private-work','lead-private-stages','lead-inboxes','private-estimates','private-estimate-links','private-estimate-work','quote-acceptance','home-guide','finance-reports','task-center-detail','work-file-bulk','file-purge','quotes','invoice-issuer','lead-center','lead-followups'];
const all=site({q,w,session}), PDF=Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const entry=`${ROUTES.map(n=>`export * as "${n.replaceAll('-','_')}" from "./src/app/api/pro/${n}/route";`).join('')} export { transferBusiness } from "./src/lib/pro/core/transfer-today"; export { placeNow } from "./src/lib/pro/core/place-change";`, fakes={'./index':`export const fileBucket=()=>${all.at}.bucket;`}, s=await all.load(entry,{fakes});
/** Another copy of the site, with its own memory of where each business is. */
const apart=await all.load(entry,{fakes,changes:[APART]});
const context=globalThis[Symbol.for('__cloudflare-context__')], asked=context.env.NEGOCIO, straight={idFromName:n=>n,get:n=>w.of(n)}; context.env.DATOS_D1=w.datos;
/** The transfer, as the administration asks for it, with the methods that only the site has. */
async function transfer(action) { context.env.NEGOCIO=straight; try { return await s.transferBusiness(reader(q),owner,action); } finally { context.env.NEGOCIO=asked; } }

let hands=handsOf(all,s,owner); const mine=hands, theirs=handsOf(all,s,stays), them=handsOf(all,s,other);
const good=async(what,r)=>{ const v=await r; assert.equal(v.status,200,`${what}: ${v.status} ${JSON.stringify(v.body).slice(0,300)}`); return v.body; };
const core=async()=>(await good('clientes',hands.get('catalog',{kind:'clients'}))).revision;
const get=(route,query={})=>good(`${route} ${JSON.stringify(query)}`,hands.get(route,query)), post=(route,body)=>good(`${route} ${body.action??''}`,hands.post(route,body)), patch=(route,body)=>good(route,hands.patch(route,body));
/** The same, in the business that stays. */
const inStays=async work=>{ hands=theirs; try { return await work(); } finally { hands=mine; } };
/** Somebody of the team of the two. */
const both=of=>({person:member,owner:of,role:'manager'}), clientOf=async(of,name)=>{ const h=of===owner?mine:theirs, {revision}=await good('clientes',h.get('catalog',{kind:'clients'},both(of))); return h.patch('catalog',{kind:'clients',revision,rows:[{id:uid(),name,email:'',phone:'',notes:'',archived:false}],movements:[],importing:false,clientActionId:uid(),clientWriteMode:'create'},both(of)); };
const joins=async of=>{ const codeHash=(uid()+uid()).replaceAll('-','').slice(0,64), say=(actor,input,mail)=>q('select public.pro_company_team_mutate($1,$2::jsonb,$3) v',[actor,input,mail]); await say(of,{action:'invite',actionId:uid(),email:MAIL(member),role:'manager',codeHash,locale:'es'},null); await say(member,{action:'accept',actionId:uid(),codeHash},MAIL(member)); };
/** The whole way of a sale: somebody asks, the business quotes, the client says yes, it is a job, it is charged, and it is paid in two parts. */
async function sale(n,client) {
 const lead=uid(), forecast={projectType:'',expectedStart:null,currency:'CRC',revenueCents:null,budgetCents:null,profitCents:null}, start=uid(), estimateId=uid(), saleId=uid();
 await post('lead-private-core',{action:'create',kind:'manual',actionId:uid(),id:lead,revision:0,catalogRevision:0,clientId:client.id,title:`Pintar la fachada ${n}`,description:'',address:'',sourceLabel:'',forecast,stageMode:'automatic',stageId:null});
 await post('lead-inboxes',{action:'snooze',actionId:uid(),kind:'manual',id:lead,revision:0,until:day(n+1),note:'Llamar'}); await post('lead-inboxes',{action:'wake',actionId:uid(),kind:'manual',id:lead,revision:1});
 await post('lead-followups',{action:'save',actionId:uid(),leadId:lead,revision:0,dueDate:day(n),note:'Llamar'});
 await post('lead-inboxes',{action:'import',actionId:uid(),fileName:'lista.csv',csv:`nombre,telefono,servicio,canal\nImportada ${n},7000-000${n},Jardín,Recomendación\n`});
 if (n===1) await post('invoice-issuer',{revision:0,issuer:{issuerName:'Negocio de Prueba',issuerIdType:'company',issuerId:'3101000000',issuerEmail:'ventas@example.test',issuerPhone:'2222-0000',issuerAddress:'Atenas',issuerActivity:'4330.0'}});
 const from=await get('private-estimates',{view:'context',clientId:client.id}), line=(qtyMilli,unitPriceCents)=>({id:uid(),description:'Pintura',unit:'m²',qtyMilli,unitPriceCents,discountBps:555,taxBps:1300,catalogProductId:null});
 await post('private-estimates',{action:'save',actionId:uid(),estimateId,revision:0,clientId:client.id,clientFingerprint:from.clientFingerprint,source:from.source,issuer:from.issuer,title:'Pintar la fachada',notes:'',currency:'CRC',validUntil:null,refreshClient:false,lines:[line(12_345,3_333),line(1_000,50_001)]});
 await patch('agenda',{revision:await core(),work:{id:saleId,client:client.name,clientId:client.id,service:'Pintar la fachada',stage:'new',start:'',end:'',cancelled:false}});
 await post('quote-acceptance',{action:'external',actionId:start,estimateId,estimateRevision:1,workId:saleId,method:'signed_paper',acceptedOn:day(-1),acceptedByName:client.name,evidenceNote:'Firmada en la visita'});
 const {source,preparationDefaults}=await get('invoice-drafts',{kind:'work',sourceId:saleId}), saleDraft=(await post('invoice-drafts',{action:'create',kind:'work',sourceId:saleId,clientId:client.id,fingerprint:source.fingerprint,title:'Cobro de la fachada',notes:'',receiver:source.receiver,preparation:preparationDefaults})).id;
 for (const part of [10_000,null]) { const p=await get('invoice-payments',{id:saleDraft}); await post('invoice-payments',{action:'apply',requestId:uid(),draftId:saleDraft,draftRevision:p.draft.revision,revision:p.revision,source:'new',amountCents:part??p.summary.balanceCents,receivedOn:day(0),method:'sinpe',reference:''}); }
 const paid=await get('invoice-payments',{id:saleDraft}); assert.equal(paid.summary.balanceCents,0); assert.equal(paid.summary.appliedCents,source.totalCents);
 return {lead,estimateId,saleId,saleDraft};
}
/** A day of work of a small business, by its screens. */
async function work(n) {
 const client={id:uid(),name:`Clienta ${n}`,email:`clienta${n}@example.test`,phone:`8888-000${n}`,notes:'',archived:false}, workId=uid(), supplier=uid(), expenseId=uid(), field=uid();
 await patch('catalog',{kind:'clients',revision:await core(),rows:[client],movements:[],importing:false,clientActionId:uid(),clientWriteMode:'create'});
 await patch('agenda',{revision:await core(),work:{id:workId,client:client.name,clientId:client.id,service:'Pintar la sala',stage:'scheduled',start:`${day(n)}T09:00:00-06:00`,end:`${day(n)}T11:00:00-06:00`,cancelled:false}});
 await post('client-contacts',{action:'tags',actionId:uid(),clientId:client.id,tags:['VIP',`Grupo ${n}`]});
 await post('client-contacts/fields',{action:'field_save',actionId:uid(),revision:(await get('client-contacts/fields',{view:'fields'})).revision,id:field,label:`Metros ${n}`,kind:'number',options:[]});
 await post('client-contacts/fields',{action:'extras_save',actionId:uid(),clientId:client.id,revision:0,values:{[field]:'12.5'},channels:[{kind:'phone',value:`2222-000${n}`,label:'Casa'}]});
 await post('client-fiscal',{clientId:client.id,revision:0,receiver:{name:`${client.name} S.A.`,identification:'3101000000',email:client.email,phone:client.phone,address:'Atenas',identificationType:'company',activity:'',province:'Alajuela',canton:'Atenas',district:'Atenas',neighborhood:''}});
 const task=uid(); await post('work-tasks',{action:'create',workId,taskId:task,actionId:uid(),revision:0,title:'Lijar',details:'',dueDate:day(-1),assignee:''}); await post('work-tasks',{action:'create',workId,taskId:uid(),actionId:uid(),revision:0,title:'Pintar',details:'',dueDate:day(2),assignee:''}); await post('work-tasks',{action:'complete',workId,taskId:task,actionId:uid(),revision:1});
 await post('project-notes',{action:'create',actionId:uid(),workId,id:uid(),kind:'note',body:'Llevar escalera',occurredAt:null,durationMinutes:null,direction:null,contact:null});
 const money=async()=>(await get('expenses',{kind:'expenses'})).revision; await post('expenses',{action:'supplier',actionId:uid(),revision:await money(),id:supplier,name:'Ferretería',identification:'',email:'',phone:'',archived:false});
 await post('expenses',{action:'expense',actionId:uid(),revision:await money(),id:expenseId,supplierId:supplier,date:day(-1),dueDate:null,currency:'CRC',concept:'Pintura',amountCents:11_300,billable:true,paymentMethod:'sinpe',vatRateBps:1300,category:'materials'});
 await post('expenses',{action:'payment',actionId:uid(),revision:await money(),expenseId,amountCents:5_000,date:day(0),method:'cash',reference:'',note:''}); await post('expense-meta',{expenseId,revision:1,taxable:true}); await post('expense-receipts',{action:'attach',expenseId,receiptId:uid(),name:'Factura.pdf',data:PDF.toString('base64')});
 const item={kind:'service',productId:null,sku:'',description:'Visita',unit:'unidad',cabys:'',quantity:'2',unitPrice:'1500',discountType:'percent',discount:'0',discountReason:'',taxTreatment:'vat',taxRate:'13'}, draft=(await post('invoice-drafts',{action:'create_direct',requestId:uid(),clientId:client.id,title:'Visita',notes:'',lines:[item]})).id;
 const {draft:{revision}}=await get('invoice-drafts',{id:draft}); await post('invoice-payments',{action:'apply',requestId:uid(),draftId:draft,draftRevision:revision,revision:0,source:'new',amountCents:100_000,receivedOn:day(0),method:'cash',reference:''});
 const folder=uid(), file=uid(); await post('work-files',{action:'upload',workId,fileId:file,name:'plano.pdf',data:PDF.toString('base64')}); await post('work-file-organizer',{action:'create_folder',actionId:uid(),workId,folderId:folder,parentId:null,name:'Planos'});
 await post('work-file-organizer',{action:'move_file',actionId:uid(),workId,subjectId:file,revision:0,targetId:folder}); await post('work-file-organizer',{action:'rename_file',actionId:uid(),workId,subjectId:file,revision:1,name:'Plano de la sala.pdf'});
 await post('work-delivery',{action:'save',actionId:uid(),workId,revision:0,content:{summary:'Quedó pintada',checklist:[{label:'Dos manos',done:true}],recommendations:'',photoIds:[]},internalNote:'Falta cobrar'});
 const planId=uid(); await post('payment-plan',{action:'create',actionId:uid(),workId,planId,totalCents:30_000,downPaymentCents:3_000,downPaymentDate:day(-10),schedule:{mode:'auto',frequency:'weekly',count:3,firstDue:day(-5)},feeCents:0,lateFeeCents:500,terms:''});
 await post('payment-plan',{action:'invoice',actionId:uid(),workId,planId,revision:1,seq:1,language:'es'}); await post('payment-plan-reminders',{action:'prepare',workId});
 const group=uid(), code=uid(), budget={clientId:client.id,workId};
 await post('work-budget',{action:'save_group',actionId:uid(),...budget,revision:0,id:group,code:'G001',title:'Obra'}); await post('work-budget',{action:'save_item',actionId:uid(),...budget,revision:1,id:code,code:'001',title:'Pintura',parentId:group,plannedCents:20_001});
 await post('work-budget-forecast',{action:'price',actionId:uid(),workId,revision:0,codeIds:[code],markupBp:1550,vatCode:'09'}); await post('work-budget-forecast',{action:'share',actionId:uid(),workId,revision:1});
 // What goes with a task, and several files at once.
 const spare=uid(); await post('task-center-detail',{kind:'comment',actionId:uid(),workId,taskId:task,text:'Quedó lista',mentions:[]}); await post('task-center-detail',{kind:'file',action:'link',actionId:uid(),workId,taskId:task,fileId:file});
 await post('work-files',{action:'upload',workId,fileId:spare,name:'sobra.pdf',data:PDF.toString('base64')}); assert.equal((await post('work-file-bulk',{action:'trash',batchId:uid(),workId,items:[{fileId:spare,revision:0}]})).ok,1); await post('file-purge',{action:'purge_expired',scope:'work',actionId:uid(),workId,confirm:true});
 return {client,workId,task,expenseId,draft,folder,...await sale(n,client)};
}
/** What its screens say when they are opened. */
async function look(made) {
 const said=[], see=async(route,query={})=>said.push([route,query,await get(route,query)]);
 for (const [r,q] of [['catalog',{kind:'clients'}],['client-contacts',{view:'read'}],['client-contacts',{view:'export'}],['client-contacts/fields',{view:'fields'}],['projects',{}],['expenses',{kind:'expenses'}],['expenses',{kind:'suppliers'}],['invoice-drafts',{}],['task-center',{}],['payment-overview',{}],['field-flow',{}],['notification-channels',{}],['lead-private-core',{}],['lead-private-stages',{}],['lead-inboxes',{view:'list'}],['lead-inboxes',{view:'imports'}],['private-estimates',{view:'sales'}],['home-guide',{}],['finance-reports',{}],['reports',{}]]) await see(r,q);
 for (const m of made) for (const [r,q] of [['client-fiscal',{clientId:m.client.id}],['agenda',{id:m.workId}],['work-tasks',{workId:m.workId,status:'all'}],['project-notes',{view:'list',workId:m.workId}],['expenses',{id:m.expenseId}],['expense-meta',{ids:m.expenseId}],['invoice-drafts',{id:m.draft}],['invoice-payments',{id:m.draft}],['client-operations',{clientId:m.client.id}],['client-balance',{workId:m.workId}],['payment-plan',{workId:m.workId}],['payment-plan-reminders',{workId:m.workId}],['client-pending',{clientId:m.client.id}],['work-invoices',{workId:m.workId}],['client-contacts/fields',{view:'extras',clientId:m.client.id}],['work-files',{workId:m.workId}],['work-file-organizer',{workId:m.workId}],['work-file-organizer',{workId:m.workId,folderId:m.folder}],['work-delivery',{workId:m.workId}],['work-messages',{view:'threads',workId:m.workId}],['project-planning',{workId:m.workId}],['work-budget',{view:'overview',workId:m.workId}],['work-budget',{view:'codes',workId:m.workId}],['work-budget',{view:'history',workId:m.workId}],['work-budget-forecast',{workId:m.workId}],['work-budget-sync',{workId:m.workId}],['task-center-detail',{workId:m.workId,taskId:m.task}],['file-purge',{scope:'work',workId:m.workId}],['lead-private-core',{view:'detail',kind:'manual',id:m.lead}],['lead-center',{view:'detail',kind:'manual',id:m.lead}],['lead-followups',{view:'detail',leadId:m.lead}],['lead-inboxes',{view:'snooze',kind:'manual',id:m.lead}],['private-estimates',{view:'detail',estimateId:m.estimateId}],['private-estimate-work',{view:'mapping',workId:m.saleId}],['client-balance',{workId:m.saleId}],['invoice-drafts',{id:m.saleDraft}],['invoice-payments',{id:m.saleDraft}],['work-invoices',{workId:m.saleId}],['quotes',{clientId:m.client.id,status:'accepted'}]]) await see(r,q);
 return said;
}
/** What each side counts in its own way: the marks of what was seen and where a list goes on. */
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>/fingerprint|token|hash|cursor$|^asOf$/i.test(k)||(k==='position'&&typeof x!=='object')?'mark':typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x)?new Date(x).toISOString():typeof x==='string'&&/^\d+\.\d+$/.test(x)?String(Number(x)):x));
const same=(a,b,what)=>{ for (const [n,[route,query,v]] of a.entries()) assert.deepEqual(plain(b[n][2]),plain(v),`${what}: ${route} ${JSON.stringify(query)}`); };

/** The money of the business, added up by each side from its own rows and not by any screen: what was agreed, paid, taken back, charged, applied and spent, in cents. */
const SUMS={
 base:`select (select coalesce(sum(amount_cents),0) from pro_client_entries where user_id=$1 and kind='agreement')::text acordado,(select coalesce(sum(total_cents),0) from pro_private_estimate_work_agreements where owner_id=$1)::text cotizado,((select coalesce(sum(amount_cents),0) from pro_client_entries where user_id=$1 and kind='payment')+(select coalesce(sum(amount_cents),0) from pro_invoice_payments where user_id=$1 and work_id is null))::text pagado,(select coalesce(sum(total_cents),0) from pro_invoice_drafts where user_id=$1)::text cobrado,(select coalesce(sum(tax_cents),0) from pro_invoice_drafts where user_id=$1)::text iva,(select coalesce(sum(amount_cents),0) from pro_invoice_payment_applications where user_id=$1)::text aplicado,(select coalesce(sum(amount_cents),0) from pro_internal_expenses where user_id=$1)::text gastado,(select count(*) from pro_clients where user_id=$1)::text clientes,(select count(*) from pro_work where user_id=$1)::text trabajos,(select count(*) from pro_private_estimates where owner_id=$1)::text cotizaciones,(select count(*) from pro_invoice_drafts where user_id=$1)::text cobros`,
 objeto:"select (select coalesce(sum(amount_cents),0) from entries where kind='agreement') acordado,(select coalesce(sum(total_cents),0) from quote_jobs) cotizado,(select coalesce(sum(amount_cents),0) from entries where kind='payment') pagado,(select coalesce(sum(total_cents),0) from charges) cobrado,(select coalesce(sum(tax_cents),0) from charges) iva,(select coalesce(sum(amount_cents),0) from allocations) aplicado,(select coalesce(sum(amount_cents),0) from expenses) gastado,(select count(*) from clients) clientes,(select count(*) from jobs) trabajos,(select count(*) from quotes) cotizaciones,(select count(*) from charges) cobros",
};
const numbers=r=>Object.fromEntries(Object.entries(r).map(([k,v])=>[k,Number(v)])), inBase=async(of=owner)=>numbers((await q(SUMS.base,[of]))[0]), inObject=async()=>numbers((await w.of(owner).sqlOf(SUMS.objeto))[0]);
const inWords=t=>['acordado','cotizado','cobrado','pagado','aplicado','gastado'].map(k=>`${k} ${(t[k]/100).toFixed(2)}`).join(', ')+`; ${t.clientes} clientes, ${t.trabajos} trabajos, ${t.cotizaciones} cotizaciones, ${t.cobros} cobros`;

/** Four saving at once in the one that goes, without waiting for anybody: the owner and somebody of the team, by two copies of the site. A charge with one line, whose id is the one that they give. */
const chargeLine={kind:'service',productId:null,sku:'',description:'Visita',unit:'unidad',cabys:'',quantity:'1',unitPrice:'1000',discountType:'percent',discount:'0',discountReason:'',taxTreatment:'vat',taxRate:'13'};
const saving=clientId=>crowd([s,apart].flatMap(site=>[{person:owner,owner},both(owner)].map(as=>async requestId=>(await handsOf(all,site,owner).post('invoice-drafts',{action:'create_direct',requestId,clientId,title:'A la vez',notes:'',lines:[chargeLine]},as)).status)),150);
const chargesInBase=async()=>(await q("select id::text id from pro_invoice_drafts where user_id=$1 and title='A la vez'",[owner])).map(r=>r.id), chargesInObject=async()=>(await w.of(owner).left()).tables.length?(await w.of(owner).sqlOf("select id from charges where title = 'A la vez'")).map(r=>r.id):[];
const count=({yes,no})=>`${yes} guardados y ${no} rechazados con "inténtelo de nuevo"`, waitFor=ms=>new Promise(r=>setTimeout(r,ms));

const ACCOUNT=['profiles','professionals','pro_memberships','pro_document_branding','pro_home_memory','pro_products'];
let failed=null;
try {
 console.log(`Ensayo en ${where} (${CONTAINER})`); await run(LEFT); for (const id of [owner,stays,member,other]) await account(id); await joins(owner); await joins(stays); step('Dos negocios desechables, y una persona que trabaja en los dos');
 on(false); const first=await work(1), today=await look([first]), one=await inStays(()=>work(1)), todayStays=await inStays(()=>look([one])); step(`Un día de trabajo de cada uno en la base: ${today.length} pantallas leídas`);
 on(true); all.calls.object=0; same(today,await look([first]),'encendido, sin pasar'); same(todayStays,await inStays(()=>look([one])),'encendido, el otro'); assert.equal(all.calls.object,0); step('Encendido y sin pasar ninguno: las mismas pantallas, y no se pregunta a ningún objeto');
 // On its way: one is only read, the other goes on.
 const going=transfer('go'); while ((await s.placeNow(owner)).home!=='to_object') await new Promise(r=>setTimeout(r,100));
 const shut=await clientOf(owner,'Durante el pase'), open=await clientOf(stays,'Durante el pase'); assert.equal(shut.status,503,JSON.stringify(shut.body)); assert.equal(shut.body.code,'business_moving'); assert.equal(open.status,200,JSON.stringify(open.body)); assert.equal((await s.placeNow(owner)).home,'to_object');
 const go=await going; assert.equal(go.status,200,JSON.stringify(go.body)); step(`Pase de uno: ${go.body.rows} filas en su objeto; mientras tanto ese se lee y no se escribe ("${shut.body.error}"), y el otro sigue`);
 const there=await transfer('compare'); assert.deepEqual([there.body.same,there.body.differences,there.body.place],[true,{},'object'],JSON.stringify(there.body)); step('Comparación después del pase, fila por fila: iguales');
 const before=await inBase(); assert.ok(before.cotizado>0&&before.pagado>0&&before.gastado>0); assert.deepEqual(await inObject(),before,'el dinero no suma lo mismo en el objeto'); step(`Sumas iguales en los dos lados: ${inWords(before)}`);
 all.touched.length=0; same(today,await look([first]),'el objeto dice otra cosa'); step('Las mismas pantallas dicen lo mismo desde el objeto');
 const notices=await get('notifications',{view:'all'}); assert.ok(notices.items.length>0,'los avisos se arman en el objeto'); assert.notEqual((await them.get('agenda',{id:first.workId})).status,200,'otra cuenta no ve el trabajo'); assert.deepEqual((await them.get('expense-meta',{ids:first.expenseId})).body,{items:{}}); all.touched.length=0;
 await post('lead-private-core',{action:'archive',kind:'manual',actionId:uid(),id:first.lead,revision:1}); await post('lead-private-core',{action:'restore',kind:'manual',actionId:uid(),id:first.lead,revision:2});
 const second=await work(2); await look([first,second]); assert.deepEqual([...new Set(all.touched)].filter(t=>!ACCOUNT.includes(t)),[],'el que pasó no pregunta a la base'); step('Otro día de trabajo en el objeto, sin tocar la base; otra cuenta no ve nada');
 // The other one works too, and nothing of one is in the other.
 all.calls.object=0; const two=await inStays(()=>work(2)); assert.equal(all.calls.object,0,'el que no pasó no pregunta a un objeto'); assert.deepEqual(await inBase(),before,'las filas que quedaron atrás no se tocan'); assert.deepEqual((await w.of(stays).left()).tables,[]);
 for (const [of,name] of [[owner,'Del equipo, en uno'],[stays,'Del equipo, en el otro']]) assert.equal((await clientOf(of,name)).status,200);
 const names=async h=>(await good('clientes',h.get('catalog',{kind:'clients'},both(h===mine?owner:stays)))).items.map(i=>i.name).filter(n=>/equipo|pase/.test(n)).sort(); assert.deepEqual([await names(mine),await names(theirs)],[['Del equipo, en uno'],['Del equipo, en el otro','Durante el pase']]);
 assert.notEqual((await theirs.get('agenda',{id:first.workId})).status,200); assert.notEqual((await mine.get('agenda',{id:two.workId})).status,200); step('La persona que trabaja en los dos escribe en cada uno donde está, y nada se cruza');
 all.down.object=true; try { assert.equal((await hands.get('agenda',{id:first.workId})).status,503); assert.equal((await hands.get('expense-meta',{ids:first.expenseId})).status,503); assert.equal((await theirs.get('agenda',{id:one.workId})).status,200); } finally { all.down.object=false; } step('Sin respuesta de los objetos, el que pasó dice que no se pudo y el otro sigue');
 delete context.env.DATOS_D1; await new Promise(r=>setTimeout(r,5_100)); try { for (const of of [owner,stays]) assert.equal((of===owner?await mine.get('projects',{}):await theirs.get('projects',{})).status,503); } finally { context.env.DATOS_D1=w.datos; } step('Sin poder leer la marca, ninguno de los dos se lee ni se escribe');
 const latest=await look([first,second]); assert.equal((await transfer('return')).status,200); assert.equal((await clientOf(owner,'Tarde')).status,503); same(latest,await look([first,second]),'de regreso'); step('De regreso: se lee en su objeto y no se escribe');
 const moved=await transfer('compare'); assert.equal(moved.body.same,false); assert.equal((await transfer('finish')).body.error,'different'); const back=await transfer('back'); assert.equal(back.status,200); await run(back.body.sql.replace(/;\s*$/,'')).catch(async e=>{ await run('rollback'); throw e; });
 const home=await transfer('finish'); assert.deepEqual([home.status,home.body.place,home.body.differences],[200,'base',{}],JSON.stringify(home.body)); step('Regreso a la base, fila por fila: iguales');
 const after=await inBase(); assert.deepEqual(after,await inObject(),'el dinero no suma lo mismo al regresar'); for (const k of ['cotizado','cobrado','pagado','aplicado','gastado']) assert.equal(after[k],2*before[k],`${k}: los dos días son iguales`); step(`Sumas iguales al regresar: ${inWords(after)}`);
 all.calls.object=0; same(latest,await look([first,second]),'la base dice otra cosa'); assert.equal(all.calls.object,0); on(false); same(latest,await look([first,second]),'apagado'); const third=await work(3); await look([first,second,third]); step('De vuelta en la base, y con el interruptor apagado, las pantallas dicen lo mismo y se sigue trabajando');
 on(true); assert.equal((await transfer('erase')).status,200); assert.equal((await transfer('compare')).body.error,'not_there'); step('El objeto quedó borrado');
 // The whole trip again, with four saving at the same time all along, also in the seconds in which the place of before is still remembered.
 let many=saving(first.client.id); await waitFor(1_000); const again=await transfer('go'), gone=Date.now(); assert.equal(again.status,200,JSON.stringify(again.body)); await waitFor(6_000); let said=await many.stop();
 // The site takes at most five seconds to forget: from the reading on, nothing may be written in the old place.
 const went=nothingLost(said,{there:await chargesInObject(),behind:await chargesInBase(),moved:gone-9_000}); assert.ok(said.some(x=>x.status===200&&x.from>gone),'se guarda en el objeto'); step(`Otra ida, con cuatro guardando a la vez: ${count(went)}; ninguno perdido ni en el lugar viejo`);
 many=saving(first.client.id); await waitFor(1_000); const heldAt=Date.now(); assert.equal((await transfer('return')).status,200); const text=await transfer('back'); assert.equal(text.status,200); await run(text.body.sql.replace(/;\s*$/,'')).catch(async e=>{ await run('rollback'); throw e; });
 const ended=await transfer('finish'); assert.deepEqual([ended.status,ended.body.place],[200,'base'],JSON.stringify(ended.body)); const cents=await inBase(); assert.deepEqual(cents,await inObject(),'el dinero no suma lo mismo al regresar'); const behind=await chargesInObject(); assert.equal((await transfer('erase')).status,200); await waitFor(6_000); said=said.concat(await many.stop());
 const cameBack=nothingLost(said,{there:await chargesInBase(),behind,moved:heldAt+500}); assert.deepEqual(await chargesInObject(),[],'nadie escribe en el objeto borrado'); assert.ok(said.some(x=>x.status===200&&x.from>heldAt+1_000),'se vuelve a guardar en la base'); assert.equal((await inBase()).cobrado,cents.cobrado+113_000*said.filter(x=>x.status===200&&x.from>heldAt).filter(x=>!behind.includes(x.id)).length);
 step(`Otro regreso, igual, borrando el objeto enseguida: ${count(cameBack)} en total; ${inWords(cents)}, igual en los dos lados`);
} catch (e) { failed=e; } finally {
 on(false); await run('rollback').catch(()=>{});
 for (const id of [owner,stays,member,other]) { try { await erase(id); const left=await remains(id); if (left.length) throw new Error(`quedó algo de la cuenta desechable ${id}: ${left.join(', ')}`); } catch (e) { failed??=e; console.error(`! ${e.message}`); } }
 if (!failed) step('Cuentas desechables borradas: no queda nada de ellas');
 await w.stop(); talk.stop();
}
if (failed) { console.error(failed); process.exit(1); }
console.log('Ensayo completo.'); process.exit(0);
