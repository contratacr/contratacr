import {timedFetch,type Fetcher} from '../ai/adapters';
import {ASSISTANT_TOOLS,ASSISTANT_TOOL_NAMES,assistantSystemPrompt,mockExtract,parseToolCalls,type Extracted} from './core';

/**
 * Asistente de Pro: provider calls. DEFAULT = Cloudflare Workers AI through the Worker's `AI` binding (included in
 * the Cloudflare plan, no API key). Optional: Anthropic only when PRO_ASSISTANT_PROVIDER=anthropic AND the
 * integration has its key. Fallback: the rule-based «simulado» when the binding is unavailable (local dev).
 * The model only EXTRACTS strings through the FIXED tool set in core.ts; everything is validated server-side.
 * The runner/fetcher are injectable so unit tests never touch the network. This file has no server-only imports.
 */
export const ASSISTANT_DEFAULT_MODEL='claude-haiku-5-5';
/** Chosen 2026-12-11 after a Spanish (Costa Rica) eval of 22 sentences against the real Workers AI catalog
 *  (docs/testing-notes.md): GLM-4.7-Flash without thinking got 37/38 like Mistral Small 3.1, at ~9 neurons per
 *  message instead of ~43. Override with PRO_ASSISTANT_WORKERS_MODEL. */
export const WORKERS_AI_ASSISTANT_MODEL='@cf/zai-org/glm-4.7-flash';
/** Neurons per million tokens (Cloudflare pricing page, 2026-12-11): used to estimate and log usage. */
export const WORKERS_AI_NEURONS:Record<string,{input:number;output:number}>={
 '@cf/google/gemma-4-26b-a4b-it':{input:9091,output:27273},
 '@cf/meta/llama-3.3-70b-instruct-fp8-fast':{input:26668,output:204805},
 '@cf/mistralai/mistral-small-3.1-24b-instruct':{input:31876,output:50488},
 '@cf/openai/gpt-oss-120b':{input:31818,output:68182},
 '@cf/openai/gpt-oss-20b':{input:18182,output:27273},
 '@cf/qwen/qwen3.8-27b':{input:40909,output:290909},
 '@cf/meta/llama-4-scout-17b-16e-instruct':{input:24545,output:77273},
 '@cf/zai-org/glm-4.7-flash':{input:5500,output:36400},
};
/** Workers AI daily allocation included in every plan (10,000 neurons, reset 00:00 UTC). */
export const WORKERS_AI_FREE_NEURONS_PER_DAY=10000;
/** Default global cap of assistant messages per UTC day (env PRO_ASSISTANT_DAILY_CAP overrides; 0 = no real model calls).
 *  300 × ~9 neurons (typical) ≈ 2,700 neurons; even at the worst case (~30 neurons with max_tokens 600) it stays under
 *  the 10,000 free neurons, which the public assistant and the CV tools share (usage 2026-12-04..10: ~0). */
export const ASSISTANT_DAILY_CAP_DEFAULT=300;
export function assistantDailyCap(env:string|undefined){const n=Number(env);return Number.isInteger(n)&&n>=0&&n<=100000?n:ASSISTANT_DAILY_CAP_DEFAULT;}
export const utcDay=(now=new Date())=>now.toISOString().slice(0,10);

const ANTHROPIC_VERSION='2026-10-21';
type Usage={inputTokens:number;outputTokens:number;neurons?:number};
export type ExtractResult={ok:true;extracted:Extracted[];model:string;usage:Usage|null;status:number;durationMs:number}|{ok:false;reason:'provider_failed'|'refused'|'truncated'|'timeout'|'daily_cap';status:number;durationMs:number};

// ------------------------------------------------------------------ provider choice (pure, unit-tested)
export type AssistantProviderChoice={provider:'workers-ai'|'anthropic'|'mock';mode:'mock'|'sandbox'|'production'}|{refuse:'disabled'|'production_refused'};
/**
 * stored = the account's AI integration mode ('disabled' when the owner turned it off). Workers AI needs no key, so
 * a stored «mock»/«sandbox» runs the real model when the binding exists (reported as 'sandbox' so the «Modo
 * simulado» banner does not show); stored «production» still needs the server's production flag.
 * envProvider='anthropic' → the route keeps the old Anthropic rules; 'mock' forces the simulated mode.
 */
export function chooseAssistantProvider(input:{stored:'mock'|'sandbox'|'production'|'disabled';envProvider:string|undefined;bindingAvailable:boolean;productionAllowed:boolean}):AssistantProviderChoice{
 if(input.stored==='disabled')return {refuse:'disabled'};
 const env=(input.envProvider??'').trim().toLowerCase();
 if(env==='mock')return {provider:'mock',mode:'mock'};
 if(env==='anthropic')return {provider:'anthropic',mode:input.stored};
 if(input.stored==='production'&&!input.productionAllowed)return {refuse:'production_refused'};
 if(!input.bindingAvailable)return {provider:'mock',mode:'mock'};
 return {provider:'workers-ai',mode:input.stored==='production'?'production':'sandbox'};
}
/** Sending text to Cloudflare needs an authorization given with (or after) the text that names Cloudflare. */
export const WORKERS_AI_CONSENT_SINCE='2026-12-11';
export const consentCoversWorkersAi=(version:string|null|undefined)=>typeof version==='string'&&version>=WORKERS_AI_CONSENT_SINCE;

export function mockAssistant(text:string,today:string):ExtractResult{
 return {ok:true,extracted:mockExtract(text,today),model:'mock-asistente-local',usage:null,status:200,durationMs:0};
}

// ------------------------------------------------------------------ Workers AI
/** Extra inputs per model: hybrid reasoning models answer this extraction as well without thinking, at ~1/8 of the output tokens. */
const NO_THINKING={chat_template_kwargs:{enable_thinking:false}};
export const WORKERS_AI_EXTRA:Record<string,Record<string,unknown>>={'@cf/google/gemma-4-26b-a4b-it':NO_THINKING,'@cf/zai-org/glm-4.7-flash':NO_THINKING,'@cf/qwen/qwen3.8-27b':NO_THINKING};
export type AiRunner=(model:string,inputs:Record<string,unknown>)=>Promise<unknown>;
const NULLABLE=new Set(['telefono','correo','fecha','hora']);
/** OpenAI-style function definitions; nullable fields become plain strings («vacío si no se dijo») because several
 *  open models mishandle union types. normalizeArgs maps the empty values back to null. */
export const workersAiTools=ASSISTANT_TOOLS.map(tool=>({type:'function',function:{name:tool.name,description:tool.description,parameters:{type:'object',
 properties:Object.fromEntries(Object.entries(tool.input_schema.properties as Record<string,{description:string}>).map(([key,value])=>[key,{type:'string',description:NULLABLE.has(key)?value.description.replace(/,? (?:o null si no se dijo|si no null|o null)\.?$/,'')+'. Texto vacío si no se dijo.':value.description}])),
 required:tool.input_schema.required}}}));
/** Open models send '', 'null', numbers or omit keys: coerce to the shapes parseToolCalls validates. */
export function normalizeArgs(name:string,input:unknown):Record<string,unknown>|null{
 let value=input;
 if(typeof value==='string'){try{value=JSON.parse(value);}catch{return null;}}
 if(!value||typeof value!=='object'||Array.isArray(value))return null;
 const tool=ASSISTANT_TOOLS.find(t=>t.name===name);if(!tool)return null;
 const out:Record<string,unknown>={},raw=value as Record<string,unknown>;
 for(const key of Object.keys(tool.input_schema.properties)){
  const v=raw[key];let text=v===null||v===undefined?'':typeof v==='string'?v.trim():typeof v==='number'||typeof v==='boolean'?String(v):'';
  if(NULLABLE.has(key)){if(/^(null|none|ninguno|ninguna|n\/a|-)$/i.test(text))text='';out[key]=text||null;}
  else out[key]=text;
 }
 if(typeof out.hora==='string'){const m=/^(\d{1,2})(?::(\d{2}))?$/.exec(out.hora);out.hora=m?`${m[1]!.padStart(2,'0')}:${m[2]??'00'}`:null;}
 return out;
}
type RawCall={name?:unknown;arguments?:unknown;parameters?:unknown;function?:{name?:unknown;arguments?:unknown}};
/** Both Workers AI response shapes: legacy {tool_calls:[{name,arguments}]} and OpenAI {choices[0].message.tool_calls}. */
export function workersAiCalls(result:unknown):{name:string;input:unknown}[]{
 const r=(result??{}) as {tool_calls?:RawCall[];choices?:{message?:{tool_calls?:RawCall[];content?:unknown}}[];response?:unknown};
 let list:RawCall[]=Array.isArray(r.tool_calls)?r.tool_calls:Array.isArray(r.choices?.[0]?.message?.tool_calls)?r.choices![0]!.message!.tool_calls!:[];
 if(!list.length){ // some models print the call as JSON text
  const text=typeof r.response==='string'?r.response:typeof r.choices?.[0]?.message?.content==='string'?r.choices[0]!.message!.content as string:'';
  const m=/\[?\s*\{[\s\S]*"name"[\s\S]*\}\s*\]?/.exec(text);
  if(m){try{const parsed=JSON.parse(m[0]);list=Array.isArray(parsed)?parsed:[parsed];}catch{/* not JSON */}}
 }
 const out:{name:string;input:unknown}[]=[];
 for(const call of list){
  const name=call?.function?.name??call?.name,args=call?.function?.arguments??call?.arguments??call?.parameters;
  if(typeof name!=='string'||!(ASSISTANT_TOOL_NAMES as readonly string[]).includes(name))continue;
  const input=normalizeArgs(name,args);if(input)out.push({name,input});
 }
 return out;
}
export function estimateNeurons(model:string,usage:{inputTokens:number;outputTokens:number}){
 const rate=WORKERS_AI_NEURONS[model];return rate?Math.round((usage.inputTokens*rate.input+usage.outputTokens*rate.output)/1e6*10)/10:null;
}
/** Error text of a Workers AI call that hit the account's daily allocation (Free plan: code 4006). */
const allocationExhausted=(error:unknown)=>/4006|daily free allocation|neurons/i.test(error instanceof Error?error.message:String(error));
export async function workersAiAssistant(text:string,today:{date:string;weekday:string},run:AiRunner,model=WORKERS_AI_ASSISTANT_MODEL,timeoutMs=30000):Promise<ExtractResult>{
 const started=Date.now();
 const inputs={messages:[{role:'system',content:assistantSystemPrompt(today)},{role:'user',content:text}],tools:workersAiTools,max_tokens:600,temperature:0.1,...WORKERS_AI_EXTRA[model]};
 let timer:ReturnType<typeof setTimeout>|undefined;
 try{
  const result=await Promise.race([run(model,inputs),new Promise<'timeout'>(resolve=>{timer=setTimeout(()=>resolve('timeout'),timeoutMs);})]);
  const durationMs=Date.now()-started;
  if(result==='timeout')return {ok:false,reason:'timeout',status:0,durationMs};
  const u=(result as {usage?:{prompt_tokens?:number;completion_tokens?:number;neurons?:number}})?.usage;
  const usage={inputTokens:Number(u?.prompt_tokens)||0,outputTokens:Number(u?.completion_tokens)||0};
  let extracted=parseToolCalls(workersAiCalls(result));
  if(!extracted.length)extracted=[{tool:'preguntar',pregunta:'No entendí qué desea registrar. ¿Puede decirlo de otra forma?'}];
  return {ok:true,extracted,model,usage:{...usage,neurons:Number(u?.neurons)>0?Math.round(Number(u!.neurons)*10)/10:estimateNeurons(model,usage)??undefined},status:200,durationMs};
 }catch(error){
  return {ok:false,reason:allocationExhausted(error)?'daily_cap':'provider_failed',status:0,durationMs:Date.now()-started};
 }finally{if(timer)clearTimeout(timer);}
}

// ------------------------------------------------------------------ Anthropic (optional, PRO_ASSISTANT_PROVIDER=anthropic)
export async function anthropicAssistant(text:string,today:{date:string;weekday:string},secrets:{key:string;model?:string;base?:string},fetcher:Fetcher=timedFetch):Promise<ExtractResult>{
 const model=(secrets.model||ASSISTANT_DEFAULT_MODEL).trim(),base=(secrets.base||'https://api.anthropic.com').replace(/\/+$/,'');
 const body={model,max_tokens:2000,system:assistantSystemPrompt(today),tools:ASSISTANT_TOOLS,tool_choice:{type:'auto'},output_config:{effort:'low'},messages:[{role:'user',content:text}]};
 const sent=await fetcher(base+'/v1/messages',{method:'POST',headers:{'content-type':'application/json','x-api-key':secrets.key,'anthropic-version':ANTHROPIC_VERSION},body:JSON.stringify(body)},30000);
 if(!sent.response||sent.status!==200)return {ok:false,reason:sent.timedOut?'timeout':'provider_failed',status:sent.status,durationMs:sent.durationMs};
 try{
  const json=await sent.response.json() as {model?:string;stop_reason?:string;content?:{type:string;name?:string;input?:unknown}[];usage?:{input_tokens?:number;output_tokens?:number}};
  if(json.stop_reason==='refusal')return {ok:false,reason:'refused',status:200,durationMs:sent.durationMs};
  if(json.stop_reason==='max_tokens')return {ok:false,reason:'truncated',status:200,durationMs:sent.durationMs};
  const calls=(json.content??[]).filter(block=>block.type==='tool_use'&&typeof block.name==='string').map(block=>({name:block.name!,input:block.input}));
  return {ok:true,extracted:parseToolCalls(calls),model:json.model??model,usage:{inputTokens:json.usage?.input_tokens??0,outputTokens:json.usage?.output_tokens??0},status:200,durationMs:sent.durationMs};
 }catch{return {ok:false,reason:'provider_failed',status:200,durationMs:sent.durationMs};}
}
