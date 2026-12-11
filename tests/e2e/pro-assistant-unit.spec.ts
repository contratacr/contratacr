import {test,expect} from 'playwright/test';
import {upcomingDays,assistantSystemPrompt,ASSISTANT_TOOLS,AssistantAuthError,applyActions,applyInputSchema,buildProposal,crToday,mockExtract,parseToolCalls,resolveProject,saneDate,type AssistantDb,type OwnClient,type OwnProject,type ProposedAction} from '../../src/lib/pro/assistant/core';
import {anthropicAssistant,assistantDailyCap,chooseAssistantProvider,consentCoversWorkersAi,normalizeArgs,workersAiAssistant,workersAiTools,WORKERS_AI_ASSISTANT_MODEL,type AiRunner} from '../../src/lib/pro/assistant/model';
import {AI_CONSENT_VERSION} from '../../src/lib/pro/ai/features';
import type {Fetcher} from '../../src/lib/pro/ai/adapters';

// Asistente de Pro — unit checks with NO network and NO database: the model is a fake fetch or the deterministic
// mock, the database is an in-memory fake that enforces owner_id like the real RPCs.
const TODAY='2026-12-11'; // viernes
const OWNER='11111111-1111-4111-8111-111111111111',OTHER='22222222-2222-4222-8222-222222222222';
const projects:OwnProject[]=[
 {id:'work-juan',service:'Instalación eléctrica',client:'Juan Pérez Mora',clientId:'c1',cancelled:false},
 {id:'work-ana',service:'Remodelación de baño',client:'Ana Solís',clientId:'c2',cancelled:false},
 {id:'work-ana-2',service:'Pintura exterior',client:'Ana Solís',clientId:'c2',cancelled:false},
 {id:'work-old',service:'Techo',client:'Carlos Vega',clientId:'c3',cancelled:true},
];
const clients:OwnClient[]=[{id:'c1',name:'Juan Pérez Mora',phone:'',archived:false},{id:'c2',name:'Ana Solís',phone:'',archived:false}];
let n=0;const ids=()=>`00000000-0000-4000-8000-${String(++n).padStart(12,'0')}`;

test('Asistente: the mock turns the canonical update into a note and two dated tasks on the right project',()=>{
 const extracted=mockExtract('Terminé la instalación eléctrica donde Juan Pérez, cobrar ₡50.000, la próxima visita es el jueves a las 9',TODAY);
 expect(extracted.map(e=>e.tool)).toEqual(['anotar_en_proyecto','crear_tarea','crear_tarea']);
 const {actions,questions}=buildProposal(extracted,{clients,projects},TODAY,ids);
 expect(questions).toEqual([]);
 const [note,charge,visit]=actions as [Extract<ProposedAction,{kind:'add_note'}>,Extract<ProposedAction,{kind:'create_task'}>,Extract<ProposedAction,{kind:'create_task'}>];
 expect(note.kind).toBe('add_note');expect(note.workId).toBe('work-juan');expect(note.body).toBe('Terminé la instalación eléctrica.');
 expect(charge.title).toBe('Cobrar ₡50.000');expect(charge.workId).toBe('work-juan');
 expect(visit.title).toBe('Visita (09:00)');expect(visit.dueDate).toBe('2026-12-17'); // the next Thursday
});

test('Asistente: «agregue a María Rojas como cliente» proposes a client with the phone',()=>{
 const {actions}=buildProposal(mockExtract('Agregue a María Rojas como cliente, 8888-8888',TODAY),{clients,projects},TODAY,ids);
 expect(actions).toHaveLength(1);
 expect(actions[0]).toMatchObject({kind:'create_client',name:'María Rojas',phone:'8888-8888',email:'',duplicateOf:null});
 const dup=buildProposal([{tool:'crear_cliente',nombre:'Ana Solís',telefono:null,correo:'no-es-correo'}],{clients,projects},TODAY,ids).actions[0];
 expect(dup).toMatchObject({duplicateOf:'Ana Solís',email:''});
});

test('Asistente: an ambiguous or unknown reference becomes a question with candidates, never a guess',()=>{
 const ambiguous=resolveProject('Ana Solís',projects);
 expect('candidates' in ambiguous&&ambiguous.reason).toBe('ambiguous');
 if('candidates' in ambiguous)expect(ambiguous.candidates.map(c=>c.workId).sort()).toEqual(['work-ana','work-ana-2']);
 const unknown=resolveProject('Pedro Castro',projects);
 expect('candidates' in unknown&&unknown.reason).toBe('not_found');
 if('candidates' in unknown)expect(unknown.candidates.map(c=>c.workId)).not.toContain('work-old'); // cancelled projects are not offered
 expect(resolveProject('Remodelación de baño',projects)).toMatchObject({workId:'work-ana'});
 expect(resolveProject('Juan Perez',projects)).toMatchObject({workId:'work-juan'}); // accents and a missing surname
 const {actions}=buildProposal([{tool:'anotar_en_proyecto',referencia:'Ana',texto:'Se pintó'}],{clients,projects},TODAY,ids);
 expect(actions[0]).toMatchObject({kind:'add_note',workId:null});
 const vague=mockExtract('hola',TODAY);expect(vague[0]!.tool).toBe('preguntar');
});

test('Asistente: dates are Costa Rica dates and out-of-range model dates are dropped',()=>{
 expect(crToday(new Date('2026-12-12T05:30:00Z')).date).toBe('2026-12-11'); // 23:30 in Costa Rica
 expect(crToday(new Date('2026-12-11T12:00:00Z')).weekday).toBe('viernes');
 expect(saneDate('2026-12-17',TODAY)).toBe('2026-12-17');
 expect(saneDate('2031-01-01',TODAY)).toBeNull();
 expect(saneDate('2026-02-30',TODAY)).toBeNull();
});

test('Asistente: only the fixed tools are accepted from the model and inputs are validated',()=>{
 expect(ASSISTANT_TOOLS.map(t=>t.name)).toEqual(['crear_cliente','anotar_en_proyecto','crear_tarea','preguntar']);
 for(const t of ASSISTANT_TOOLS){expect(t.strict).toBe(true);expect(t.input_schema.additionalProperties).toBe(false);}
 const parsed=parseToolCalls([
  {name:'borrar_todo',input:{}},
  {name:'crear_tarea',input:{referencia:'Juan',titulo:'',fecha:null,hora:null,detalle:''}}, // empty title
  {name:'crear_tarea',input:{referencia:'Juan',titulo:'Comprar cable',fecha:'2026-12-12',hora:'25:00',detalle:''}}, // bad hour
  {name:'anotar_en_proyecto',input:{referencia:'Juan',texto:'Listo el cableado'}},
 ]);
 expect(parsed).toEqual([{tool:'anotar_en_proyecto',referencia:'Juan',texto:'Listo el cableado'}]);
});

test('Asistente: the Anthropic request uses tool calling over the fixed tools and parses parallel tool_use blocks',async()=>{
 const captured:{url:string;init:RequestInit}[]=[];
 const fetcher:Fetcher=async(url,init)=>{captured.push({url,init});return {response:new Response(JSON.stringify({model:'claude-haiku-5-5',stop_reason:'tool_use',usage:{input_tokens:1200,output_tokens:150},content:[
  {type:'text',text:'Listo.'},
  {type:'tool_use',id:'t1',name:'anotar_en_proyecto',input:{referencia:'Juan Pérez',texto:'Terminé la instalación eléctrica.'}},
  {type:'tool_use',id:'t2',name:'crear_tarea',input:{referencia:'Juan Pérez',titulo:'Cobrar ₡50.000',fecha:null,hora:null,detalle:''}},
 ]}),{status:200}),status:200,durationMs:5,timedOut:false};};
 const result=await anthropicAssistant('texto ficticio',{date:TODAY,weekday:'viernes'},{key:'test-key-not-real'},fetcher);
 expect(result.ok&&result.extracted.map(e=>e.tool)).toEqual(['anotar_en_proyecto','crear_tarea']);
 const body=JSON.parse(String(captured[0]!.init.body));
 expect(captured[0]!.url).toBe('https://api.anthropic.com/v1/messages');
 expect(body.model).toBe('claude-haiku-5-5');expect(body.tool_choice).toEqual({type:'auto'});
 expect(body.tools.map((t:{name:string})=>t.name)).toEqual(['crear_cliente','anotar_en_proyecto','crear_tarea','preguntar']);
 expect(body.system).toContain('2026-12-11');expect(body).not.toHaveProperty('temperature');
 const refused:Fetcher=async()=>({response:new Response(JSON.stringify({stop_reason:'refusal',content:[]}),{status:200}),status:200,durationMs:1,timedOut:false});
 expect(await anthropicAssistant('x',{date:TODAY,weekday:'viernes'},{key:'k'},refused)).toMatchObject({ok:false,reason:'refused'});
 const down:Fetcher=async()=>({response:null,status:0,durationMs:1,timedOut:true});
 expect(await anthropicAssistant('x',{date:TODAY,weekday:'viernes'},{key:'k'},down)).toMatchObject({ok:false,reason:'timeout'});
});

/** In-memory DB: each project belongs to one owner; the fake RPCs refuse a foreign project like the SQL does (42501). */
function fakeDb(){
 const owners:Record<string,string>={'work-juan':OWNER,'work-ana':OWNER,'work-foreign':OTHER};
 const calls:{name:string;args:Record<string,unknown>}[]=[];
 const db:AssistantDb={
  async ownedWorkIds(owner,list){return new Set(list.filter(id=>owners[id]===owner));},
  async catalogRevision(){return 4;},
  async rpc(name,args){calls.push({name,args});const input=args.p_input as {workId?:string};
   if(input.workId&&owners[input.workId]!==args.p_actor)return {data:null,error:{code:'42501'}};
   return {data:{ok:true},error:null};},
 };
 return {db,calls};
}
const note=(workId:string):ProposedAction=>({kind:'add_note',actionId:ids(),id:ids(),workId,workLabel:'',reference:'',candidates:[],body:'Avance del día'});

test('Asistente: confirmed actions go to the existing RPCs with p_actor = the owner and return links',async()=>{
 const {db,calls}=fakeDb();
 const actions:ProposedAction[]=[
  {kind:'create_client',actionId:ids(),id:ids(),name:'María Rojas',phone:'8888-8888',email:'',duplicateOf:null},
  note('work-juan'),
  {kind:'create_task',actionId:ids(),id:ids(),workId:'work-juan',workLabel:'',reference:'',candidates:[],title:'Cobrar ₡50.000',dueDate:'2026-12-17',details:''},
 ];
 expect(applyInputSchema.safeParse({action:'apply',actions}).success).toBe(true);
 const results=await applyActions(db,OWNER,actions,'es');
 expect(results.every(r=>r.ok)).toBe(true);
 expect(calls.map(c=>c.name)).toEqual(['pro_client_write_record','pro_project_notes_mutate','pro_work_tasks_mutate']);
 expect(calls.every(c=>c.args.p_actor===OWNER)).toBe(true);
 expect(calls[0]!.args.p_input).toMatchObject({kind:'clients',revision:4,clientWriteMode:'create'});
 expect(calls[1]!.args.p_input).toMatchObject({action:'create',kind:'note',workId:'work-juan',body:'Avance del día'});
 expect(calls[2]!.args.p_input).toMatchObject({action:'create',revision:0,dueDate:'2026-12-17',assignee:''});
 expect(results.map(r=>r.href)).toEqual([`/dashboard/pro?tab=pro_clients&cliente=${actions[0]!.id}`,'/dashboard/pro/trabajo/work-juan/notes','/dashboard/pro/trabajo/work-juan/tasks']);
});

test('Asistente: a pro can never touch another account\'s project — the whole batch is refused before any write',async()=>{
 const {db,calls}=fakeDb();
 await expect(applyActions(db,OWNER,[note('work-juan'),note('work-foreign')],'es')).rejects.toBeInstanceOf(AssistantAuthError);
 expect(calls).toHaveLength(0);
 await expect(applyActions(db,OWNER,[note('work-does-not-exist')],'es')).rejects.toBeInstanceOf(AssistantAuthError);
 // Second barrier: even if the ownership pre-check were bypassed, the RPC (SQL) refuses with 42501.
 const leaky:AssistantDb={...db,async ownedWorkIds(_owner,list){return new Set(list);}};
 const [result]=await applyActions(leaky,OWNER,[note('work-foreign')],'es');
 expect(result).toMatchObject({ok:false,error:'No tiene acceso a ese registro.'});
 // A project-less action (unanswered question) is never written.
 const pending=await applyActions(db,OWNER,[{...note('work-juan'),workId:null} as ProposedAction],'es');
 expect(pending[0]).toMatchObject({ok:false,error:'Elija el proyecto.'});
 // Client-sent junk (unknown kinds, extra fields) is rejected by the schema.
 expect(applyInputSchema.safeParse({action:'apply',actions:[{kind:'delete_client',id:'x'}]}).success).toBe(false);
 expect(applyInputSchema.safeParse({action:'apply',actions:[{...note('work-juan'),owner:OTHER}]}).success).toBe(false);
});

// ------------------------------------------------------------------ Workers AI (default provider) — fake runner, no network
const fri={date:TODAY,weekday:'viernes'};
test('Asistente Workers AI: OpenAI-style tool_calls (JSON strings) are normalized and validated',async()=>{
 let sent:{model:string;inputs:Record<string,unknown>}|null=null;
 const run:AiRunner=async(model,inputs)=>{sent={model,inputs};return {choices:[{message:{content:null,tool_calls:[
  {type:'function',function:{name:'anotar_en_proyecto',arguments:JSON.stringify({referencia:'Juan Pérez',texto:'Terminé la instalación eléctrica.'})}},
  {type:'function',function:{name:'crear_tarea',arguments:JSON.stringify({referencia:'Juan Pérez',titulo:'Cobrar ₡50.000',fecha:'',hora:'null',detalle:null})}},
  {type:'function',function:{name:'crear_tarea',arguments:JSON.stringify({referencia:'Juan Pérez',titulo:'Visita',fecha:'2026-12-17',hora:'9'})}},
  {type:'function',function:{name:'crear_cliente',arguments:JSON.stringify({nombre:'María Rojas',telefono:88888888})}},
  {type:'function',function:{name:'borrar_todo',arguments:'{}'}},
  {type:'function',function:{name:'crear_tarea',arguments:'no es json'}},
 ]}}],usage:{prompt_tokens:800,completion_tokens:200,neurons:12.3}};};
 const result=await workersAiAssistant('texto ficticio',fri,run);
 expect(sent!.model).toBe(WORKERS_AI_ASSISTANT_MODEL);
 expect((sent!.inputs.tools as unknown[]).length).toBe(4);
 expect(JSON.stringify(sent!.inputs.tools)).not.toContain('"null"');
 if(!result.ok)throw Error('expected ok');
 expect(result.extracted).toEqual([
  {tool:'anotar_en_proyecto',referencia:'Juan Pérez',texto:'Terminé la instalación eléctrica.'},
  {tool:'crear_tarea',referencia:'Juan Pérez',titulo:'Cobrar ₡50.000',fecha:null,hora:null,detalle:''},
  {tool:'crear_tarea',referencia:'Juan Pérez',titulo:'Visita',fecha:'2026-12-17',hora:'09:00',detalle:''},
  {tool:'crear_cliente',nombre:'María Rojas',telefono:'88888888',correo:null},
 ]);
 expect(result.usage).toEqual({inputTokens:800,outputTokens:200,neurons:12.3});
});
test('Asistente Workers AI: legacy tool_calls, empty answers, errors, timeout and the daily allocation',async()=>{
 const legacy=await workersAiAssistant('x',fri,async()=>({tool_calls:[{name:'preguntar',arguments:{pregunta:'¿Cuál proyecto?'}}]}));
 expect(legacy.ok&&legacy.extracted).toEqual([{tool:'preguntar',pregunta:'¿Cuál proyecto?'}]);
 const empty=await workersAiAssistant('x',fri,async()=>({response:'Hola, ¿en qué le ayudo?'}));
 expect(empty.ok&&empty.extracted[0]!.tool).toBe('preguntar');
 expect(await workersAiAssistant('x',fri,async()=>{throw Error('boom');})).toMatchObject({ok:false,reason:'provider_failed'});
 expect(await workersAiAssistant('x',fri,async()=>{throw Error('4006: you have used up your daily free allocation of 10,000 neurons');})).toMatchObject({ok:false,reason:'daily_cap'});
 expect(await workersAiAssistant('x',fri,()=>new Promise(()=>{}),undefined,20)).toMatchObject({ok:false,reason:'timeout'});
 expect(normalizeArgs('crear_cliente','[1]')).toBeNull();
 expect(normalizeArgs('desconocida',{})).toBeNull();
 expect(workersAiTools.every(t=>t.type==='function'&&t.function.parameters.type==='object')).toBe(true);
});
test('Asistente: provider choice — Workers AI by default, simulated without the binding, Anthropic only by env',()=>{
 const base={envProvider:undefined,bindingAvailable:true,productionAllowed:false};
 expect(chooseAssistantProvider({...base,stored:'mock'})).toEqual({provider:'workers-ai',mode:'sandbox'});
 expect(chooseAssistantProvider({...base,stored:'sandbox'})).toEqual({provider:'workers-ai',mode:'sandbox'});
 expect(chooseAssistantProvider({...base,stored:'production'})).toEqual({refuse:'production_refused'});
 expect(chooseAssistantProvider({...base,stored:'production',productionAllowed:true})).toEqual({provider:'workers-ai',mode:'production'});
 expect(chooseAssistantProvider({...base,stored:'disabled'})).toEqual({refuse:'disabled'});
 expect(chooseAssistantProvider({...base,stored:'sandbox',bindingAvailable:false})).toEqual({provider:'mock',mode:'mock'});
 expect(chooseAssistantProvider({...base,stored:'sandbox',envProvider:'anthropic'})).toEqual({provider:'anthropic',mode:'sandbox'});
 expect(chooseAssistantProvider({...base,stored:'sandbox',envProvider:'mock'})).toEqual({provider:'mock',mode:'mock'});
});
test('Asistente: the authorization must name Cloudflare (new version) and the global daily cap is configurable',()=>{
 expect(consentCoversWorkersAi(AI_CONSENT_VERSION)).toBe(true);
 expect(consentCoversWorkersAi('2026-11-13')).toBe(false);
 expect(consentCoversWorkersAi(null)).toBe(false);
 expect(assistantDailyCap(undefined)).toBeGreaterThan(0);
 expect(assistantDailyCap('50')).toBe(50);
 expect(assistantDailyCap('0')).toBe(0);
 expect(assistantDailyCap('-3')).toBe(assistantDailyCap(undefined));
 expect(assistantDailyCap('abc')).toBe(assistantDailyCap(undefined));
});
test('Asistente: the prompt carries a 14-day calendar so the model never does date arithmetic',()=>{
 const days=upcomingDays(TODAY);
 expect(days).toContain('hoy, viernes 2026-12-11');expect(days).toContain('pasado mañana, domingo 2026-12-13');expect(days).toContain('jueves 2026-12-17');expect(days).toContain('viernes 2026-12-25');
 expect(assistantSystemPrompt({date:TODAY,weekday:'viernes'})).toContain(days);
});
