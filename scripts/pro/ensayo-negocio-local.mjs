// Run: node scripts/pro/ensayo-negocio-local.mjs --local [http://127.0.0.1:54321]
// The whole rehearsal of "Administrar mi negocio" in objects (docs/infra/negocio-en-objetos.md, section 8), with the database of this computer and an object of this
// computer: a disposable account, a day of work by the routes of the site, there, compare, the same screens with the switch on, more work, back, compare, and everything
// that it made is erased. It refuses any other address. It sends nothing and it touches nothing of any other account.
import assert from 'node:assert/strict';
import {randomUUID as uid} from 'node:crypto';
import {CONTAINER, conversation, onlyHere, onlyThisDocker, reader} from './ensayo-negocio-lib.mjs';

const [flag,address='http://127.0.0.1:54321']=process.argv.slice(2);
if (flag!=='--local') { console.error('Diga --local: escribe (y borra) una cuenta desechable en la base de esta computadora.'); process.exit(2); }
const where=onlyHere(process.env.ENSAYO_URL??address); onlyThisDocker();
const {worker}=await import('../../tests/pro-core/_comparador.mjs'), {on,site}=await import('../../tests/pro-core/_sitio.mjs'), {handsOf}=await import('../../tests/pro-core/_rutas.mjs');

const talk=conversation(); await talk.first; const {q,run}=talk, w=await worker(), owner=uid(), other=uid(), MAIL=id=>`ensayo-${id}@contratacr.test`;
const step=(text)=>console.log(`- ${text}`), day=n=>new Date(Date.now()-6*3_600_000+n*86_400_000).toISOString().slice(0,10);
const facts=id=>({id,role:'professional',disabled:false,provider:true,banned:false,grant:{status:'active',expires_at:null},name:'Persona Propietaria',businessName:'Negocio de Prueba',professional:{id,slug:`ensayo-${id}`}});
const session=(person,of)=>({person:person&&{...facts(person),email:MAIL(person)},owner:facts(of),hours:null,readAt:Date.now(),paywall:false});
/** Every table with a column of an id where this account is still written. */
const LEFT=`create or replace function pg_temp.quedan(p uuid) returns table(t text,n bigint) language plpgsql as $f$ declare c record; begin
 for c in select k.table_schema s,k.table_name t,k.column_name k from information_schema.columns k join information_schema.tables b using(table_schema,table_name) where b.table_type='BASE TABLE' and k.udt_name='uuid' and k.table_schema in('public','auth','storage') loop
  execute format('select count(*) from %I.%I where %I=$1',c.s,c.t,c.k) into n using p; if n>0 then t:=c.s||'.'||c.t||'.'||c.k; return next; end if; end loop; end $f$`;
const remains=async id=>(await q('select t,n from pg_temp.quedan($1::uuid)',[id])).map(r=>`${r.t} ${r.n}`);

async function account(id) {
 await run(`insert into auth.users(id,instance_id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at) values('${id}','00000000-0000-0000-0000-000000000000','authenticated','authenticated','${MAIL(id)}','',now(),'{"provider":"email"}','{"role":"professional","full_name":"Persona Propietaria"}',now(),now())`);
 await run(`update public.profiles set is_provider=true where id='${id}'`);
 await run(`insert into public.professionals(id,profile_id,business_name,slug,whatsapp,is_available) values('${id}','${id}','Negocio de Prueba','ensayo-${id}','',false)`);
 await run(`insert into public.pro_memberships(user_id,status) values('${id}','active') on conflict(user_id) do update set status='active'`);
}
async function erase(id) { await run(`delete from auth.users where id='${id}' and email='${MAIL(id)}'`); }

const ROUTES=['catalog','client-fiscal','agenda','projects','work-tasks','project-notes','work-costs','expenses','expense-meta','expense-receipts','client-contacts','client-contacts/fields','client-operations','client-balance','client-pending','invoice-drafts','invoice-payments','invoice-delivery','notifications','notification-channels','task-center','client-dashboard','reports','getting-started','field-flow','work-invoices','payment-overview','work-files','work-file-organizer','work-delivery','work-messages','payment-plan','payment-plan-reminders','project-planning','work-budget','work-budget-forecast','work-budget-sync'];
const all=site({q,w,session}), PDF=Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n');
const s=await all.load(`${ROUTES.map(n=>`export * as "${n.replaceAll('-','_')}" from "./src/app/api/pro/${n}/route";`).join('')} export { transferBusiness } from "./src/lib/pro/core/transfer-today";`,{fakes:{'./index':`export const fileBucket=()=>${all.at}.bucket;`}});
const context=globalThis[Symbol.for('__cloudflare-context__')], asked=context.env.NEGOCIO, straight={idFromName:n=>n,get:n=>w.of(n)};
/** The transfer, as the administration asks for it: with the switch off, and with the methods that only the site has. */
async function transfer(action) { context.env.NEGOCIO=straight; on(false); try { return await s.transferBusiness(reader(q),owner,action); } finally { context.env.NEGOCIO=asked; } }

const hands=handsOf(all,s,owner), them=handsOf(all,s,other);
const good=async(what,r)=>{ const v=await r; assert.equal(v.status,200,`${what}: ${v.status} ${JSON.stringify(v.body).slice(0,300)}`); return v.body; };
const core=async()=>(await good('clientes',hands.get('catalog',{kind:'clients'}))).revision;
const get=(route,query={})=>good(`${route} ${JSON.stringify(query)}`,hands.get(route,query)), post=(route,body)=>good(`${route} ${body.action??''}`,hands.post(route,body)), patch=(route,body)=>good(route,hands.patch(route,body));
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
 return {client,workId,expenseId,draft,folder};
}
/** What its screens say when they are opened. */
async function look(made) {
 const said=[], see=async(route,query={})=>said.push([route,query,await get(route,query)]);
 for (const [r,q] of [['catalog',{kind:'clients'}],['client-contacts',{view:'read'}],['client-contacts',{view:'export'}],['client-contacts/fields',{view:'fields'}],['projects',{}],['expenses',{kind:'expenses'}],['expenses',{kind:'suppliers'}],['invoice-drafts',{}],['task-center',{}],['payment-overview',{}],['field-flow',{}],['notification-channels',{}]]) await see(r,q);
 for (const m of made) for (const [r,q] of [['client-fiscal',{clientId:m.client.id}],['agenda',{id:m.workId}],['work-tasks',{workId:m.workId,status:'all'}],['project-notes',{view:'list',workId:m.workId}],['expenses',{id:m.expenseId}],['expense-meta',{ids:m.expenseId}],['invoice-drafts',{id:m.draft}],['invoice-payments',{id:m.draft}],['client-operations',{clientId:m.client.id}],['client-balance',{workId:m.workId}],['payment-plan',{workId:m.workId}],['payment-plan-reminders',{workId:m.workId}],['client-pending',{clientId:m.client.id}],['work-invoices',{workId:m.workId}],['client-contacts/fields',{view:'extras',clientId:m.client.id}],['work-files',{workId:m.workId}],['work-file-organizer',{workId:m.workId}],['work-file-organizer',{workId:m.workId,folderId:m.folder}],['work-delivery',{workId:m.workId}],['work-messages',{view:'threads',workId:m.workId}],['project-planning',{workId:m.workId}],['work-budget',{view:'overview',workId:m.workId}],['work-budget',{view:'codes',workId:m.workId}],['work-budget',{view:'history',workId:m.workId}],['work-budget-forecast',{workId:m.workId}],['work-budget-sync',{workId:m.workId}]]) await see(r,q);
 return said;
}
/** What each side counts in its own way: the marks of what was seen and where a list goes on. */
const plain=v=>JSON.parse(JSON.stringify(v,(k,x)=>/fingerprint|token|hash|cursor$|^asOf$/i.test(k)||(k==='position'&&typeof x!=='object')?'mark':typeof x==='string'&&/^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x)?new Date(x).toISOString():typeof x==='string'&&/^\d+\.\d+$/.test(x)?String(Number(x)):x));
const same=(a,b,what)=>{ for (const [n,[route,query,v]] of a.entries()) assert.deepEqual(plain(b[n][2]),plain(v),`${what}: ${route} ${JSON.stringify(query)}`); };

let failed=null;
try {
 console.log(`Ensayo en ${where} (${CONTAINER})`); await run(LEFT); await account(owner); await account(other); step('Cuenta desechable creada');
 on(false); const first=await work(1), today=await look([first]); step(`Un día de trabajo en la base: ${today.length} pantallas leídas`);
 const go=await transfer('go'); assert.equal(go.status,200,JSON.stringify(go.body)); step(`Pase: ${go.body.rows} filas en el objeto`);
 const there=await transfer('compare'); assert.deepEqual([there.body.same,there.body.differences],[true,{}],JSON.stringify(there.body)); step('Comparación después del pase: iguales');
 on(true); all.touched.length=0; same(today,await look([first]),'el objeto dice otra cosa'); step('Con el interruptor encendido, las mismas pantallas dicen lo mismo');
 const notices=await get('notifications',{view:'all'}); assert.ok(notices.items.length>0,'los avisos se arman en el objeto'); assert.notEqual((await them.get('agenda',{id:first.workId})).status,200,'otra cuenta no ve el trabajo'); assert.deepEqual((await them.get('expense-meta',{ids:first.expenseId})).body,{items:{}});
 const second=await work(2), then=await look([first,second]); assert.deepEqual([...new Set(all.touched)].filter(t=>!['profiles','professionals','pro_memberships'].includes(t)),[],'encendido, no se pregunta a la base'); step('Otro día de trabajo en el objeto, sin tocar la base; otra cuenta no ve nada');
 all.down.object=true; try { assert.equal((await hands.get('agenda',{id:first.workId})).status,503); assert.equal((await hands.get('expense-meta',{ids:first.expenseId})).status,503); } finally { all.down.object=false; } step('Sin respuesta del objeto, dice que no se pudo');
 const moved=await transfer('compare'); assert.equal(moved.body.same,false); const back=await transfer('back'); assert.equal(back.status,200); await run(back.body.sql.replace(/;\s*$/,'')).catch(async e=>{ await run('rollback'); throw e; });
 const home=await transfer('compare'); assert.deepEqual([home.body.same,home.body.differences],[true,{}],JSON.stringify(home.body)); step('Regreso a la base: iguales');
 on(false); same(then,await look([first,second]),'la base dice otra cosa'); const third=await work(3); await look([first,second,third]); step('Apagado otra vez, las pantallas dicen lo mismo y se sigue trabajando');
 assert.equal((await transfer('erase')).status,200); assert.equal((await transfer('compare')).body.error,'not_there'); step('El objeto quedó borrado');
} catch (e) { failed=e; } finally {
 on(false); await run('rollback').catch(()=>{});
 for (const id of [owner,other]) { try { await erase(id); const left=await remains(id); if (left.length) throw new Error(`quedó algo de la cuenta desechable ${id}: ${left.join(', ')}`); } catch (e) { failed??=e; console.error(`! ${e.message}`); } }
 if (!failed) step('Cuentas desechables borradas: no queda nada de ellas');
 await w.stop(); talk.stop();
}
if (failed) { console.error(failed); process.exit(1); }
console.log('Ensayo completo.'); process.exit(0);
